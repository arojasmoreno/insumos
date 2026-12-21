import QRCode from "qrcode";

export default async function QrCode({ value, label, hint }: { value: string; label: string; hint?: string }) {
  let src = "";
  try { src = await QRCode.toDataURL(value, { width: 220, margin: 1 }); } catch { src = ""; }
  if (!src) return <p className="muted">Código: <strong>{value}</strong></p>;
  return (
    <figure style={{ margin: 0 }}>
      <img src={src} alt={`Código QR de ${label}`} width={180} height={180} style={{ borderRadius: 8 }} />
      <figcaption className="muted" style={{ marginTop: 4 }}>{label}: <strong>{hint ?? value}</strong></figcaption>
    </figure>
  );
}
