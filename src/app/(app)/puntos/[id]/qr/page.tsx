import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, canAccessCenter } from "@/lib/auth";
import QrCode from "@/components/QrCode";
import PrintButton from "@/components/PrintButton";
import Flash from "@/components/Flash";
import { consumePointAction, undoConsumePointAction } from "@/app/actions/locations";
import { siteOrigin } from "@/lib/site";

export const dynamic = "force-dynamic";

type Row = {
  id: number;
  center_id: number;
  code: string;
  name: string;
  support_name: string;
  consumable_name: string;
  active: number;
  material_id: number | null;
  material_code: string | null;
  material_name: string | null;
  material_unit: string | null;
  stock_fabrica: number | null;
  stock_empresa: number | null;
  zone_name: string;
  subzone_name: string;
  center_name: string;
};

export default async function PointQrPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  const point = db
    .prepare(
      `SELECT p.id, p.center_id, p.code, p.name, p.active, p.material_id,
              s.name AS support_name, ct.name AS consumable_name,
              c.name AS center_name, z.name AS zone_name, sz.name AS subzone_name,
              m.code AS material_code, m.name AS material_name, m.unit AS material_unit,
              m.stock_fabrica, m.stock_empresa
         FROM consumption_points p
         JOIN centers c ON c.id = p.center_id
         JOIN subzones sz ON sz.id = p.subzone_id
         JOIN zones z ON z.id = sz.zone_id
         JOIN supports s ON s.id = p.support_id
         JOIN consumable_types ct ON ct.id = p.consumable_type_id
         LEFT JOIN materials m ON m.id = p.material_id
        WHERE p.id = ?`
    )
    .get(Number(id)) as Row | undefined;
  if (!point) notFound();
  if (!canAccessCenter(user, point.center_id)) redirect("/puntos?error=" + encodeURIComponent("Este punto no pertenece a tu centro."));

  const total = (point.stock_fabrica ?? 0) + (point.stock_empresa ?? 0);
  const canConsume = point.active === 1 && point.material_id !== null && total > 0;
  const lastLog = db
    .prepare(
      `SELECT cl.id, cl.quantity, cl.created_at, u.name AS user_name,
              CASE WHEN cl.created_at >= datetime('now', '-1 day') THEN 1 ELSE 0 END AS recent
         FROM consumption_log cl
         LEFT JOIN users u ON u.id = cl.user_id
        WHERE cl.point_id = ?
        ORDER BY cl.id DESC LIMIT 1`
    )
    .get(point.id) as { id: number; quantity: number; created_at: string; user_name: string | null; recent: number } | undefined;
  function agoText(value: string): string {
    const time = new Date(value.slice(0, 19).replace(" ", "T") + "Z").getTime();
    if (Number.isNaN(time)) return "";
    const mins = Math.max(0, Math.floor((Date.now() - time) / 60000));
    if (mins < 1) return "hace un momento";
    if (mins < 60) return `hace ${mins} min`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `hace ${hours} h`;
    const days = Math.floor(hours / 24);
    return days === 1 ? "hace 1 día" : `hace ${days} días`;
  }
  const label = point.name || point.support_name;
  const origin = await siteOrigin();
  const qrValue = `${origin}/c/${encodeURIComponent(point.code)}`;

  return (
    <>
      <div className="page-head no-print">
        <div>
          <h1>{point.code} · {label}</h1>
          <p>{point.center_name} · {point.zone_name} · {point.subzone_name}</p>
        </div>
        <div className="inline">
          <PrintButton />
          <Link className="btn btn-secondary" href="/puntos">Volver a estaciones</Link>
        </div>
      </div>
      <Flash ok={query.ok} error={query.error} />

      <div className="qr-detail">
        <div className="card qr-card">
          <QrCode value={qrValue} label={`Estación ${point.code}`} hint={point.code} />
          <p className="muted" style={{ marginTop: 8 }}>Pega este QR en la estación. Con la cámara del móvil se abre una página para consumir 1 unidad al momento, también sin conexión.</p>
        </div>

        <div className="card">
          <h2>{label}</h2>
          <div className="form-grid" style={{ marginTop: 12 }}>
            <div className="field"><span className="field-label">Tipo de consumible</span><span>{point.consumable_name}</span></div>
            <div className="field"><span className="field-label">Soporte</span><span>{point.support_name}</span></div>
            <div className="field"><span className="field-label">Artículo</span><span>{point.material_name ? `${point.material_name} · ${point.material_code}` : "Sin artículo asignado"}</span></div>
            <div className="field"><span className="field-label">Stock</span><span><strong>{point.material_id ? `${total} ${point.material_unit ?? ""}` : "—"}</strong></span></div>
            <div className="field"><span className="field-label">Estado</span><span className={point.active ? "badge on" : "badge off"}>{point.active ? "Activa" : "Inactiva"}</span></div>
          </div>

          {point.active === 1 && point.material_id === null ? (
            <p className="muted" style={{ marginTop: 12 }}>
              Este punto no tiene artículo asignado. <Link href={`/puntos/${point.id}/editar`}>Edítalo</Link> para poder descontar stock.
            </p>
          ) : null}

          <form action={consumePointAction} style={{ marginTop: 16 }}>
            <input type="hidden" name="id" value={point.id} />
            <input type="hidden" name="back" value={`/puntos/${point.id}/qr`} />
            <button className="btn" type="submit" disabled={!canConsume} style={{ minHeight: 52, fontSize: 16 }}>
              ▶ Consumir 1 {point.material_unit ?? "ud"}
            </button>
            {!canConsume ? <span className="muted" style={{ marginLeft: 10 }}>No hay stock o el punto está inactivo.</span> : null}
          </form>
          <p className="muted" style={{ marginTop: 10 }}>Cada pulsación resta 1 unidad del stock del artículo.</p>

          <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--border)" }}>
            <h3>Último consumo</h3>
            {lastLog ? (
              <>
                <p className="muted" style={{ marginTop: 6 }}>
                  −{lastLog.quantity} ud · {agoText(lastLog.created_at)}
                  {lastLog.user_name ? ` · ${lastLog.user_name}` : ""}
                </p>
                {lastLog.recent ? (
                  <form action={undoConsumePointAction} style={{ marginTop: 8 }}>
                    <input type="hidden" name="id" value={point.id} />
                    <input type="hidden" name="back" value={`/puntos/${point.id}/qr`} />
                    <button className="btn btn-secondary" type="submit" title="Devuelve 1 unidad al stock y borra el último consumo (menos de 24 h)">
                      ↩ Deshacer último consumo
                    </button>
                  </form>
                ) : (
                  <p className="muted" style={{ marginTop: 6 }}>Solo se puede deshacer si tiene menos de 24 horas.</p>
                )}
              </>
            ) : (
              <p className="muted" style={{ marginTop: 6 }}>Esta estación todavía no tiene consumos.</p>
            )}
            <p style={{ marginTop: 8 }}><Link href={`/consumos?punto=${point.id}`}>Ver historial de esta estación</Link></p>
          </div>
        </div>
      </div>
    </>
  );
}
