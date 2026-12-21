import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { getCurrentUser, centerScope } from "@/lib/auth";
import { visibleCenters } from "@/lib/locations";
import { currentMonthRef, hygieneTrend, loadHygieneMonth } from "@/lib/hygieneStats";
import { monthKey, monthLabel, parseMonthKey } from "@/lib/hygieneCalendar";

const SHIFT_LABEL: Record<string, string> = { manana: "Día", tarde: "Tarde", noche: "Noche" };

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

/** Audit-ready Excel of one center and month. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sin permiso." }, { status: 403 });
  const url = new URL(req.url);
  const requested = Number(url.searchParams.get("centro"));
  const scope = centerScope(user);
  const centers = visibleCenters(user);
  let centerId: number | null = null;
  if (Number.isFinite(requested) && requested > 0 && (scope === null || scope.includes(requested))) {
    centerId = requested;
  } else if (centers.length > 0) {
    centerId = centers[0].id;
  }
  if (!centerId) return NextResponse.json({ error: "Elige un centro válido." }, { status: 400 });
  const center = centers.find((c) => c.id === centerId);
  if (!center) return NextResponse.json({ error: "Centro no encontrado." }, { status: 404 });

  const now = new Date();
  const monthRef = parseMonthKey(url.searchParams.get("mes")) ?? currentMonthRef(now);
  const data = loadHygieneMonth([centerId], monthRef, now);
  const trend = hygieneTrend([centerId], 6, now);
  const evidenceRows = db
    .prepare(
      `SELECT hc.completed_on, hc.photo, hc.signature, hc.zone_verified, hc.zone_code, ht.title, ht.zone, ht.auditable, u.name AS user_name
         FROM hygiene_completions hc
         JOIN hygiene_tasks ht ON ht.id = hc.task_id
         LEFT JOIN users u ON u.id = hc.user_id
        WHERE hc.center_id = ? AND hc.completed_on BETWEEN ? AND ?
        ORDER BY hc.completed_on, hc.id`
    )
    .all(centerId, data.firstDay, data.lastDay) as {
    completed_on: string;
    photo: string;
    signature: string;
    zone_verified: number;
    zone_code: string;
    title: string;
    zone: string;
    auditable: number;
    user_name: string | null;
  }[];

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Insumos";
  addSheet(workbook, "Resumen", ["Concepto", "Valor"], [
    ["Centro", `${center.code} · ${center.name}`],
    ["Mes", monthLabel(monthRef.year, monthRef.month0)],
    ["Emitido el", data.today],
    ["Emitido por", user.name],
    ["Programados", data.totals.programados],
    ["Vencidos", data.totals.vencidos],
    ["Hechos", data.totals.hechos],
    ["Pendientes", data.totals.pendientes],
    ["Cumplimiento (%)", data.totals.porcentaje ?? ""],
    ["Marcas con evidencia", evidenceRows.length],
    ["Con foto", evidenceRows.filter((r) => Boolean(r.photo)).length],
    ["Con firma", evidenceRows.filter((r) => Boolean(r.signature)).length],
    ["Con QR de zona verificado", evidenceRows.filter((r) => r.zone_verified === 1).length]
  ]);
  addSheet(
    workbook,
    "Por turno",
    ["Turno", "Programados", "Vencidos", "Hechos", "Pendientes", "Cumplimiento (%)"],
    data.byShift.map((row) => [row.label, row.programados, row.vencidos, row.hechos, row.pendientes, row.porcentaje ?? ""])
  );
  addSheet(
    workbook,
    "Por zona",
    ["Zona / subzona", "Programados", "Vencidos", "Hechos", "Pendientes", "Cumplimiento (%)"],
    data.byZone.map((row) => [row.key, row.programados, row.vencidos, row.hechos, row.pendientes, row.porcentaje ?? ""])
  );
  addSheet(
    workbook,
    "Tareas",
    ["Tarea", "Zona", "Subzona", "Turno", "Frecuencia", "Programados", "Vencidos", "Hechos", "Pendientes", "Cumplimiento (%)", "Auditable"],
    data.items
      .slice()
      .sort((a, b) =>
        `${a.task.zone} ${a.task.subzone} ${a.task.title}`.localeCompare(`${b.task.zone} ${b.task.subzone} ${b.task.title}`, "es")
      )
      .map((item) => [
        item.task.title,
        item.task.zone,
        item.task.subzone,
        SHIFT_LABEL[item.task.shift] ?? item.task.shift,
        item.task.frequency_info || item.task.frequency_code || "",
        item.programados,
        item.vencidos,
        item.hechos,
        item.pendientes,
        item.porcentaje ?? "",
        item.task.auditable === 1 ? "Sí" : "No"
      ])
  );
  addSheet(
    workbook,
    "Tendencia",
    ["Mes", "Programados", "Vencidos", "Hechos", "Pendientes", "Cumplimiento (%)"],
    trend.map((row) => [row.label, row.programados, row.vencidos, row.hechos, row.pendientes, row.porcentaje ?? ""])
  );
  addSheet(
    workbook,
    "Evidencias",
    ["Día", "Tarea", "Zona", "Quién", "Auditable", "Foto", "Firma", "QR verificado", "Código QR"],
    evidenceRows.map((row) => [
      row.completed_on,
      row.title,
      row.zone,
      row.user_name ?? "",
      row.auditable === 1 ? "Sí" : "No",
      row.photo ? "Sí" : "No",
      row.signature ? "Sí" : "No",
      row.zone_verified === 1 ? "Sí" : "No",
      row.zone_code
    ])
  );

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const key = monthKey(monthRef.year, monthRef.month0);
  const safeCode = center.code.replace(/[^a-zA-Z0-9_-]+/g, "-");
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="informe-limpieza-${safeCode}-${key}.xlsx"`,
      "Cache-Control": "no-store"
    }
  });
}
