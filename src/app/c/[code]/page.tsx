import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser, canAccessCenter } from "@/lib/auth";
import Flash from "@/components/Flash";
import QrConsume from "@/components/QrConsume";
import { undoConsumePointAction } from "@/app/actions/locations";

export const dynamic = "force-dynamic";

type Row = {
  id: number;
  center_id: number;
  code: string;
  name: string;
  active: number;
  material_id: number | null;
  support_name: string;
  consumable_name: string;
  center_name: string;
  zone_name: string;
  subzone_name: string;
  material_code: string | null;
  material_name: string | null;
  material_unit: string | null;
  stock_fabrica: number | null;
  stock_empresa: number | null;
};

function minutesAgo(value: string | null): number | null {
  if (!value) return null;
  const time = new Date(value.slice(0, 19).replace(" ", "T") + "Z").getTime();
  if (Number.isNaN(time)) return null;
  return Math.floor((Date.now() - time) / 60000);
}

export default async function DirectConsumePage({
  params,
  searchParams
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { code: rawCode } = await params;
  const query = await searchParams;
  const code = decodeURIComponent(rawCode).trim();
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?next=" + encodeURIComponent(`/c/${encodeURIComponent(code)}`));
  }

  const matches = db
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
        WHERE UPPER(p.code) = UPPER(?)`
    )
    .all(code) as Row[];
  const point = matches.find((row) => canAccessCenter(user, row.center_id));

  if (!point) {
    return (
      <div className="qr-direct">
        <div className="card">
          <h1>Estación no encontrada</h1>
          <p className="muted" style={{ marginTop: 8 }}>No encuentro la estación «{code}» en tus centros.</p>
          <p style={{ marginTop: 16 }}>
            <Link className="btn btn-secondary" href="/puntos">Ver estaciones</Link>
          </p>
        </div>
      </div>
    );
  }

  const last = db
    .prepare(
      `SELECT cl.id, cl.created_at, cl.quantity, cl.destination, u.name AS user_name,
              CASE WHEN cl.created_at >= datetime('now', '-1 day') THEN 1 ELSE 0 END AS recent
         FROM consumption_log cl LEFT JOIN users u ON u.id = cl.user_id
        WHERE cl.point_id = ? ORDER BY cl.id DESC LIMIT 1`
    )
    .get(point.id) as { id: number; created_at: string; quantity: number; destination: string; user_name: string | null; recent: number } | undefined;

  const total = (point.stock_fabrica ?? 0) + (point.stock_empresa ?? 0);
  const canConsume = point.active === 1 && point.material_id !== null && total > 0;
  const label = point.name || point.support_name;
  const mins = minutesAgo(last?.created_at ?? null);
  const canUndo = Boolean(last && last.recent === 1 && mins !== null && mins < 24 * 60);
  const back = `/c/${encodeURIComponent(point.code)}`;

  return (
    <div className="qr-direct">
      <div className="qr-direct-brand">
        <span className="brand-mark">IN</span>
        <div>
          <strong>Insumos</strong>
          <small>{user.name}</small>
        </div>
      </div>

      <Flash ok={query.ok} error={query.error} />

      <div className="card">
        <p className="qr-direct-eyebrow">Estación escaneada</p>
        <h1>{point.code} · {label}</h1>
        <p className="muted" style={{ marginTop: 4 }}>{point.center_name} · {point.zone_name} · {point.subzone_name}</p>

        <div className="form-grid" style={{ marginTop: 14 }}>
          <div className="field"><span className="field-label">Tipo</span><span>{point.consumable_name}</span></div>
          <div className="field"><span className="field-label">Soporte</span><span>{point.support_name}</span></div>
          <div className="field">
            <span className="field-label">Artículo</span>
            <span>{point.material_name ? `${point.material_name} · ${point.material_code}` : "Sin artículo asignado"}</span>
          </div>
        </div>

        {point.active === 1 && point.material_id === null ? (
          <p className="muted" style={{ marginTop: 12 }}>Este punto no tiene artículo asignado. Pide a un responsable que lo edite.</p>
        ) : null}

        <div style={{ marginTop: 18 }}>
          <QrConsume code={point.code} unit={point.material_unit ?? "ud"} canConsume={canConsume} stock={total} />
        </div>

        {last ? (
          <div className="qr-direct-last">
            <span className="muted">
              Último consumo: −{last.quantity} ud · {last.created_at.slice(0, 16)}{last.user_name ? ` · ${last.user_name}` : ""}
            </span>
            {canUndo ? (
              <form action={undoConsumePointAction}>
                <input type="hidden" name="id" value={point.id} />
                <input type="hidden" name="back" value={back} />
                <button className="btn btn-secondary btn-sm" type="submit">↩ Deshacer último consumo</button>
              </form>
            ) : null}
          </div>
        ) : null}
      </div>

      <p className="qr-direct-links">
        <Link href="/puntos">Ver todas las estaciones</Link>
        {" · "}
        <Link href="/panel">Panel de control</Link>
      </p>
    </div>
  );
}
