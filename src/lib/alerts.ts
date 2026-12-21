import { db } from "./db";
import { centerScope, centerPlaceholders } from "./auth";
import { TRAINING_SELECT } from "./trainings";
import { MACHINE_SELECT } from "./machines";
import { logError } from "./errors";
import { currentMonthRef, loadHygieneMonth } from "./hygieneStats";
import type { Machine, OperatorTraining, SessionUser } from "./types";

export type AlertGroup = { key: string; title: string; detail: string; rows: { text: string; href: string }[] };

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.ALERT_EMAIL_FROM && process.env.ALERT_EMAIL_TO);
}

export function telegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
}

export async function sendTelegram(text: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return false;
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 3900), disable_web_page_preview: true })
    });
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      logError(`Telegram respondió ${response.status}: ${body.slice(0, 300)}`, "/avisos", "Telegram");
      return false;
    }
    return true;
  } catch (error) {
    logError("No se pudo enviar el mensaje de Telegram: " + (error as Error).message, "/avisos", "Telegram");
    return false;
  }
}

/** Monthly compliance of each center, for the comparison panel. */
export function hygieneComparison(scope: number[] | null) {
  return loadHygieneMonth(scope, currentMonthRef()).byCenter;
}

export async function sendEmail(to: string | string[], subject: string, html: string): Promise<boolean> {
  if (!process.env.RESEND_API_KEY || !process.env.ALERT_EMAIL_FROM) return false;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: process.env.ALERT_EMAIL_FROM,
        to: Array.isArray(to) ? to : [to],
        subject,
        html
      })
    });
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      logError(`El servicio de correo respondió ${response.status}: ${text.slice(0, 300)}`, "/avisos", "Correo");
      return false;
    }
    return true;
  } catch (error) {
    logError("No se pudo enviar el correo: " + (error as Error).message, "/avisos", "Correo");
    return false;
  }
}

/** Collect every alert. scope null = all centers. */
export function collectAlerts(scope: number[] | null): AlertGroup[] {
  const ph = scope ? centerPlaceholders(scope) : "";
  if (scope && scope.length === 0) return [];

  const trainingWhere = scope
    ? `WHERE o.active = 1 AND ot.completed_date <> '' AND tt.validity_months IS NOT NULL AND o.center_id IN (${ph}) AND CAST(julianday(date(ot.completed_date, '+' || tt.validity_months || ' months')) - julianday(date('now')) AS INTEGER) <= 30 ORDER BY days_until_expiry ASC`
    : `WHERE o.active = 1 AND ot.completed_date <> '' AND tt.validity_months IS NOT NULL AND CAST(julianday(date(ot.completed_date, '+' || tt.validity_months || ' months')) - julianday(date('now')) AS INTEGER) <= 30 ORDER BY days_until_expiry ASC`;
  const trainings = db.prepare(TRAINING_SELECT + trainingWhere).all(...(scope ?? [])) as OperatorTraining[];

  const lowStock = (scope
    ? db.prepare(
        `SELECT m.id, m.center_id, m.code, m.name, m.unit, m.stock_fabrica, m.stock_empresa, m.min_stock, c.code AS center_code, c.name AS center_name
           FROM materials m JOIN centers c ON c.id = m.center_id
          WHERE m.active = 1 AND m.min_stock > 0 AND (m.stock_fabrica + m.stock_empresa) <= m.min_stock AND m.center_id IN (${ph})
          ORDER BY c.code, m.code`
      ).all(...scope)
    : db.prepare(
        `SELECT m.id, m.center_id, m.code, m.name, m.unit, m.stock_fabrica, m.stock_empresa, m.min_stock, c.code AS center_code, c.name AS center_name
           FROM materials m JOIN centers c ON c.id = m.center_id
          WHERE m.active = 1 AND m.min_stock > 0 AND (m.stock_fabrica + m.stock_empresa) <= m.min_stock
          ORDER BY c.code, m.code`
      ).all()) as { id: number; center_id: number; code: string; name: string; unit: string; stock_fabrica: number; stock_empresa: number; min_stock: number; center_code: string; center_name: string }[];

  const lots = (scope
    ? db.prepare(
        `SELECT sl.id, sl.lot, sl.expires_on, sl.quantity, m.code, m.name, m.unit, c.code AS center_code
           FROM stock_lots sl JOIN materials m ON m.id = sl.material_id JOIN centers c ON c.id = sl.center_id
          WHERE sl.expires_on <> '' AND sl.expires_on <= date('now', '+30 days') AND sl.center_id IN (${ph})
          ORDER BY sl.expires_on`
      ).all(...scope)
    : db.prepare(
        `SELECT sl.id, sl.lot, sl.expires_on, sl.quantity, m.code, m.name, m.unit, c.code AS center_code
           FROM stock_lots sl JOIN materials m ON m.id = sl.material_id JOIN centers c ON c.id = sl.center_id
          WHERE sl.expires_on <> '' AND sl.expires_on <= date('now', '+30 days')
          ORDER BY sl.expires_on`
      ).all()) as { id: number; lot: string; expires_on: string; quantity: number; code: string; name: string; unit: string; center_code: string }[];

  const orders = (scope
    ? db.prepare(
        `SELECT po.id, po.code, c.code AS center_code, p.name AS provider_name, po.created_at
           FROM purchase_orders po JOIN centers c ON c.id = po.center_id JOIN providers p ON p.id = po.provider_id
          WHERE po.status = 'pendiente' AND po.center_id IN (${ph}) ORDER BY po.created_at DESC`
      ).all(...scope)
    : db.prepare(
        `SELECT po.id, po.code, c.code AS center_code, p.name AS provider_name, po.created_at
           FROM purchase_orders po JOIN centers c ON c.id = po.center_id JOIN providers p ON p.id = po.provider_id
          WHERE po.status = 'pendiente' ORDER BY po.created_at DESC`
      ).all()) as { id: number; code: string; center_code: string; provider_name: string; created_at: string }[];

  const maintenanceWhere = scope
    ? `${MACHINE_SELECT} WHERE m.active = 1 AND m.center_id IN (${ph}) AND m.next_maintenance_date <> '' AND m.next_maintenance_date <= date('now', '+7 days') ORDER BY m.next_maintenance_date`
    : `${MACHINE_SELECT} WHERE m.active = 1 AND m.next_maintenance_date <> '' AND m.next_maintenance_date <= date('now', '+7 days') ORDER BY m.next_maintenance_date`;
  const machines = db.prepare(maintenanceWhere).all(...(scope ?? [])) as Machine[];

  const hygieneMonth = loadHygieneMonth(scope, currentMonthRef());
  const hygieneOverdue: { text: string; href: string }[] = [];
  for (const item of hygieneMonth.items) {
    const pendingLines = item.dates.filter((d) => d <= hygieneMonth.today && !item.done.has(d));
    if (pendingLines.length === 0) continue;
    const t = item.task;
    hygieneOverdue.push({
      text: `${t.center_code} · ${t.title}${t.zone ? ` (${t.zone})` : ""} — ${pendingLines.length} ${pendingLines.length === 1 ? "día vencido" : "días vencidos"}`,
      href: `/plan-higiene?centro=${t.center_id}&mes=${hygieneMonth.firstDay.slice(0, 7)}&vista=cumplimiento`
    });
  }
  hygieneOverdue.sort((a, b) => b.text.localeCompare(a.text));

  return [
    {
      key: "training",
      title: "Formaciones que caducan",
      detail: "Caducan en 30 días o ya caducaron.",
      rows: trainings.map((t) => ({
        text: `${t.operator_name} · ${t.training_name} — ${t.days_until_expiry !== null && t.days_until_expiry !== undefined && t.days_until_expiry < 0 ? "caducada" : "caduca pronto"}${t.expires_at ? ` (${t.expires_at})` : ""} · ${t.center_code ?? ""}`,
        href: `/operarios/${t.operator_id}`
      }))
    },
    {
      key: "low-stock",
      title: "Material bajo mínimo",
      detail: "Stock total igual o menor que el mínimo.",
      rows: lowStock.map((m) => {
        const suggested = Math.max(1, m.min_stock * 2 - (m.stock_fabrica + m.stock_empresa));
        return {
          text: `${m.center_code} · ${m.code} · ${m.name} — quedan ${m.stock_fabrica + m.stock_empresa} ${m.unit} (mínimo ${m.min_stock}). Pedir ${suggested}`,
          href: `/pedidos/nuevo?centro=${m.center_id}&material=${m.id}&cantidad=${suggested}`
        };
      })
    },
    {
      key: "lots",
      title: "Lotes caducados o a punto de caducar",
      detail: "Lotes con fecha de caducidad vencida o en los próximos 30 días.",
      rows: lots.map((l) => ({
        text: `${l.center_code} · ${l.code} · ${l.name}${l.lot ? ` (lote ${l.lot})` : ""} — caduca ${l.expires_on}${l.expires_on < new Date().toISOString().slice(0, 10) ? " (caducado)" : ""} · ${l.quantity} ${l.unit}`,
        href: "/stock"
      }))
    },
    {
      key: "orders",
      title: "Pedidos pendientes",
      detail: "Pedidos aún no recibidos.",
      rows: orders.map((o) => ({
        text: `${o.center_code} · ${o.code} · ${o.provider_name} (${o.created_at.slice(0, 10)})`,
        href: `/pedidos/${o.id}`
      }))
    },
    {
      key: "maintenance",
      title: "Mantenimiento de máquinas",
      detail: "Mantenimiento vencido o en los próximos 7 días.",
      rows: machines.map((m) => ({
        text: `${m.center_code} · ${m.code} ${[m.brand, m.model].filter(Boolean).join(" ")} — ${m.next_maintenance_date <= new Date().toISOString().slice(0, 10) ? "vencido" : "próximo"}: ${m.next_maintenance_date}`,
        href: `/maquinas/${m.id}`
      }))
    },
    {
      key: "hygiene",
      title: "Limpieza: faenas vencidas",
      detail: "Días programados hasta hoy sin marcar, en el mes actual. Incluye la comparativa entre centros.",
      rows: hygieneOverdue
    }
  ];
}

export function alertsForUser(user: SessionUser): AlertGroup[] {
  return collectAlerts(centerScope(user));
}

function alertsHtml(groups: AlertGroup[]): string {
  const parts: string[] = ['<h2>Avisos de la suite</h2>'];
  for (const group of groups) {
    if (group.rows.length === 0) continue;
    parts.push(`<h3>${group.title} (${group.rows.length})</h3><ul>`);
    for (const row of group.rows) parts.push(`<li>${row.text.replace(/</g, "&lt;")}</li>`);
    parts.push("</ul>");
  }
  if (parts.length === 1) parts.push("<p>No hay avisos pendientes.</p>");
  return parts.join("");
}

/** Send the daily alerts by email (Resend) and/or Telegram when their keys are set. */
export async function sendAlertEmail(): Promise<{ ok: boolean; message: string }> {
  const hasEmail = emailConfigured();
  const hasTelegram = telegramConfigured();
  if (!hasEmail && !hasTelegram) {
    return {
      ok: false,
      message: "Falta el correo o Telegram. Añade RESEND_API_KEY, ALERT_EMAIL_FROM y ALERT_EMAIL_TO, o TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID en Settings → Project settings → Secrets."
    };
  }
  const groups = collectAlerts(null);
  const total = groups.reduce((sum, g) => sum + g.rows.length, 0);
  if (total === 0) return { ok: true, message: "No hay avisos pendientes. No se envió ningún aviso." };
  const channels: string[] = [];
  const errors: string[] = [];

  if (hasEmail) {
    const to = (process.env.ALERT_EMAIL_TO ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const ok = await sendEmail(to, `Avisos: ${total} pendientes`, alertsHtml(groups));
    if (ok) channels.push(`correo (${to.join(", ")})`);
    else errors.push("correo");
  }
  if (hasTelegram) {
    const lines = [`Avisos de la suite: ${total} pendientes`];
    for (const group of groups) {
      if (group.rows.length === 0) continue;
      lines.push(`\n${group.title} (${group.rows.length})`);
      for (const row of group.rows.slice(0, 8)) lines.push(`- ${row.text}`);
      if (group.rows.length > 8) lines.push(`… y ${group.rows.length - 8} más`);
    }
    const ok = await sendTelegram(lines.join("\n"));
    if (ok) channels.push("Telegram");
    else errors.push("Telegram");
  }

  if (errors.length > 0) {
    return {
      ok: false,
      message: `No se pudo enviar por ${errors.join(" y ")}. Revisa las claves y el remitente.${channels.length ? ` Enviado por ${channels.join(", ")}.` : ""}`
    };
  }
  return { ok: true, message: `Avisos enviados por ${channels.join(" y ")}.` };
}
