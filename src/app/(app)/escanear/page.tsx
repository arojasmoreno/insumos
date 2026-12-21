import Link from "next/link";
import { requireUser } from "@/lib/auth";
import Scanner from "@/components/Scanner";

export default async function EscanearPage() {
  await requireUser();
  return (
    <>
      <div className="page-head"><div><h1>Escanear código</h1><p>Apunta con la cámara al código QR de una máquina, un material o una estación de consumo. Abro su ficha solo. En una estación puedes consumir 1 unidad al momento.</p></div>
      <Link className="btn btn-secondary btn-sm" href="/buscar">Buscar con texto</Link></div>
      <div className="card"><Scanner /></div>
      <div className="card" style={{ marginTop: 14 }}>
        <h2>¿Dónde está el código?</h2>
        <p className="muted" style={{ marginTop: 6 }}>Cada ficha de máquina, material y estación de consumo muestra un código QR grande para imprimir y pegar. También vale escribir el código a mano: por ejemplo <strong>MAQ-001</strong>, <strong>MAT-003</strong> o <strong>PC-001</strong>.</p>
      </div>
    </>
  );
}
