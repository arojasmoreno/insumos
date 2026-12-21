import Link from "next/link";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import { requireUser, centerScope } from "@/lib/auth";
import { visibleCenters } from "@/lib/locations";
import PrintButton from "@/components/PrintButton";
import { hygieneZoneCode } from "@/lib/hygieneZone";

export const dynamic = "force-dynamic";

export default async function HygieneZoneQrPage({
  searchParams
}: {
  searchParams: Promise<{ centro?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  const centers = visibleCenters(user);
  const scope = centerScope(user);
  const requested = params.centro ? Number(params.centro) : null;
  const centerId = requested && (scope === null || scope.includes(requested)) ? requested : centers[0]?.id ?? null;
  const center = centers.find((c) => c.id === centerId);
  const zones = centerId
    ? (db
        .prepare(
          `SELECT DISTINCT TRIM(zone) AS zone FROM hygiene_tasks
            WHERE center_id = ? AND active = 1 AND TRIM(zone) <> ''
            ORDER BY TRIM(zone)`
        )
        .all(centerId) as { zone: string }[])
    : [];
  const cards = await Promise.all(
    zones.map(async (row) => {
      const code = hygieneZoneCode(centerId!, row.zone);
      const dataUrl = await QRCode.toDataURL(code, { width: 280, margin: 1, color: { dark: "#0b3a33", light: "#ffffff" } });
      return { zone: row.zone, code, dataUrl };
    })
  );

  return (
    <>
      <div className="page-head no-print">
        <div>
          <h1>QR de zonas de limpieza</h1>
          <p>Imprime estos QR y colócalos en cada zona. El equipo los escanea al marcar faenas auditables.</p>
        </div>
        <div className="inline">
          <Link className="btn btn-secondary" href={`/plan-higiene?centro=${centerId ?? ""}&vista=calendario`}>← Volver a Limpieza</Link>
          <PrintButton />
        </div>
      </div>

      {!centerId ? (
        <p className="empty">No tienes centros asignados.</p>
      ) : (
        <>
          <div className="card no-print" style={{ marginBottom: 16 }}>
            <form method="get" className="inline">
              <label htmlFor="qr-centro">Centro</label>
              <select id="qr-centro" name="centro" defaultValue={String(centerId)} style={{ maxWidth: 300 }}>
                {centers.map((c) => (
                  <option key={c.id} value={c.id}>{c.code} · {c.name}</option>
                ))}
              </select>
              <button className="btn" type="submit">Ver zonas</button>
              <span className="muted">{center?.name} · {cards.length} zonas con faenas activas</span>
            </form>
          </div>

          {cards.length === 0 ? (
            <p className="empty">No hay zonas con faenas activas en este centro. Importa el plan de higiene primero.</p>
          ) : (
            <div className="lint-qr-grid">
              {cards.map((card) => (
                <article className="card lint-qr-card" key={card.zone}>
                  <img src={card.dataUrl} alt={`QR de la zona ${card.zone}`} width={220} height={220} />
                  <h2>{card.zone}</h2>
                  <p className="muted">{center?.name}</p>
                  <code>{card.code}</code>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
