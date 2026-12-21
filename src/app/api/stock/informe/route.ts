import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { getCurrentUser, centerScope } from "@/lib/auth";
import { visibleCenters } from "@/lib/locations";
import { centerPlaceholders } from "@/lib/auth";
import { MATERIAL_STOCK_OR_ORDERED_SQL } from "@/lib/catalog";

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

/** Stock report for one center: stock, value, movements, counts and lots. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sin permiso." }, { status: 403 });
  if (user.role === "user") return NextResponse.json({ error: "Sin permiso." }, { status: 403 });
  const url = new URL(req.url);
  const requested = Number(url.searchParams.get("centro"));
  const scope = centerScope(user);
  const centers = visibleCenters(user);
  let centerId: number | null = null;
  if (Number.isFinite(requested) && requested > 0 && (scope === null || scope.includes(requested))) centerId = requested;
  else if (centers.length > 0) centerId = centers[0].id;
  if (!centerId) return NextResponse.json({ error: "Elige un centro válido." }, { status: 400 });
  const center = centers.find((c) => c.id === centerId);
  if (!center) return NextResponse.json({ error: "Centro no encontrado." }, { status: 404 });

  const stock = db
    .prepare(
      `SELECT m.code, m.name, m.kind, m.unit, m.category, p.name AS provider_name,
              m.stock_fabrica, m.stock_empresa, m.min_stock, m.price, m.active,
              (SELECT MAX(sm.created_at) FROM stock_movements sm WHERE sm.material_id = m.id) AS last_movement
         FROM materials m LEFT JOIN providers p ON p.id = m.provider_id
        WHERE m.center_id = ? AND ${MATERIAL_STOCK_OR_ORDERED_SQL} ORDER BY m.name`
    )
    .all(centerId) as {
    code: string; name: string; kind: string; unit: string; category: string; provider_name: string | null;
    stock_fabrica: number; stock_empresa: number; min_stock: number; price: number | null; active: number; last_movement: string | null;
  }[];
  const movements = db
    .prepare(
      `SELECT sm.created_at, m.code, m.name, sm.type, sm.quantity, sm.destination, sm.note, u.name AS user_name
         FROM stock_movements sm JOIN materials m ON m.id = sm.material_id LEFT JOIN users u ON u.id = sm.user_id
        WHERE sm.center_id = ? ORDER BY sm.created_at DESC, sm.id DESC LIMIT 500`
    )
    .all(centerId) as { created_at: string; code: string; name: string; type: string; quantity: number; destination: string; note: string; user_name: string | null }[];
  const counts = db
    .prepare(
      `SELECT sc.created_at, m.code, m.name, sc.destination, sc.previous, sc.counted, sc.difference, sc.note, u.name AS user_name
         FROM stock_counts sc JOIN materials m ON m.id = sc.material_id LEFT JOIN users u ON u.id = sc.user_id
        WHERE sc.center_id = ? ORDER BY sc.created_at DESC, sc.id DESC LIMIT 300`
    )
    .all(centerId) as { created_at: string; code: string; name: string; destination: string; previous: number; counted: number; difference: number; note: string; user_name: string | null }[];
  const lots = db
    .prepare(
      `SELECT m.code, m.name, sl.lot, sl.expires_on, sl.quantity, sl.destination, sl.note
         FROM stock_lots sl JOIN materials m ON m.id = sl.material_id
        WHERE sl.center_id = ? ORDER BY sl.expires_on, m.name`
    )
    .all(centerId) as { code: string; name: string; lot: string; expires_on: string; quantity: number; destination: string; note: string }[];

  const kindLabel: Record<string, string> = { material: "Material", epi: "EPI", ropa: "Ropa" };
  const totalValue = stock.reduce((sum, m) => sum + (m.price ?? 0) * (m.stock_fabrica + m.stock_empresa), 0);
  const low = stock.filter((m) => m.min_stock > 0 && m.stock_fabrica + m.stock_empresa <= m.min_stock);
  const totalUnits = stock.reduce((sum, m) => sum + m.stock_fabrica + m.stock_empresa, 0);
  const withDiff = counts.filter((c) => c.difference !== 0);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Insumos";
  addSheet(workbook, "Resumen", ["Concepto", "Valor"], [
    ["Centro", `${center.code} · ${center.name}`],
    ["Emitido el", new Date().toISOString().slice(0, 10)],
    ["Emitido por", user.name],
    ["Productos", stock.length],
    ["Unidades en stock", totalUnits],
    ["Valor del stock (€)", Math.round(totalValue * 100) / 100],
    ["Productos bajo mínimo", low.length],
    ["Recuentos guardados", counts.length],
    ["Recuentos con diferencia", withDiff.length],
    ["Lotes apuntados", lots.length]
  ]);
  addSheet(
    workbook,
    "Stock",
    ["Código", "Producto", "Tipo", "Unidad", "Categoría", "Proveedor habitual", "Fábrica", "Empresa", "Total", "Mínimo", "Precio (€)", "Valor (€)", "Estado", "Último movimiento"],
    stock.map((m) => {
      const total = m.stock_fabrica + m.stock_empresa;
      return [
        m.code, m.name, kindLabel[m.kind] ?? m.kind, m.unit, m.category, m.provider_name ?? "",
        m.stock_fabrica, m.stock_empresa, total, m.min_stock, m.price,
        m.price !== null ? Math.round(total * m.price * 100) / 100 : null,
        m.active ? (m.min_stock > 0 && total <= m.min_stock ? "Bajo mínimo" : "Activo") : "Inactivo",
        m.last_movement ?? ""
      ];
    })
  );
  addSheet(
    workbook,
    "Movimientos",
    ["Fecha", "Código", "Producto", "Tipo", "Cantidad", "Destino", "Motivo", "Quién"],
    movements.map((m) => [m.created_at, m.code, m.name, m.type, m.quantity, m.destination === "empresa" ? "Empresa" : "Fábrica", m.note, m.user_name ?? ""])
  );
  addSheet(
    workbook,
    "Recuentos",
    ["Fecha", "Código", "Producto", "Destino", "Sistema", "Contado", "Diferencia", "Nota", "Quién"],
    counts.map((c) => [c.created_at, c.code, c.name, c.destination === "empresa" ? "Empresa" : "Fábrica", c.previous, c.counted, c.difference, c.note, c.user_name ?? ""])
  );
  addSheet(
    workbook,
    "Lotes",
    ["Código", "Producto", "Lote", "Caduca", "Cantidad", "Destino", "Nota"],
    lots.map((l) => [l.code, l.name, l.lot, l.expires_on, l.quantity, l.destination === "empresa" ? "Empresa" : "Fábrica", l.note])
  );

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const safeCode = center.code.replace(/[^a-zA-Z0-9_-]+/g, "-");
  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="informe-inventario-${safeCode}-${date}.xlsx"`,
      "Cache-Control": "no-store"
    }
  });
}
