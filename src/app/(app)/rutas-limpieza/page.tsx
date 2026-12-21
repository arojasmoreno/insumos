import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser, centerScope } from "@/lib/auth";
import { visibleCenters } from "@/lib/locations";
import Flash from "@/components/Flash";
import PrintButton from "@/components/PrintButton";
import { HYGIENE_TASK_SELECT } from "@/lib/hygiene";
import { scheduledDatesWithOverrides, todayIso } from "@/lib/hygieneCalendar";
import { toggleRouteTaskAction } from "@/app/actions/hygiene";
import type { HygieneShift, HygieneTask } from "@/lib/types";

export const dynamic = "force-dynamic";

const SHIFTS: { key: HygieneShift; label: string }[] = [
  { key: "manana", label: "Día" },
  { key: "tarde", label: "Tarde" },
  { key: "noche", label: "Noche" }
];

function validDate(value: string | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(value + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10) === value ? value : null;
}

function niceDate(value: string): string {
  const [y, m, d] = value.split("-");
  return `${d}/${m}/${y}`;
}

export default async function CleaningRoutePage({
  searchParams
}: {
  searchParams: Promise<{ ok?: string; error?: string; centro?: string; fecha?: string; turno?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  const centers = visibleCenters(user);
  const scope = centerScope(user);
  const requested = params.centro ? Number(params.centro) : null;
  const centerId = requested && (scope === null || scope.includes(requested)) ? requested : centers[0]?.id ?? null;
  const center = centers.find((c) => c.id === centerId);
  const date = validDate(params.fecha) ?? todayIso();
  const shift: HygieneShift = (["manana", "tarde", "noche"].includes(params.turno ?? "") ? params.turno : "manana") as HygieneShift;
  const [year, month] = date.split("-").map(Number);
  const monthRef = { year, month0: month - 1 };

  const tasks = centerId
    ? (db
        .prepare(HYGIENE_TASK_SELECT + " WHERE t.center_id = ? AND t.active = 1 ORDER BY t.zone, t.subzone, t.sort_order, t.title")
        .all(centerId) as HygieneTask[])
    : [];
  const overrideRows = centerId
    ? (db
        .prepare(
          `SELECT o.task_id, o.dia, o.incluido FROM hygiene_day_overrides o
             JOIN hygiene_tasks t ON t.id = o.task_id
            WHERE t.center_id = ? AND o.dia = ?`
        )
        .all(centerId, date) as { task_id: number; dia: string; incluido: number }[])
    : [];
  const overridesByTask = new Map<number, { dia: string; incluido: number }[]>();
  for (const row of overrideRows) {
    const list = overridesByTask.get(row.task_id) ?? [];
    list.push({ dia: row.dia, incluido: row.incluido });
    overridesByTask.set(row.task_id, list);
  }
  const dueTasks = tasks.filter((task) => {
    if (task.shift !== shift) return false;
    const dates = scheduledDatesWithOverrides(task, monthRef, overridesByTask.get(task.id) ?? []);
    return dates.includes(date);
  });

  const completions = centerId
    ? (db
        .prepare("SELECT task_id, user_id FROM hygiene_completions WHERE center_id = ? AND completed_on = ?")
        .all(centerId, date) as { task_id: number; user_id: number | null }[])
    : [];
  const doneIds = new Set(completions.map((row) => row.task_id));
  const doneCount = dueTasks.filter((task) => doneIds.has(task.id)).length;
  const pendingCount = dueTasks.length - doneCount;
  const totalMinutes = dueTasks.reduce((sum, task) => sum + (task.estimated_minutes ?? 0), 0);
  const pendingMinutes = dueTasks.filter((task) => !doneIds.has(task.id)).reduce((sum, task) => sum + (task.estimated_minutes ?? 0), 0);
  const percent = dueTasks.length ? Math.round((doneCount / dueTasks.length) * 100) : 0;

  const groups = new Map<string, HygieneTask[]>();
  for (const task of dueTasks) {
    const key = task.zone || "Sin zona";
    const list = groups.get(key) ?? [];
    list.push(task);
    groups.set(key, list);
  }
  let step = 0;

  const query = new URLSearchParams();
  if (centerId) query.set("centro", String(centerId));
  query.set("fecha", date);
  query.set("turno", shift);
  const back = `/rutas-limpieza?${query.toString()}`;

  return (
    <>
      <div className="page-head no-print">
        <div>
          <h1>Ruta de limpieza</h1>
          <p>Ordena las faenas de hoy por zona para que el equipo las haga una detrás de otra. Marca cada faena al terminarla.</p>
        </div>
        <div className="inline">
          <PrintButton />
          <Link className="btn btn-secondary" href={`/plan-higiene?centro=${centerId ?? ""}&turno=${shift}`}>Limpieza</Link>
        </div>
      </div>

      <Flash ok={params.ok} error={params.error} />

      <div className="card no-print" style={{ marginBottom: 16 }}>
        <form method="get" className="inline" style={{ flexWrap: "wrap" }}>
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="route-centro">Centro</label>
            <select id="route-centro" name="centro" defaultValue={centerId ? String(centerId) : ""} style={{ maxWidth: 260 }}>
              {centers.map((c) => (
                <option key={c.id} value={c.id}>{c.code} · {c.name}</option>
              ))}
            </select>
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="route-fecha">Fecha</label>
            <input id="route-fecha" name="fecha" type="date" defaultValue={date} />
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="route-turno">Turno</label>
            <select id="route-turno" name="turno" defaultValue={shift} style={{ maxWidth: 160 }}>
              {SHIFTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </div>
          <button className="btn" type="submit">Ver ruta</button>
        </form>
      </div>

      {!centerId ? (
        <p className="empty">No tienes centros asignados.</p>
      ) : (
        <>
          <section className="route-head card">
            <div>
              <h2>{center?.name} · {niceDate(date)} · turno de {SHIFTS.find((s) => s.key === shift)?.label.toLowerCase()}</h2>
              <p className="muted" style={{ marginTop: 4 }}>
                {dueTasks.length} {dueTasks.length === 1 ? "faena" : "faenas"} · {doneCount} hechas · {pendingCount} pendientes · {Math.round(pendingMinutes)} min pendientes
              </p>
            </div>
            <div className="route-progress">
              <b>{percent}%</b>
              <div className="hyg-bar"><span style={{ width: `${percent}%` }} /></div>
            </div>
          </section>

          {dueTasks.length === 0 ? (
            <p className="empty">No hay faenas programadas para este centro, fecha y turno. Prueba con otro día o turno.</p>
          ) : (
            <div className="route-groups">
              {[...groups.entries()].map(([zone, zoneTasks]) => (
                <section className="card route-group" key={zone}>
                  <h2>📍 {zone} <span className="muted">({zoneTasks.length})</span></h2>
                  <ol className="route-list">
                    {zoneTasks.map((task) => {
                      step += 1;
                      const done = doneIds.has(task.id);
                      return (
                        <li key={task.id} className={done ? "route-item done" : "route-item"}>
                          <span className="route-step">{done ? "✓" : step}</span>
                          <div className="route-task">
                            <strong>{task.title}</strong>
                            <span className="muted">
                              {[task.subzone, task.element].filter(Boolean).join(" · ") || "—"}
                              {task.estimated_minutes > 0 ? ` · ${Math.round(task.estimated_minutes)} min` : ""}
                              {task.auditable === 1 ? " · auditable" : ""}
                            </span>
                            {task.description ? <span className="muted">{task.description}</span> : null}
                            <form action={toggleRouteTaskAction} className="no-print">
                              <input type="hidden" name="task_id" value={task.id} />
                              <input type="hidden" name="date" value={date} />
                              <input type="hidden" name="back" value={back} />
                              <button className={done ? "btn btn-secondary btn-sm" : "btn btn-sm"} type="submit">
                                {done ? "↩ Deshacer" : "✓ Marcar hecha"}
                              </button>
                            </form>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              ))}
            </div>
          )}

          <p className="muted" style={{ marginTop: 12 }}>
            Tiempo total previsto: {Math.round(totalMinutes)} min. La ruta usa el calendario de frecuencias del plan de higiene.
          </p>
        </>
      )}
    </>
  );
}
