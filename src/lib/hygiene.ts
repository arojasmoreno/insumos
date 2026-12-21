import { normalizeHeader } from "./excel";
import type { FrequencyUnit, HygieneShift } from "./types";

export const FREQ_CODES = ["d", "2d", "3d", "s", "2s", "m", "2m", "3m", "4m", "6m", "8m", "a", "2a", "3a", "5a"] as const;

export function frequencyLabel(code: string, name?: string | null, quantity?: number | null, unit?: FrequencyUnit | null): string {
  if (name) return name;
  const byCode: Record<string, string> = {
    d: "Diaria",
    "2d": "Cada 2 días",
    "3d": "Cada 3 días",
    s: "Semanal",
    "2s": "Cada 2 semanas (quincenal)",
    m: "Mensual",
    "2m": "Bimestral",
    "3m": "Trimestral",
    "4m": "Cuatrimestral",
    "6m": "Semestral",
    "8m": "Cada 8 meses",
    a: "Anual",
    "2a": "Bianual",
    "3a": "Cada 3 años",
    "5a": "Cada 5 años"
  };
  if (byCode[code]) return byCode[code];
  if (quantity && unit) return `${quantity} ${unit}`;
  return code;
}

/** True when the frequency is longer than monthly: 2m, 3m, 4m, 6m, 8m, a, 2a. */
export function isExtraFrequency(code: string): boolean {
  return ["2m", "3m", "4m", "6m", "8m", "a", "2a", "3a", "5a"].includes(code.toLowerCase().trim());
}

export function isExtraTask(row: { frequency_code?: string | null; quantity?: number | null; unit?: string | null }): boolean {
  if (row.frequency_code && isExtraFrequency(String(row.frequency_code))) return true;
  const unit = row.unit ?? "";
  const q = row.quantity ?? 0;
  if (unit === "anos") return q >= 1;
  if (unit === "meses") return q > 1;
  return false;
}

export function normalizeFrequencyCode(raw: string): string {
  let v = raw.trim().toLowerCase();
  v = v.replace(/\s+/g, "");
  // Short codes from FRECUENCIA_INFO, for example 2S, 6M or A.
  const shortCodes: Record<string, string> = {
    d: "d",
    "1d": "d",
    "2d": "2d",
    "3d": "3d",
    s: "s",
    "1s": "s",
    "2s": "2s",
    m: "m",
    "1m": "m",
    "2m": "2m",
    "3m": "3m",
    "4m": "4m",
    "6m": "6m",
    "8m": "8m",
    a: "a",
    "1a": "a",
    "2a": "2a",
    "3a": "3a",
    "5a": "5a"
  };
  if (shortCodes[v]) return shortCodes[v];
  // Long words from Excel, e.g. "diaria", "semanal", "mensual", "anual", "bianual".
  const words: Record<string, string> = {
    diaria: "d",
    diario: "d",
    "2dias": "2d",
    "2dias.": "2d",
    cadadosdias: "2d",
    "3dias": "3d",
    semanal: "s",
    semana: "s",
    "1s": "s",
    quincenal: "2s",
    "2semanas": "2s",
    mensual: "m",
    mes: "m",
    "1m": "m",
    bimestral: "2m",
    "2meses": "2m",
    trimestral: "3m",
    "3meses": "3m",
    cuatrimestral: "4m",
    "4meses": "4m",
    semestral: "6m",
    "6meses": "6m",
    "8meses": "8m",
    anual: "a",
    ano: "a",
    "1a": "a",
    bianual: "2a",
    "2anos": "2a",
    "2ano": "2a",
    "3anos": "3a",
    "3ano": "3a",
    "5anos": "5a",
    "5ano": "5a"
  };
  const squashed = normalizeHeader(v).replace(/_/g, "");
  if (words[squashed]) return words[squashed];
  if (words[v]) return words[v];
  return v.replace(/\.$/, "").replace(/^0+/, (m) => (m.length < v.length ? "" : m));
}

export function parseShift(raw: string): HygieneShift | null {
  const v = normalizeHeader(raw).replace(/_/g, " ").trim();
  if (["manana", "turno manana", "m", "dia", "turno dia", "d", "day", "diurno"].includes(v)) return "manana";
  if (["tarde", "turno tarde", "t"].includes(v)) return "tarde";
  if (["noche", "turno noche", "n"].includes(v)) return "noche";
  if (v.includes("manana") || v.includes("dia")) return "manana";
  if (v.includes("tarde")) return "tarde";
  if (v.includes("noche")) return "noche";
  return null;
}

/** Excel helpers for the hygiene plan columns. */
export function parseNumber(raw: string): number {
  const n = Number(String(raw).replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

export function parsePositiveInt(raw: string): number {
  const n = Number(String(raw).replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
}

export function parseAuditable(raw: string): number {
  const v = normalizeHeader(raw);
  if (["1", "si", "true", "x", "s", "auditable"].includes(v)) return 1;
  return 0;
}

/** True when the day, month and year form a real calendar date. */
function realDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/**
 * Accept dates such as 2026-01-15, 15/01/2026 or 15-01-2026.
 * Also accept a JavaScript Date from ExcelJS and an Excel serial number.
 * Return YYYY-MM-DD. Return "" when the value is empty or invalid.
 * Excel placeholder dates such as 00/00/0000 return "".
 */
export function parseExcelDate(raw: string | Date | number): string {
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? "" : raw.toISOString().slice(0, 10);
  }
  if (typeof raw === "number") {
    // Excel serial dates start at 1899-12-31 (serial 0). Serial 1 is 1900-01-01.
    if (!Number.isFinite(raw) || raw <= 0) return "";
    const d = new Date(Date.UTC(1899, 11, 30) + raw * 86400000);
    return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
  }
  const v = String(raw ?? "").trim();
  if (!v) return "";
  // ExcelJS can return formulas as Date text, for example HORAS_SEM cells.
  const jsDate = /^([A-Z][a-z]{2}) ([A-Z][a-z]{2}) (\d{1,2}) (\d{4}) /.exec(v);
  if (jsDate) {
    const months: Record<string, string> = { Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06", Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12" };
    const m = months[jsDate[2]];
    if (m) return `${jsDate[3]}-${m}-${jsDate[4]}`;
  }
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    if (!realDate(year, month, day)) return "";
    return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  }
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(v);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (!realDate(year, month, day)) return "";
    return `${dmy[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  return "";
}

/** Days between two runs for each catalog frequency code. */
const FREQ_DAYS: Record<string, number> = {
  d: 1,
  "2d": 2,
  "3d": 3,
  s: 7,
  "2s": 14,
  m: 30,
  "2m": 60,
  "3m": 91,
  "4m": 122,
  "6m": 183,
  "8m": 243,
  a: 365,
  "2a": 730,
  "3a": 1095,
  "5a": 1825
};

/** Days between two runs from one row of the frequencies table. */
export function frequencyDaysFromCatalog(freq: { code?: string | null; quantity?: number | null; unit?: string | null }): number {
  const code = String(freq.code ?? "").toLowerCase().trim();
  if (code && FREQ_DAYS[code]) return FREQ_DAYS[code];
  const quantity = Math.max(1, Math.trunc(Number(freq.quantity ?? 0)));
  if (!quantity) return 0;
  switch (freq.unit) {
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
 * Pick the nearest catalog frequency for a number of days.
 * Excel plans use 31, 61, 62, 91, 122, 182, 183... so a small difference is allowed.
 * Return "" when no frequency is close enough.
 */
export function frequencyCodeFromDays(days: number): string {
  if (!Number.isFinite(days) || days <= 0) return "";
  let best = "";
  let bestDiff = Number.POSITIVE_INFINITY;
  for (const [code, value] of Object.entries(FREQ_DAYS)) {
    const diff = Math.abs(value - days);
    if (diff < bestDiff) {
      best = code;
      bestDiff = diff;
    }
  }
  const tolerance = Math.max(2, days * 0.08);
  return bestDiff <= tolerance ? best : "";
}

export const HYGIENE_TASK_SELECT = `
SELECT t.id, t.center_id, t.plan_id, t.frequency_id, t.shift, t.code, t.title, t.description,
       t.zone, t.subzone, t.element, t.task_type, t.zone_type, t.frequency_days, t.frequency_info,
       t.estimated_minutes, t.factor, t.auditable, t.start_date, t.last_date,
       CASE
         WHEN t.last_date <> '' AND t.frequency_days > 0 THEN date(t.last_date, '+' || t.frequency_days || ' days')
         ELSE NULL
       END AS next_date,
       CASE
         WHEN t.frequency_days > 0 THEN ROUND(t.estimated_minutes * t.factor * 7.0 / t.frequency_days / 60.0, 2)
         ELSE 0
       END AS hours_week,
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
`;
