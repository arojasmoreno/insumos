import { Fragment } from "react";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser, centerScope, centerPlaceholders } from "@/lib/auth";
import { visibleCenters } from "@/lib/locations";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import AutoSubmitSelect from "@/components/AutoSubmitSelect";
import { consumePointAction, undoConsumePointAction, deletePointAction } from "@/app/actions/locations";
import type { ConsumptionPoint } from "@/lib/types";

export const dynamic = "force-dynamic";

type Params = {
  ok?: string;
  error?: string;
  q?: string;
  centro?: string;
  zona?: string;
  tipo?: string;
  bajo?: string;
  sinconsumo?: string;
};

type Row = ConsumptionPoint & {
  center_code: string;
  center_name: string;
  zone_id: number;
  zone_code: string;
  zone_name: string;
  subzone_code: string;
  subzone_name: string;
  support_name: string;
  consumable_name: string;
  consumable_code: string;
  material_name: string | null;
  material_code: string | null;
  material_unit: string | null;
  stock_fabrica: number | null;
  stock_empresa: number | null;
  min_stock: number | null;
  last_consumption: string | null;
  last_log_id: number | null;
  last_log_at: string | null;
  last_log_qty: number | null;
  last_log_user: string | null;
};

function isLow(row: Row): boolean {
  if (!row.material_id) return false;
  const total = (row.stock_fabrica ?? 0) + (row.stock_empresa ?? 0);
  return total <= 0 || ((row.min_stock ?? 0) > 0 && total <= (row.min_stock ?? 0));
}

/** "2026-12-16 08:10:00" (UTC from SQLite) → minutes since then. */
function minutesAgo(value: string | null): number | null {
  if (!value) return null;
  const time = new Date(value.slice(0, 19).replace(" ", "T") + "Z").getTime();
  if (Number.isNaN(time)) return null;
  return Math.floor((Date.now() - time) / 60000);
}

function agoText(value: string | null): string {
  const mins = minutesAgo(value);
  if (mins === null) return "";
  if (mins < 1) return "hace un momento";
  if (mins < 60) return `hace ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "hace 1 día" : `hace ${days} días`;
}

export default async function PointsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const user = await requireUser();
  const isManager = user.role !== "user";

  const scope = centerScope(user);
  const centers = visibleCenters(user);
  const requestedCenter = params.centro ? Number(params.centro) : null;
  const useCenter = requestedCenter && centers.some((c) => c.id === requestedCenter) ? requestedCenter : null;
  const query = (params.q ?? "").trim().toLowerCase();
  const filterZone = params.zona ? Number(params.zona) : null;
  const filterType = params.tipo ? Number(params.tipo) : null;
  const onlyLow = params.bajo === "1";
  const onlyNoConsumption = params.sinconsumo === "1";

  const where: string[] = [];
  const args: unknown[] = [];
  if (useCenter) {
    where.push("p.center_id = ?");
    args.push(useCenter);
  } else if (scope !== null) {
    if (scope.length === 0) where.push("1 = 0");
    else {
      where.push(`p.center_id IN (${centerPlaceholders(scope)})`);
      args.push(...scope);
    }
  }

  const rows = db
    .prepare(
      `SELECT p.*, c.code AS center_code, c.name AS center_name,
              z.id AS zone_id, z.code AS zone_code, z.name AS zone_name,
              sz.code AS subzone_code, sz.name AS subzone_name,
              s.name AS support_name, ct.name AS consumable_name, ct.code AS consumable_code,
              m.name AS material_name, m.code AS material_code, m.unit AS material_unit,
              m.stock_fabrica, m.stock_empresa, m.min_stock,
              cl.id AS last_log_id, cl.created_at AS last_log_at, cl.quantity AS last_log_qty,
              lu.name AS last_log_user
         FROM consumption_points p
         JOIN centers c ON c.id = p.center_id
         JOIN subzones sz ON sz.id = p.subzone_id
         JOIN zones z ON z.id = sz.zone_id
         JOIN supports s ON s.id = p.support_id
         JOIN consumable_types ct ON ct.id = p.consumable_type_id
         LEFT JOIN materials m ON m.id = p.material_id
         LEFT JOIN consumption_log cl ON cl.id = (SELECT MAX(cl2.id) FROM consumption_log cl2 WHERE cl2.point_id = p.id)
         LEFT JOIN users lu ON lu.id = cl.user_id
        ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
        ORDER BY c.code, z.name, sz.name, p.name, p.code`
    )
    .all(...args) as Row[];

  const points = rows.filter((row) => {
    if (filterZone && row.zone_id !== filterZone) return false;
    if (filterType && row.consumable_type_id !== filterType) return false;
    if (onlyLow && !isLow(row)) return false;
    if (onlyNoConsumption) {
      const mins = minutesAgo(row.last_consumption);
      if (mins !== null && mins < 30 * 24 * 60) return false;
    }
    if (!query) return true;
    return [row.code, row.name, row.support_name, row.consumable_name, row.material_name, row.material_code, row.zone_name, row.subzone_name]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(query);
  });

  const zones = db
    .prepare("SELECT id, code, name FROM zones ORDER BY name")
    .all() as { id: number; code: string; name: string }[];
  const allowedZones = scope === null ? zones : zones.filter((z) => rows.some((r) => r.zone_id === z.id));
  const consumableTypes = db.prepare("SELECT id, code, name FROM consumable_types ORDER BY name").all() as { id: number; code: string; name: string }[];

  // Group the stations by subzone, like a list of locations.
  const groups = new Map<number, { title: string; items: Row[] }>();
  for (const row of points) {
    const group = groups.get(row.subzone_id) ?? {
      title: `${row.center_name} · ${row.zone_name} · ${row.subzone_name}`,
      items: []
    };
    group.items.push(row);
    groups.set(row.subzone_id, group);
  }

  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (useCenter) search.set("centro", String(useCenter));
  if (filterZone) search.set("zona", String(filterZone));
  if (filterType) search.set("tipo", String(filterType));
  if (onlyLow) search.set("bajo", "1");
  if (onlyNoConsumption) search.set("sinconsumo", "1");
  const qs = search.toString();
  const back = "/puntos" + (qs ? `?${qs}` : "");
  const exportHref = `/api/exportar?tipo=estaciones${useCenter ? `&centro=${useCenter}` : ""}`;
  const qrHref = `/puntos/qr${useCenter ? `?centro=${useCenter}` : ""}`;
  const hasFilters = Boolean(params.q || useCenter || filterZone || filterType || onlyLow || onlyNoConsumption);
  const noConsumptionCount = points.filter((row) => {
    const mins = minutesAgo(row.last_consumption);
    return mins === null || mins >= 30 * 24 * 60;
  }).length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Estaciones de consumo</h1>
          <p>Las estaciones descuentan el stock del artículo asignado al escanear su QR o al pulsar «Consumir». Se descuenta de 1 en 1 y puedes deshacer el último consumo.</p>
        </div>
        {isManager ? (
          <div className="inline">
            <Link className="btn btn-secondary" href="/soportes">Soportes</Link>
            <Link className="btn btn-secondary" href="/consumibles">Tipos de consumible</Link>
            <Link className="btn" href="/puntos/nuevo">+ Nueva estación</Link>
          </div>
        ) : null}
      </div>

      <Flash ok={params.ok} error={params.error} />

      <div className="st-toolbar">
        <form method="get" className="inline" style={{ flexWrap: "wrap" }}>
          <label htmlFor="st-q" className="sr-only">Buscar estación</label>
          <input id="st-q" type="search" name="q" defaultValue={params.q ?? ""} placeholder="Buscar estación…" style={{ maxWidth: 220 }} />
          <label htmlFor="st-centro" className="sr-only">Centro</label>
          <AutoSubmitSelect id="st-centro" name="centro" defaultValue={useCenter ? String(useCenter) : ""} style={{ maxWidth: 220 }}>
            <option value="">Todos los centros</option>
            {centers.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
          </AutoSubmitSelect>
          <label htmlFor="st-zona" className="sr-only">Zona</label>
          <AutoSubmitSelect id="st-zona" name="zona" defaultValue={filterZone ? String(filterZone) : ""} style={{ maxWidth: 200 }}>
            <option value="">Todas las zonas</option>
            {allowedZones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
          </AutoSubmitSelect>
          <label htmlFor="st-tipo" className="sr-only">Tipo</label>
          <AutoSubmitSelect id="st-tipo" name="tipo" defaultValue={filterType ? String(filterType) : ""} style={{ maxWidth: 210 }}>
            <option value="">Todos los tipos</option>
            {consumableTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </AutoSubmitSelect>
          <label className="check" style={{ margin: 0 }}>
            <input type="checkbox" name="bajo" value="1" defaultChecked={onlyLow} /> Stock bajo
          </label>
          <label className="check" style={{ margin: 0 }}>
            <input type="checkbox" name="sinconsumo" value="1" defaultChecked={onlyNoConsumption} /> Sin consumo 30 días
          </label>
          <button className="btn btn-secondary btn-sm" type="submit">Filtrar</button>
          {hasFilters ? <Link className="btn btn-ghost btn-sm" href="/puntos">Limpiar</Link> : null}
        </form>
        <div className="inline">
          <Link className="btn btn-secondary btn-sm" href={qrHref}>▦ QR ({points.length})</Link>
          {isManager ? <a className="btn btn-secondary btn-sm" href={exportHref}>⬇ CSV</a> : null}
        </div>
      </div>

      <div className="table-wrap">
        {points.length === 0 ? (
          <p className="empty">No hay estaciones de consumo con estos filtros.{isManager ? " Crea la primera con «+ Nueva estación»." : ""}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Estación</th>
                <th>Centro</th>
                <th>Tipo de consumible</th>
                <th>Artículo</th>
                <th>Stock</th>
                <th>Estado</th>
                <th>Último consumo</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {[...groups.values()].map((group, gi) => (
                <Fragment key={`${group.title}-${gi}`}>
                  <tr className="st-group">
                    <td colSpan={8}>📍 {group.title} · {group.items.length} {group.items.length === 1 ? "estación" : "estaciones"}</td>
                  </tr>
                  {group.items.map((row) => {
                    const total = (row.stock_fabrica ?? 0) + (row.stock_empresa ?? 0);
                    const low = isLow(row);
                    const canConsume = row.active === 1 && row.material_id !== null && total > 0;
                    const mins = minutesAgo(row.last_log_at);
                    const canUndo = row.last_log_id !== null && mins !== null && mins < 24 * 60;
                    return (
                      <tr key={row.id}>
                        <td>
                          <strong>{row.name || row.support_name}</strong>
                          <div className="muted">{row.code} · {row.support_name}</div>
                          <form action={consumePointAction} className="station-quick">
                            <input type="hidden" name="id" value={row.id} />
                            <input type="hidden" name="back" value={back} />
                            <button
                              className="btn btn-sm station-minus"
                              type="submit"
                              disabled={!canConsume}
                              title={
                                !row.material_id
                                  ? "Asigna un artículo al punto para poder consumir"
                                  : total <= 0
                                    ? "No hay stock de este artículo"
                                    : row.active !== 1
                                      ? "El punto está inactivo"
                                      : "Resta 1 unidad del stock"
                              }
                            >
                              ➖ −1 {row.material_unit ?? "ud"}
                            </button>
                          </form>
                        </td>
                        <td>{row.center_name}</td>
                        <td>{row.consumable_name}<div className="muted">{row.consumable_code}</div></td>
                        <td>
                          {row.material_name ? (
                            <>
                              <strong>{row.material_name}</strong>
                              <div className="muted">{row.material_code}</div>
                            </>
                          ) : (
                            <span className="muted">Sin artículo</span>
                          )}
                        </td>
                        <td>
                          {row.material_id ? (
                            <>
                              <strong>{total}</strong> <span className="muted">{row.material_unit ?? ""}</span>
                              {low ? <div><span className="badge warn">{total <= 0 ? "Sin stock" : "Stock bajo"}</span></div> : null}
                            </>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td><span className={row.active ? "badge on" : "badge off"}>{row.active ? "Activa" : "Inactiva"}</span></td>
                        <td>
                          {row.last_log_at ? (
                            <>
                              <strong>−{row.last_log_qty ?? 1} ud</strong>
                              <div className="muted" title={row.last_log_at + " UTC"}>{agoText(row.last_log_at)}{row.last_log_user ? ` · ${row.last_log_user}` : ""}</div>
                            </>
                          ) : (
                            <span className="muted">—</span>
                          )}
                          {isManager ? <div className="muted"><Link href={`/consumos?punto=${row.id}`}>Ver historial</Link></div> : null}
                        </td>
                        <td className="actions">
                          <div className="cm-actions">
                            <Link className="btn btn-secondary btn-sm" href={`/puntos/${row.id}/qr`}>▦ QR</Link>
                            {canUndo ? (
                              <form action={undoConsumePointAction}>
                                <input type="hidden" name="id" value={row.id} />
                                <input type="hidden" name="back" value={back} />
                                <button className="btn btn-secondary btn-sm" type="submit" title="Devuelve 1 unidad al stock y borra el último consumo (menos de 24 h)">
                                  ↩ Deshacer
                                </button>
                              </form>
                            ) : null}
                            {isManager ? (
                              <>
                                <Link className="btn btn-secondary btn-sm" href={`/puntos/${row.id}/editar`}>✏️ Editar</Link>
                                <form action={deletePointAction}>
                                  <input type="hidden" name="id" value={row.id} />
                                  <ConfirmButton message={`¿Borrar la estación ${row.name || row.code}?`} label="🗑 Borrar" className="btn btn-danger btn-sm" />
                                </form>
                              </>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <p className="muted" style={{ marginTop: 10 }}>
        {points.length} {points.length === 1 ? "estación" : "estaciones"} · {noConsumptionCount} sin consumo en 30 días · Pulsa «➖ −1» en la primera columna para descontar 1 unidad del stock del artículo (primero de fábrica y, si no hay, de empresa).{isManager ? <> <Link href="/consumos">Ver historial de consumos</Link></> : null}
      </p>
    </>
  );
}
