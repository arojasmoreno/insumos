import { db } from "./db";
import { centerPlaceholders } from "./auth";

export type ForecastRow = {
  id: number;
  center_id: number;
  center_code: string;
  code: string;
  name: string;
  unit: string;
  stock: number;
  min_stock: number;
  out30: number;
  out90: number;
  daily: number;
  days_left: number | null;
  suggested: number;
  reason: "bajo" | "pronto";
};

type RawRow = {
  id: number;
  center_id: number;
  center_code: string;
  code: string;
  name: string;
  unit: string;
  min_stock: number;
  stock_fabrica: number;
  stock_empresa: number;
  out30: number;
  out90: number;
  lead_days: number;
};

/**
 * Materials that are low or will run out soon.
 * Uses the stock out movements of the last 90 days to estimate daily use,
 * recent 30-day use and the delivery days of the habitual provider.
 */
export function forecastMaterials(scope: number[] | null, limit = 12): ForecastRow[] {
  if (scope !== null && scope.length === 0) return [];
  const where = scope === null ? "1 = 1" : `m.center_id IN (${centerPlaceholders(scope)})`;
  const rows = db
    .prepare(
      `SELECT m.id, m.center_id, c.code AS center_code, m.code, m.name, m.unit, m.min_stock,
              m.stock_fabrica, m.stock_empresa,
              COALESCE((SELECT SUM(ABS(sm.quantity)) FROM stock_movements sm
                         WHERE sm.material_id = m.id AND sm.type = 'salida'
                           AND sm.created_at >= datetime('now', '-30 days')), 0) AS out30,
              COALESCE((SELECT SUM(ABS(sm.quantity)) FROM stock_movements sm
                         WHERE sm.material_id = m.id AND sm.type = 'salida'
                           AND sm.created_at >= datetime('now', '-90 days')), 0) AS out90,
              COALESCE((SELECT pp.lead_days FROM product_providers pp
                         WHERE pp.product_id = m.product_id AND pp.provider_id = m.provider_id), 0) AS lead_days
         FROM materials m JOIN centers c ON c.id = m.center_id
        WHERE m.active = 1 AND ${where}
        ORDER BY c.code, m.code`
    )
    .all(...(scope ?? [])) as RawRow[];

  const list: ForecastRow[] = [];
  for (const row of rows) {
    const stock = row.stock_fabrica + row.stock_empresa;
    const daily = row.out90 / 90;
    const dailyRecent = row.out30 / 30;
    const dailyUse = Math.max(daily, dailyRecent);
    const lead = Math.max(0, row.lead_days || 0);
    const daysLeft = daily > 0 ? Math.floor(stock / daily) : null;
    const low = stock <= 0 || (row.min_stock > 0 && stock <= row.min_stock);
    const soon = (daysLeft !== null && daysLeft <= lead + 14) || (dailyRecent > 0 && stock / dailyRecent <= lead + 14);
    if (!low && !soon) continue;
    // Cover the delivery time plus two weeks of use, and at least twice the minimum.
    const target = Math.max(Math.ceil(dailyUse * (lead + 14)), Math.ceil(row.min_stock * 2), 1);
    const suggested = Math.max(1, Math.ceil(target - stock));
    list.push({
      id: row.id,
      center_id: row.center_id,
      center_code: row.center_code,
      code: row.code,
      name: row.name,
      unit: row.unit,
      stock,
      min_stock: row.min_stock,
      out30: row.out30,
      out90: row.out90,
      daily,
      days_left: daysLeft,
      suggested,
      reason: low ? "bajo" : "pronto"
    });
  }
  list.sort((a, b) => {
    const da = a.days_left ?? Number.POSITIVE_INFINITY;
    const db = b.days_left ?? Number.POSITIVE_INFINITY;
    if (a.reason !== b.reason) return a.reason === "bajo" ? -1 : 1;
    if (da !== db) return da - db;
    return a.code.localeCompare(b.code);
  });
  return list.slice(0, limit);
}
