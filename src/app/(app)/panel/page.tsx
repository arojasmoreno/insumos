import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser, centerScope, centerPlaceholders } from "@/lib/auth";
import { TRAINING_SELECT, trainingStatus } from "@/lib/trainings";
import { getTodayLists } from "@/lib/today";
import { forecastMaterials } from "@/lib/forecast";
import Flash from "@/components/Flash";
import type { OperatorTraining } from "@/lib/types";

export const dynamic = "force-dynamic";

function money(value: number): string {
  return value.toFixed(2).replace(".", ",") + " €";
}

function dateShort(value: string | null | undefined): string {
  if (!value) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : value;
}

export default async function PanelPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  const isManager = user.role !== "user";
  const scope = centerScope(user);
  const ph = scope ? centerPlaceholders(scope) : "";
  const centerWhere = scope === null ? "1 = 1" : scope.length ? `center_id IN (${ph})` : "1 = 0";
  const centerArgs = scope ?? [];
  const inScope = (col: string) => (scope === null ? "1 = 1" : scope.length ? `${col} IN (${ph})` : "1 = 0");

  // ---- Stock ----
  const materials = db
    .prepare(
      `SELECT m.id, m.code, m.name, m.unit, m.kind, m.min_stock, m.price, m.stock_fabrica, m.stock_empresa,
              c.code AS center_code
         FROM materials m JOIN centers c ON c.id = m.center_id
        WHERE m.active = 1 AND ${inScope("m.center_id")}`
    )
    .all(...centerArgs) as {
    id: number; code: string; name: string; unit: string; kind: string; min_stock: number; price: number | null;
    stock_fabrica: number; stock_empresa: number; center_code: string;
  }[];
  const totalUnits = materials.reduce((sum, m) => sum + m.stock_fabrica + m.stock_empresa, 0);
  const stockValue = materials.reduce((sum, m) => sum + (m.price ?? 0) * (m.stock_fabrica + m.stock_empresa), 0);
  const lowStock = materials
    .filter((m) => m.min_stock > 0 && m.stock_fabrica + m.stock_empresa <= m.min_stock)
    .sort((a, b) => a.stock_fabrica + a.stock_empresa - (b.stock_fabrica + b.stock_empresa));
  const outOfStock = materials.filter((m) => m.stock_fabrica + m.stock_empresa <= 0);

  // ---- Consumption ----
  const consume = (since: string) =>
    db
      .prepare(
        `SELECT COALESCE(SUM(quantity), 0) AS units, COUNT(*) AS rows_count
           FROM consumption_log WHERE ${centerWhere} AND created_at >= ${since}`
      )
      .get(...centerArgs) as { units: number; rows_count: number };
  const consumeToday = consume("date('now')");
  const consumeWeek = consume("datetime('now', '-7 days')");
  const consumeMonth = consume("datetime('now', 'start of month')");

  // ---- Reposición prevista (salidas de 90 días) ----
  const forecast = isManager ? forecastMaterials(scope, 8) : [];

  // ---- Coste del consumo del mes ----
  const costMonth = isManager
    ? (db
        .prepare(
          `SELECT COALESCE(SUM(cl.quantity * COALESCE(m.price, 0)), 0) AS cost, COUNT(m.price) AS priced
             FROM consumption_log cl LEFT JOIN materials m ON m.id = cl.material_id
            WHERE ${inScope("cl.center_id")} AND cl.created_at >= datetime('now', 'start of month')`
        )
        .get(...centerArgs) as { cost: number; priced: number })
    : { cost: 0, priced: 0 };
  const costByCenter = isManager
    ? (db
        .prepare(
          `SELECT c.id, c.code, c.name, COALESCE(SUM(cl.quantity * COALESCE(m.price, 0)), 0) AS cost
             FROM consumption_log cl
             JOIN centers c ON c.id = cl.center_id
             LEFT JOIN materials m ON m.id = cl.material_id
            WHERE ${inScope("cl.center_id")} AND cl.created_at >= datetime('now', 'start of month')
            GROUP BY c.id ORDER BY cost DESC`
        )
        .all(...centerArgs) as { id: number; code: string; name: string; cost: number }[])
    : [];
  const costByStation = isManager
    ? (db
        .prepare(
          `SELECT p.id, p.code, p.name, c.code AS center_code,
                  COALESCE(SUM(cl.quantity * COALESCE(m.price, 0)), 0) AS cost, COUNT(*) AS times
             FROM consumption_log cl
             JOIN consumption_points p ON p.id = cl.point_id
             JOIN centers c ON c.id = cl.center_id
             LEFT JOIN materials m ON m.id = cl.material_id
            WHERE ${inScope("cl.center_id")} AND cl.created_at >= datetime('now', 'start of month')
            GROUP BY p.id ORDER BY cost DESC, times DESC LIMIT 6`
        )
        .all(...centerArgs) as { id: number; code: string; name: string; center_code: string; cost: number; times: number }[])
    : [];

  const out90 = db
    .prepare(
      `SELECT COALESCE(SUM(ABS(quantity)), 0) AS units
         FROM stock_movements WHERE ${centerWhere} AND type = 'salida' AND created_at >= datetime('now', '-90 days')`
    )
    .get(...centerArgs) as { units: number };
  const rotation = totalUnits > 0 ? out90.units / totalUnits : 0;

  // ---- Stations ----
  const stationCounts = db
    .prepare(
      `SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END), 0) AS active
         FROM consumption_points WHERE ${centerWhere}`
    )
    .get(...centerArgs) as { total: number; active: number };
  const idleStations = db
    .prepare(
      `SELECT p.id, p.code, p.name, c.code AS center_code, z.name AS zone_name, sz.name AS subzone_name, s.name AS support_name,
              cl.created_at AS last_log
         FROM consumption_points p
         JOIN centers c ON c.id = p.center_id
         JOIN subzones sz ON sz.id = p.subzone_id
         JOIN zones z ON z.id = sz.zone_id
         JOIN supports s ON s.id = p.support_id
         LEFT JOIN consumption_log cl ON cl.id = (SELECT MAX(cl2.id) FROM consumption_log cl2 WHERE cl2.point_id = p.id)
        WHERE p.active = 1 AND ${inScope("p.center_id")}
          AND (cl.created_at IS NULL OR cl.created_at < datetime('now', '-30 days'))
        ORDER BY cl.created_at IS NOT NULL, c.code, z.name, sz.name, p.name`
    )
    .all(...centerArgs) as {
    id: number; code: string; name: string; center_code: string; zone_name: string; subzone_name: string;
    support_name: string; last_log: string | null;
  }[];

  // ---- Machines ----
  const machines = db
    .prepare(
      `SELECT m.id, m.code, m.brand, m.model, m.next_maintenance_date, c.code AS center_code,
              st.name AS status_name, st.blocks_use
         FROM machines m
         JOIN centers c ON c.id = m.center_id
         JOIN machine_states st ON st.id = m.status_id
        WHERE m.active = 1 AND ${inScope("m.center_id")}
        ORDER BY m.code`
    )
    .all(...centerArgs) as {
    id: number; code: string; brand: string; model: string; next_maintenance_date: string; center_code: string;
    status_name: string; blocks_use: number;
  }[];
  const blockedMachines = machines.filter((m) => m.blocks_use === 1);
  const dueMachines = machines.filter((m) => m.next_maintenance_date && m.next_maintenance_date <= new Date().toISOString().slice(0, 10));

  // ---- Trainings ----
  let expiredTrainings: OperatorTraining[] = [];
  let soonTrainings: OperatorTraining[] = [];
  let assignedTrainings = 0;
  if (isManager) {
    const all = db.prepare(TRAINING_SELECT + " WHERE o.active = 1").all() as (OperatorTraining & { days_until_expiry: number | null })[];
    const visible = all.filter((row) => scope === null || (row.center_id !== undefined && scope.includes(row.center_id)));
    assignedTrainings = visible.length;
    expiredTrainings = visible.filter((row) => trainingStatus(row) === "caducada");
    soonTrainings = visible
      .filter((row) => trainingStatus(row) === "pronto")
      .sort((a, b) => (a.days_until_expiry ?? 0) - (b.days_until_expiry ?? 0));
  }

  // ---- Orders ----
  const pendingOrders = db
    .prepare(`SELECT COUNT(*) AS total FROM purchase_orders WHERE status = 'pendiente' AND ${centerWhere}`)
    .get(...centerArgs) as { total: number };
  const lateOrders = db
    .prepare(
      `SELECT COUNT(*) AS total FROM purchase_orders
        WHERE status = 'pendiente' AND created_at < datetime('now', '-7 days') AND ${centerWhere}`
    )
    .get(...centerArgs) as { total: number };

  // ---- Hygiene today ----
  const todayLists = getTodayLists(user);
  const hygieneToday = todayLists.hygieneToday;
  const hygieneDone = hygieneToday.filter((t) => (t.done_today ?? 0) > 0).length;

  const pendingMachineIds = new Set([...blockedMachines, ...dueMachines].map((m) => m.id));
  const pendingMachineCount = pendingMachineIds.size;
  const trainingAlerts = expiredTrainings.length + soonTrainings.length;
  const alertCount = lowStock.length + pendingMachineCount + trainingAlerts + lateOrders.total + idleStations.length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Panel de control</h1>
          <p>Resumen del estado de tus centros: stock, consumo de las estaciones, máquinas, formaciones, pedidos y limpieza de hoy. Toca cada bloque para ir al detalle.</p>
        </div>
        {isManager ? (
          <div className="inline">
            <Link className="btn btn-secondary" href="/informes">Informes del mes</Link>
            <Link className="btn btn-secondary" href="/exportar">Exportar a Excel</Link>
          </div>
        ) : null}
      </div>

      <Flash ok={params.ok} error={params.error} />

      <div className="panel-kpis">
        <Link className="kpi" href="/stock">
          <span className="kpi-label">📦 Valor del stock</span>
          <b>{stockValue > 0 ? money(stockValue) : "—"}</b>
          <small>{totalUnits} unidades en {materials.length} materiales</small>
        </Link>
        <Link className="kpi" href="/stock">
          <span className="kpi-label">📉 Bajo mínimo</span>
          <b className={lowStock.length ? "kpi-bad" : undefined}>{lowStock.length}</b>
          <small>{outOfStock.length} sin stock</small>
        </Link>
        <Link className="kpi" href="/puntos">
          <span className="kpi-label">🚻 Estaciones activas</span>
          <b>{stationCounts.active}<span className="kpi-of"> / {stationCounts.total}</span></b>
          <small>{idleStations.length} sin consumo en 30 días</small>
        </Link>
        <div className="kpi">
          <span className="kpi-label">🔄 Consumo de estaciones</span>
          <b>{consumeToday.units} <span className="kpi-of">hoy</span></b>
          <small>{consumeWeek.units} en 7 días · {consumeMonth.units} este mes</small>
        </div>
        <Link className="kpi" href="/control-maquinaria?tab=maquinaria">
          <span className="kpi-label">🧭 Máquinas</span>
          <b className={pendingMachineCount ? "kpi-bad" : undefined}>{pendingMachineCount}</b>
          <small>{blockedMachines.length} no operativas · {dueMachines.length} con revisión vencida</small>
        </Link>
        {isManager ? (
          <Link className="kpi" href="/avisos-formaciones">
            <span className="kpi-label">🎓 Formaciones</span>
            <b className={trainingAlerts ? "kpi-bad" : undefined}>{trainingAlerts}</b>
            <small>{expiredTrainings.length} vencidas · {soonTrainings.length} caducan en 30 días</small>
          </Link>
        ) : null}
        <Link className="kpi" href="/pedidos">
          <span className="kpi-label">🚚 Pedidos pendientes</span>
          <b className={lateOrders.total ? "kpi-bad" : undefined}>{pendingOrders.total}</b>
          <small>{lateOrders.total} con más de 7 días</small>
        </Link>
        <Link className="kpi" href="/plan-higiene">
          <span className="kpi-label">🧹 Limpieza de hoy</span>
          <b>{hygieneDone}<span className="kpi-of"> / {hygieneToday.length}</span></b>
          <small>{hygieneToday.length - hygieneDone} tareas pendientes</small>
        </Link>
      </div>

      <div className="panel-cols">
        {isManager ? (
          <section className="card">
            <h2>🔮 Reposición prevista</h2>
            <p className="muted" style={{ marginTop: 4 }}>Materiales que se van a acabar pronto. Se calcula con las salidas de los últimos 90 días y el stock actual.</p>
            {forecast.length === 0 ? (
              <p className="muted" style={{ marginTop: 8 }}>Ningún material tiene riesgo de agotarse en los próximos 15 días. 👌</p>
            ) : (
              <ul className="today-list" style={{ marginTop: 8 }}>
                {forecast.map((f) => (
                  <li key={f.id}>
                    <strong>{f.code} · {f.name}</strong>{" "}
                    <span className="muted">
                      — {f.center_code} · quedan {f.stock} {f.unit}
                      {f.days_left !== null ? ` · se acaba en ${f.days_left} días` : " · sin consumo reciente"}
                    </span>{" "}
                    <Link className="btn btn-sm" href={`/pedidos/nuevo?centro=${f.center_id}&material=${f.id}&cantidad=${f.suggested}`}>
                      Pedir {f.suggested}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}

        <section className="card">
          <h2>📉 Reponer stock</h2>
          {lowStock.length === 0 ? (
            <p className="muted" style={{ marginTop: 6 }}>Ningún material está bajo el mínimo. 👌</p>
          ) : (
            <>
              <ul className="today-list" style={{ marginTop: 8 }}>
                {lowStock.slice(0, 10).map((m) => (
                  <li key={m.id}>
                    <Link href="/stock">{m.code} · {m.name}</Link>{" "}
                    <span className="muted">— quedan {m.stock_fabrica + m.stock_empresa} {m.unit} (mínimo {m.min_stock}) en {m.center_code}</span>
                  </li>
                ))}
              </ul>
              {lowStock.length > 10 ? <p className="muted" style={{ marginTop: 6 }}>Y {lowStock.length - 10} más…</p> : null}
              <p style={{ marginTop: 8 }}><Link className="btn btn-sm" href="/pedidos/nuevo">Crear pedido →</Link></p>
            </>
          )}
        </section>

        <section className="card">
          <h2>🚻 Estaciones sin consumo (30 días)</h2>
          {idleStations.length === 0 ? (
            <p className="muted" style={{ marginTop: 6 }}>Todas las estaciones se han usado en los últimos 30 días.</p>
          ) : (
            <>
              <ul className="today-list" style={{ marginTop: 8 }}>
                {idleStations.slice(0, 10).map((s) => (
                  <li key={s.id}>
                    <Link href={`/puntos/${s.id}/qr`}>{s.code} · {s.name || s.support_name}</Link>{" "}
                    <span className="muted">— {s.zone_name} · {s.subzone_name}{s.last_log ? ` · último ${dateShort(s.last_log)}` : " · nunca"}</span>
                  </li>
                ))}
              </ul>
              <p style={{ marginTop: 8 }}><Link className="btn btn-sm btn-secondary" href="/puntos?sinconsumo=1">Ver las {idleStations.length} →</Link></p>
            </>
          )}
        </section>

        <section className="card">
          <h2>🧭 Máquinas pendientes</h2>
          {blockedMachines.length === 0 && dueMachines.length === 0 ? (
            <p className="muted" style={{ marginTop: 6 }}>Todas las máquinas están operativas y al día.</p>
          ) : (
            <ul className="today-list" style={{ marginTop: 8 }}>
              {blockedMachines.map((m) => (
                <li key={`b-${m.id}`}>
                  <Link href={`/maquinas/${m.id}`}>{m.code} · {m.brand} {m.model}</Link>{" "}
                  <span className="muted">— {m.status_name}</span>
                </li>
              ))}
              {dueMachines.filter((m) => m.blocks_use !== 1).map((m) => (
                <li key={`d-${m.id}`}>
                  <Link href={`/maquinas/${m.id}`}>{m.code} · {m.brand} {m.model}</Link>{" "}
                  <span className="muted">— mantenimiento vencido el {dateShort(m.next_maintenance_date)}</span>
                </li>
              ))}
            </ul>
          )}
          <p style={{ marginTop: 8 }}><Link className="muted" href="/control-maquinaria?tab=maquinaria">Ver todas las máquinas →</Link></p>
        </section>

        {isManager ? (
          <section className="card">
            <h2>🎓 Formaciones que caducan</h2>
            {trainingAlerts === 0 ? (
              <p className="muted" style={{ marginTop: 6 }}>Ninguna formación caduca en los próximos 30 días.</p>
            ) : (
              <ul className="today-list" style={{ marginTop: 8 }}>
                {[...expiredTrainings, ...soonTrainings].slice(0, 10).map((t) => (
                  <li key={t.id}>
                    <Link href={`/operarios/${t.operator_id}`}>{t.operator_name}</Link>{" "}
                    <span className="muted">— {t.training_name}: {trainingStatus(t) === "caducada" ? `vencida hace ${Math.abs(t.days_until_expiry ?? 0)} días` : `caduca en ${t.days_until_expiry} días`}</span>
                  </li>
                ))}
              </ul>
            )}
            <p style={{ marginTop: 8 }}>
              <Link className="muted" href="/formaciones">{assignedTrainings} formaciones registradas →</Link>
              {" · "}<Link className="muted" href="/avisos-formaciones">Avisos →</Link>
            </p>
          </section>
        ) : null}

        <section className="card">
          <h2>📊 Actividad del almacén</h2>
          <ul className="panel-facts">
            <li><span>Salidas de stock en 90 días</span><strong>{out90.units} uds</strong></li>
            <li><span>Rotación sobre el stock actual</span><strong>{rotation.toFixed(2).replace(".", ",")} ×</strong></li>
            <li><span>Consumos registrados este mes</span><strong>{consumeMonth.rows_count}</strong></li>
            <li><span>Pedidos pendientes de recibir</span><strong>{pendingOrders.total}</strong></li>
          </ul>
          {isManager ? <p style={{ marginTop: 10 }}><Link href="/consumos">Ver historial de consumos →</Link></p> : null}
        </section>

        {isManager ? (
          <section className="card">
            <h2>💶 Coste del consumo (mes)</h2>
            {costMonth.priced === 0 ? (
              <p className="muted" style={{ marginTop: 6 }}>Añade el precio de tus artículos en <Link href="/materiales">Materiales</Link> para ver el coste del consumo por centro y por estación.</p>
            ) : (
              <>
                <p className="cost-total">{money(costMonth.cost)}</p>
                <p className="muted">Este mes, según el precio de cada artículo.</p>
                {costByCenter.length > 0 ? (
                  <ul className="panel-facts" style={{ marginTop: 10 }}>
                    {costByCenter.map((c) => (
                      <li key={c.id}><span>{c.code} · {c.name}</span><strong>{money(c.cost)}</strong></li>
                    ))}
                  </ul>
                ) : null}
                {costByStation.length > 0 ? (
                  <>
                    <h3 style={{ marginTop: 12, fontSize: 15 }}>Estaciones con más gasto</h3>
                    <ul className="today-list" style={{ marginTop: 6 }}>
                      {costByStation.map((s) => (
                        <li key={s.id}>
                          <Link href={`/puntos/${s.id}/qr`}>{s.code} · {s.name || "Estación"}</Link>{" "}
                          <span className="muted">— {s.center_code} · {s.times} {s.times === 1 ? "consumo" : "consumos"} · {money(s.cost)}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
                <p style={{ marginTop: 8 }}><Link href="/consumos">Ver consumos y costes →</Link></p>
              </>
            )}
          </section>
        ) : null}
      </div>

      <p className="muted" style={{ marginTop: 14 }}>
        {alertCount === 0 ? "Todo al día. 🎉" : `Hay ${alertCount} avisos que revisar en este panel.`}
      </p>
    </>
  );
}
