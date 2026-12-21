import ExcelJS from "exceljs";
import { db } from "./db";
import { centerScope, centerPlaceholders } from "./auth";
import { TRAINING_SELECT } from "./trainings";
import type { SessionUser } from "./types";

export const EXPORT_KINDS = ["stock", "pedidos", "entregas", "maquinas", "higiene", "formaciones", "estaciones"] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

export const EXPORT_LABELS: Record<ExportKind, string> = {
  stock: "Stock y valor",
  pedidos: "Pedidos",
  entregas: "Entregas de equipación",
  maquinas: "Máquinas",
  higiene: "Cumplimiento de higiene",
  formaciones: "Matriz de formaciones",
  estaciones: "Estaciones de consumo"
};

function scopeFor(user: SessionUser, requestedCenter: number | null): number[] | null {
  const scope = centerScope(user);
  if (scope === null) return requestedCenter ? [requestedCenter] : null;
  if (scope.length === 0) return [];
  if (requestedCenter && scope.includes(requestedCenter)) return [requestedCenter];
  return scope;
}

function whereCenter(scope: number[] | null, column: string): { sql: string; args: unknown[] } {
  if (scope === null) return { sql: "", args: [] };
  if (scope.length === 0) return { sql: ` WHERE 1 = 0`, args: [] };
  return { sql: ` WHERE ${column} IN (${centerPlaceholders(scope)})`, args: [...scope] };
}

function addSheet(workbook: ExcelJS.Workbook, name: string, headers: string[], rows: (string | number | null)[][]) {
  const sheet = workbook.addWorksheet(name);
  sheet.addRow(headers);
  sheet.getRow(1).font = { bold: true };
  for (const row of rows) sheet.addRow(row);
  sheet.columns.forEach((column) => {
    let width = 12;
    column.eachCell?.({ includeEmpty: false }, (cell) => {
      width = Math.max(width, Math.min(45, String(cell.value ?? "").length + 2));
    });
    column.width = width;
  });
}

export async function buildExport(kind: ExportKind, user: SessionUser, requestedCenter: number | null): Promise<{ filename: string; buffer: Buffer }> {
  const scope = scopeFor(user, requestedCenter);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Insumos";

  if (kind === "stock") {
    const w = whereCenter(scope, "m.center_id");
    const rows = db.prepare(
      `SELECT c.code AS center_code, m.code, m.name, m.kind, m.unit, m.category, m.stock_fabrica, m.stock_empresa,
              m.min_stock, m.price, p.name AS provider_name
         FROM materials m JOIN centers c ON c.id = m.center_id LEFT JOIN providers p ON p.id = m.provider_id
         ${w.sql} ORDER BY c.code, m.name`
    ).all(...w.args) as { center_code: string; code: string; name: string; kind: string; unit: string; category: string; stock_fabrica: number; stock_empresa: number; min_stock: number; price: number | null; provider_name: string | null }[];
    const kindLabel: Record<string, string> = { material: "Material", epi: "EPI", ropa: "Ropa" };
    addSheet(workbook, "Stock", ["Centro", "Código", "Nombre", "Tipo", "Unidad", "Categoría", "Proveedor", "Stock fábrica", "Stock empresa", "Total", "Stock mínimo", "Precio unidad (€)", "Valor (€)"],
      rows.map((m) => {
        const total = m.stock_fabrica + m.stock_empresa;
        const value = m.price !== null ? Math.round(total * m.price * 100) / 100 : null;
        return [m.center_code, m.code, m.name, kindLabel[m.kind] ?? m.kind, m.unit, m.category, m.provider_name ?? "", m.stock_fabrica, m.stock_empresa, total, m.min_stock, m.price, value];
      }));
    addSheet(workbook, "Resumen", ["Concepto", "Valor"], [["Artículos", rows.length], ["Valor total del stock (€)", Math.round(rows.reduce((sum, m) => sum + (m.price ?? 0) * (m.stock_fabrica + m.stock_empresa), 0) * 100) / 100]]);
    return { filename: "stock.xlsx", buffer: Buffer.from(await workbook.xlsx.writeBuffer()) };
  }

  if (kind === "pedidos") {
    const w = whereCenter(scope, "po.center_id");
    const orders = db.prepare(
      `SELECT po.code, po.status, po.created_at, po.received_at, po.expected_date, po.confirmed_at, po.albaran, c.code AS center_code, p.name AS provider_name,
              (SELECT SUM(ol.quantity_ordered) FROM order_lines ol WHERE ol.order_id = po.id) AS qty,
              (SELECT ROUND(SUM(ol.quantity_ordered * COALESCE(ol.unit_price, m.price, 0)), 2) FROM order_lines ol JOIN materials m ON m.id = ol.material_id WHERE ol.order_id = po.id) AS cost
         FROM purchase_orders po JOIN centers c ON c.id = po.center_id JOIN providers p ON p.id = po.provider_id
         ${w.sql} ORDER BY po.created_at DESC`
    ).all(...w.args) as { code: string; status: string; created_at: string; received_at: string; expected_date: string; confirmed_at: string; albaran: string; center_code: string; provider_name: string; qty: number | null; cost: number | null }[];
    const lines = db.prepare(
      `SELECT po.code AS order_code, m.code AS material_code, m.name AS material_name, ol.quantity_ordered, ol.quantity_received,
              ol.destination, COALESCE(ol.unit_price, m.price) AS price, m.unit
         FROM order_lines ol JOIN purchase_orders po ON po.id = ol.order_id JOIN materials m ON m.id = ol.material_id JOIN centers c ON c.id = po.center_id
         ${w.sql} ORDER BY po.created_at DESC, ol.id`
    ).all(...w.args) as { order_code: string; material_code: string; material_name: string; quantity_ordered: number; quantity_received: number; destination: string; price: number | null; unit: string }[];
    addSheet(
      workbook,
      "Pedidos",
      ["Pedido", "Centro", "Proveedor", "Estado", "Fecha", "Entrega prevista", "Confirmado", "Recibido el", "Albarán", "Cantidad total", "Coste estimado (€)"],
      orders.map((o) => [
        o.code, o.center_code, o.provider_name,
        o.status === "pendiente" ? (o.confirmed_at ? "Confirmado" : "Pendiente") : o.status,
        o.created_at, o.expected_date, o.confirmed_at, o.received_at, o.albaran, o.qty ?? 0, o.cost ?? 0
      ])
    );
    addSheet(workbook, "Líneas", ["Pedido", "Código material", "Material", "Unidad", "Pedido", "Recibido", "Destino", "Precio unidad (€)", "Importe (€)"],
      lines.map((l) => [l.order_code, l.material_code, l.material_name, l.unit, l.quantity_ordered, l.quantity_received, l.destination === "empresa" ? "Empresa" : "Fábrica", l.price, l.price !== null ? Math.round(l.quantity_ordered * l.price * 100) / 100 : null]));
    return { filename: "pedidos.xlsx", buffer: Buffer.from(await workbook.xlsx.writeBuffer()) };
  }

  if (kind === "entregas") {
    const w = whereCenter(scope, "ed.center_id");
    const rows = db.prepare(
      `SELECT ed.delivered_on, c.code AS center_code, o.name AS operator_name, m.code AS material_code, m.name AS material_name,
              ed.kind, ed.size, ed.quantity, m.unit, ed.notes, u.name AS user_name
         FROM equipment_deliveries ed JOIN centers c ON c.id = ed.center_id JOIN operators o ON o.id = ed.operator_id
         JOIN materials m ON m.id = ed.material_id LEFT JOIN users u ON u.id = ed.user_id
         ${w.sql} ORDER BY ed.delivered_on DESC, ed.id DESC`
    ).all(...w.args) as { delivered_on: string; center_code: string; operator_name: string; material_code: string; material_name: string; kind: string; size: string; quantity: number; unit: string; notes: string; user_name: string | null }[];
    addSheet(workbook, "Entregas", ["Fecha", "Centro", "Operario", "Código material", "Material", "Tipo", "Talla", "Cantidad", "Unidad", "Notas", "Entregado por"],
      rows.map((d) => [d.delivered_on, d.center_code, d.operator_name, d.material_code, d.material_name, d.kind === "epi" ? "EPI" : "Ropa", d.size, d.quantity, d.unit, d.notes, d.user_name ?? ""]));
    return { filename: "entregas-equipacion.xlsx", buffer: Buffer.from(await workbook.xlsx.writeBuffer()) };
  }

  if (kind === "maquinas") {
    const w = whereCenter(scope, "m.center_id");
    const rows = db.prepare(
      `SELECT c.code AS center_code, m.code, t.name AS type_name, m.brand, m.model, m.serial_number, s.name AS status_name,
              m.next_maintenance_date, m.purchase_date, m.active
         FROM machines m JOIN centers c ON c.id = m.center_id JOIN machine_types t ON t.id = m.machine_type_id JOIN machine_states s ON s.id = m.status_id
         ${w.sql} ORDER BY c.code, m.code`
    ).all(...w.args) as { center_code: string; code: string; type_name: string; brand: string; model: string; serial_number: string; status_name: string; next_maintenance_date: string; purchase_date: string; active: number }[];
    addSheet(workbook, "Máquinas", ["Centro", "Código", "Tipo", "Marca", "Modelo", "Nº serie", "Situación", "Próximo mantenimiento", "Fecha compra", "Activa"],
      rows.map((m) => [m.center_code, m.code, m.type_name, m.brand, m.model, m.serial_number, m.status_name, m.next_maintenance_date, m.purchase_date, m.active ? "Sí" : "No"]));
    const wm = whereCenter(scope, "mm.center_id");
    const maint = db.prepare(
      `SELECT c.code AS center_code, m.code, mm.performed_on, mm.cost, mm.next_date, mm.notes, u.name AS user_name
         FROM machine_maintenance mm JOIN machines m ON m.id = mm.machine_id JOIN centers c ON c.id = mm.center_id LEFT JOIN users u ON u.id = mm.user_id
         ${wm.sql} ORDER BY mm.performed_on DESC`
    ).all(...wm.args) as { center_code: string; code: string; performed_on: string; cost: number | null; next_date: string; notes: string; user_name: string | null }[];
    addSheet(workbook, "Mantenimientos", ["Centro", "Máquina", "Fecha", "Coste (€)", "Próxima revisión", "Notas", "Quién"],
      maint.map((r) => [r.center_code, r.code, r.performed_on, r.cost, r.next_date, r.notes, r.user_name ?? ""]));
    return { filename: "maquinas.xlsx", buffer: Buffer.from(await workbook.xlsx.writeBuffer()) };
  }

  if (kind === "formaciones") {
    const types = db.prepare("SELECT id, name, validity_months FROM training_types WHERE active = 1 ORDER BY category, name").all() as { id: number; name: string; validity_months: number | null }[];
    const w = whereCenter(scope, "o.center_id");
    const operators = db.prepare(
      `SELECT o.id, o.name, o.job, c.code AS center_code, c.name AS center_name
         FROM operators o JOIN centers c ON c.id = o.center_id
         ${w.sql} ORDER BY c.code, o.name`
    ).all(...w.args) as { id: number; name: string; job: string; center_code: string; center_name: string }[];
    const trainings = db.prepare(TRAINING_SELECT).all() as { operator_id: number; training_type_id: number; completed_date: string; validity_months: number | null; expires_at: string | null }[];
    const cell = new Map<string, string>();
    for (const t of trainings) {
      if (!t.completed_date) continue;
      const key = `${t.operator_id}:${t.training_type_id}`;
      const prev = cell.get(key);
      if (!prev || t.completed_date > prev) cell.set(key, t.completed_date);
    }
    const headers = ["Operario", "Puesto", "Centro", ...types.map((t) => `${t.name}${t.validity_months ? ` (${t.validity_months} m)` : ""}`)];
    addSheet(workbook, "Formaciones", headers,
      operators.map((o) => [o.name, o.job, o.center_code, ...types.map((t) => cell.get(`${o.id}:${t.id}`) ?? "")]));
    return { filename: "formaciones.xlsx", buffer: Buffer.from(await workbook.xlsx.writeBuffer()) };
  }

  if (kind === "estaciones") {
    const w = whereCenter(scope, "p.center_id");
    const rows = db.prepare(
      `SELECT c.code AS center_code, c.name AS center_name, z.code AS zone_code, z.name AS zone_name,
              sz.code AS subzone_code, sz.name AS subzone_name, p.code, p.name, p.active,
              ct.name AS consumable_name, m.code AS material_code, m.name AS material_name, m.unit,
              m.min_stock, m.stock_fabrica, m.stock_empresa,
              (SELECT MAX(cl.created_at) FROM consumption_log cl WHERE cl.point_id = p.id) AS last_consumption
         FROM consumption_points p
         JOIN centers c ON c.id = p.center_id
         JOIN subzones sz ON sz.id = p.subzone_id
         JOIN zones z ON z.id = sz.zone_id
         JOIN consumable_types ct ON ct.id = p.consumable_type_id
         LEFT JOIN materials m ON m.id = p.material_id
         ${w.sql} ORDER BY c.code, z.name, sz.name, p.name`
    ).all(...w.args) as { center_code: string; center_name: string; zone_code: string; zone_name: string; subzone_code: string; subzone_name: string; code: string; name: string; active: number; consumable_name: string; material_code: string | null; material_name: string | null; unit: string | null; min_stock: number | null; stock_fabrica: number | null; stock_empresa: number | null; last_consumption: string | null }[];
    addSheet(workbook, "Estaciones", ["Centro", "Zona", "Subzona", "Estación", "Código", "Tipo de consumible", "Artículo", "Código artículo", "Unidad", "Stock fábrica", "Stock empresa", "Stock total", "Stock mínimo", "Estado", "Último consumo"],
      rows.map((r) => [r.center_name, r.zone_name, r.subzone_name, r.name || r.code, r.code, r.consumable_name, r.material_name ?? "", r.material_code ?? "", r.unit ?? "", r.stock_fabrica ?? 0, r.stock_empresa ?? 0, (r.stock_fabrica ?? 0) + (r.stock_empresa ?? 0), r.min_stock ?? 0, r.active ? "Activa" : "Inactiva", r.last_consumption ?? ""]));
    return { filename: "estaciones-consumo.xlsx", buffer: Buffer.from(await workbook.xlsx.writeBuffer()) };
  }

  const w = whereCenter(scope, "t.center_id");
  const rows = db.prepare(
    `SELECT c.code AS center_code, t.code, t.title, t.shift, f.name AS frequency_name, t.zone, t.last_date, t.active,
            (SELECT COUNT(*) FROM hygiene_completions hc WHERE hc.task_id = t.id AND hc.completed_on >= date('now', '-30 days')) AS done30
       FROM hygiene_tasks t JOIN centers c ON c.id = t.center_id JOIN hygiene_frequencies f ON f.id = t.frequency_id
       ${w.sql} ORDER BY c.code, t.shift, t.sort_order, t.title`
  ).all(...w.args) as { center_code: string; code: string; title: string; shift: string; frequency_name: string; zone: string; last_date: string; active: number; done30: number }[];
  const shiftLabel: Record<string, string> = { manana: "Mañana", tarde: "Tarde", noche: "Noche" };
  addSheet(workbook, "Cumplimiento higiene", ["Centro", "Código", "Tarea", "Turno", "Frecuencia", "Zona", "Última vez hecha", "Hechas últimos 30 días", "Activa"],
    rows.map((t) => [t.center_code, t.code, t.title, shiftLabel[t.shift] ?? t.shift, t.frequency_name, t.zone, t.last_date, t.done30, t.active ? "Sí" : "No"]));
  return { filename: "cumplimiento-higiene.xlsx", buffer: Buffer.from(await workbook.xlsx.writeBuffer()) };
}
