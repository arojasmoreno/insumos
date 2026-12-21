import { db } from "./db";

/** Normal text for search: lower case and no accents. */
export function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

export type CenterMaterialOption = {
  id: number;
  code: string;
  name: string;
  unit: string;
  provider_id: number | null;
  provider_name: string | null;
  product_id: number | null;
  stock_fabrica: number;
  stock_empresa: number;
  min_stock: number;
};

/**
 * Active materials of one center that a provider can supply.
 * A product is available if the center's habitual provider is the chosen one
 * or if the global product has an offer from that provider.
 */
export function materialsForProvider(centerId: number, providerId: number): CenterMaterialOption[] {
  return db
    .prepare(
      `SELECT m.id, m.code, m.name, m.unit, m.provider_id, p.name AS provider_name, m.product_id,
              m.stock_fabrica, m.stock_empresa, m.min_stock
         FROM materials m
         LEFT JOIN providers p ON p.id = m.provider_id
        WHERE m.center_id = ? AND m.active = 1
          AND (m.provider_id = ?
               OR EXISTS (SELECT 1 FROM product_providers pp WHERE pp.product_id = m.product_id AND pp.provider_id = ?))
        ORDER BY m.name`
    )
    .all(centerId, providerId, providerId) as CenterMaterialOption[];
}

/** All active materials of one center, with the habitual provider and offers. */
export function centerMaterials(centerId: number): CenterMaterialOption[] {
  return db
    .prepare(
      `SELECT m.id, m.code, m.name, m.unit, m.provider_id, p.name AS provider_name, m.product_id,
              m.stock_fabrica, m.stock_empresa, m.min_stock
         FROM materials m
         LEFT JOIN providers p ON p.id = m.provider_id
        WHERE m.center_id = ? AND m.active = 1
        ORDER BY m.name`
    )
    .all(centerId) as CenterMaterialOption[];
}

/** Offers of one product, cheapest first. */
export function productOffers(productId: number) {
  return db
    .prepare(
      `SELECT pp.*, p.code AS provider_code, p.name AS provider_name, p.active AS provider_active
         FROM product_providers pp
         JOIN providers p ON p.id = pp.provider_id
        WHERE pp.product_id = ?
        ORDER BY pp.price IS NULL, pp.price, p.name`
    )
    .all(productId) as {
    product_id: number;
    provider_id: number;
    price: number | null;
    lead_days: number;
    supplier_ref: string;
    updated_at: string;
    provider_code: string;
    provider_name: string;
    provider_active: number;
  }[];
}

/** Price and lead time of one product from one provider. */
export function offerFor(productId: number | null | undefined, providerId: number): { price: number | null; lead_days: number } | null {
  if (!productId) return null;
  const row = db
    .prepare("SELECT price, lead_days FROM product_providers WHERE product_id = ? AND provider_id = ?")
    .get(productId, providerId) as { price: number | null; lead_days: number } | undefined;
  return row ?? null;
}

/** Best price of a product between all its providers. */
export function bestOffer(productId: number | null | undefined): { provider_id: number; provider_name: string; price: number | null; lead_days: number } | null {
  if (!productId) return null;
  const row = db
    .prepare(
      `SELECT pp.provider_id, p.name AS provider_name, pp.price, pp.lead_days
         FROM product_providers pp JOIN providers p ON p.id = pp.provider_id
        WHERE pp.product_id = ? AND p.active = 1
        ORDER BY pp.price IS NULL, pp.price, pp.lead_days, p.name LIMIT 1`
    )
    .get(productId) as { provider_id: number; provider_name: string; price: number | null; lead_days: number } | undefined;
  return row ?? null;
}

/** SQL condition (alias m): material has stock, or was ordered or moved at least once. */
export const MATERIAL_STOCK_OR_ORDERED_SQL = `(
  (m.stock_fabrica + m.stock_empresa) > 0
  OR EXISTS (
    SELECT 1 FROM order_lines ol JOIN purchase_orders po ON po.id = ol.order_id
     WHERE ol.material_id = m.id AND po.center_id = m.center_id
  )
  OR EXISTS (
    SELECT 1 FROM stock_movements sm
     WHERE sm.material_id = m.id AND sm.center_id = m.center_id
  )
)`;
