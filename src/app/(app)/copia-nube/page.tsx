"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { restoreBackupAction } from "@/app/actions/system";

export default function CopiaNubePage() {
  const [status, setStatus] = useState("Comprobando…");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ok = params.get("ok");
    const error = params.get("error");
    if (ok) setMsg(ok);
    if (error) setMsg("Error: " + error);
    fetch("/api/cloud")
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        setStatus(j.turso ? "Datos en Turso ✓" : "Datos solo en este ordenador");
        if (!ok && !error) setMsg(j.r2 ? "Fotos en Cloudflare R2 ✓" : "Fotos solo en este ordenador");
      })
      .catch(() => setStatus("Sin conexión"));
  }, []);

  async function act(action: string) {
    setBusy(true);
    setMsg("Trabajando…");
    try {
      const r = await fetch("/api/cloud", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action })
      });
      const j = await r.json().catch(() => ({}));
      setMsg(j.message ?? "Listo.");
    } catch {
      setMsg("No se pudo. Revisa las claves.");
    }
    setBusy(false);
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Copia de seguridad</h1>
          <p>Descarga una copia en tu ordenador, restáurala o usa la nube. Solo administrador.</p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h2>💾 Copia en tu ordenador</h2>
        <p className="muted" style={{ marginTop: 6 }}>
          Descarga el archivo <strong>.db</strong> (todos los datos) o el <strong>.sql</strong> (texto). Guarda la copia en un lugar seguro.
        </p>
        <div className="inline" style={{ marginTop: 14, flexWrap: "wrap" }}>
          <a className="btn" href="/api/backup?format=db" style={{ minHeight: 52 }}>⬇ Descargar copia (.db)</a>
          <a className="btn btn-secondary" href="/api/backup?format=sql" style={{ minHeight: 52 }}>⬇ Descargar copia (.sql)</a>
        </div>
        <form action={restoreBackupAction} encType="multipart/form-data" style={{ marginTop: 18 }}>
          <h3>Restaurar una copia</h3>
          <p className="hint" style={{ marginTop: 4 }}>
            Esto reemplaza todos los datos actuales por los de la copia. Hazlo solo si estás seguro. Acepta archivos .db descargados aquí.
          </p>
          <div className="field" style={{ marginTop: 8 }}>
            <label htmlFor="restore-file">Archivo de copia (.db) *</label>
            <input id="restore-file" name="file" type="file" accept=".db,.sqlite,.sqlite3" required />
          </div>
          <button className="btn btn-danger" type="submit" style={{ minHeight: 48 }}>Restaurar esta copia</button>
        </form>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h2>☁ Copia en la nube (opcional)</h2>
        <p style={{ marginTop: 8, fontSize: 17 }}>{status}</p>
        <p className="muted" style={{ marginTop: 4 }}>{msg}</p>
        <div className="inline" style={{ marginTop: 14, flexWrap: "wrap" }}>
          <button className="btn" type="button" disabled={busy} onClick={() => act("backup")} style={{ minHeight: 52 }}>☁ Subir copia ahora</button>
          <button
            className="btn btn-secondary"
            type="button"
            disabled={busy}
            onClick={() => { if (confirm("Esto reemplaza los datos de este ordenador por la copia de la nube. ¿Seguro?")) act("restore"); }}
            style={{ minHeight: 52 }}
          >
            Restaurar la copia de la nube
          </button>
        </div>
      </div>

      <div className="card">
        <h2>Qué falta poner para la nube (una sola vez)</h2>
        <ol style={{ marginTop: 8, lineHeight: 1.8 }}>
          <li>Crea una base gratuita en <strong>turso.tech</strong> y copia su dirección y su token.</li>
          <li>Crea un cubo (bucket) gratis en <strong>Cloudflare R2</strong> y crea allí una clave de acceso.</li>
          <li>En Freebuff: <strong>Settings → Project settings → Secrets</strong>, añade: <code>TURSO_DATABASE_URL</code>, <code>TURSO_AUTH_TOKEN</code>, <code>R2_ACCOUNT_ID</code>, <code>R2_ACCESS_KEY_ID</code>, <code>R2_SECRET_ACCESS_KEY</code>, <code>R2_BUCKET</code>.</li>
          <li>Vuelve aquí y pulsa <strong>Subir copia ahora</strong>. Las fotos nuevas suben solas a Cloudflare. Sin claves, la app sigue igual, en local.</li>
        </ol>
        <p className="muted" style={{ marginTop: 8 }}>Guarda también una copia en tu ordenador de vez en cuando. Ver <Link href="/ayuda">Ayuda</Link>.</p>
      </div>
    </>
  );
}
