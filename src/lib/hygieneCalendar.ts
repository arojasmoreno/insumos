import type { HygieneTask } from "./types";

const MONTH_NAMES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre"
];

const WEEKDAY_LETTERS = ["D", "L", "M", "X", "J", "V", "S"];

export type MonthRef = { year: number; month0: number };

/** "2026-11" */
export function monthKey(year: number, month0: number): string {
  return `${year}-${String(month0 + 1).padStart(2, "0")}`;
}

export function parseMonthKey(raw: string | undefined | null): MonthRef | null {
  if (!raw) return null;
  const m = /^(\d{4})-(\d{1,2})$/.exec(raw.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month0 = Number(m[2]) - 1;
  if (!Number.isFinite(year) || month0 < 0 || month0 > 11) return null;
  return { year, month0 };
}

/** "Noviembre 2026" */
export function monthLabel(year: number, month0: number): string {
  const name = MONTH_NAMES[month0] ?? "";
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`;
}

export function daysInMonth(year: number, month0: number): number {
  return new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
}

/** "2026-11-07" */
export function isoDate(year: number, month0: number, day: number): string {
  return `${year}-${String(month0 + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** D, L, M, X, J, V, S for a YYYY-MM-DD date. */
export function weekdayLetter(date: string): string {
  const time = toUtc(date);
  if (time === null) return "";
  return WEEKDAY_LETTERS[new Date(time).getUTCDay()];
}

export function isWeekend(date: string): boolean {
  const time = toUtc(date);
  if (time === null) return false;
  const day = new Date(time).getUTCDay();
  return day === 0 || day === 6;
}

export function todayIso(now = new Date()): string {
  return isoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

export function prevMonth(ref: MonthRef): MonthRef {
  return ref.month0 === 0 ? { year: ref.year - 1, month0: 11 } : { year: ref.year, month0: ref.month0 - 1 };
}

export function nextMonth(ref: MonthRef): MonthRef {
  return ref.month0 === 11 ? { year: ref.year + 1, month0: 0 } : { year: ref.year, month0: ref.month0 + 1 };
}

function toUtc(value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? "").trim());
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/**
 * Days between two runs. Imported plans always carry FRECUENCIA_CALCULO.
 * When it is missing, use the catalog frequency (quantity + unit).
 */
export function effectiveFrequencyDays(task: Pick<HygieneTask, "frequency_days" | "quantity" | "unit">): number {
  const days = Math.trunc(task.frequency_days ?? 0);
  if (days > 0) return days;
  const quantity = Math.max(1, Math.trunc(task.quantity ?? 0));
  if (!quantity) return 0;
  switch (task.unit) {
    case "dias":
      return quantity;
    case "semanas":
      return quantity * 7;
    case "meses":
      return quantity * 30;
    case "anos":
      return quantity * 365;
    default:
      return 0;
  }
}

/**
 * The task starts on its FECHA_INICIO. If that date is missing, it starts on
 * the first day of the month in which it was added. The last done date is not
 * used, so marking a task does not move the rest of the calendar.
 */
export function scheduleAnchor(task: Pick<HygieneTask, "start_date" | "created_at">): string {
  if (task.start_date && toUtc(task.start_date) !== null) return task.start_date.slice(0, 10);
  const created = String(task.created_at ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(created) ? `${created.slice(0, 7)}-01` : "";
}

/** All scheduled dates of a task inside one month, as YYYY-MM-DD. */
export function scheduledDatesInMonth(
  task: Pick<HygieneTask, "frequency_days" | "quantity" | "unit" | "start_date" | "created_at">,
  ref: MonthRef
): string[] {
  const days = effectiveFrequencyDays(task);
  const anchor = toUtc(scheduleAnchor(task));
  if (days <= 0 || anchor === null) return [];

  const step = days * 86400000;
  const start = Date.UTC(ref.year, ref.month0, 1);
  const end = Date.UTC(ref.year, ref.month0 + 1, 0);
  const dates: string[] = [];
  let time = anchor + Math.ceil((start - anchor) / step) * step;
  if (!Number.isFinite(time)) return [];
  if (time < start) time += step;
  while (time <= end) {
    dates.push(new Date(time).toISOString().slice(0, 10));
    time += step;
  }
  return dates;
}

export type DayOverride = { dia: string; incluido: number };

/**
 * Scheduled dates of a task inside one month, including manual changes made in
 * the calendar (Planificar): extra days and removed days.
 */
export function scheduledDatesWithOverrides(
  task: Pick<HygieneTask, "frequency_days" | "quantity" | "unit" | "start_date" | "created_at">,
  ref: MonthRef,
  overrides: DayOverride[]
): string[] {
  const dates = new Set(scheduledDatesInMonth(task, ref));
  const prefix = `${ref.year}-${String(ref.month0 + 1).padStart(2, "0")}-`;
  for (const row of overrides) {
    if (!row.dia.startsWith(prefix)) continue;
    if (row.incluido) dates.add(row.dia.slice(0, 10));
    else dates.delete(row.dia.slice(0, 10));
  }
  return [...dates].sort();
}

export const SHIFT_SHORT_LABEL: Record<string, string> = {
  manana: "día",
  tarde: "tarde",
  noche: "noche"
};
