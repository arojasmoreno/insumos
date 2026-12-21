import Link from "next/link";

export const metadata = { title: "Sin conexión · Insumos" };

export default function OfflinePage() {
  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="brand">
          <span className="brand-mark">IN</span>
          <div>
            <strong>Insumos</strong>
            <small>Gestión de centros</small>
          </div>
        </div>
        <h1>Sin conexión</h1>
        <p className="muted">
          No hay cobertura ahora mismo. Puedes seguir usando las estaciones de consumo que ya hayas abierto antes:
          escanea su QR, pulsa «Consumir» y el consumo se guardará en el móvil. Se enviará solo cuando vuelva la conexión.
        </p>
        <p style={{ marginTop: 16 }}>
          <Link className="btn btn-secondary" href="/">Reintentar</Link>
        </p>
      </div>
    </div>
  );
}
