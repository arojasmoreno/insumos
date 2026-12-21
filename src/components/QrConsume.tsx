"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const PENDING_KEY = "insumos_pending_consumos";

type Pending = { code: string; at: string };

function readPending(): Pending[] {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.code === "string") : [];
  } catch {
    return [];
  }
}

function writePending(list: Pending[]) {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(list));
  } catch {
    // Without storage the queue only lives in memory for this page.
  }
}

export default function QrConsume({
  code,
  unit,
  canConsume,
  stock
}: {
  code: string;
  unit: string;
  canConsume: boolean;
  stock: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(0);

  const flush = useCallback(async () => {
    const list = readPending();
    if (list.length === 0) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    const rest: Pending[] = [];
    let lastError = "";
    for (const item of list) {
      try {
        const res = await fetch("/api/consumo", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ code: item.code })
        });
        if (res.status >= 500) {
          rest.push(item);
        } else if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          lastError = data.error || "No se pudo registrar un consumo pendiente.";
        }
      } catch {
        rest.push(item);
      }
    }
    writePending(rest);
    setPending(rest.length);
    if (rest.length === 0 && list.length > 0) {
      setMessage(lastError ? `Consumos enviados. ${lastError}` : "Consumos pendientes enviados.");
      router.refresh();
    } else if (lastError) {
      setMessage(lastError);
    }
  }, [router]);

  useEffect(() => {
    setPending(readPending().length);
    flush();
    const onOnline = () => flush();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [flush]);

  function queue() {
    const list = readPending();
    list.push({ code, at: new Date().toISOString() });
    writePending(list);
    setPending(list.length);
    setMessage("Sin conexión: consumo guardado en el móvil. Se enviará solo al volver la cobertura.");
  }

  async function consume() {
    if (!canConsume || busy) return;
    setBusy(true);
    setMessage("");
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      queue();
      setBusy(false);
      return;
    }
    try {
      const res = await fetch("/api/consumo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code })
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!res.ok) {
        setMessage(data.error || "No se pudo registrar el consumo.");
      } else {
        setMessage(data.message || "Consumo registrado.");
        router.refresh();
      }
    } catch {
      queue();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="qr-consume">
      <button
        className="btn"
        type="button"
        onClick={consume}
        disabled={!canConsume || busy}
        style={{ minHeight: 56, fontSize: 18, width: "100%", maxWidth: 420 }}
      >
        {busy ? "Registrando…" : `▶ Consumir 1 ${unit}`}
      </button>
      {!canConsume ? (
        <p className="muted" style={{ marginTop: 8 }}>No hay stock, el punto está inactivo o no tiene artículo.</p>
      ) : (
        <p className="muted" style={{ marginTop: 8 }}>Stock actual: {stock} {unit}. Cada pulsación resta 1 unidad.</p>
      )}
      {message ? <p role="status" className="qr-consume-msg">{message}</p> : null}
      {pending > 0 ? (
        <p className="qr-consume-pending">
          {pending} {pending === 1 ? "consumo pendiente" : "consumos pendientes"} de enviar.{" "}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => flush()}>Enviar ahora</button>
        </p>
      ) : null}
    </div>
  );
}
