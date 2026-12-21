import { db } from "./db";
import { HYGIENE_TASK_SELECT } from "./hygiene";
import {
  daysInMonth,
  isoDate,
  monthLabel,
  scheduledDatesInMonth,
  scheduledDatesWithOverrides,
  todayIso,
  type DayOverride,
  type MonthRef
} from "./hygieneCalendar";
import type { HygieneTask } from "./types";

export type CompletionInfo = {
  userId: number;
  userName: string;
  photo: boolean;
  signature: boolean;
  zoneVerified: boolean;
};

export type HygieneTaskCalc = {
  task: HygieneTask;
  dates: string[];
  baseDates: string[];
  done: Map<string, CompletionInfo>;
  programados: number;
  vencidos: number;
  hechos: number;
  hechosVencidos: number;
  pendientes: number;
  porcentaje: number | null;
};

export type HygieneSummary = {
  centerId: number;
  centerCode: string;
  centerName: string;
  programados: number;
  vencidos: number;
  hechos: number;
  hechosVencidos: number;
  pendientes: number;
  porcentaje: number | null;
};

export type HygieneZoneSummary = {
  key: string;
  programados: number;
  vencidos: number;
  hechos: number;
  hechosVencidos: number;
  pendientes: number;
  porcentaje: number | null;
};

export type HygieneMonthData = {
  monthRef: MonthRef;
  firstDay: string;
  lastDay: string;
  today: string;
  items: HygieneTaskCalc[];
  totals: Omit<HygieneSummary, "centerId" | "centerCode" | "centerName">;
  byCenter: HygieneSummary[];
  byShift: (HygieneZoneSummary & { key: string; label: string })[];
  byZone: HygieneZoneSummary[];
};

const SHIFTS: { key: string; label: string }[] = [
  { key: "manana", label: "Día" },
  { key: "tarde", label: "Tarde" },
  { key: "noche", label: "Noche" }
];

function emptySummary() {
  return { programados: 0, vencidos: 0, hechos: 0, hechosVencidos: 0, pendientes: 0, porcentaje: null as number | null };
}

function withPercent<T extends ReturnType<typeof emptySummary>>(row: T): T {
  return { ...row, porcentaje: row.vencidos > 0 ? Math.round((row.hechosVencidos / row.vencidos) * 100) : null };
}

/** Compliance data for one month and one or more centers. scope null = all centers. */
export function loadHygieneMonth(scope: number[] | null, monthRef: MonthRef, today = new Date()): HygieneMonthData {
  const firstDay = isoDate(monthRef.year, monthRef.month0, 1);
  const lastDay = isoDate(monthRef.year, monthRef.month0, daysInMonth(monthRef.year, monthRef.month0));
  const todayKey = todayIso(today);
  const empty = {
    monthRef,
    firstDay,
    lastDay,
    today: todayKey,
    items: [] as HygieneTaskCalc[],
    totals: emptySummary(),
    byCenter: [] as HygieneSummary[],
    byShift: SHIFTS.map((s) => ({ ...s, ...emptySummary() })),
    byZone: [] as HygieneZoneSummary[]
  };
  if (scope !== null && scope.length === 0) return empty;

  const inClause = scope ? ` AND t.center_id IN (${scope.map(() => "?").join(",")})` : "";
  const tasks = db
    .prepare(
      HYGIENE_TASK_SELECT +
        ` WHERE t.active = 1${inClause} ORDER BY t.zone, t.subzone, f.sort_order, t.title`
    )
    .all(...(scope ?? [])) as HygieneTask[];
  if (tasks.length === 0) return empty;

  const completionWhere = scope
    ? ` AND hc.center_id IN (${scope.map(() => "?").join(",")})`
    : "";
  const completionRows = db
    .prepare(
      `SELECT hc.task_id, hc.completed_on, hc.user_id, u.name AS user_name, hc.photo, hc.signature, hc.zone_verified
         FROM hygiene_completions hc LEFT JOIN users u ON u.id = hc.user_id
        WHERE hc.completed_on BETWEEN ? AND ?${completionWhere}
        ORDER BY hc.id`
    )
    .all(firstDay, lastDay, ...(scope ?? [])) as {
    task_id: number;
    completed_on: string;
    user_id: number | null;
    user_name: string | null;
    photo: string;
    signature: string;
    zone_verified: number;
  }[];
  const completionsByTask = new Map<number, Map<string, CompletionInfo>>();
  for (const row of completionRows) {
    let map = completionsByTask.get(row.task_id);
    if (!map) {
      map = new Map();
      completionsByTask.set(row.task_id, map);
    }
    map.set(row.completed_on, {
      userId: row.user_id ?? 0,
      userName: row.user_name || "Usuario",
      photo: Boolean(row.photo),
      signature: Boolean(row.signature),
      zoneVerified: row.zone_verified === 1
    });
  }

  const overrideWhere = scope
    ? ` AND t.center_id IN (${scope.map(() => "?").join(",")})`
    : "";
  const overrideRows = db
    .prepare(
      `SELECT o.task_id, o.dia, o.incluido FROM hygiene_day_overrides o
         JOIN hygiene_tasks t ON t.id = o.task_id
        WHERE o.dia BETWEEN ? AND ?${overrideWhere}`
    )
    .all(firstDay, lastDay, ...(scope ?? [])) as { task_id: number; dia: string; incluido: number }[];
  const overridesByTask = new Map<number, DayOverride[]>();
  for (const row of overrideRows) {
    const list = overridesByTask.get(row.task_id) ?? [];
    list.push({ dia: row.dia, incluido: row.incluido });
    overridesByTask.set(row.task_id, list);
  }

  const items: HygieneTaskCalc[] = tasks.map((task) => {
    const baseDates = scheduledDatesInMonth(task, monthRef);
    const dates = scheduledDatesWithOverrides(task, monthRef, overridesByTask.get(task.id) ?? []);
    const done = completionsByTask.get(task.id) ?? new Map<string, CompletionInfo>();
    const vencidos = dates.filter((d) => d <= todayKey).length;
    const hechos = dates.filter((d) => done.has(d)).length;
    const hechosVencidos = dates.filter((d) => d <= todayKey && done.has(d)).length;
    return {
      task,
      dates,
      baseDates,
      done,
      programados: dates.length,
      vencidos,
      hechos,
      hechosVencidos,
      pendientes: vencidos - hechosVencidos,
      porcentaje: vencidos > 0 ? Math.round((hechosVencidos / vencidos) * 100) : null
    };
  });

  const totals = emptySummary();
  const centerMap = new Map<number, HygieneSummary>();
  const zoneMap = new Map<string, HygieneZoneSummary>();
  const shiftMap = new Map<string, ReturnType<typeof emptySummary>>();
  for (const item of items) {
    const t = item.task;
    totals.programados += item.programados;
    totals.vencidos += item.vencidos;
    totals.hechos += item.hechos;
    totals.hechosVencidos += item.hechosVencidos;
    totals.pendientes += item.pendientes;

    let center = centerMap.get(t.center_id);
    if (!center) {
      center = {
        centerId: t.center_id,
        centerCode: t.center_code ?? "",
        centerName: t.center_name ?? "",
        ...emptySummary()
      };
      centerMap.set(t.center_id, center);
    }
    center.programados += item.programados;
    center.vencidos += item.vencidos;
    center.hechos += item.hechos;
    center.hechosVencidos += item.hechosVencidos;
    center.pendientes += item.pendientes;

    const key = `${t.zone || "Sin zona"}${t.subzone ? ` / ${t.subzone}` : ""}`;
    let zone = zoneMap.get(key);
    if (!zone) {
      zone = { key, ...emptySummary() };
      zoneMap.set(key, zone);
    }
    zone.programados += item.programados;
    zone.vencidos += item.vencidos;
    zone.hechos += item.hechos;
    zone.hechosVencidos += item.hechosVencidos;
    zone.pendientes += item.pendientes;

    let shift = shiftMap.get(t.shift);
    if (!shift) {
      shift = emptySummary();
      shiftMap.set(t.shift, shift);
    }
    shift.programados += item.programados;
    shift.vencidos += item.vencidos;
    shift.hechos += item.hechos;
    shift.hechosVencidos += item.hechosVencidos;
    shift.pendientes += item.pendientes;
  }

  return {
    monthRef,
    firstDay,
    lastDay,
    today: todayKey,
    items,
    totals: withPercent(totals),
    byCenter: [...centerMap.values()]
      .map(withPercent)
      .sort((a, b) => a.centerCode.localeCompare(b.centerCode, "es")),
    byShift: SHIFTS.map((s) => ({
      ...s,
      ...withPercent(shiftMap.get(s.key) ?? emptySummary())
    })),
    byZone: [...zoneMap.values()]
      .map(withPercent)
      .sort((a, b) => b.programados - a.programados || a.key.localeCompare(b.key, "es"))
  };
}

export function currentMonthRef(now = new Date()): MonthRef {
  return { year: now.getFullYear(), month0: now.getMonth() };
}

/** Last months of compliance, ending with the current month. */
export function hygieneTrend(scope: number[] | null, months = 6, now = new Date()) {
  const out: { key: string; label: string; programados: number; vencidos: number; hechos: number; pendientes: number; porcentaje: number | null }[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const ref: MonthRef = { year: now.getFullYear(), month0: now.getMonth() - i };
    while (ref.month0 < 0) {
      ref.month0 += 12;
      ref.year -= 1;
    }
    const data = loadHygieneMonth(scope, ref, now);
    out.push({
      key: `${ref.year}-${String(ref.month0 + 1).padStart(2, "0")}`,
      label: monthLabel(ref.year, ref.month0),
      programados: data.totals.programados,
      vencidos: data.totals.vencidos,
      hechos: data.totals.hechos,
      pendientes: data.totals.pendientes,
      porcentaje: data.totals.porcentaje
    });
  }
  return out;
}

/** Tasks with pending days up to today (month to date). */
export function overdueHygieneTasks(scope: number[] | null, monthRef: MonthRef, now = new Date(), limit = 50) {
  const data = loadHygieneMonth(scope, monthRef, now);
  const rows: { task: HygieneTask; overdueDates: string[] }[] = [];
  for (const item of data.items) {
    const dates = item.dates.filter((d) => d <= data.today && !item.done.has(d));
    if (dates.length > 0) rows.push({ task: item.task, overdueDates: dates });
  }
  return rows.sort((a, b) => b.overdueDates.length - a.overdueDates.length).slice(0, limit);
}
