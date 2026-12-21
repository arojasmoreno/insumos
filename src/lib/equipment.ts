import { db } from "./db";
import type { CompanySettings, EquipmentDelivery, MaterialKind } from "./types";

export const EQUIPMENT_KIND_LABEL: Record<"epi" | "ropa", string> = {
  epi: "EPI",
  ropa: "Ropa"
};

export const DELIVERY_SELECT = `
  SELECT ed.*, m.code AS material_code, m.name AS material_name, m.unit AS material_unit,
         o.name AS operator_name, c.code AS center_code, c.name AS center_name,
         u.name AS user_name
    FROM equipment_deliveries ed
    JOIN materials m ON m.id = ed.material_id
    JOIN operators o ON o.id = ed.operator_id
    JOIN centers c ON c.id = ed.center_id
    LEFT JOIN users u ON u.id = ed.user_id
`;

/** All deliveries of one operator, newest first. */
export function operatorDeliveries(operatorId: number): EquipmentDelivery[] {
  return db.prepare(DELIVERY_SELECT + " WHERE ed.operator_id = ? ORDER BY ed.delivered_on DESC, ed.id DESC").all(operatorId) as EquipmentDelivery[];
}

/** Materials that can be given to workers: PPE and work clothes. */
export function equipmentMaterials(centerIds: number[]): { id: number; center_id: number; code: string; name: string; unit: string; kind: MaterialKind; stock_fabrica: number; stock_empresa: number; center_code?: string }[] {
  if (centerIds.length === 0) return [];
  const placeholders = centerIds.map(() => "?").join(", ");
  return db
    .prepare(
      `SELECT m.id, m.center_id, m.code, m.name, m.unit, m.kind, m.stock_fabrica, m.stock_empresa, c.code AS center_code
         FROM materials m JOIN centers c ON c.id = m.center_id
        WHERE m.active = 1 AND m.kind IN ('epi','ropa') AND m.center_id IN (${placeholders})
        ORDER BY m.kind, m.name`
    )
    .all(...centerIds) as { id: number; center_id: number; code: string; name: string; unit: string; kind: MaterialKind; stock_fabrica: number; stock_empresa: number; center_code?: string }[];
}

/** Latest size used for each operator and material. */
export function latestSizes(deliveries: EquipmentDelivery[]): { operator_id: number; operator_name: string; center_name: string; material_name: string; kind: "epi" | "ropa"; size: string; delivered_on: string }[] {
  const seen = new Set<string>();
  const rows: { operator_id: number; operator_name: string; center_name: string; material_name: string; kind: "epi" | "ropa"; size: string; delivered_on: string }[] = [];
  for (const d of deliveries) {
    if (!d.size) continue;
    const key = `${d.operator_id}|${d.material_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({
      operator_id: d.operator_id,
      operator_name: d.operator_name ?? "",
      center_name: d.center_name ?? "",
      material_name: d.material_name ?? "",
      kind: d.kind,
      size: d.size,
      delivered_on: d.delivered_on
    });
  }
  return rows;
}

export function getCompanySettings(): CompanySettings {
  const row = db.prepare("SELECT * FROM company_settings WHERE id = 1").get() as CompanySettings | undefined;
  return row ?? { id: 1, name: "Insumos", logo_path: "", updated_at: "" };
}
