"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

declare global { interface Window { BarcodeDetector?: any } }

export default function Scanner() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("Pulsa «Abrir cámara» y apunta al código QR de la máquina o del material.");
  const [busy, setBusy] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);

  function stop() { streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; cancelAnimationFrame(rafRef.current); }

  async function start() {
    stop(); setBusy(true); setMsg("Abriendo la cámara…");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      const video = videoRef.current; if (!video) return;
      video.srcObject = stream; await video.play();
      setMsg("Apunta al código. En cuanto lo lea, abro la ficha solo.");
      if (!("BarcodeDetector" in window)) { setMsg("Este navegador no lee QR solo. Escribe el código abajo o usa la cámara del móvil."); setBusy(false); return; }
      const detector = new window.BarcodeDetector({ formats: ["qr_code", "code_128", "ean_13"] });
      const tick = async () => {
        try {
          const codes = await detector.detect(video);
          if (codes?.length) {
            const val = String(codes[0].rawValue || "").trim();
            if (val) {
              stop(); setBusy(false); setMsg(`Código leído: ${val}`);
              let target = `/buscar?q=${encodeURIComponent(val)}`;
              try {
                const parsed = new URL(val);
                if (parsed.pathname.startsWith("/c/")) target = parsed.pathname + parsed.search;
              } catch { /* not a URL: search by code */ }
              router.push(target);
              return;
            }
          }
        } catch {}
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch { setBusy(false); setMsg("No pude abrir la cámara. Escribe el código abajo, por ejemplo MAQ-001."); }
  }

  useEffect(() => () => stop(), []);
  return (
    <div>
      <video ref={videoRef} playsInline muted style={{ width: "100%", maxWidth: 480, borderRadius: 12, background: "#111", display: "block" }} />
      <p role="status" style={{ marginTop: 10, fontSize: 16 }}>{msg}</p>
      <div className="inline" style={{ marginTop: 10, flexWrap: "wrap" }}>
        <button className="btn" type="button" onClick={start} disabled={busy} style={{ minHeight: 56, fontSize: 17 }}>📷 Abrir cámara</button>
        <button className="btn btn-secondary" type="button" onClick={() => { stop(); setBusy(false); setMsg("Cámara cerrada."); }}>Cerrar cámara</button>
      </div>
      <form method="get" action="/buscar" style={{ marginTop: 18 }}>
        <div className="field"><label htmlFor="scan-code">O escribe el código a mano</label>
          <input id="scan-code" name="q" type="text" placeholder="Por ejemplo: MAQ-001" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" /></div>
        <button className="btn btn-secondary" type="submit" style={{ marginTop: 8, minHeight: 48 }}>Buscar este código</button>
      </form>
    </div>
  );
}
