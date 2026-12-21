import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser, assignedCenterIds, canAccessCenter } from "@/lib/auth";
import { normalizeSearch, materialsForProvider } from "@/lib/catalog";

type Option = {
  value: string;
  label: string;
  hint?: string;
  tags?: string[];
  search?: string;
  unit?: string;
  provider_id?: number | null;
  provider_name?: string | null;
  providers?: { id: number; name: string; price?: number | null }[];
};

function rank(code: string, name: string, q: string): number {
  const c = normalizeSearch(code);
  const n = normalizeSearch(name);
  if (!q) return 2;
  if (c === q || n === q) return 0;
  if (c.startsWith(q) || n.startsWith(q)) return 1;
  return 2;
}

/** Remote search of products for the searchable selector. Keeps big pages small. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sin permiso." }, { status: 401 });
  const url = new URL(req.url);
  const tipo = url.searchParams.get("tipo") ?? "pedido";
  const q = normalizeSearch(url.searchParams.get("q") ?? "");
  const limit = Math.min(80, Math.max(1, Number(url.searchParams.get("limite")) || 40));
  const requestedCenter = Number(url.searchParams.get("centro"));
  const centerId = Number.isFinite(requestedCenter) && requestedCenter > 0 ? Math.trunc(requestedCenter) : null;
  const providerId = Number(url.searchParams.get("proveedor")) || 0;

  if (centerId && !canAccessCenter(user, centerId)) {
    return NextResponse.json({ error: "Ese centro no está asignado a tu cuenta." }, { status: 403 });
  }

  const options: Option[] = [];

  if (tipo === "productos_centro") {
    // Catalog products that a center does not have yet.
    if (!centerId) return NextResponse.json({ options: [] });
    const rows = db
      .prepare(
        `SELECT p.id, p.code, p.name, p.unit,
                (SELECT GROUP_CONCAT(pr.name, ' · ') FROM product_providers pp JOIN providers pr ON pr.id = pp.provider_id WHERE pp.product_id = p.id AND pr.active = 1) AS providers
           FROM products p
          WHERE p.active = 1 AND NOT EXISTS (SELECT 1 FROM materials m WHERE m.product_id = p.id AND m.center_id = ?)
          ORDER BY p.name`
      )
      .all(centerId) as { id: number; code: string; name: string; unit: string; providers: string | null }[];
    const filtered = q ? rows.filter((r) => normalizeSearch(`${r.code} ${r.name} ${r.providers ?? ""}`).includes(q)) : rows;
    filtered.sort((a, b) => rank(a.code, a.name, q) - rank(b.code, b.name, q) || a.name.localeCompare(b.name));
    for (const row of filtered.slice(0, limit)) {
      options.push({ value: String(row.id), label: `${row.code} · ${row.name}`, hint: row.providers ?? "Sin proveedor", tags: row.providers ? [] : ["Sin proveedor"] });
    }
    return NextResponse.json({ options, total: filtered.length });
  }

  if (tipo === "pedido") {
    // An order always has one provider. Never list the whole center without a provider.
    if (!centerId || !providerId) return NextResponse.json({ options: [] });
    const rows = materialsForProvider(centerId, providerId);
    const offers = db
      .prepare(
        `SELECT m.id AS material_id, pr.id AS provider_id, pr.name AS provider_name, pp.price
           FROM materials m
           JOIN product_providers pp ON pp.product_id = m.product_id
           JOIN providers pr ON pr.id = pp.provider_id AND pr.active = 1
          WHERE m.center_id = ? AND m.active = 1`
      )
      .all(centerId) as { material_id: number; provider_id: number; provider_name: string; price: number | null }[];
    const offersByMaterial = new Map<number, { id: number; name: string; price: number | null }[]>();
    for (const offer of offers) {
      const list = offersByMaterial.get(offer.material_id) ?? [];
      list.push({ id: offer.provider_id, name: offer.provider_name, price: offer.price });
      offersByMaterial.set(offer.material_id, list);
    }
    let filtered = q ? rows.filter((r) => normalizeSearch(`${r.code} ${r.name} ${r.provider_name ?? ""}`).includes(q)) : rows;
    filtered.sort((a, b) => rank(a.code, a.name, q) - rank(b.code, b.name, q) || a.name.localeCompare(b.name));
    for (const material of filtered.slice(0, limit)) {
      const list = [...(offersByMaterial.get(material.id) ?? [])];
      if (material.provider_id && !list.some((item) => item.id === material.provider_id)) {
        list.unshift({ id: material.provider_id, name: material.provider_name ?? `Proveedor ${material.provider_id}`, price: null });
      }
      const total = material.stock_fabrica + material.stock_empresa;
      const tags: string[] = [];
      if (material.min_stock > 0 && total <= material.min_stock) tags.push("Bajo mínimo");
      if (total <= 0) tags.push("Sin stock");
      options.push({
        value: String(material.id),
        label: `${material.code} · ${material.name}`,
        hint: `${material.unit}${providerId ? "" : ` · ${list.map((p) => p.name).join(" / ") || "Sin proveedor"}`} · stock ${total}`,
        tags,
        search: `${material.name} ${material.code} ${list.map((p) => p.name).join(" ")}`,
        unit: material.unit,
        provider_id: material.provider_id,
        provider_name: material.provider_name,
        providers: list
      });
    }
    return NextResponse.json({ options, total: filtered.length });
  }

  // Stock pickers: materials in the centers of the user (or all for admin).
  const scope = user.role === "admin" ? (centerId ? [centerId] : null) : centerId && assignedCenterIds(user).includes(centerId) ? [centerId] : assignedCenterIds(user);
  if (scope !== null && scope.length === 0) return NextResponse.json({ options: [] });
  let rows: { id: number; code: string; name: string; unit: string; stock_fabrica: number; stock_empresa: number; min_stock: number; center_code: string }[];
  if (scope === null) {
    rows = db
      .prepare(
        `SELECT m.id, m.code, m.name, m.unit, m.stock_fabrica, m.stock_empresa, m.min_stock, c.code AS center_code
           FROM materials m JOIN centers c ON c.id = m.center_id
          WHERE m.active = 1 ORDER BY m.name LIMIT 2000`
      )
      .all() as typeof rows;
  } else {
    const ph = scope.map(() => "?").join(",");
    rows = db
      .prepare(
        `SELECT m.id, m.code, m.name, m.unit, m.stock_fabrica, m.stock_empresa, m.min_stock, c.code AS center_code
           FROM materials m JOIN centers c ON c.id = m.center_id
          WHERE m.active = 1 AND m.center_id IN (${ph}) ORDER BY m.name LIMIT 2000`
      )
      .all(...scope) as typeof rows;
  }
  const filtered = q ? rows.filter((r) => normalizeSearch(`${r.code} ${r.name} ${r.center_code}`).includes(q)) : rows;
  filtered.sort((a, b) => rank(a.code, a.name, q) - rank(b.code, b.name, q) || a.name.localeCompare(b.name));
  for (const material of filtered.slice(0, limit)) {
    const total = material.stock_fabrica + material.stock_empresa;
    const tags: string[] = [];
    if (material.min_stock > 0 && total <= material.min_stock) tags.push("Bajo mínimo");
    if (total <= 0) tags.push("Sin stock");
    options.push({
      value: String(material.id),
      label: `${material.code} · ${material.name}`,
      hint: `${material.center_code} · fábrica ${material.stock_fabrica} · empresa ${material.stock_empresa} ${material.unit}`,
      tags
    });
  }
  return NextResponse.json({ options, total: filtered.length });
}
