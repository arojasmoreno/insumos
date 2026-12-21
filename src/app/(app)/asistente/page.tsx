import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser, centerScope, centerPlaceholders } from "@/lib/auth";
import { getTodayLists } from "@/lib/today";
import { forecastMaterials } from "@/lib/forecast";
import { TRAINING_SELECT, trainingStatus } from "@/lib/trainings";
import { currentMonthRef, loadHygieneMonth, overdueHygieneTasks } from "@/lib/hygieneStats";
import type { OperatorTraining } from "@/lib/types";

export const dynamic = "force-dynamic";

const PROMPTS = [
  { label: "¿Qué falta reponer?", q: "¿Qué falta reponer?" },
  { label: "¿Qué máquinas no funcionan?", q: "¿Qué máquinas no funcionan?" },
  { label: "¿Qué formaciones caducan?", q: "¿Qué formaciones caducan?" },
  { label: "¿Cuánto consumimos este mes?", q: "¿Cuánto consumimos este mes?" },
  { label: "¿Qué limpieza toca hoy?", q: "¿Qué limpieza toca hoy?" },
  { label: "¿Cómo va el cumplimiento de limpieza?", q: "¿Cómo va el cumplimiento de limpieza?" },
  { label: "¿Qué faenas de limpieza están vencidas?", q: "¿Qué faenas de limpieza están vencidas?" },
  { label: "¿Hay pedidos pendientes?", q: "¿Hay pedidos pendientes?" }
];

type Line = { text: string; detail?: string; href?: string; order?: string };
type Answer = { title: string; icon: string; lines: Line[]; note?: string };

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function money(value: number): string {
  return value.toFixed(2).replace(".", ",") + " €";
}

export default async function AssistantPage({
  searchParams
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const norm = normalize(q);
  const user = await requireUser();
  const isManager = user.role !== "user";
  const scope = centerScope(user);
  const ph = centerScope(user) ? centerPlaceholders(centerScope(user) ?? []) : "";
  const centerWhere = (col: string) => (scope === null ? "1 = 1" : scope.length ? `${col} IN (${ph})` : "1 = 0");
  const centerArgs = scope ?? [];

  const has = (...words: string[]) => words.some((word) => norm.includes(word));
  const wantsStock = has("stock", "repon", "falta", "minimo", "agot", "comprar");
  const wantsMachines = has("maquina", "averi", "mantenimiento", "revision", "prestamo", "rota");
  const wantsTrainings = has("formacion", "caduc", "curso", "carnet", "medic", "venc");
  const wantsHygiene = has("higiene", "limpieza", "faena", "ruta", "tarea");
  const wantsConsume = has("consum", "gast", "coste", "dinero", "euro", "importe");
  const wantsOrders = has("pedido", "proveedor", "encargo", "recibir");

  const answers: Answer[] = [];

  // ---- Resumen general ----
  const materials = db
    .prepare(
      `SELECT m.id, m.code, m.name, m.unit, m.min_stock, m.stock_fabrica, m.stock_empresa, c.code AS center_code
         FROM materials m JOIN centers c ON c.id = m.center_id
        WHERE m.active = 1 AND ${centerWhere("m.center_id")}
        ORDER BY c.code, m.code`
    )
    .all(...centerArgs) as {
    id: number; code: string; name: string; unit: string; min_stock: number; stock_fabrica: number; stock_empresa: number;
    center_code: string;
  }[];
  const lowStock = materials.filter(
    (m) => m.stock_fabrica + m.stock_empresa <= 0 || (m.min_stock > 0 && m.stock_fabrica + m.stock_empresa <= m.min_stock)
  );

  const consumeMonth = db
    .prepare(
      `SELECT COALESCE(SUM(quantity), 0) AS units, COUNT(*) AS times
         FROM consumption_log WHERE ${centerWhere("center_id")} AND created_at >= datetime('now', 'start of month')`
    )
    .get(...centerArgs) as { units: number; times: number };
  const consumeToday = db
    .prepare(`SELECT COALESCE(SUM(quantity), 0) AS units FROM consumption_log WHERE ${centerWhere("center_id")} AND created_at >= date('now')`)
    .get(...centerArgs) as { units: number };
  const costMonth = isManager
    ? (db
        .prepare(
          `SELECT COALESCE(SUM(cl.quantity * COALESCE(m.price, 0)), 0) AS cost, COUNT(m.price) AS priced
             FROM consumption_log cl LEFT JOIN materials m ON m.id = cl.material_id
            WHERE ${centerWhere("cl.center_id")} AND cl.created_at >= datetime('now', 'start of month')`
        )
        .get(...centerArgs) as { cost: number; priced: number })
    : { cost: 0, priced: 0 };

  const machines = db
    .prepare(
      `SELECT m.id, m.code, m.brand, m.model, m.next_maintenance_date, c.code AS center_code,
              st.name AS status_name, st.blocks_use
         FROM machines m JOIN centers c ON c.id = m.center_id JOIN machine_states st ON st.id = m.status_id
        WHERE m.active = 1 AND ${centerWhere("m.center_id")} ORDER BY m.code`
    )
    .all(...centerArgs) as {
    id: number; code: string; brand: string; model: string; next_maintenance_date: string; center_code: string;
    status_name: string; blocks_use: number;
  }[];
  const todayIso = new Date().toISOString().slice(0, 10);
  const blockedMachines = machines.filter((m) => m.blocks_use === 1);
  const dueMachines = machines.filter((m) => m.blocks_use !== 1 && m.next_maintenance_date && m.next_maintenance_date <= todayIso);

  const pendingOrders = db
    .prepare(
      `SELECT po.id, po.code, c.code AS center_code, p.name AS provider_name, po.created_at
         FROM purchase_orders po JOIN centers c ON c.id = po.center_id JOIN providers p ON p.id = po.provider_id
        WHERE po.status = 'pendiente' AND ${centerWhere("po.center_id")} ORDER BY po.created_at DESC LIMIT 10`
    )
    .all(...centerArgs) as { id: number; code: string; center_code: string; provider_name: string; created_at: string }[];

  const todayLists = getTodayLists(user);
  const hygienePending = todayLists.hygieneToday.filter((task) => (task.done_today ?? 0) === 0);
  const hygieneDone = todayLists.hygieneToday.length - hygienePending.length;
  const hygieneMonth = loadHygieneMonth(scope, currentMonthRef(new Date()));
  const hygieneOverdue = overdueHygieneTasks(scope, currentMonthRef(new Date()), new Date(), 15);

  if (wantsStock) {
    if (isManager) {
      const forecast = forecastMaterials(scope, 8);
      answers.push({
        title: "Reposición prevista",
        icon: "📦",
        note: "Calculado con las salidas de los últimos 90 días y el stock actual.",
        lines: forecast.length
          ? forecast.map((row) => ({
              text: `${row.center_code} · ${row.code} · ${row.name}`,
              detail:
                row.days_left === null
                  ? `quedan ${row.stock} ${row.unit} · sin consumo reciente · pedir ${row.suggested}`
                  : `${row.reason === "bajo" ? "bajo mínimo" : "se acaba pronto"} · quedan ${row.stock} ${row.unit} · se acaba en ${row.days_left} días · pedir ${row.suggested}`,
              href: "/panel",
              order: `/pedidos/nuevo?centro=${row.center_id}&material=${row.id}&cantidad=${row.suggested}`
            }))
          : [{ text: "No hay materiales bajo mínimo ni con riesgo de agotarse en 15 días. 👌" }]
      });
    } else {
      answers.push({
        title: "Materiales bajo mínimo",
        icon: "📦",
        lines: lowStock.length
          ? lowStock.slice(0, 10).map((m) => ({
              text: `${m.center_code} · ${m.code} · ${m.name}`,
              detail: `quedan ${m.stock_fabrica + m.stock_empresa} ${m.unit} (mínimo ${m.min_stock})`,
              href: "/stock"
            }))
          : [{ text: "No hay materiales bajo mínimo en tus centros. 👌" }]
      });
    }
  }

  if (wantsMachines) {
    const lines: Line[] = [];
    for (const m of blockedMachines) {
      lines.push({
        text: `${m.center_code} · ${m.code} · ${m.brand} ${m.model}`,
        detail: `estado: ${m.status_name}`,
        href: `/maquinas/${m.id}`
      });
    }
    for (const m of dueMachines) {
      lines.push({
        text: `${m.center_code} · ${m.code} · ${m.brand} ${m.model}`,
        detail: `mantenimiento vencido el ${m.next_maintenance_date}`,
        href: `/maquinas/${m.id}`
      });
    }
    answers.push({
      title: "Máquinas que necesitan atención",
      icon: "🧭",
      lines: lines.length ? lines : [{ text: "Todas las máquinas están operativas y al día. 👌" }]
    });
  }

  if (wantsTrainings) {
    if (!isManager) {
      answers.push({
        title: "Formaciones",
        icon: "🎓",
        lines: [{ text: "Las formaciones de los operarios solo las ven administradores y responsables de centro." }]
      });
    } else {
      const all = db.prepare(TRAINING_SELECT + " WHERE o.active = 1").all() as (OperatorTraining & { days_until_expiry: number | null })[];
      const visible = all.filter((row) => scope === null || (row.center_id !== undefined && scope.includes(row.center_id)));
      const alerts = visible
        .filter((row) => trainingStatus(row) === "caducada" || trainingStatus(row) === "pronto")
        .sort((a, b) => (a.days_until_expiry ?? 0) - (b.days_until_expiry ?? 0));
      answers.push({
        title: "Formaciones vencidas o que caducan en 30 días",
        icon: "🎓",
        lines: alerts.length
          ? alerts.slice(0, 10).map((t) => ({
              text: `${t.operator_name} · ${t.training_name}`,
              detail: trainingStatus(t) === "caducada" ? `vencida hace ${Math.abs(t.days_until_expiry ?? 0)} días` : `caduca en ${t.days_until_expiry} días`,
              href: `/operarios/${t.operator_id}`
            }))
          : [{ text: "Ninguna formación vence en los próximos 30 días. 👌" }]
      });
    }
  }

  if (wantsConsume) {
    const lines: Line[] = [
      {
        text: `Consumo de estaciones este mes: ${consumeMonth.units} unidades en ${consumeMonth.times} consumos.`,
        detail: `Hoy: ${consumeToday.units} unidades.`
      }
    ];
    if (isManager) {
      if (costMonth.priced > 0) {
        lines.push({
          text: `Coste del consumo este mes: ${money(costMonth.cost)}.`,
          detail: "Calculado con el precio de cada artículo.",
          href: "/consumos"
        });
      } else {
        lines.push({ text: "Aún no hay precios en los artículos consumidos, así que no puedo calcular el coste.", href: "/materiales" });
      }
    }
    answers.push({ title: "Consumo y coste", icon: "💶", lines });
  }

  if (wantsHygiene) {
    answers.push({
      title: "Limpieza de hoy",
      icon: "🧹",
      note: `${hygieneDone} hechas y ${hygienePending.length} pendientes en tus centros.`,
      lines: hygienePending.length
        ? hygienePending.slice(0, 10).map((task) => ({
            text: task.title,
            detail: `${task.center_code} · ${task.zone || "sin zona"}${task.subzone ? ` · ${task.subzone}` : ""}`,
            href: "/rutas-limpieza"
          }))
        : [{ text: "No queda limpieza pendiente para hoy. 🎉", href: "/rutas-limpieza" }]
    });

    const month = currentMonthRef(new Date());
    const monthParam = `${month.year}-${String(month.month0 + 1).padStart(2, "0")}`;
    answers.push({
      title: "Cumplimiento de limpieza del mes",
      icon: "📈",
      note: `${hygieneMonth.totals.hechos} hechos de ${hygieneMonth.totals.vencidos} días vencidos · ${hygieneMonth.totals.pendientes} pendientes.`,
      lines: hygieneMonth.byCenter.length
        ? hygieneMonth.byCenter.map((row) => ({
            text: `${row.centerCode} · ${row.centerName}`,
            detail: `${row.hechos} hechos de ${row.vencidos} vencidos (${row.porcentaje === null ? "—" : `${row.porcentaje}%`}) · ${row.pendientes} pendientes`,
            href: `/plan-higiene?centro=${row.centerId}&mes=${monthParam}&vista=cumplimiento`
          }))
        : [{ text: "No hay faenas programadas este mes." }]
    });

    if (has("vencid", "atras", "pendient", "cumplimiento", "porcentaje", "como va")) {
      answers.push({
        title: "Faenas de limpieza vencidas",
        icon: "⏰",
        lines: hygieneOverdue.length
          ? hygieneOverdue.map((row) => ({
              text: row.task.title,
              detail: `${row.task.center_code} · ${row.task.zone || "sin zona"} · ${row.overdueDates.length} ${row.overdueDates.length === 1 ? "día vencido" : "días vencidos"}`,
              href: `/plan-higiene?centro=${row.task.center_id}&mes=${monthParam}&vista=cumplimiento`
            }))
          : [{ text: "No hay faenas vencidas sin marcar este mes. 👌" }]
      });
    }
  }

  if (wantsOrders) {
    answers.push({
      title: "Pedidos pendientes de recibir",
      icon: "🚚",
      lines: pendingOrders.length
        ? pendingOrders.map((order) => ({
            text: `${order.code}`,
            detail: `${order.center_code} · ${order.provider_name} · creado el ${order.created_at.slice(0, 10)}`,
            href: `/pedidos/${order.id}`
          }))
        : [{ text: "No hay pedidos pendientes. 👌", href: "/pedidos" }]
    });
  }

  const matched = wantsStock || wantsMachines || wantsTrainings || wantsHygiene || wantsConsume || wantsOrders;
  const emptyStreak = materials.length === 0;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Asistente</h1>
          <p>Pregunta por el stock, las máquinas, las formaciones, el consumo o la limpieza. Responde con tus datos y tus centros, y te lleva al detalle.</p>
        </div>
      </div>

      <div className="card asst-box">
        <form method="get" className="asst-form">
          <label className="sr-only" htmlFor="asst-q">Escribe tu pregunta</label>
          <input
            id="asst-q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Ejemplo: ¿qué falta reponer?"
            autoComplete="off"
            autoFocus
          />
          <button className="btn" type="submit">Preguntar</button>
        </form>
        <div className="asst-prompts">
          {PROMPTS.map((prompt) => (
            <Link key={prompt.q} className="asst-chip" href={`/asistente?q=${encodeURIComponent(prompt.q)}`}>
              {prompt.label}
            </Link>
          ))}
        </div>
      </div>

      {q ? (
        matched ? (
          <div className="asst-answers">
            {answers.map((answer) => (
              <section className="card asst-card" key={answer.title}>
                <h2>{answer.icon} {answer.title}</h2>
                {answer.note ? <p className="muted" style={{ marginTop: 4 }}>{answer.note}</p> : null}
                <ul className="today-list asst-list">
                  {answer.lines.map((line, index) => (
                    <li key={index}>
                      {line.href ? <Link href={line.href}>{line.text}</Link> : <span>{line.text}</span>}
                      {line.detail ? <span className="muted"> — {line.detail}</span> : null}
                      {line.order ? (
                        <>
                          {" "}
                          <Link className="btn btn-sm asst-order" href={line.order}>Pedir</Link>
                        </>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <div className="card asst-card">
            <h2>No entiendo esa pregunta</h2>
            <p className="muted" style={{ marginTop: 6 }}>
              Puedo responder por stock y reposición, máquinas, formaciones, consumo y coste, limpieza de hoy y pedidos. Prueba con una de las sugerencias de arriba.
            </p>
          </div>
        )
      ) : (
        <div className="card asst-card">
          <h2>Resumen de hoy</h2>
          <div className="panel-kpis" style={{ marginTop: 12 }}>
            <Link className="kpi" href="/stock">
              <span className="kpi-label">📉 Bajo mínimo</span>
              <b className={lowStock.length ? "kpi-bad" : undefined}>{lowStock.length}</b>
              <small>{emptyStreak ? "sin materiales" : `de ${materials.length} materiales`}</small>
            </Link>
            <Link className="kpi" href="/control-maquinaria?tab=maquinaria">
              <span className="kpi-label">🧭 Máquinas pendientes</span>
              <b className={blockedMachines.length + dueMachines.length ? "kpi-bad" : undefined}>{blockedMachines.length + dueMachines.length}</b>
              <small>{blockedMachines.length} no operativas · {dueMachines.length} revisión vencida</small>
            </Link>
            <Link className="kpi" href="/rutas-limpieza">
              <span className="kpi-label">🧹 Limpieza de hoy</span>
              <b>{hygieneDone}<span className="kpi-of"> / {todayLists.hygieneToday.length}</span></b>
              <small>{hygienePending.length} tareas pendientes</small>
            </Link>
            <div className="kpi">
              <span className="kpi-label">🔄 Consumo del mes</span>
              <b>{consumeMonth.units} <span className="kpi-of">uds</span></b>
              <small>{consumeToday.units} hoy{isManager && costMonth.priced > 0 ? ` · ${money(costMonth.cost)}` : ""}</small>
            </div>
          </div>
          <p className="muted" style={{ marginTop: 12 }}>Escribe una pregunta arriba o elige una sugerencia.</p>
        </div>
      )}
    </>
  );
}
