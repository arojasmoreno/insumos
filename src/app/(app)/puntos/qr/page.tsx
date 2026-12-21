import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, centerScope, centerPlaceholders } from "@/lib/auth";
import QrCode from "@/components/QrCode";
import PrintButton from "@/components/PrintButton";
import { siteOrigin } from "@/lib/site";

export const dynamic = "force-dynamic";

type Row = {
  id: number;
  code: string;
  name: string;
  center_name: string;
  zone_name: string;
  subzone_name: string;
  support_name: string;
};

export default async function PointsQrPage({ searchParams }: { searchParams: Promise<{ centro?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/?error=" + encodeURIComponent("No tienes permiso para ver los puntos de consumo."));

  const scope = centerScope(user);
  const requested = params.centro ? Number(params.centro) : null;
  const where: string[] = ["p.active = 1"];
  const args: unknown[] = [];
  if (requested && (scope === null || scope.includes(requested))) {
    where.push("p.center_id = ?");
    args.push(requested);
  } else if (scope !== null) {
    if (scope.length === 0) where.push("1 = 0");
    else {
      where.push(`p.center_id IN (${centerPlaceholders(scope)})`);
      args.push(...scope);
    }
  }
  const points = db
    .prepare(
      `SELECT p.id, p.code, p.name, c.name AS center_name, z.name AS zone_name, sz.name AS subzone_name, s.name AS support_name
         FROM consumption_points p
         JOIN centers c ON c.id = p.center_id
         JOIN subzones sz ON sz.id = p.subzone_id
         JOIN zones z ON z.id = sz.zone_id
         JOIN supports s ON s.id = p.support_id
        WHERE ${where.join(" AND ")}
        ORDER BY c.code, z.name, sz.name, p.name`
    )
    .all(...args) as Row[];
  const origin = await siteOrigin();

  return (
    <>
      <div className="page-head no-print">
        <div>
          <h1>Códigos QR de las estaciones</h1>
          <p>Imprime esta hoja y pega cada QR en su estación. Al escanearlo con la cámara del móvil se abre una página para consumir 1 unidad, también sin conexión.</p>
        </div>
        <div className="inline">
          <PrintButton />
          <Link className="btn btn-secondary" href="/puntos">Volver a estaciones</Link>
        </div>
      </div>

      {points.length === 0 ? (
        <p className="empty">No hay estaciones activas.</p>
      ) : (
        <div className="qr-grid">
          {points.map((p) => (
            <div className="card qr-card" key={p.id}>
              <QrCode value={`${origin}/c/${encodeURIComponent(p.code)}`} label={`Estación ${p.code}`} hint={p.code} />
              <h2 style={{ fontSize: 16, marginTop: 8 }}>{p.name || p.support_name}</h2>
              <p className="muted" style={{ marginTop: 4 }}>{p.center_name} · {p.zone_name} · {p.subzone_name}</p>
              <p className="muted" style={{ marginTop: 4 }}>Código: <strong>{p.code}</strong></p>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
