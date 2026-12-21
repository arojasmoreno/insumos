"use client";

import { useEffect, useRef, useState } from "react";

export type EvidencePayload = { photo: string; signature: string; zone_code: string };

type Props = {
  title: string;
  zone: string;
  expectedHint?: string;
  busy?: boolean;
  onCancel: () => void;
  onSubmit: (evidence: EvidencePayload) => Promise<string | null>;
};

/** Evidence dialog for auditable tasks: photo, signature and zone QR/code. */
export default function HygieneEvidenceModal({ title, zone, expectedHint, busy, onCancel, onSubmit }: Props) {
  const [photo, setPhoto] = useState("");
  const [signature, setSignature] = useState("");
  const [zoneCode, setZoneCode] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState("");
  const [scanning, setScanning] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const scanTimer = useRef<number | null>(null);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx || !canvasRef.current) return;
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#111827";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvasRef.current.width, canvasRef.current.height);
  }, []);

  useEffect(() => {
    return () => {
      if (scanTimer.current) window.clearInterval(scanTimer.current);
      const stream = videoRef.current?.srcObject as MediaStream | null;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setPhotoBusy(true);
    setError("");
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
      setPhoto(canvas.toDataURL("image/jpeg", 0.72));
    } catch {
      setError("No se pudo preparar la foto. Prueba con otra imagen.");
    } finally {
      setPhotoBusy(false);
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
    if (canvas) setSignature(canvas.toDataURL("image/png"));
  }

  function clearSignature() {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx || !canvasRef.current) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    setSignature("");
  }

  async function startScan() {
    setError("");
    type BarcodeDetectorLike = { detect: (source: CanvasImageSource) => Promise<Array<{ rawValue: string }>> };
    const Detector = (window as unknown as { BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
    if (!Detector) {
      setError("Este navegador no escanea QR. Escribe el código que aparece bajo el QR de la zona.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();
      setScanning(true);
      const detector = new Detector({ formats: ["qr_code"] });
      scanTimer.current = window.setInterval(async () => {
        try {
          const codes = await detector.detect(video);
          if (codes.length > 0 && codes[0].rawValue) {
            setZoneCode(codes[0].rawValue.trim().toUpperCase());
            stopScan();
            setScanning(false);
          }
        } catch {
          // Try again on the next tick.
        }
      }, 400);
    } catch {
      setError("No se pudo abrir la cámara. Puedes escribir el código del QR.");
    }
  }

  function stopScan() {
    if (scanTimer.current) {
      window.clearInterval(scanTimer.current);
      scanTimer.current = null;
    }
    const video = videoRef.current;
    const stream = video?.srcObject as MediaStream | null;
    stream?.getTracks().forEach((track) => track.stop());
    if (video) video.srcObject = null;
  }

  async function submit() {
    setError("");
    if (!photo) {
      setError("Falta la foto de la faena.");
      return;
    }
    if (!signature) {
      setError("Falta la firma.");
      return;
    }
    if (!zoneCode.trim()) {
      setError("Falta la verificación de la zona: escanea el QR o escribe su código.");
      return;
    }
    const problem = await onSubmit({ photo, signature, zone_code: zoneCode.trim().toUpperCase() });
    if (problem) setError(problem);
  }

  return (
    <div className="lint-modal-backdrop" role="dialog" aria-modal="true" aria-label={`Evidencia de ${title}`}>
      <div className="lint-modal">
        <div className="lint-modal-head">
          <div>
            <span className="hyg-eyebrow" style={{ color: "#0f766e" }}>Faena auditable</span>
            <h2>{title}</h2>
            <p className="muted">Zona: {zone || "—"}</p>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { stopScan(); onCancel(); }} disabled={busy}>
            ✕ Cerrar
          </button>
        </div>

        {error ? <div className="alert error" role="alert">{error}</div> : null}

        <div className="lint-evidence-grid">
          <div className="lint-evidence-block">
            <h3>📷 Foto de la faena *</h3>
            <input type="file" accept="image/*" capture="environment" onChange={(event) => onPhoto(event.target.files?.[0])} disabled={photoBusy} />
            {photoBusy ? <span className="muted">Preparando la foto…</span> : null}
            {photo ? (
              <div className="media-preview">
                <img className="answer-media" src={photo} alt="Foto de evidencia" />
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPhoto("")}>Quitar foto</button>
              </div>
            ) : (
              <p className="muted">Haz una foto del trabajo terminado.</p>
            )}
          </div>

          <div className="lint-evidence-block">
            <h3>✍️ Firma *</h3>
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
              <button type="button" className="btn btn-secondary btn-sm" onClick={clearSignature}>Borrar firma</button>
              <span className="muted">{signature ? "Firma guardada." : "Firma dentro del recuadro."}</span>
            </div>
          </div>

          <div className="lint-evidence-block">
            <h3>🔳 Verificación de zona (QR)</h3>
            <p className="muted">
              Escanea el QR de la zona «{zone || "—"}» o escribe el código que aparece debajo.
            </p>
            <div className="inline" style={{ gap: 8 }}>
              <input
                type="text"
                value={zoneCode}
                onChange={(event) => setZoneCode(event.target.value.toUpperCase())}
                placeholder={expectedHint || "LIM-1-XXXX"}
                aria-label="Código de zona"
                style={{ flex: 1, minWidth: 160, textTransform: "uppercase" }}
              />
              {!scanning ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={startScan}>📷 Escanear QR</button>
              ) : (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => { stopScan(); setScanning(false); }}>Parar cámara</button>
              )}
            </div>
            <video ref={videoRef} className={scanning ? "lint-scan-video" : "lint-scan-video hidden"} playsInline muted />
            <p className="muted">Los QR de las zonas están en «QR de zonas», en la pestaña Calendario.</p>
          </div>
        </div>

        <div className="form-actions" style={{ marginTop: 16 }}>
          <button type="button" className="btn primary" onClick={submit} disabled={busy || photoBusy}>
            {busy ? "Guardando…" : "✓ Guardar evidencia y marcar como hecha"}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => { stopScan(); onCancel(); }} disabled={busy}>
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}
