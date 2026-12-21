import { db } from "./db";
import { readExcelTableTyped } from "./excel";
import {
  frequencyCodeFromDays,
  normalizeFrequencyCode,
  parseAuditable,
  parseExcelDate,
  parseNumber,
  parsePositiveInt,
  parseShift
} from "./hygiene";
import type { HygieneShift } from "./types";

export type HygieneImportRow = {
  frequencyId: number;
  shift: HygieneShift;
  title: string;
  description: string;
  zone: string;
  subzone: string;
  element: string;
  task_type: string;
  zone_type: string;
  frequency_days: number;
  frequency_info: string;
  estimated_minutes: number;
  factor: number;
  auditable: number;
  start_date: string;
  last_date: string;
  notes: string;
  sortOrder: number;
  active: number;
};

export type HygieneImportPreviewRow = {
  line: number;
  title: string;
  zone: string;
  subzone: string;
  element: string;
  taskType: string;
  turno: string;
  frequencyInfo: string;
  frequencyDays: number;
  minutes: number;
  factor: number;
  auditable: string;
  startDate: string;
  lastDate: string;
};

export type HygieneImportResult = {
  rows: HygieneImportRow[];
  preview: HygieneImportPreviewRow[];
  errors: { line: number; message: string }[];
  warnings: string[];
  insights: string[];
  headers: string[];
  totalRows: number;
};

type TypedRow = Record<string, string | number | Date>;
type FreqRow = { id: number; code: string; name: string; quantity: number; unit: string };

function rawCell(row: TypedRow, keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (value === undefined || value === null) continue;
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
    }
    const text = String(value).trim();
    if (text !== "") return text;
  }
  return "";
}

function dateCell(row: TypedRow, keys: string[]): Date | number | string {
  for (const key of keys) {
    const value = row[key];
    if (value === undefined || value === null) continue;
    if (value instanceof Date) return value;
    if (typeof value === "number") return value;
    const text = String(value).trim();
    if (text !== "") return text;
  }
  return "";
}

function getFrequencyByCode(code: string): FreqRow | undefined {
  return db.prepare("SELECT id, code, name, quantity, unit FROM hygiene_frequencies WHERE code = ?").get(code) as FreqRow | undefined;
}

function ensurePlan(centerId: number, name: string): number {
  const existing = db.prepare("SELECT id FROM hygiene_plans WHERE center_id = ?").get(centerId) as { id: number } | undefined;
  if (existing) {
    if (name) db.prepare("UPDATE hygiene_plans SET name = ? WHERE id = ? AND (name = '' OR name IS NULL)").run(name, existing.id);
    return existing.id;
  }
  return db.prepare("INSERT INTO hygiene_plans (center_id, name, notes, active) VALUES (?, ?, '', 1)").run(centerId, name).lastInsertRowid as number;
}

/**
 * Read a hygiene plan Excel file. Two layouts are accepted:
 *  - The Samsic / Limpieza sheet: CLIENTE, ELEMENTO, CENTRO, ZONA, TIPO, SUBZONA,
 *    FRECUENCIA_CALCULO, FRECUENCIA_INFO, TIEMPO, FACTOR, HORAS_SEM, TURNO, AUDITABLE,
 *    FECHA_INICIO, FECHA_ULTIMA_VALIDACION, PROXIMA_FECHA.
 *  - The old template: TAREA, ZONA, SUBZONA, ELEMENTO, TIPO, FRECUENCIA_INFO, TURNO...
 */
export async function parseHygieneFile(file: File): Promise<HygieneImportResult> {
  const table = await readExcelTableTyped(file);
  const headers = table.headers;
  const has = (name: string) => headers.includes(name);
  const attached =
    has("centro") &&
    has("zona") &&
    (has("frecuencia_calculo") || has("frecuencia_informativa") || has("frecuencia_info")) &&
    !has("tarea") &&
    !has("titulo");

  const rows: HygieneImportRow[] = [];
  const preview: HygieneImportPreviewRow[] = [];
  const errors: { line: number; message: string }[] = [];
  const warningSet = new Set<string>();
  const insightSet = new Set<string>();
  const seenRows = new Map<string, number>();

  table.rows.forEach((rawRow, index) => {
    const row = rawRow as TypedRow;
    const line = index + 2;
    const isEmpty = Object.values(row).every((value) => {
      if (value instanceof Date) return false;
      return String(value ?? "").trim() === "";
    });
    if (isEmpty) return;

    let title: string;
    let zone: string;
    let subzone: string;
    let element: string;
    if (attached) {
      zone = rawCell(row, ["centro"]) || rawCell(row, ["zona"]);
      subzone = rawCell(row, ["zona"]);
      element = rawCell(row, ["elemento"]);
      title = rawCell(row, ["subzona"]) || rawCell(row, ["elemento"]) || rawCell(row, ["zona"]) || rawCell(row, ["centro"]);
    } else {
      title = rawCell(row, ["tarea", "titulo", "nombre", "title", "actividad"]);
      zone = rawCell(row, ["zona", "zone", "ubicacion"]);
      subzone = rawCell(row, ["subzona", "sub_zona", "subzone"]);
      element = rawCell(row, ["elemento", "elementos"]);
    }
    const taskType = rawCell(row, ["tipo", "tipo_limpieza", "tipo_de_limpieza"]);
    const zoneType = rawCell(row, ["tipo_zona", "tipo_de_zona"]);
    const frequencyInfoRaw = rawCell(row, ["frecuencia_info", "frecuencia_informativa", "frecuencia", "periodicidad"]);
    const frequencyDaysRaw = rawCell(row, ["frecuencia_calculo", "frecuencia_de_calculo", "frecuencia_calc", "frecuencia_dias", "dias_frecuencia"]);
    const turnoRaw = rawCell(row, ["turno", "shift", "turno_trabajo"]);
    const auditableRaw = rawCell(row, ["auditable", "auditable_si_no", "auditoria"]);
    const startRaw = dateCell(row, ["fecha_inicio", "inicio", "fecha_de_inicio"]);
    const lastRaw = dateCell(row, ["fecha_ultima_validacion", "fecha_ultima", "fecha_ultima_realizacion", "ultima_realizacion", "fecha_ultima_ejecucion", "ultima_validacion"]);
    const nextRaw = dateCell(row, ["proxima_fecha", "proxima_fecha_ejecucion", "fecha_proxima"]);
    const minutesRaw = rawCell(row, ["tiempo", "tiempo_min", "tiempo_estimado", "minutos", "tiempo_minutos"]);
    const factorRaw = rawCell(row, ["factor"]);
    const notes = rawCell(row, ["notas", "notes", "observaciones"]);
    const sortOrder = Math.trunc(parseNumber(rawCell(row, ["orden", "sort_order", "n"]))) || index + 1;
    const active = attached ? 1 : rawCell(row, ["activo", "active", "estado"]) ? (["0", "no", "false", "inactivo", "n"].includes(rawCell(row, ["activo", "active", "estado"]).toLowerCase()) ? 0 : 1) : 1;

    const rowErrors: string[] = [];
    if (!title) rowErrors.push("falta la tarea (columna SUBZONA o TAREA)");

    const days = parsePositiveInt(frequencyDaysRaw);
    let frequency: FreqRow | undefined;
    if (!frequencyDaysRaw && !frequencyInfoRaw) {
      rowErrors.push("falta la frecuencia (FRECUENCIA_CALCULO o FRECUENCIA_INFO)");
    } else {
      const infoCode = frequencyInfoRaw ? normalizeFrequencyCode(frequencyInfoRaw) : "";
      if (infoCode) frequency = getFrequencyByCode(infoCode);
      if (!frequency && days > 0) {
        const derived = frequencyCodeFromDays(days);
        if (derived) frequency = getFrequencyByCode(derived);
      }
      if (!frequency) {
        frequency = getFrequencyByCode("d");
        warningSet.add(`Fila ${line}: frecuencia «${frequencyInfoRaw || frequencyDaysRaw}» no reconocida. Se usa el catálogo Diaria como referencia y se guardan los días indicados.`);
      }
    }

    let shift: HygieneShift = "manana";
    if (turnoRaw) {
      const parsed = parseShift(turnoRaw);
      if (!parsed) rowErrors.push(`turno «${turnoRaw}» no válido (usa dia, tarde o noche)`);
      else shift = parsed;
    }

    const startDate = startRaw === "" ? "" : parseExcelDate(startRaw);
    if (startRaw !== "" && !startDate) rowErrors.push(`fecha de inicio «${String(startRaw)}» no válida`);
    const lastDate = lastRaw === "" ? "" : parseExcelDate(lastRaw);
    if (lastRaw !== "" && !lastDate) rowErrors.push(`fecha última «${String(lastRaw)}» no válida`);
    if (nextRaw !== "" && !parseExcelDate(nextRaw)) rowErrors.push(`próxima fecha «${String(nextRaw)}» no válida`);

    if (rowErrors.length > 0) {
      errors.push({ line, message: rowErrors.join("; ") });
      return;
    }

    const minutes = parseNumber(minutesRaw);
    const factorValue = factorRaw ? parseNumber(factorRaw) : 1;
    const factor = factorValue > 0 ? factorValue : 1;
    const importRow: HygieneImportRow = {
      frequencyId: frequency!.id,
      shift,
      title,
      description: "",
      zone,
      subzone,
      element,
      task_type: taskType,
      zone_type: zoneType,
      frequency_days: days,
      frequency_info: frequencyInfoRaw || frequency!.code,
      estimated_minutes: minutes > 0 ? minutes : 0,
      factor,
      auditable: parseAuditable(auditableRaw),
      start_date: startDate,
      last_date: lastDate,
      notes,
      sortOrder,
      active
    };
    const duplicateKey = `${row.zone}|${row.subzone}|${importRow.title}|${importRow.shift}`.toUpperCase();
    const previousLine = seenRows.get(duplicateKey);
    if (previousLine) {
      insightSet.add(`Fila ${line}: posible duplicado de la fila ${previousLine} (${importRow.zone || "sin zona"} / ${importRow.title}).`);
    } else {
      seenRows.set(duplicateKey, line);
    }
    if (importRow.estimated_minutes <= 0) {
      insightSet.add(`Fila ${line}: «${importRow.title}» no tiene TIEMPO. Revisa los minutos estimados.`);
    }
    if (days > 0 && frequencyInfoRaw) {
      const infoCode = normalizeFrequencyCode(frequencyInfoRaw);
      const derived = frequencyCodeFromDays(days);
      if (infoCode && derived && infoCode !== derived) {
        insightSet.add(
          `Fila ${line}: FRECUENCIA_INFO «${frequencyInfoRaw}» no cuadra con ${days} días (sugerencia: ${derived.toUpperCase()}).`
        );
      }
    }
    if (importRow.auditable === 1 && !importRow.last_date) {
      insightSet.add(`Fila ${line}: faena auditable «${importRow.title}» sin FECHA_ULTIMA_VALIDACION.`);
    }
    rows.push(importRow);

    if (preview.length < 50) {
      preview.push({
        line,
        title: importRow.title,
        zone: importRow.zone,
        subzone: importRow.subzone,
        element: importRow.element,
        taskType: importRow.task_type,
        turno: importRow.shift === "manana" ? "dia" : importRow.shift,
        frequencyInfo: importRow.frequency_info,
        frequencyDays: importRow.frequency_days,
        minutes: importRow.estimated_minutes,
        factor: importRow.factor,
        auditable: importRow.auditable ? "S" : "N",
        startDate: importRow.start_date,
        lastDate: importRow.last_date
      });
    }
  });

  return {
    rows,
    preview,
    errors,
    warnings: [...warningSet],
    insights: [...insightSet].slice(0, 30),
    headers,
    totalRows: table.rows.length
  };
}

/** Replace all tasks of one center with the imported rows. */
export function replaceHygienePlan(centerId: number, rows: HygieneImportRow[], planName: string) {
  const planId = ensurePlan(centerId, planName);
  db.prepare("UPDATE hygiene_plans SET name = ? WHERE id = ?").run(planName, planId);
  const insert = db.prepare(
    `INSERT INTO hygiene_tasks (center_id, plan_id, frequency_id, shift, code, title, description, zone, subzone, element, task_type, zone_type, frequency_days, frequency_info, estimated_minutes, factor, auditable, start_date, last_date, notes, sort_order, active)
     VALUES (?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const run = db.transaction(() => {
    db.prepare("DELETE FROM hygiene_tasks WHERE center_id = ?").run(centerId);
    for (const r of rows) {
      insert.run(
        centerId, planId, r.frequencyId, r.shift, r.title, r.description, r.zone, r.subzone, r.element,
        r.task_type, r.zone_type, r.frequency_days, r.frequency_info, r.estimated_minutes, r.factor,
        r.auditable, r.start_date, r.last_date, r.notes, r.sortOrder, r.active
      );
    }
  });
  run();
  return planId;
}
