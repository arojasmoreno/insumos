import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser, centerScope } from "@/lib/auth";
import { visibleCenters } from "@/lib/locations";
import { importCenterOptions } from "@/lib/importCenters";
import Flash from "@/components/Flash";
import HygienePlanDetail from "@/components/HygienePlanDetail";
import HygieneCalendar from "@/components/HygieneCalendar";
import HygieneTables from "@/components/HygieneTables";
import type { TableShift, TableTask } from "@/components/HygieneTables";
import { HYGIENE_TASK_SELECT } from "@/lib/hygiene";
import { redistributeHygieneLoadAction, saveHolidaysAction } from "@/app/actions/hygiene";
import { hygieneTrend } from "@/lib/hygieneStats";
import {
  daysInMonth,
  effectiveFrequencyDays,
  isWeekend,
  isoDate,
  monthKey,
  monthLabel,
  nextMonth,
  parseMonthKey,
  prevMonth,
  scheduledDatesInMonth,
  scheduledDatesWithOverrides,
  todayIso,
  weekdayLetter
} from "@/lib/hygieneCalendar";
import type { DayOverride } from "@/lib/hygieneCalendar";
import type { HygieneShift, HygieneTask } from "@/lib/types";

export const dynamic = "force-dynamic";

const SHIFTS: { key: HygieneShift; label: string; icon: string }[] = [
  { key: "manana", label: "Día", icon: "☀️" },
  { key: "tarde", label: "Tarde", icon: "🌤️" },
  { key: "noche", label: "Noche", icon: "🌙" }
];

const SHIFT_TITLE: Record<HygieneShift, string> = {
  manana: "Turno de día",
  tarde: "Turno de tarde",
  noche: "Turno de noche"
};

type Params = {
  ok?: string;
  error?: string;
  centro?: string;
  mes?: string;
  turno?: string;
  vista?: string;
  fzona?: string;
  fsubzone?: string;
  fsubzona?: string;
  ffrec?: string;
};

type CompletionRow = { task_id: number; completed_on: string; user_id: number | null; user_name: string | null };
type DoneEntry = { userId: number; userName: string };
type Calc = { dates: string[]; baseDates: string[] };
type CompRow = {
  task: HygieneTask;
  programados: number;
  vencidos: number;
  hechos: number;
  hechosVencidos: number;
  pendientes: number;
  porcentaje: number | null;
};

function blockBaseLabel(days: number): string {
  if (days === 1) return "Diaria";
  if (days === 7) return "Semanal";
  if (days === 14) return "Quincenal";
  if (days === 30 || days === 31) return "Mensual";
  return "";
}

function pctClass(value: number | null): string {
  if (value === null) return "muted";
  if (value >= 90) return "ok";
  if (value >= 70) return "warn";
  return "danger";
}

function Pct({ value }: { value: number | null }) {
  return <span className={`lint-pct ${pctClass(value)}`}>{value === null ? "—" : `${value}%`}</span>;
}

export default async function HygienePlanPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const user = await requireUser();
  const canManage = user.role !== "user";

  const centers = visibleCenters(user);
  const scope = centerScope(user);
  const requested = params.centro ? Number(params.centro) : null;
  const centerId = requested && (scope === null || scope.includes(requested)) ? requested : centers[0]?.id ?? null;
  const center = centers.find((c) => c.id === centerId);

  const today = new Date();
  const monthRef = parseMonthKey(params.mes) ?? { year: today.getFullYear(), month0: today.getMonth() };
  const shift: HygieneShift = (["manana", "tarde", "noche"].includes(params.turno ?? "") ? params.turno : "manana") as HygieneShift;
  const vista =
    params.vista === "tablas" || params.vista === "cumplimiento" || params.vista === "plan" ? params.vista : "calendario";

  const tasks = centerId
    ? (db
        .prepare(HYGIENE_TASK_SELECT + " WHERE t.center_id = ? AND t.active = 1 ORDER BY t.zone, t.subzone, f.sort_order, t.title")
        .all(centerId) as HygieneTask[])
    : [];

  const firstDay = isoDate(monthRef.year, monthRef.month0, 1);
  const lastDay = isoDate(monthRef.year, monthRef.month0, daysInMonth(monthRef.year, monthRef.month0));
  const todayKey = todayIso(today);
  const monthNum = monthRef.month0 + 1;
  const monthLabelText = monthLabel(monthRef.year, monthRef.month0);

  const completions = centerId
    ? (db
        .prepare(
          `SELECT hc.task_id, hc.completed_on, hc.user_id, u.name AS user_name
             FROM hygiene_completions hc LEFT JOIN users u ON u.id = hc.user_id
            WHERE hc.center_id = ? AND hc.completed_on BETWEEN ? AND ?
            ORDER BY hc.id`
        )
        .all(centerId, firstDay, lastDay) as CompletionRow[])
    : [];
  const completionByTask = new Map<number, Map<string, DoneEntry>>();
  for (const row of completions) {
    let map = completionByTask.get(row.task_id);
    if (!map) {
      map = new Map();
      completionByTask.set(row.task_id, map);
    }
    map.set(row.completed_on, { userId: row.user_id ?? 0, userName: row.user_name || "Usuario" });
  }

  const overrideRows = centerId
    ? (db
        .prepare(
          `SELECT o.task_id, o.dia, o.incluido FROM hygiene_day_overrides o
             JOIN hygiene_tasks t ON t.id = o.task_id
            WHERE t.center_id = ? AND o.dia BETWEEN ? AND ?`
        )
        .all(centerId, firstDay, lastDay) as { task_id: number; dia: string; incluido: number }[])
    : [];
  const overridesByTask = new Map<number, DayOverride[]>();
  for (const row of overrideRows) {
    const list = overridesByTask.get(row.task_id) ?? [];
    list.push({ dia: row.dia, incluido: row.incluido });
    overridesByTask.set(row.task_id, list);
  }

  const holidays = centerId
    ? (db
        .prepare("SELECT id, date, name FROM hygiene_holidays WHERE center_id = ? AND date BETWEEN ? AND ? ORDER BY date")
        .all(centerId, firstDay, lastDay) as { id: number; date: string; name: string }[])
    : [];
  const holidayByDate = new Map(holidays.map((h) => [h.date, h]));
  const holidayDays = holidays.map((h) => Number(h.date.slice(8, 10)));
  const holidaySet = new Set(holidayDays);

  const calcByTask = new Map<number, Calc>();
  for (const task of tasks) {
    calcByTask.set(task.id, {
      dates: scheduledDatesWithOverrides(task, monthRef, overridesByTask.get(task.id) ?? []),
      baseDates: scheduledDatesInMonth(task, monthRef)
    });
  }

  const doneByDay = (taskId: number): Record<number, DoneEntry> => {
    const out: Record<number, DoneEntry> = {};
    const map = completionByTask.get(taskId);
    if (!map) return out;
    for (const [date, entry] of map) out[Number(date.slice(8, 10))] = entry;
    return out;
  };

  let plannedAll = 0;
  let completedAll = 0;
  let pendingAll = 0;
  for (const task of tasks) {
    const calc = calcByTask.get(task.id)!;
    const doneMap = completionByTask.get(task.id);
    for (const date of calc.dates) {
      plannedAll += 1;
      if (doneMap?.has(date)) completedAll += 1;
      else if (date <= todayKey) pendingAll += 1;
    }
  }
  const percent = plannedAll ? Math.round((completedAll / plannedAll) * 100) : 0;

  const days = Array.from({ length: daysInMonth(monthRef.year, monthRef.month0) }, (_, index) => {
    const date = isoDate(monthRef.year, monthRef.month0, index + 1);
    return {
      day: index + 1,
      date,
      letter: weekdayLetter(date),
      weekend: isWeekend(date),
      holiday: holidayByDate.has(date),
      today: date === todayKey
    };
  });

  const currentKey = monthKey(monthRef.year, monthRef.month0);
  const href = (over: Partial<{ centro: number; mes: string; turno: string; vista: string }>) => {
    const search = new URLSearchParams();
    const centroValue = over.centro ?? centerId;
    if (centroValue) search.set("centro", String(centroValue));
    search.set("mes", over.mes ?? currentKey);
    search.set("turno", over.turno ?? shift);
    search.set("vista", over.vista ?? vista);
    return `/plan-higiene?${search.toString()}`;
  };

  const hiddenBack = (
    <>
      {centerId ? <input type="hidden" name="centro" value={centerId} /> : null}
      <input type="hidden" name="mes" value={currentKey} />
      <input type="hidden" name="turno" value={shift} />
      <input type="hidden" name="vista" value={vista} />
    </>
  );

  const plan = centerId
    ? (db.prepare("SELECT id, name, notes, active FROM hygiene_plans WHERE center_id = ?").get(centerId) as
        | { id: number; name: string; notes: string; active: boolean | number }
        | undefined)
    : undefined;
  const planRecord = plan ? { id: plan.id, name: plan.name, notes: plan.notes, active: Number(plan.active) } : undefined;

  const centerOptions = importCenterOptions(user);

  const shiftTasks = tasks.filter((t) => t.shift === shift);
  const calTasks = shiftTasks.map((t) => {
    const calc = calcByTask.get(t.id)!;
    return {
      id: t.id,
      title: t.title,
      zone: t.zone,
      subzone: t.subzone,
      frequencyInfo: t.frequency_info || t.frequency_code || "",
      minutes: t.estimated_minutes,
      auditable: t.auditable === 1,
      days: calc.dates.map((d) => Number(d.slice(8, 10))),
      done: doneByDay(t.id)
    };
  });

  const toTableTask = (t: HygieneTask): TableTask => {
    const calc = calcByTask.get(t.id)!;
    return {
      id: t.id,
      title: t.title,
      zone: t.zone,
      subzone: t.subzone,
      element: t.element,
      frequencyInfo: t.frequency_info || t.frequency_code || "",
      frequencyCalc: t.frequency_days ? String(t.frequency_days) : "",
      minutes: t.estimated_minutes,
      auditable: t.auditable === 1,
      days: calc.dates.map((d) => Number(d.slice(8, 10))),
      baseDays: calc.baseDates.map((d) => Number(d.slice(8, 10))),
      done: doneByDay(t.id)
    };
  };

  const tableShifts: TableShift[] = SHIFTS.map((meta) => {
    const shiftRows = tasks.filter((t) => t.shift === meta.key);
    const normalGroups = new Map<number, HygieneTask[]>();
    const extrasRows: HygieneTask[] = [];
    for (const t of shiftRows) {
      const eff = effectiveFrequencyDays(t);
      if (eff > 32) {
        extrasRows.push(t);
      } else {
        const list = normalGroups.get(eff) ?? [];
        list.push(t);
        normalGroups.set(eff, list);
      }
    }
    const blocks = [...normalGroups.entries()]
      .sort((a, b) => (a[0] || 9999) - (b[0] || 9999))
      .map(([eff, list]) => {
        const base = blockBaseLabel(eff);
        const label =
          eff > 0
            ? `${base ? base : `Cada ${eff} días`} · cada ${eff} ${eff === 1 ? "día" : "días"}`
            : "Sin frecuencia";
        return {
          key: String(eff),
          label,
          tasks: list
            .slice()
            .sort((a, b) => `${a.zone} ${a.subzone} ${a.title}`.localeCompare(`${b.zone} ${b.subzone} ${b.title}`, "es"))
            .map(toTableTask)
        };
      });
    const extras = extrasRows
      .slice()
      .sort((a, b) => `${a.frequency_days} ${a.zone} ${a.subzone} ${a.title}`.localeCompare(`${b.frequency_days} ${b.zone} ${b.subzone} ${b.title}`, "es"))
      .map(toTableTask);
    return { key: meta.key, label: meta.label, icon: meta.icon, blocks, extras };
  });

  // Cumplimiento
  const compRows: CompRow[] = tasks.map((task) => {
    const calc = calcByTask.get(task.id)!;
    const doneMap = completionByTask.get(task.id);
    const vencidos = calc.dates.filter((d) => d <= todayKey).length;
    const hechos = calc.dates.filter((d) => doneMap?.has(d)).length;
    const hechosVencidos = calc.dates.filter((d) => d <= todayKey && doneMap?.has(d)).length;
    return {
      task,
      programados: calc.dates.length,
      vencidos,
      hechos,
      hechosVencidos,
      pendientes: vencidos - hechosVencidos,
      porcentaje: vencidos > 0 ? Math.round((hechosVencidos / vencidos) * 100) : null
    };
  });
  const sumRows = (rows: CompRow[]) => {
    const programados = rows.reduce((sum, r) => sum + r.programados, 0);
    const vencidos = rows.reduce((sum, r) => sum + r.vencidos, 0);
    const hechos = rows.reduce((sum, r) => sum + r.hechos, 0);
    const hechosVencidos = rows.reduce((sum, r) => sum + r.hechosVencidos, 0);
    const pendientes = rows.reduce((sum, r) => sum + r.pendientes, 0);
    return {
      programados,
      vencidos,
      hechos,
      hechosVencidos,
      pendientes,
      porcentaje: vencidos > 0 ? Math.round((hechosVencidos / vencidos) * 100) : null
    };
  };
  const compTotals = sumRows(compRows);
  const compByShift = SHIFTS.map((meta) => ({
    key: meta.key,
    label: meta.label,
    ...sumRows(compRows.filter((r) => r.task.shift === meta.key))
  }));
  const zoneMap = new Map<string, CompRow[]>();
  for (const row of compRows) {
    const key = `${row.task.zone || "Sin zona"}${row.task.subzone ? ` / ${row.task.subzone}` : ""}`;
    const list = zoneMap.get(key) ?? [];
    list.push(row);
    zoneMap.set(key, list);
  }
  const compByZone = [...zoneMap.entries()]
    .map(([key, rows]) => ({ key, ...sumRows(rows) }))
    .sort((a, b) => b.programados - a.programados || a.key.localeCompare(b.key, "es"));

  const MAX_DAY_MINUTES = 480;
  const loadByShift = SHIFTS.map((meta) => {
    const minutesByDate = new Map<string, number>();
    for (const d of days) minutesByDate.set(d.date, 0);
    for (const task of tasks) {
      if (task.shift !== meta.key) continue;
      const calc = calcByTask.get(task.id)!;
      const mins = Math.max(0, Math.round(task.estimated_minutes ?? 0));
      for (const date of calc.dates) {
        if (!minutesByDate.has(date)) continue;
        minutesByDate.set(date, (minutesByDate.get(date) ?? 0) + mins);
      }
    }
    let maxDate = "";
    let maxMinutes = 0;
    let total = 0;
    const overloaded: { date: string; day: number; minutes: number }[] = [];
    for (const d of days) {
      const minutes = minutesByDate.get(d.date) ?? 0;
      total += minutes;
      if (minutes > maxMinutes) {
        maxMinutes = minutes;
        maxDate = d.date;
      }
      if (minutes > MAX_DAY_MINUTES) overloaded.push({ date: d.date, day: d.day, minutes });
    }
    return {
      key: meta.key,
      label: meta.label,
      icon: meta.icon,
      avg: days.length ? total / days.length : 0,
      maxDate,
      maxMinutes,
      overloaded
    };
  });
  const trend = centerId ? hygieneTrend([centerId], 6, today) : [];

  // Plan tab filters and per-task month stats
  const planMonthStats = new Map<number, { planned: number; done: number; lastMark: string }>();
  for (const task of tasks) {
    const calc = calcByTask.get(task.id)!;
    const doneMap = completionByTask.get(task.id);
    const done = calc.dates.filter((d) => doneMap?.has(d)).length;
    let lastMark = "";
    if (doneMap && doneMap.size > 0) {
      const latestDate = [...doneMap.keys()].sort()[doneMap.size - 1];
      const entry = doneMap.get(latestDate);
      if (entry) lastMark = `${Number(latestDate.slice(8, 10))}/${Number(latestDate.slice(5, 7))} · ${entry.userName}`;
    }
    planMonthStats.set(task.id, { planned: calc.dates.length, done, lastMark });
  }
  const fzona = (params.fzona ?? "").trim();
  const fsubzona = (params.fsubzona ?? params.fsubzone ?? "").trim();
  const ffrec = (params.ffrec ?? "").trim();
  const zonesList = [...new Set(tasks.map((t) => t.zone).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  const subzonesList = [...new Set(tasks.map((t) => t.subzone).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  const freqsList = [...new Set(tasks.map((t) => t.frequency_info || t.frequency_code || "").filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "es")
  );
  const planTasks = tasks.filter((t) => {
    if (fzona && t.zone !== fzona) return false;
    if (fsubzona && t.subzone !== fsubzona) return false;
    if (ffrec && (t.frequency_info || t.frequency_code || "") !== ffrec) return false;
    return true;
  });

  return (
    <>
      <Flash ok={params.ok} error={params.error} />

      <section className="hyg-hero" aria-label="Cabecera de Limpieza">
        <div className="hyg-hero-main">
          <span className="hyg-eyebrow">🧹 Limpieza</span>
          <div className="hyg-title-row">
            <h1>{monthLabelText}</h1>
            {vista === "calendario" ? <span className="hyg-pill">● {SHIFT_TITLE[shift]}</span> : null}
          </div>
          <p className="hyg-sub">
            Calendario, tablas del mes, cumplimiento y plan de higiene de <strong>{center?.name ?? "tu centro"}</strong>. Cada centro y
            cada turno tienen su propio plan.
          </p>

          <form method="get" className="hyg-center-form">
            <label htmlFor="hyg-centro">CENTRO</label>
            <input type="hidden" name="mes" value={currentKey} />
            <input type="hidden" name="turno" value={shift} />
            <input type="hidden" name="vista" value={vista} />
            <select id="hyg-centro" name="centro" defaultValue={centerId ? String(centerId) : ""}>
              {centers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button className="hyg-small-btn" type="submit">Ver</button>
          </form>

          <div className="hyg-month-nav">
            <Link className="hyg-nav-btn" href={href({ mes: monthKey(prevMonth(monthRef).year, prevMonth(monthRef).month0) })} aria-label="Mes anterior">
              ←
            </Link>
            <span className="hyg-month-label">{monthLabelText}</span>
            <Link className="hyg-nav-btn" href={href({ mes: monthKey(nextMonth(monthRef).year, nextMonth(monthRef).month0) })} aria-label="Mes siguiente">
              →
            </Link>
            <Link className="hyg-nav-today" href={href({ mes: monthKey(today.getFullYear(), today.getMonth()) })}>Hoy</Link>
          </div>

          <div className="hyg-tabs" role="tablist">
            <Link href={href({ vista: "calendario" })} className={vista === "calendario" ? "active" : undefined}>📅 Calendario</Link>
            <Link href={href({ vista: "tablas" })} className={vista === "tablas" ? "active" : undefined}>🗂️ Tablas del mes</Link>
            <Link href={href({ vista: "cumplimiento" })} className={vista === "cumplimiento" ? "active" : undefined}>📈 Cumplimiento</Link>
            <Link href={href({ vista: "plan" })} className={vista === "plan" ? "active" : undefined}>📋 Plan de higiene</Link>
          </div>

          {vista === "calendario" ? (
            <div className="hyg-shifts">
              {SHIFTS.map((option) => (
                <Link key={option.key} href={href({ turno: option.key })} className={shift === option.key ? "active" : undefined}>
                  {option.icon} {option.label}
                </Link>
              ))}
            </div>
          ) : null}
        </div>

        <div className="hyg-progress">
          <div className="hyg-progress-top">
            <span>PROGRESO DEL MES</span>
            <b>{percent}%</b>
          </div>
          <div className="hyg-bar"><span style={{ width: `${percent}%` }} /></div>
          <p>{completedAll} de {plannedAll} tareas marcadas</p>
          <div className="hyg-legend">
            <span><i className="planned" />Programada</span>
            <span><i className="done" />Realizada</span>
            <span><i className="holiday" />Festivo</span>
          </div>
        </div>
      </section>

      {!centerId ? (
        <p className="empty">No tienes centros asignados.</p>
      ) : (
        <>
          <section className="hyg-stats" aria-label="Resumen del mes">
            <div className="hyg-stat">
              <span>Faenas activas</span>
              <b>{tasks.length}</b>
              <small>en el plan del centro</small>
            </div>
            <div className="hyg-stat">
              <span>Días programados</span>
              <b>{plannedAll}</b>
              <small>en {monthLabelText}</small>
            </div>
            <div className="hyg-stat">
              <span>Completadas</span>
              <b>{completedAll}</b>
              <small>marcadas como hechas</small>
            </div>
            <div className="hyg-stat danger">
              <span>Pendientes</span>
              <b>{pendingAll}</b>
              <small>de días hasta hoy</small>
            </div>
          </section>

          {vista === "calendario" ? (
            <>
              <HygieneCalendar
                centerId={centerId}
                year={monthRef.year}
                month={monthNum}
                daysInMonth={days.length}
                todayIso={todayKey}
                shiftLabel={SHIFT_TITLE[shift]}
                tasks={calTasks}
                holidays={holidayDays}
                currentUserId={user.id}
                canManage={canManage}
                addHref={`/plan-higiene/nueva?centro=${centerId}`}
                planHref={href({ vista: "plan" })}
                qrHref={`/plan-higiene/qr?centro=${centerId}`}
                backParams={new URLSearchParams({ centro: String(centerId), mes: currentKey, turno: shift, vista: "calendario" }).toString()}
              />

              <section className="card" id="festivos" style={{ marginTop: 18 }}>
                <h2>📅 Festivos de {monthLabelText}</h2>
                <p className="muted" style={{ marginTop: 4 }}>
                  Marca todos los días festivos del mes. Salen en rojo en el calendario y en las tablas del mes.
                </p>
                <form action={saveHolidaysAction} style={{ marginTop: 14 }}>
                  <input type="hidden" name="center_id" value={centerId} />
                  {hiddenBack}
                  <div className="lint-holiday-grid">
                    {days.map((d) => (
                      <label
                        key={d.date}
                        className={[
                          "lint-holiday-day",
                          d.weekend ? "weekend" : "",
                          d.holiday ? "is-holiday" : "",
                          d.today ? "today" : ""
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        title={d.holiday ? holidayByDate.get(d.date)?.name || "Festivo" : undefined}
                      >
                        <input type="checkbox" name="fecha" value={d.date} defaultChecked={holidaySet.has(d.day)} disabled={!canManage} />
                        <span className="lint-holiday-wd">{d.letter}</span>
                        <span className="lint-holiday-num">{d.day}</span>
                      </label>
                    ))}
                  </div>
                  {canManage ? (
                    <div className="form-actions" style={{ marginTop: 12 }}>
                      <button className="btn primary" type="submit">Guardar festivos</button>
                      <span className="muted">Los festivos guardados sustituyen a los del mes.</span>
                    </div>
                  ) : (
                    <p className="muted" style={{ marginTop: 10 }}>Solo un responsable puede cambiar los festivos.</p>
                  )}
                </form>
              </section>
            </>
          ) : null}

          {vista === "tablas" ? (
            <>
              <div className="card" style={{ marginBottom: 16 }}>
                <h2>🗂️ Tablas del mes</h2>
                <p className="muted" style={{ marginTop: 4 }}>
                  Todas las faenas agrupadas por turno y por frecuencia. Las de más de 32 días salen aparte: «toca este mes»,
                  «no toca» o «sin programar». Toca un día hasta hoy para marcarlo como hecho.
                </p>
              </div>
              <HygieneTables
                year={monthRef.year}
                month={monthNum}
                daysInMonth={days.length}
                todayIso={todayKey}
                holidays={holidayDays}
                shifts={tableShifts}
                canManage={canManage}
                currentUserId={user.id}
              />
            </>
          ) : null}

          {vista === "cumplimiento" ? (
            <>
              <section className="hyg-stats" aria-label="Cumplimiento del mes">
                <div className="hyg-stat">
                  <span>Programados</span>
                  <b>{compTotals.programados}</b>
                  <small>días programados en el mes</small>
                </div>
                <div className="hyg-stat">
                  <span>Vencidos</span>
                  <b>{compTotals.vencidos}</b>
                  <small>días hasta hoy</small>
                </div>
                <div className="hyg-stat">
                  <span>Hechos</span>
                  <b>{compTotals.hechos}</b>
                  <small>marcados como hechos</small>
                </div>
                <div className="hyg-stat danger">
                  <span>Pendientes</span>
                  <b>{compTotals.pendientes}</b>
                  <small>vencidos sin marcar</small>
                </div>
                <div className="hyg-stat">
                  <span>Cumplimiento</span>
                  <b>{compTotals.porcentaje === null ? "—" : `${compTotals.porcentaje}%`}</b>
                  <small>hechos vencidos / vencidos</small>
                </div>
              </section>

              <section className="card" style={{ marginBottom: 16 }}>
                <div className="lint-plan-head">
                  <div>
                    <h2>⚖️ Carga por turno y planificación inteligente</h2>
                    <p className="muted" style={{ marginTop: 4 }}>
                      Minutos previstos por día en cada turno. Si un día supera {MAX_DAY_MINUTES} min (8 h), se avisa. «Equilibrar carga» mueve faenas
                      pendientes de días futuros sobrecargados a otros días del mismo turno.
                    </p>
                  </div>
                  {canManage ? (
                    <form action={redistributeHygieneLoadAction} className="inline">
                      <input type="hidden" name="center_id" value={centerId} />
                      {hiddenBack}
                      <button className="btn btn-secondary btn-sm" type="submit">⚖️ Equilibrar carga futura</button>
                    </form>
                  ) : null}
                </div>
                <div className="table-wrap" style={{ marginTop: 12 }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Turno</th>
                        <th>Media/día</th>
                        <th>Día máximo</th>
                        <th>Días &gt; {MAX_DAY_MINUTES} min</th>
                        <th>Avisos</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loadByShift.map((row) => (
                        <tr key={row.key}>
                          <td><strong>{row.icon} {row.label}</strong></td>
                          <td>{Math.round(row.avg)} min</td>
                          <td>{row.maxMinutes > 0 && row.maxDate ? `${Number(row.maxDate.slice(8, 10))} · ${row.maxMinutes} min` : "—"}</td>
                          <td>{row.overloaded.length ? <span className="badge off">{row.overloaded.length}</span> : <span className="badge on">0</span>}</td>
                          <td>
                            {row.overloaded.length
                              ? row.overloaded.map((o) => `día ${o.day} (${o.minutes} min)`).join(", ")
                              : <span className="muted">Sin sobrecarga</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <div className="lint-comp-grid">
                <section className="card">
                  <h2>Por turno</h2>
                  <div className="table-wrap" style={{ marginTop: 12 }}>
                    <table>
                      <thead>
                        <tr>
                          <th>Turno</th>
                          <th>Programados</th>
                          <th>Vencidos</th>
                          <th>Hechos</th>
                          <th>Pendientes</th>
                          <th>%</th>
                        </tr>
                      </thead>
                      <tbody>
                        {compByShift.map((row) => (
                          <tr key={row.key}>
                            <td><strong>{row.label}</strong></td>
                            <td>{row.programados}</td>
                            <td>{row.vencidos}</td>
                            <td>{row.hechos}</td>
                            <td>{row.pendientes}</td>
                            <td><Pct value={row.porcentaje} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="card">
                  <h2>Por zona</h2>
                  {compByZone.length === 0 ? (
                    <p className="empty">Sin datos.</p>
                  ) : (
                    <div className="table-wrap lint-comp-zones" style={{ marginTop: 12, maxHeight: 360, overflow: "auto" }}>
                      <table>
                        <thead>
                          <tr>
                            <th>Zona / subzona</th>
                            <th>Programados</th>
                            <th>Vencidos</th>
                            <th>Hechos</th>
                            <th>Pendientes</th>
                            <th>%</th>
                          </tr>
                        </thead>
                        <tbody>
                          {compByZone.map((row) => (
                            <tr key={row.key}>
                              <td><strong>{row.key}</strong></td>
                              <td>{row.programados}</td>
                              <td>{row.vencidos}</td>
                              <td>{row.hechos}</td>
                              <td>{row.pendientes}</td>
                              <td><Pct value={row.porcentaje} /></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>

              <section className="card" style={{ marginTop: 16 }}>
                <div className="lint-plan-head">
                  <div>
                    <h2>📈 Tendencia últimos 6 meses</h2>
                    <p className="muted" style={{ marginTop: 4 }}>Cumplimiento de días vencidos de {center?.name}. Toca un mes para abrirlo.</p>
                  </div>
                  <Link className="btn btn-secondary btn-sm" href={`/plan-higiene/informe?centro=${centerId}&mes=${currentKey}`}>📄 Informe de auditoría</Link>
                </div>
                <div className="lint-trend">
                  {trend.map((row) => (
                    <Link className="lint-trend-row" key={row.key} href={href({ mes: row.key, vista: "cumplimiento" })}>
                      <span className="lint-trend-label">{row.label}</span>
                      <div className="lint-trend-bar"><span style={{ width: `${row.porcentaje ?? 0}%` }} /></div>
                      <b>{row.porcentaje === null ? "—" : `${row.porcentaje}%`}</b>
                      <small>{row.hechos} hechos · {row.pendientes} pendientes</small>
                    </Link>
                  ))}
                </div>
              </section>

              <section className="card" style={{ marginTop: 16 }}>
                <h2>Cumplimiento por tarea · {monthLabelText}</h2>
                <p className="muted" style={{ marginTop: 4 }}>
                  Cuántas veces tocaba cada faena este mes, cuántas veces estaba vencida y cuántas se marcaron como hechas.
                </p>
                {compRows.length === 0 ? (
                  <p className="empty">No hay tareas activas en el plan.</p>
                ) : (
                  <div className="table-wrap lint-comp-tasks" style={{ marginTop: 12, maxHeight: "68vh", overflow: "auto" }}>
                    <table>
                      <thead>
                        <tr>
                          <th>Tarea</th>
                          <th>Turno</th>
                          <th>Frecuencia</th>
                          <th>Programados</th>
                          <th>Vencidos</th>
                          <th>Hechos</th>
                          <th>Pendientes</th>
                          <th>Cumplimiento</th>
                        </tr>
                      </thead>
                      <tbody>
                        {compRows
                          .slice()
                          .sort((a, b) => `${a.task.zone} ${a.task.subzone} ${a.task.title}`.localeCompare(`${b.task.zone} ${b.task.subzone} ${b.task.title}`, "es"))
                          .map((row) => {
                            const t = row.task;
                            const width = row.porcentaje ?? 0;
                            return (
                              <tr key={t.id}>
                                <td>
                                  <strong>{t.title}</strong>
                                  <div className="muted">{[t.zone, t.subzone].filter(Boolean).join(" / ") || "—"}</div>
                                </td>
                                <td className="hyg-nowrap">{SHIFTS.find((s) => s.key === t.shift)?.label ?? t.shift}</td>
                                <td className="hyg-nowrap">{t.frequency_info || t.frequency_code || "—"}</td>
                                <td>{row.programados}</td>
                                <td>{row.vencidos}</td>
                                <td>{row.hechos}</td>
                                <td>{row.pendientes}</td>
                                <td>
                                  <div className="hyg-row-bar">
                                    <span style={{ width: `${width}%` }} />
                                  </div>
                                  <Pct value={row.porcentaje} />
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          ) : null}

          {vista === "plan" ? (
            <>
              <div className="card" style={{ marginBottom: 16 }}>
                <form method="get" className="lint-filters">
                  <input type="hidden" name="centro" value={centerId} />
                  <input type="hidden" name="mes" value={currentKey} />
                  <input type="hidden" name="turno" value={shift} />
                  <input type="hidden" name="vista" value="plan" />
                  <div className="field">
                    <label htmlFor="filter-zona">Zona</label>
                    <select id="filter-zona" name="fzona" defaultValue={fzona}>
                      <option value="">Todas</option>
                      {zonesList.map((z) => (
                        <option key={z} value={z}>{z}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="filter-subzona">Subzona</label>
                    <select id="filter-subzona" name="fsubzona" defaultValue={fsubzona}>
                      <option value="">Todas</option>
                      {subzonesList.map((z) => (
                        <option key={z} value={z}>{z}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="filter-frec">Frecuencia</label>
                    <select id="filter-frec" name="ffrec" defaultValue={ffrec}>
                      <option value="">Todas</option>
                      {freqsList.map((z) => (
                        <option key={z} value={z}>{z}</option>
                      ))}
                    </select>
                  </div>
                  <div className="inline" style={{ gap: 8 }}>
                    <button className="btn btn-secondary" type="submit">Filtrar</button>
                    <Link className="btn btn-ghost" href={href({ vista: "plan" })}>Limpiar</Link>
                  </div>
                </form>
              </div>

              <HygienePlanDetail
                tasks={planTasks}
                plan={planRecord}
                centerId={centerId}
                role={user.role}
                centerOptions={centerOptions}
                monthStats={planMonthStats}
                monthLabelText={monthLabelText}
                monthKeyValue={currentKey}
                backFields={{ centro: String(centerId), mes: currentKey, turno: shift, vista: "plan" }}
              />
            </>
          ) : null}
        </>
      )}
    </>
  );
}
