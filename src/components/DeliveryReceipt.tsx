"use client";

import { useRef, useState } from "react";

export type ReceiptDelivery = {
  delivered_on: string;
  operator_name: string;
  center_name: string;
  material_code: string;
  material_name: string;
  kind: "epi" | "ropa";
  size: string;
  quantity: number;
  unit: string;
  notes: string;
  user_name?: string | null;
};

async function logoData(): Promise<string | null> {
  try {
    const res = await fetch("/api/logo");
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("logo"));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function imageSize(dataUrl: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => resolve({ w: 0, h: 0 });
    img.src = dataUrl;
  });
}

export default function DeliveryReceipt({ delivery, companyName }: { delivery: ReceiptDelivery; companyName: string }) {
  const [open, setOpen] = useState(false);
  const [hasSignature, setHasSignature] = useState(false);
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height
    };
  }

  function start(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    const ctx = canvas.getContext("2d")!;
    const p = point(event);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  }

  function move(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const p = point(event);
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#111";
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    if (!hasSignature) setHasSignature(true);
  }

  function end(event: React.PointerEvent<HTMLCanvasElement>) {
    drawingRef.current = false;
    try { canvasRef.current?.releasePointerCapture(event.pointerId); } catch {}
  }

  function clearSignature() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.getContext("2d")!.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
  }

  async function makePdf() {
    setBusy(true);
    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({ unit: "mm", format: "a4" });
      const logo = await logoData();
      if (logo) {
        const dims = await imageSize(logo);
        if (dims.w > 0 && dims.h > 0) {
          const scale = Math.min(34 / dims.w, 18 / dims.h);
          doc.addImage(logo, 198 - dims.w * scale, 9, dims.w * scale, dims.h * scale);
        }
      }
      let y = 20;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.text((companyName || "Insumos").slice(0, 60), 12, 14);
      doc.setFontSize(18);
      doc.text("Recibo de entrega de equipación", 12, y);
      y += 10;

      const row = (label: string, value: string) => {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(11);
        doc.text(label, 12, y);
        doc.setFont("helvetica", "normal");
        doc.text(value.slice(0, 90), 62, y);
        y += 7;
      };
      row("Fecha", delivery.delivered_on);
      row("Operario", delivery.operator_name);
      row("Centro", delivery.center_name);
      row("Material", `${delivery.material_name} (${delivery.material_code})`);
      row("Tipo", delivery.kind === "epi" ? "EPI" : "Ropa de trabajo");
      row("Talla", delivery.size || "—");
      row("Cantidad", `${delivery.quantity} ${delivery.unit || "uds"}`);
      row("Entregado por", delivery.user_name || "—");
      if (delivery.notes) row("Notas", delivery.notes);

      y += 8;
      doc.setDrawColor(150);
      doc.setLineWidth(0.3);
      doc.line(12, y + 34, 92, y + 34);
      doc.line(120, y + 34, 198, y + 34);
      doc.setFontSize(10);
      doc.text("Firma del operario", 12, y + 39);
      doc.text("Firma de quien entrega", 120, y + 39);

      const canvas = canvasRef.current;
      if (canvas && hasSignature) {
        doc.addImage(canvas.toDataURL("image/png"), "PNG", 14, y + 3, 74, 29);
      }
      doc.save(`recibo-${delivery.material_code}-${delivery.operator_name.split(" ")[0].toLowerCase()}-${delivery.delivered_on}.pdf`);
      setOpen(false);
    } catch {
      alert("No se pudo crear el recibo. Prueba imprimir la página con Ctrl + P.");
    }
    setBusy(false);
  }

  return (
    <>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>
        🧾 Recibo
      </button>
      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Recibo de entrega"
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 12 }}
          onClick={(event) => { if (event.target === event.currentTarget) setOpen(false); }}
        >
          <div style={{ background: "#fff", color: "#111", borderRadius: 12, padding: 18, width: "100%", maxWidth: 480 }}>
            <h2 style={{ marginTop: 0 }}>Recibo de entrega</h2>
            <p style={{ marginTop: 4 }}>
              <strong>{delivery.operator_name}</strong> · {delivery.material_name} ({delivery.quantity} {delivery.unit}{delivery.size ? `, talla ${delivery.size}` : ""}) · {delivery.delivered_on}
            </p>
            <label htmlFor="firma-pad" style={{ display: "block", marginTop: 12, fontWeight: 600 }}>Firma del operario (opcional)</label>
            <canvas
              id="firma-pad"
              ref={canvasRef}
              width={440}
              height={140}
              onPointerDown={start}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
              style={{ width: "100%", height: 140, border: "1px dashed #888", borderRadius: 8, touchAction: "none", background: "#fafafa", cursor: "crosshair" }}
            />
            <p style={{ margin: "6px 0 0", fontSize: 13, color: "#555" }}>Firma con el dedo o el ratón dentro del recuadro. Si no hay firma, el PDF sale con una línea para firmar a mano.</p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
              <button type="button" className="btn" onClick={makePdf} disabled={busy}>{busy ? "Creando…" : "⬇ Bajar recibo PDF"}</button>
              <button type="button" className="btn btn-secondary" onClick={clearSignature}>Borrar firma</button>
              <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Cerrar</button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
