import { db } from "./db";
import { centerScope, centerPlaceholders } from "./auth";
import { TRAINING_SELECT } from "./trainings";
import { MACHINE_SELECT } from "./machines";
import type {
  HygieneShift,
  HygieneTask,
  Machine,
  OperatorTraining,
  SessionUser,
} from "./types";

export type TodayItem = {
  kind: "training" | "low-stock" | "order" | "machine" | "form" | "hygiene";
  title: string;
  detail: string;
  href: string;
  urgent: boolean;
};

const MONTHS = [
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
  "diciembre",
];

const WEEKDAYS = [
  "domingo",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
];

/** "2027-01-03" → "3 de enero de 2027". Empty → "". */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!m) return value;
  const day = Number(m[3]);
  const month = MONTHS[Number(m[2]) - 1] ?? "";
  return `${day} de ${month} de ${m[1]}`;
}

export function expiryText(daysUntil: number | null | undefined, expiresAt: string | null | undefined): string {
  const date = formatDate(expiresAt ?? "");
  if (daysUntil === null || daysUntil === undefined) return date ? `vence el ${date}` : "";
  if (daysUntil < 0) {
    const n = Math.abs(daysUntil);
    return `caducó hace ${n} ${n === 1 ? "día" : "días"}${date ? ` (el ${date})` : ""}`;
  }
  if (daysUntil === 0) return `caduca hoy${date ? `, ${date}` : ""}`;
  if (daysUntil === 1) return `caduca mañana${date ? `, ${date}` : ""}`;
  return `caduca en ${daysUntil} días${date ? `, el ${date}` : ""}`;
}

export function todayLabel(now = new Date()): string {
  const weekday = WEEKDAYS[now.getDay()];
  return `${weekday} ${now.getDate()} de ${MONTHS[now.getMonth()]} de ${now.getFullYear()}`;
}

function countRows(sql: string, params: unknown[] = []): number {
  const row = db.prepare(sql).get(...params) as { total: number } | undefined;
  return row?.total ?? 0;
}

export type TodayLists = {
  training: OperatorTraining[];
  lowStock: { id: number; code: string; name: string; center_code: string; unit: string; stock_fabrica: number; stock_empresa: number; min_stock: number }[];
  orders: { id: number; code: string; center_code: string; provider_name: string }[];
  machines: Machine[];
  formsPendingUserId: number | null;
  hygieneToday: HygieneTask[];
};

/**
 * All the "you need to act today" lists for the current user.
 * Scope comes from centerScope (null = admin, all centers).
 */
export function getTodayLists(user: SessionUser): TodayLists {
  const scope = centerScope(user);
  const ph = scope ? centerPlaceholders(scope) : "";
  const canSee = scope === null || (scope !== undefined && scope.length > 0);

  let training: OperatorTraining[] = [];
  if (canSee && user.role !== "user") {
    const where =
      scope === null
        ? "WHERE o.active = 1 AND ot.completed_date <> '' AND tt.validity_months IS NOT NULL AND CAST(julianday(date(ot.completed_date, '+' || tt.validity_months || ' months')) - julianday(date('now')) AS INTEGER) <= 30 ORDER BY days_until_expiry ASC"
        : `WHERE o.active = 1 AND ot.completed_date <> '' AND tt.validity_months IS NOT NULL AND o.center_id IN (${ph}) AND CAST(julianday(date(ot.completed_date, '+' || tt.validity_months || ' months')) - julianday(date('now')) AS INTEGER) <= 30 ORDER BY days_until_expiry ASC`;
    training = db.prepare(TRAINING_SELECT + where).all(...(scope ?? [])) as OperatorTraining[];
  }

  const lowStock = !canSee
    ? []
    : scope === null
      ? (db.prepare(
          `SELECT m.id, m.code, m.name, m.unit, m.center_id, m.stock_fabrica, m.stock_empresa, m.min_stock,
                  c.code AS center_code
             FROM materials m JOIN centers c ON c.id = m.center_id
            WHERE m.active = 1 AND m.min_stock > 0 AND (m.stock_fabrica + m.stock_empresa) <= m.min_stock
            ORDER BY c.code, m.code`
        ).all() as TodayLists["lowStock"])
      : (db.prepare(
          `SELECT m.id, m.code, m.name, m.unit, m.center_id, m.stock_fabrica, m.stock_empresa, m.min_stock,
                  c.code AS center_code
             FROM materials m JOIN centers c ON c.id = m.center_id
            WHERE m.active = 1 AND m.min_stock > 0 AND (m.stock_fabrica + m.stock_empresa) <= m.min_stock
              AND m.center_id IN (${ph})
            ORDER BY c.code, m.code`
        ).all(...scope) as TodayLists["lowStock"]);

  const orders = !canSee
    ? []
    : scope === null
      ? (db.prepare(
          `SELECT po.id, po.code, c.code AS center_code, p.name AS provider_name
             FROM purchase_orders po
             JOIN centers c ON c.id = po.center_id
             JOIN providers p ON p.id = po.provider_id
            WHERE po.status = 'pendiente'
            ORDER BY po.created_at DESC LIMIT 10`
        ).all() as TodayLists["orders"])
      : (db.prepare(
          `SELECT po.id, po.code, c.code AS center_code, p.name AS provider_name
             FROM purchase_orders po
             JOIN centers c ON c.id = po.center_id
             JOIN providers p ON p.id = po.provider_id
            WHERE po.status = 'pendiente' AND po.center_id IN (${ph})
            ORDER BY po.created_at DESC LIMIT 10`
        ).all(...scope) as TodayLists["orders"]);

  const machines = !canSee
    ? []
    : scope === null
      ? (db.prepare(`${MACHINE_SELECT} WHERE m.active = 1 AND m.next_maintenance_date <> '' AND m.next_maintenance_date <= date('now') ORDER BY m.next_maintenance_date`).all() as Machine[])
      : (db.prepare(`${MACHINE_SELECT} WHERE m.active = 1 AND m.center_id IN (${ph}) AND m.next_maintenance_date <> '' AND m.next_maintenance_date <= date('now') ORDER BY m.next_maintenance_date`).all(...scope) as Machine[]);

  const formsPendingUserId = user.role === "user" ? user.id : null;

  const hygieneToday = !canSee
    ? []
    : buildHygieneToday(scope, ph);

  return { training, lowStock, orders, machines, formsPendingUserId, hygieneToday };
}

/**
 * Tasks that fall due today. A task is due when the number of days since
 * 2026-01-01 (a fixed Thursday) is a multiple of its frequency in days.
 * Frequency units: dias → quantity days; semanas → quantity*7 days;
 * meses/anos → calendar months/years from the anchor date.
 */
function buildHygieneToday(scope: number[] | null, ph: string): HygieneTask[] {
  if (scope !== null && scope.length === 0) return [];
  const sql = `
    SELECT t.id, t.center_id, t.plan_id, t.frequency_id, t.shift, t.code, t.title, t.description,
           t.zone, t.subzone, t.element, t.task_type, t.zone_type, t.frequency_days, t.frequency_info,
           t.estimated_minutes, t.factor, t.auditable, t.start_date, t.last_date,
           CASE WHEN t.last_date <> '' AND t.frequency_days > 0 THEN date(t.last_date, '+' || t.frequency_days || ' days') ELSE NULL END AS next_date,
           CASE WHEN t.frequency_days > 0 THEN ROUND(t.estimated_minutes * t.factor * 7.0 / t.frequency_days / 60.0, 2) ELSE 0 END AS hours_week,
           t.notes, t.sort_order, t.active, t.created_at,
           c.code AS center_code, c.name AS center_name,
           p.name AS plan_name,
           f.code AS frequency_code, f.name AS frequency_name, f.quantity, f.unit,
           (SELECT GROUP_CONCAT(COALESCE(u.name, 'Usuario')) FROM hygiene_completions hc
              LEFT JOIN users u ON u.id = hc.user_id
             WHERE hc.task_id = t.id AND hc.completed_on = date('now')) AS done_by,
           (SELECT COUNT(*) FROM hygiene_completions hc WHERE hc.task_id = t.id AND hc.completed_on = date('now')) AS done_today
      FROM hygiene_tasks t
      JOIN centers c ON c.id = t.center_id
      LEFT JOIN hygiene_plans p ON p.id = t.plan_id
      JOIN hygiene_frequencies f ON f.id = t.frequency_id
     WHERE t.active = 1
       ${scope === null ? "" : `AND t.center_id IN (${ph})`}
     ORDER BY t.shift, t.sort_order, t.title`;
  const rows = db.prepare(sql).all(...(scope ?? [])) as HygieneTask[];

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const anchor = new Date(2026, 0, 1);
  const diffDays = Math.floor((today.getTime() - anchor.getTime()) / 86400000);

  return rows.filter((t) => {
    if (t.frequency_days && t.frequency_days > 0 && (t.last_date ?? "") !== "") {
      return t.next_date !== null && t.next_date !== undefined && String(t.next_date) <= todayString(today);
    }
    return isDueToday(t, diffDays, today, anchor);
  });
}

function todayString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function isDueToday(
  task: { quantity?: number; unit?: string },
  diffDays: number,
  today: Date,
  anchor: Date
): boolean {
  const q = Math.max(1, Math.trunc(task.quantity ?? 1));
  const unit = task.unit ?? "dias";
  if (unit === "dias") return diffDays % q === 0;
  if (unit === "semanas") return diffDays % (q * 7) === 0;
  if (unit === "meses") {
    const months = (today.getFullYear() - anchor.getFullYear()) * 12 + (today.getMonth() - anchor.getMonth());
    return months % q === 0 && today.getDate() === anchor.getDate();
  }
  if (unit === "anos") {
    const years = today.getFullYear() - anchor.getFullYear();
    return years % q === 0 && today.getMonth() === anchor.getMonth() && today.getDate() === anchor.getDate();
  }
  return diffDays % q === 0;
}

export function hygieneTodayByShift(tasks: HygieneTask[]): Record<HygieneShift, HygieneTask[]> {
  const out: Record<HygieneShift, HygieneTask[]> = { manana: [], tarde: [], noche: [] };
  for (const t of tasks) {
    if (t.shift in out) out[t.shift].push(t);
  }
  return out;
}

export function pendingOrdersCount(user: SessionUser): number {
  const scope = centerScope(user);
  if (scope === null) return countRows("SELECT COUNT(*) AS total FROM purchase_orders WHERE status = 'pendiente'");
  if (!scope.length) return 0;
  return countRows(`SELECT COUNT(*) AS total FROM purchase_orders WHERE status = 'pendiente' AND center_id IN (${centerPlaceholders(scope)})`, scope);
}

export function myOpenLoansCount(user: SessionUser): number {
  return countRows("SELECT COUNT(*) AS total FROM machine_loans WHERE user_id = ? AND returned_at IS NULL", [user.id]);
}
