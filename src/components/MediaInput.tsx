"use client";

import { useEffect, useRef, useState } from "react";

type Props = { name: string; kind: "foto" | "firma"; initial?: string };

/** Photo or signature field. Saves the image as a JPEG/PNG data URL. */
export default function MediaInput({ name, kind, initial }: Props) {
  const [value, setValue] = useState(initial && initial.startsWith("data:image/") ? initial : "");
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (kind !== "firma" || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#111827";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }, [kind]);

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ""));
        reader.onerror = () => reject(new Error("No se pudo leer la foto."));
        reader.readAsDataURL(file);
      });
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("La foto no es válida."));
        image.src = data;
      });
      const max = 1200;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("No se pudo preparar la foto.");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      setValue(canvas.toDataURL("image/jpeg", 0.72));
    } catch {
      setValue("");
    } finally {
      setBusy(false);
    }
  }

  function pointFromEvent(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height
    };
  }

  function startDraw(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    last.current = pointFromEvent(event);
    ctx.beginPath();
    ctx.arc(last.current.x, last.current.y, 1.2, 0, Math.PI * 2);
    ctx.fillStyle = "#111827";
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
  }

  function moveDraw(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || !last.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const point = pointFromEvent(event);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    last.current = point;
  }

  function endDraw() {
    if (!drawing.current) return;
    drawing.current = false;
    last.current = null;
    const canvas = canvasRef.current;
    if (canvas) setValue(canvas.toDataURL("image/png"));
  }

  function clearSignature() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setValue("");
  }

  return (
    <div className="media-field">
      <input type="hidden" name={name} value={value} />

      {kind === "foto" ? (
        <>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(event) => onPhoto(event.target.files?.[0])}
            disabled={busy}
            aria-label="Hacer o elegir una foto"
          />
          {busy ? <span className="muted">Preparando la foto…</span> : null}
          {value ? (
            <div className="media-preview">
              <img className="answer-media" src={value} alt="Foto adjunta" />
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setValue("")}>
                Quitar foto
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <canvas
            ref={canvasRef}
            width={420}
            height={160}
            className="sig-canvas"
            aria-label="Dibuja tu firma aquí"
            onPointerDown={startDraw}
            onPointerMove={moveDraw}
            onPointerUp={endDraw}
            onPointerCancel={endDraw}
          />
          <div className="inline" style={{ marginTop: 6 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={clearSignature}>
              Borrar firma
            </button>
            <span className="muted">{value ? "Firma guardada." : "Firma dentro del recuadro."}</span>
          </div>
        </>
      )}
    </div>
  );
}
