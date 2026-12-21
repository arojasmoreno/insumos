"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, canAccessCenter } from "@/lib/auth";
import { fail, text, intValue, resolveCenter } from "@/lib/inventory";
import { readExcelTableTyped, parseActive } from "@/lib/excel";
import { normalizeFrequencyCode, parseShift, parseNumber, parsePositiveInt, parseAuditable, parseExcelDate, frequencyCodeFromDays, frequencyDaysFromCatalog } from "@/lib/hygiene";
import { daysInMonth, isoDate, scheduledDatesInMonth, scheduledDatesWithOverrides, todayIso } from "@/lib/hygieneCalendar";
import { HYGIENE_TASK_SELECT } from "@/lib/hygiene";
import type { FrequencyUnit, HygieneShift, HygieneTask } from "@/lib/types";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 5000;
const FREQ_UNITS = new Set(["dias", "semanas", "meses", "anos"]);

function activeFlag(formData: FormData): number {
  return formData.get("active") ? 1 : 0;
}

function revalidateHygiene() {
  revalidatePath("/plan-higiene");
  revalidatePath("/plan-higiene/extra");
  revalidatePath("/frecuencias-higiene");
}

function readShift(formData: FormData, errorPath: string): HygieneShift {
  const raw = text(formData, "shift");
  const parsed = parseShift(raw);
  if (!parsed) fail(errorPath, "Debes indicar el turno: mañana, tarde o noche.");
  return parsed as HygieneShift;
}

function readFrequencyId(formData: FormData, errorPath: string): number {
  const id = intValue(formData, "frequency_id", 0);
  if (!id) fail(errorPath, "Debes indicar la frecuencia.");
  const row = db.prepare("SELECT id FROM hygiene_frequencies WHERE id = ?").get(id) as { id: number } | undefined;
  if (!row) fail(errorPath, "La frecuencia indicada no existe.");
  return id;
}

/** Fill Frecuencia cálculo (days) and Frecuencia info (code) from the frequencies table. */
function applyCatalogFrequency(frequencyId: number, extra: HygieneExtraValues): HygieneExtraValues {
  const freq = db.prepare("SELECT id, code, quantity, unit FROM hygiene_frequencies WHERE id = ?").get(frequencyId) as
    | { id: number; code: string; quantity: number; unit: FrequencyUnit }
    | undefined;
  if (!freq) return extra;
  return {
    ...extra,
    frequency_days: frequencyDaysFromCatalog(freq),
    frequency_info: freq.code.toUpperCase()
  };
}

type HygieneExtraValues = {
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
};

function readExtraValues(formData: FormData, errorPath: string): HygieneExtraValues {
  const factorRaw = text(formData, "factor");
  const factor = factorRaw ? parseNumber(factorRaw) : 1;
  if (factorRaw && (!Number.isFinite(factor) || factor <= 0)) {
    fail(errorPath, "El factor debe ser un número mayor que 0.");
  }
  const startDateRaw = text(formData, "start_date");
  const lastDateRaw = text(formData, "last_date");
  const startDate = startDateRaw ? parseExcelDate(startDateRaw) : "";
  const lastDate = lastDateRaw ? parseExcelDate(lastDateRaw) : "";
  if (startDateRaw && !startDate) fail(errorPath, "La fecha de inicio no es válida. Usa AAAA-MM-DD.");
  if (lastDateRaw && !lastDate) fail(errorPath, "La fecha última no es válida. Usa AAAA-MM-DD.");
  return {
    subzone: text(formData, "subzone"),
    element: text(formData, "element"),
    task_type: text(formData, "task_type"),
    zone_type: text(formData, "zone_type"),
    frequency_days: intValue(formData, "frequency_days", 0),
    frequency_info: text(formData, "frequency_info"),
    estimated_minutes: parseNumber(text(formData, "estimated_minutes")),
    factor: factorRaw ? factor : 1,
    auditable: formData.get("auditable") ? 1 : 0,
    start_date: startDate,
    last_date: lastDate
  };
}

function getFrequencyByCode(code: string) {
  return db.prepare("SELECT id, code, name, quantity, unit, active FROM hygiene_frequencies WHERE code = ?").get(code) as
    | { id: number; code: string; name: string; quantity: number; unit: string; active: number }
    | undefined;
}

function ensurePlan(centerId: number, name: string): number {
  const existing = db.prepare("SELECT id FROM hygiene_plans WHERE center_id = ?").get(centerId) as { id: number } | undefined;
  if (existing) {
    if (name) db.prepare("UPDATE hygiene_plans SET name = ? WHERE id = ? AND (name = '' OR name IS NULL)").run(name, existing.id);
    return existing.id;
  }
  const id = db.prepare("INSERT INTO hygiene_plans (center_id, name, notes, active) VALUES (?, ?, '', 1)").run(centerId, name).lastInsertRowid as number;
  return id;
}

async function readFile(formData: FormData, errorPath: string): Promise<File> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) fail(errorPath, "Elige un archivo Excel (.xlsx).");
  if (!file.name.toLowerCase().endsWith(".xlsx")) fail(errorPath, "El archivo debe ser Excel .xlsx.");
  if (file.size > MAX_FILE_BYTES) fail(errorPath, "El archivo es demasiado grande. Máximo 5 MB.");
  return file;
}

// ---------- Frequencies (shared catalog) ----------
export async function createFrequencyAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/frecuencias-higiene", "No tienes permiso para crear frecuencias.");
  const errorPath = "/frecuencias-higiene/nueva";
  const code = text(formData, "code").toLowerCase();
  const name = text(formData, "name");
  if (!code) fail(errorPath, "El código de la frecuencia es obligatorio.");
  if (!name) fail(errorPath, "El nombre de la frecuencia es obligatorio.");
  const quantity = intValue(formData, "quantity", 1);
  if (!quantity || quantity < 1) fail(errorPath, "La cantidad es obligatoria (ej.: 2 en «2d»).");
  const unitRaw = text(formData, "unit") || "dias";
  if (!FREQ_UNITS.has(unitRaw)) fail(errorPath, "La unidad no es válida.");
  const dup = db.prepare("SELECT id FROM hygiene_frequencies WHERE code = ?").get(code);
  if (dup) fail(errorPath, `Ya existe una frecuencia con el código ${code}.`);
  const sort = intValue(formData, "sort_order", 999);
  db.prepare("INSERT INTO hygiene_frequencies (code, name, quantity, unit, sort_order, active) VALUES (?, ?, ?, ?, ?, ?)")
    .run(code, name, quantity, unitRaw as FrequencyUnit, sort, activeFlag(formData));
  revalidateHygiene();
  redirect("/frecuencias-higiene?ok=" + encodeURIComponent("Frecuencia creada."));
}

export async function updateFrequencyAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/frecuencias-higiene", "No tienes permiso para editar frecuencias.");
  const id = intValue(formData, "id", 0);
  const existing = db.prepare("SELECT id FROM hygiene_frequencies WHERE id = ?").get(id) as { id: number } | undefined;
  if (!existing) fail("/frecuencias-higiene", "Frecuencia no encontrada.");
  const errorPath = `/frecuencias-higiene/${id}/editar`;
  const code = text(formData, "code").toLowerCase();
  const name = text(formData, "name");
  if (!code) fail(errorPath, "El código de la frecuencia es obligatorio.");
  if (!name) fail(errorPath, "El nombre de la frecuencia es obligatorio.");
  const quantity = intValue(formData, "quantity", 1);
  if (!quantity || quantity < 1) fail(errorPath, "La cantidad es obligatoria.");
  const unitRaw = text(formData, "unit") || "dias";
  if (!FREQ_UNITS.has(unitRaw)) fail(errorPath, "La unidad no es válida.");
  const dup = db.prepare("SELECT id FROM hygiene_frequencies WHERE code = ? AND id <> ?").get(code, id);
  if (dup) fail(errorPath, `Ya existe otra frecuencia con el código ${code}.`);
  db.prepare("UPDATE hygiene_frequencies SET code = ?, name = ?, quantity = ?, unit = ?, sort_order = ?, active = ? WHERE id = ?")
    .run(code, name, quantity, unitRaw as FrequencyUnit, intValue(formData, "sort_order", 0), activeFlag(formData), id);
  revalidateHygiene();
  redirect("/frecuencias-higiene?ok=" + encodeURIComponent("Frecuencia actualizada."));
}

export async function deleteFrequencyAction(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") fail("/frecuencias-higiene", "Solo un administrador puede borrar frecuencias.");
  const id = intValue(formData, "id", 0);
  const used = db.prepare("SELECT COUNT(*) AS total FROM hygiene_tasks WHERE frequency_id = ?").get(id) as { total: number };
  if (used.total > 0) fail("/frecuencias-higiene", "No se puede borrar: ya hay tareas con esta frecuencia. Déjala inactiva.");
  db.prepare("DELETE FROM hygiene_frequencies WHERE id = ?").run(id);
  revalidateHygiene();
  redirect("/frecuencias-higiene?ok=" + encodeURIComponent("Frecuencia borrada."));
}

// ---------- Plan header ----------
export async function savePlanAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/plan-higiene", "No tienes permiso para editar el plan de higiene.");
  const centerId = resolveCenter(user, intValue(formData, "center_id", 0) || null, "/plan-higiene");
  const name = text(formData, "name");
  const existing = db.prepare("SELECT id FROM hygiene_plans WHERE center_id = ?").get(centerId) as { id: number } | undefined;
  if (existing) {
    db.prepare("UPDATE hygiene_plans SET name = ?, notes = ?, active = ? WHERE id = ?")
      .run(name, text(formData, "notes"), activeFlag(formData), existing.id);
  } else {
    db.prepare("INSERT INTO hygiene_plans (center_id, name, notes, active) VALUES (?, ?, ?, ?)")
      .run(centerId, name, text(formData, "notes"), activeFlag(formData));
  }
  revalidateHygiene();
  redirect("/plan-higiene?ok=" + encodeURIComponent("Plan de higiene guardado.") + `&centro=${centerId}`);
}

// ---------- Tasks (per center) ----------
export async function createHygieneTaskAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/plan-higiene", "No tienes permiso para crear tareas de higiene.");
  const centerId = resolveCenter(user, intValue(formData, "center_id", 0) || null, "/plan-higiene/nueva");
  const errorPath = "/plan-higiene/nueva";
  const frequencyId = readFrequencyId(formData, errorPath);
  const shift = readShift(formData, errorPath);
  const title = text(formData, "title");
  if (!title) fail(errorPath, "El título de la tarea es obligatorio.");
  const planId = ensurePlan(centerId, "");
  const extra = applyCatalogFrequency(frequencyId, readExtraValues(formData, errorPath));
  db.prepare(
    `INSERT INTO hygiene_tasks (center_id, plan_id, frequency_id, shift, code, title, description, zone, subzone, element, task_type, zone_type, frequency_days, frequency_info, estimated_minutes, factor, auditable, start_date, last_date, notes, sort_order, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(centerId, planId, frequencyId, shift, text(formData, "code").toUpperCase(), title,
    text(formData, "description"), text(formData, "zone"), extra.subzone, extra.element, extra.task_type, extra.zone_type,
    extra.frequency_days, extra.frequency_info, extra.estimated_minutes, extra.factor, extra.auditable, extra.start_date, extra.last_date,
    text(formData, "notes"), intValue(formData, "sort_order", 0), activeFlag(formData));
  revalidateHygiene();
  redirect(`/plan-higiene?ok=${encodeURIComponent("Tarea creada.")}&centro=${centerId}`);
}

export async function updateHygieneTaskAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/plan-higiene", "No tienes permiso para editar tareas de higiene.");
  const id = intValue(formData, "id", 0);
  const existing = db.prepare("SELECT * FROM hygiene_tasks WHERE id = ?").get(id) as
    | { id: number; center_id: number }
    | undefined;
  if (!existing) fail("/plan-higiene", "Tarea no encontrada.");
  if (!canAccessCenter(user, existing.center_id)) fail("/plan-higiene", "Esta tarea no pertenece a tu centro.");
  const errorPath = `/plan-higiene/${id}/editar`;
  const frequencyId = readFrequencyId(formData, errorPath);
  const shift = readShift(formData, errorPath);
  const title = text(formData, "title");
  if (!title) fail(errorPath, "El título de la tarea es obligatorio.");
  const extra = applyCatalogFrequency(frequencyId, readExtraValues(formData, errorPath));
  db.prepare(
    `UPDATE hygiene_tasks SET frequency_id = ?, shift = ?, code = ?, title = ?, description = ?, zone = ?, subzone = ?, element = ?, task_type = ?, zone_type = ?, frequency_days = ?, frequency_info = ?, estimated_minutes = ?, factor = ?, auditable = ?, start_date = ?, last_date = ?, notes = ?, sort_order = ?, active = ? WHERE id = ?`
  ).run(frequencyId, shift, text(formData, "code").toUpperCase(), title,
    text(formData, "description"), text(formData, "zone"), extra.subzone, extra.element, extra.task_type, extra.zone_type,
    extra.frequency_days, extra.frequency_info, extra.estimated_minutes, extra.factor, extra.auditable, extra.start_date, extra.last_date,
    text(formData, "notes"), intValue(formData, "sort_order", 0), activeFlag(formData), id);
  revalidateHygiene();
  redirect(`/plan-higiene?ok=${encodeURIComponent("Tarea actualizada.")}&centro=${existing.center_id}`);
}

export async function deleteHygieneTaskAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/plan-higiene", "No tienes permiso para borrar tareas de higiene.");
  const id = intValue(formData, "id", 0);
  const existing = db.prepare("SELECT center_id FROM hygiene_tasks WHERE id = ?").get(id) as { center_id: number } | undefined;
  if (!existing) fail("/plan-higiene", "Tarea no encontrada.");
  if (!canAccessCenter(user, existing.center_id)) fail("/plan-higiene", "Esta tarea no pertenece a tu centro.");
  db.prepare("DELETE FROM hygiene_tasks WHERE id = ?").run(id);
  revalidateHygiene();
  redirect(`/plan-higiene?ok=${encodeURIComponent("Tarea borrada.")}&centro=${existing.center_id}`);
}

// ---------- Import plan from Excel ----------
type TypedRow = Record<string, string | number | Date>;

function textCell(row: TypedRow, keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    if (value === undefined || value === null) continue;
    const text = String(value).trim();
    if (text !== "") return text;
  }
  return "";
}

function numberCell(row: TypedRow, keys: string[]): number {
  for (const key of keys) {
    const value = row[key];
    if (value === undefined || value === null) continue;
    if (value instanceof Date) continue;
    const text = String(value).trim();
    if (text === "") continue;
    const n = Number(text.replace(",", "."));
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function dateCell(row: TypedRow, keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (value === undefined || value === null) continue;
    const text = value instanceof Date ? value.toISOString().slice(0, 10) : String(value).trim();
    if (text === "") continue;
    // Invalid or placeholder dates (00/00/0000) become empty instead of blocking the import.
    return parseExcelDate(value as string | Date | number);
  }
  return "";
}

export async function importHygienePlanAction(formData: FormData) {
  const user = await requireUser();
  const errorPath = "/plan-higiene";
  if (user.role === "user") fail(errorPath, "No tienes permiso para importar el plan de higiene.");

  const centerId = resolveCenter(user, intValue(formData, "center_id", 0) || null, errorPath);
  const file = await readFile(formData, errorPath);
  let table;
  try {
    table = await readExcelTableTyped(file);
  } catch {
    fail(errorPath, "No se pudo leer el archivo. Usa un Excel .xlsx con cabeceras en la primera fila.");
  }

  type Row = {
    frequencyId: number; frequencyCode: string; shift: HygieneShift; code: string;
    title: string; description: string; zone: string; subzone: string; element: string;
    task_type: string; zone_type: string; frequency_days: number; frequency_info: string;
    estimated_minutes: number; factor: number; auditable: number; start_date: string; last_date: string;
    notes: string; sortOrder: number; active: number;
  };
  const rows: Row[] = [];
  const skipped: string[] = [];

  if (table.rows.length === 0) fail(errorPath, "El archivo no tiene filas de datos.");
  if (table.rows.length > MAX_ROWS) fail(errorPath, `El archivo tiene más de ${MAX_ROWS} filas.`);

  table.rows.forEach((row, index) => {
    const line = index + 2;
    const title = textCell(row as TypedRow, ["tarea", "titulo", "nombre", "title", "descripcion_tarea", "actividad"]);
    const days = parsePositiveInt(String(numberCell(row as TypedRow, ["frecuencia_calculo", "frecuencia_dias", "dias_frecuencia", "frequency_days"])));
    const freqRaw = textCell(row as TypedRow, ["frecuencia_info", "frecuencia", "frequency", "periodicidad", "frecuencia_codigo", "codigo_frecuencia"]);
    let freqCode = freqRaw ? normalizeFrequencyCode(freqRaw) : "";
    let freq = freqCode ? getFrequencyByCode(freqCode) : undefined;
    // If the info code is missing or unknown, use FRECUENCIA_CALCULO days.
    if (!freq && days > 0) {
      const derived = frequencyCodeFromDays(days);
      const found = derived ? getFrequencyByCode(derived) : undefined;
      if (found) {
        freq = found;
        freqCode = derived;
      }
    }
    const shiftRaw = textCell(row as TypedRow, ["turno", "shift", "turno_trabajo"]);
    const shift = parseShift(shiftRaw);
    const start_date = dateCell(row as TypedRow, ["fecha_inicio", "fecha_de_inicio", "start_date", "inicio"]);
    const last_date = dateCell(row as TypedRow, ["fecha_ultima_validacion", "fecha_ultima", "ultima_fecha", "last_date", "fecha_ultima_realizacion"]);
    const factorRaw = textCell(row as TypedRow, ["factor"]);
    const factor = factorRaw ? parseNumber(factorRaw) : 1;

    const problems: string[] = [];
    if (!title) problems.push("falta el título de la tarea");
    if (!freq) {
      problems.push(
        freqRaw
          ? `la frecuencia «${freqRaw}» no existe y no hay frecuencia_calculo para calcularla`
          : "falta la frecuencia (columna frecuencia_info)"
      );
    }
    if (!shift) problems.push(`el turno «${shiftRaw}» no es válido (usa Mañana, Tarde o Noche)`);
    if (problems.length > 0) {
      skipped.push(`Fila ${line}: ${problems.join(" y ")}.`);
      return;
    }

    rows.push({
      frequencyId: freq!.id,
      frequencyCode: freqCode,
      shift: shift as HygieneShift,
      code: textCell(row as TypedRow, ["codigo", "code", "codigo_tarea", "id_tarea"]).toUpperCase(),
      title,
      description: textCell(row as TypedRow, ["descripcion", "description", "detalle"]),
      zone: textCell(row as TypedRow, ["zona", "zone", "ubicacion"]),
      subzone: textCell(row as TypedRow, ["subzona", "subzone"]),
      element: textCell(row as TypedRow, ["elemento", "element"]),
      task_type: textCell(row as TypedRow, ["tipo", "task_type", "tipo_tarea"]),
      zone_type: textCell(row as TypedRow, ["tipo_de_zona", "tipo_zona", "zone_type"]),
      frequency_days: days,
      frequency_info: freqRaw || freqCode.toUpperCase(),
      estimated_minutes: numberCell(row as TypedRow, ["tiempo", "tiempo_estimado", "estimated_minutes", "minutos"]),
      factor: factorRaw && factor > 0 ? factor : 1,
      auditable: parseAuditable(textCell(row as TypedRow, ["auditable"])),
      start_date,
      last_date,
      notes: textCell(row as TypedRow, ["notas", "notes", "observaciones"]),
      sortOrder: Math.trunc(numberCell(row as TypedRow, ["orden", "sort_order"])),
      active: parseActive(textCell(row as TypedRow, ["activo", "active", "estado"]))
    });
  });

  if (rows.length === 0) {
    fail(
      errorPath,
      `No se importó nada. ${skipped.slice(0, 6).join(" ")}${skipped.length > 6 ? ` Y ${skipped.length - 6} filas más con error.` : ""}`
    );
  }

  const planName = text(formData, "plan_name") || "Plan de higiene";
  const planId = ensurePlan(centerId, planName);
  db.prepare("UPDATE hygiene_plans SET name = ? WHERE id = ?").run(planName, planId);
  const insert = db.prepare(
    `INSERT INTO hygiene_tasks (center_id, plan_id, frequency_id, shift, code, title, description, zone, subzone, element, task_type, zone_type, frequency_days, frequency_info, estimated_minutes, factor, auditable, start_date, last_date, notes, sort_order, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const run = db.transaction(() => {
    // A new import replaces the current plan of this center.
    db.prepare("DELETE FROM hygiene_tasks WHERE center_id = ?").run(centerId);
    for (const r of rows) {
      insert.run(centerId, planId, r.frequencyId, r.shift, r.code, r.title, r.description, r.zone, r.subzone, r.element, r.task_type, r.zone_type, r.frequency_days, r.frequency_info, r.estimated_minutes, r.factor, r.auditable, r.start_date, r.last_date, r.notes, r.sortOrder, r.active);
    }
  });
  run();

  revalidateHygiene();
  const skipText = skipped.length
    ? ` ${skipped.length} ${skipped.length === 1 ? "fila no se importó" : "filas no se importaron"}: ${skipped.slice(0, 5).join(" ")}${skipped.length > 5 ? ` Y ${skipped.length - 5} más.` : ""}`
    : "";
  redirect(`/plan-higiene?ok=${encodeURIComponent(`Se importaron ${rows.length} tareas en el plan de higiene.${skipText}`)}&centro=${centerId}`);
}

function intValueFromText(raw: string): number {
  const n = Number(raw);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

/**
 * Move pending faenas from future days over 480 minutes to lighter days of the same shift and month.
 * Past days are never moved, so overdue work stays visible.
 */
export async function redistributeHygieneLoadAction(formData: FormData) {
  const user = await requireUser();
  const back = planUrlBack(formData);
  if (user.role === "user") fail(back, "No tienes permiso para redistribuir la carga.");
  const centerId = resolveCenter(user, intValue(formData, "center_id", 0) || null, back);
  const mes = text(formData, "mes");
  const m = /^(\d{4})-(\d{2})$/.exec(mes);
  if (!m) fail(back, "El mes no es válido.");
  const year = Number(m![1]);
  const month = Number(m![2]);
  const monthRef = { year, month0: month - 1 };
  const totalDays = daysInMonth(year, month - 1);
  const firstDay = isoDate(year, month - 1, 1);
  const lastDay = isoDate(year, month - 1, totalDays);
  const today = todayIso();
  const MAX_DAY_MINUTES = 480;

  const tasks = db
    .prepare(HYGIENE_TASK_SELECT + " WHERE t.center_id = ? AND t.active = 1")
    .all(centerId) as HygieneTask[];
  if (tasks.length === 0) redirect(planUrlBack(formData, { ok: "No hay faenas activas para redistribuir." }));

  const overrideRows = db
    .prepare(
      `SELECT o.task_id, o.dia, o.incluido FROM hygiene_day_overrides o
         JOIN hygiene_tasks t ON t.id = o.task_id
        WHERE t.center_id = ? AND o.dia BETWEEN ? AND ?`
    )
    .all(centerId, firstDay, lastDay) as { task_id: number; dia: string; incluido: number }[];
  const overridesByTask = new Map<number, { dia: string; incluido: number }[]>();
  for (const row of overrideRows) {
    const list = overridesByTask.get(row.task_id) ?? [];
    list.push({ dia: row.dia, incluido: row.incluido });
    overridesByTask.set(row.task_id, list);
  }
  const doneRows = db
    .prepare("SELECT DISTINCT task_id, completed_on FROM hygiene_completions WHERE center_id = ? AND completed_on BETWEEN ? AND ?")
    .all(centerId, firstDay, lastDay) as { task_id: number; completed_on: string }[];
  const doneSet = new Set(doneRows.map((row) => `${row.task_id}|${row.completed_on}`));
  const holidayRows = db
    .prepare("SELECT date FROM hygiene_holidays WHERE center_id = ? AND date BETWEEN ? AND ?")
    .all(centerId, firstDay, lastDay) as { date: string }[];
  const holidaySet = new Set(holidayRows.map((row) => row.date));

  const baseByTask = new Map<number, Set<string>>();
  const scheduledByTask = new Map<number, Set<string>>();
  for (const task of tasks) {
    baseByTask.set(task.id, new Set(scheduledDatesInMonth(task, monthRef)));
    scheduledByTask.set(
      task.id,
      new Set(scheduledDatesWithOverrides(task, monthRef, overridesByTask.get(task.id) ?? []))
    );
  }

  const futureDays: string[] = [];
  for (let day = 1; day <= totalDays; day++) {
    const date = isoDate(year, month - 1, day);
    if (date >= today && !holidaySet.has(date)) futureDays.push(date);
  }
  if (futureDays.length < 2) {
    redirect(planUrlBack(formData, { ok: "No hay suficientes días futuros este mes para redistribuir la carga." }));
  }

  type DayLoad = { minutes: number; items: { taskId: number; minutes: number }[] };
  const overridesUpdates = new Map<string, { taskId: number; dia: string; incluido: number | null }>();
  const setDesired = (taskId: number, dia: string, desired: boolean) => {
    const baseHas = baseByTask.get(taskId)?.has(dia) ?? false;
    overridesUpdates.set(`${taskId}|${dia}`, {
      taskId,
      dia,
      incluido: desired === baseHas ? null : desired ? 1 : 0
    });
  };

  let moved = 0;
  for (const shift of ["manana", "tarde", "noche"] as HygieneShift[]) {
    const shiftTasks = tasks.filter((t) => t.shift === shift);
    if (shiftTasks.length === 0) continue;
    const load = new Map<string, DayLoad>();
    for (const date of futureDays) load.set(date, { minutes: 0, items: [] });
    for (const task of shiftTasks) {
      const scheduled = scheduledByTask.get(task.id)!;
      const minutes = Math.max(0, Math.round(task.estimated_minutes ?? 0));
      for (const date of scheduled) {
        const entry = load.get(date);
        if (!entry) continue;
        entry.minutes += minutes;
        if (!doneSet.has(`${task.id}|${date}`)) entry.items.push({ taskId: task.id, minutes });
      }
    }

    const overloaded = futureDays
      .filter((date) => (load.get(date)?.minutes ?? 0) > MAX_DAY_MINUTES)
      .sort((a, b) => (load.get(b)?.minutes ?? 0) - (load.get(a)?.minutes ?? 0));

    for (const sourceDate of overloaded) {
      const source = load.get(sourceDate);
      if (!source) continue;
      const candidates = source.items.slice().sort((a, b) => b.minutes - a.minutes);
      for (const item of candidates) {
        if (source.minutes <= MAX_DAY_MINUTES) break;
        if (!source.items.includes(item)) continue;
        const task = tasks.find((t) => t.id === item.taskId);
        if (!task) continue;
        const scheduled = scheduledByTask.get(task.id)!;
        const targets = futureDays
          .filter(
            (date) =>
              date !== sourceDate &&
              !scheduled.has(date) &&
              (load.get(date)?.minutes ?? 0) + item.minutes < source.minutes &&
              (load.get(date)?.minutes ?? 0) + item.minutes <= MAX_DAY_MINUTES
          )
          .sort((a, b) => (load.get(a)?.minutes ?? 0) - (load.get(b)?.minutes ?? 0));
        const targetDate = targets[0];
        if (!targetDate) continue;
        const target = load.get(targetDate)!;
        source.items = source.items.filter((row) => row !== item);
        source.minutes -= item.minutes;
        target.items.push(item);
        target.minutes += item.minutes;
        scheduled.delete(sourceDate);
        scheduled.add(targetDate);
        setDesired(task.id, sourceDate, false);
        setDesired(task.id, targetDate, true);
        moved += 1;
      }
    }
  }

  if (moved === 0) {
    redirect(
      planUrlBack(formData, {
        ok: `Carga correcta: no hay días futuros por encima de ${MAX_DAY_MINUTES} min con faenas que se puedan mover.`
      })
    );
  }

  const run = db.transaction(() => {
    const del = db.prepare("DELETE FROM hygiene_day_overrides WHERE task_id = ? AND dia = ?");
    const ups = db.prepare(
      "INSERT INTO hygiene_day_overrides (task_id, dia, incluido) VALUES (?, ?, ?) ON CONFLICT(task_id, dia) DO UPDATE SET incluido = excluded.incluido"
    );
    for (const row of overridesUpdates.values()) {
      if (row.incluido === null) del.run(row.taskId, row.dia);
      else ups.run(row.taskId, row.dia, row.incluido);
    }
  });
  run();
  revalidateHygiene();
  revalidatePath("/rutas-limpieza");
  redirect(
    planUrlBack(formData, {
      ok: `Carga equilibrada: ${moved} ${moved === 1 ? "faena movida" : "faenas movidas"} de días con más de ${MAX_DAY_MINUTES} min a días con menos carga.`
    })
  );
}

// ---------- Completions (tarea hecha) ----------
export async function completeHygieneTaskAction(formData: FormData) {
  const user = await requireUser();
  const taskId = intValue(formData, "task_id", 0);
  const errorPath = (formData.get("error_path") as string) || "/plan-higiene";
  const task = db.prepare("SELECT id, center_id, title FROM hygiene_tasks WHERE id = ?").get(taskId) as
    | { id: number; center_id: number; title: string } | undefined;
  if (!task) fail(errorPath, "Tarea no encontrada.");
  if (!canAccessCenter(user, task!.center_id)) fail(errorPath, "No tienes permiso en este centro.");
  const on = new Date().toISOString().slice(0, 10);
  const note = text(formData, "note").slice(0, 300);
  db.prepare(
    "INSERT OR IGNORE INTO hygiene_completions (center_id, task_id, user_id, completed_on, note) VALUES (?, ?, ?, ?, ?)"
  ).run(task!.center_id, taskId, user.id, on, note);
  db.prepare("UPDATE hygiene_tasks SET last_date = ? WHERE id = ?").run(on, taskId);
  revalidateHygiene();
  revalidatePath("/");
  redirect("/plan-higiene?ok=" + encodeURIComponent("Tarea marcada como hecha: " + task!.title) + "&centro=" + task!.center_id);
}

/** Build the plan URL again, so an action returns to the same month and shift. */
function planUrlBack(formData: FormData, extra: Record<string, string> = {}): string {
  const params = new URLSearchParams();
  const centro = text(formData, "centro");
  if (centro) params.set("centro", centro);
  const mes = text(formData, "mes");
  if (/^\d{4}-\d{2}$/.test(mes)) params.set("mes", mes);
  const turno = text(formData, "turno");
  if (["manana", "tarde", "noche"].includes(turno)) params.set("turno", turno);
  const vista = text(formData, "vista");
  if (["calendario", "tablas", "cumplimiento", "plan"].includes(vista)) params.set("vista", vista);
  for (const [key, value] of Object.entries(extra)) params.set(key, value);
  return `/plan-higiene?${params.toString()}`;
}

/** Mark or unmark one task on one day of the calendar. Managers can unmark anyone; users only their own marks. */
export async function toggleHygieneDayAction(formData: FormData) {
  const user = await requireUser();
  const back = planUrlBack(formData);
  const taskId = intValue(formData, "task_id", 0);
  const date = text(formData, "date");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(back, "La fecha no es válida.");
    const task = db.prepare("SELECT id, center_id, title, auditable FROM hygiene_tasks WHERE id = ?").get(taskId) as
    | { id: number; center_id: number; title: string; auditable: number }
    | undefined;
  if (!task) fail(back, "Tarea no encontrada.");
  if (!canAccessCenter(user, task!.center_id)) fail(back, "No tienes permiso en este centro.");

  const existing = db
    .prepare("SELECT id, user_id FROM hygiene_completions WHERE task_id = ? AND completed_on = ?")
    .all(taskId, date) as { id: number; user_id: number | null }[];
  let message: string;
  if (existing.length > 0) {
    if (user.role === "user" && existing.some((row) => row.user_id !== user.id)) {
      fail(back, "Solo un responsable puede desmarcar una faena hecha por otra persona.");
    }
    db.prepare("DELETE FROM hygiene_completions WHERE task_id = ? AND completed_on = ?").run(taskId, date);
    const latest = db.prepare("SELECT MAX(completed_on) AS max_on FROM hygiene_completions WHERE task_id = ?").get(taskId) as { max_on: string | null };
    db.prepare("UPDATE hygiene_tasks SET last_date = ? WHERE id = ?").run(latest.max_on ?? "", taskId);
    message = "Marca retirada";
  } else {
    if (date > todayIso()) fail(back, "No se pueden marcar faenas de días futuros.");
    if (task!.auditable === 1) fail(back, "Faena auditable: márcala desde Limpieza con foto, firma y QR de zona.");
    db.prepare(
      "INSERT OR IGNORE INTO hygiene_completions (center_id, task_id, user_id, completed_on, note) VALUES (?, ?, ?, ?, '')"
    ).run(task!.center_id, taskId, user.id, date);
    const latest = db.prepare("SELECT MAX(completed_on) AS max_on FROM hygiene_completions WHERE task_id = ?").get(taskId) as { max_on: string | null };
    db.prepare("UPDATE hygiene_tasks SET last_date = ? WHERE id = ?").run(latest.max_on ?? "", taskId);
    message = "Tarea marcada como realizada";
  }
  revalidateHygiene();
  revalidatePath("/");
  redirect(planUrlBack(formData, { ok: message }));
}

/** Save all the holidays of one month at once (multi-select calendar). */
export async function saveHolidaysAction(formData: FormData) {
  const user = await requireUser();
  const back = planUrlBack(formData);
  if (user.role === "user") fail(back, "No tienes permiso para editar festivos.");
  const centerId = resolveCenter(user, intValue(formData, "center_id", 0) || null, back);
  const mes = text(formData, "mes");
  const m = /^(\d{4})-(\d{2})$/.exec(mes);
  if (!m) fail(back, "El mes no es válido.");
  const year = Number(m![1]);
  const month = Number(m![2]);
  const total = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const first = `${m![1]}-${m![2]}-01`;
  const last = `${m![1]}-${m![2]}-${String(total).padStart(2, "0")}`;
  const selected = new Set<string>();
  for (const value of formData.getAll("fecha")) {
    const d = parseExcelDate(String(value));
    if (d && d >= first && d <= last) selected.add(d);
  }
  const existing = db
    .prepare("SELECT date, name FROM hygiene_holidays WHERE center_id = ? AND date BETWEEN ? AND ?")
    .all(centerId, first, last) as { date: string; name: string }[];
  const names = new Map(existing.map((row) => [row.date, row.name]));
  const run = db.transaction(() => {
    db.prepare("DELETE FROM hygiene_holidays WHERE center_id = ? AND date BETWEEN ? AND ?").run(centerId, first, last);
    const insert = db.prepare("INSERT OR IGNORE INTO hygiene_holidays (center_id, date, name) VALUES (?, ?, ?)");
    for (const d of selected) insert.run(centerId, d, names.get(d) ?? "");
  });
  run();
  revalidateHygiene();
  redirect(planUrlBack(formData, { ok: "Festivos actualizados" }));
}

/** Reset manual day changes of one month: the calendar follows the plan frequencies again. */
export async function generateHygieneMonthAction(formData: FormData) {
  const user = await requireUser();
  const back = planUrlBack(formData);
  if (user.role === "user") fail(back, "No tienes permiso para generar el mes.");
  const centerId = resolveCenter(user, intValue(formData, "center_id", 0) || null, back);
  const mes = text(formData, "mes");
  const m = /^(\d{4})-(\d{2})$/.exec(mes);
  if (!m) fail(back, "El mes no es válido.");
  const year = Number(m![1]);
  const month = Number(m![2]);
  const total = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const first = `${m![1]}-${m![2]}-01`;
  const last = `${m![1]}-${m![2]}-${String(total).padStart(2, "0")}`;
  db.prepare(
    "DELETE FROM hygiene_day_overrides WHERE task_id IN (SELECT id FROM hygiene_tasks WHERE center_id = ?) AND dia BETWEEN ? AND ?"
  ).run(centerId, first, last);
  const count = db.prepare("SELECT COUNT(*) AS total FROM hygiene_tasks WHERE center_id = ? AND active = 1").get(centerId) as { total: number };
  revalidateHygiene();
  revalidatePath("/rutas-limpieza");
  revalidatePath("/");
  redirect(planUrlBack(formData, { ok: `Mes generado desde el plan: ${count.total} faenas programadas según su frecuencia.` }));
}

/** Add a holiday of the center. The calendar paints it in red. */
export async function addHolidayAction(formData: FormData) {
  const user = await requireUser();
  const back = planUrlBack(formData);
  if (user.role === "user") fail(back, "No tienes permiso para crear festivos.");
  const centerId = resolveCenter(user, intValue(formData, "center_id", 0) || null, back);
  const date = parseExcelDate(text(formData, "date"));
  if (!date) fail(back, "La fecha del festivo no es válida.");
  const name = text(formData, "name").slice(0, 100);
  db.prepare("INSERT OR IGNORE INTO hygiene_holidays (center_id, date, name) VALUES (?, ?, ?)").run(centerId, date, name);
  revalidateHygiene();
  redirect(planUrlBack(formData, { ok: `Festivo guardado: ${date}.` }));
}

export async function deleteHolidayAction(formData: FormData) {
  const user = await requireUser();
  const back = planUrlBack(formData);
  if (user.role === "user") fail(back, "No tienes permiso para borrar festivos.");
  const id = intValue(formData, "id", 0);
  const row = db.prepare("SELECT id, center_id FROM hygiene_holidays WHERE id = ?").get(id) as
    | { id: number; center_id: number }
    | undefined;
  if (!row) fail(back, "Festivo no encontrado.");
  if (!canAccessCenter(user, row!.center_id)) fail(back, "No tienes permiso en este centro.");
  db.prepare("DELETE FROM hygiene_holidays WHERE id = ?").run(id);
  revalidateHygiene();
  redirect(planUrlBack(formData, { ok: "Festivo borrado." }));
}

/** Mark or unmark one task of the cleaning route. All roles can mark tasks in their centers. */
export async function toggleRouteTaskAction(formData: FormData) {
  const user = await requireUser();
  const taskId = intValue(formData, "task_id", 0);
  const date = text(formData, "date");
  const rawBack = text(formData, "back");
  const back = rawBack.startsWith("/rutas-limpieza") ? rawBack : "/rutas-limpieza";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(back, "La fecha no es válida.");
  const task = db.prepare("SELECT id, center_id, title, auditable FROM hygiene_tasks WHERE id = ?").get(taskId) as
    | { id: number; center_id: number; title: string; auditable: number }
    | undefined;
  if (!task) fail(back, "Tarea no encontrada.");
  if (!canAccessCenter(user, task!.center_id)) fail(back, "No tienes permiso en este centro.");

  const existing = db
    .prepare("SELECT id, user_id FROM hygiene_completions WHERE task_id = ? AND completed_on = ?")
    .all(taskId, date) as { id: number; user_id: number | null }[];
  let message: string;
  if (existing.length > 0) {
    if (user.role === "user" && existing.some((row) => row.user_id !== user.id)) {
      fail(back, "Solo un responsable puede desmarcar una faena hecha por otra persona.");
    }
    db.prepare("DELETE FROM hygiene_completions WHERE task_id = ? AND completed_on = ?").run(taskId, date);
    const latest = db.prepare("SELECT MAX(completed_on) AS max_on FROM hygiene_completions WHERE task_id = ?").get(taskId) as { max_on: string | null };
    db.prepare("UPDATE hygiene_tasks SET last_date = ? WHERE id = ?").run(latest.max_on ?? "", taskId);
    message = "Marca retirada";
  } else {
    if (date > todayIso()) fail(back, "No se pueden marcar faenas de días futuros.");
    if (task!.auditable === 1) fail(back, "Faena auditable: márcala desde Limpieza con foto, firma y QR de zona.");
    db.prepare(
      "INSERT OR IGNORE INTO hygiene_completions (center_id, task_id, user_id, completed_on, note) VALUES (?, ?, ?, ?, '')"
    ).run(task!.center_id, taskId, user.id, date);
    const latest = db.prepare("SELECT MAX(completed_on) AS max_on FROM hygiene_completions WHERE task_id = ?").get(taskId) as { max_on: string | null };
    db.prepare("UPDATE hygiene_tasks SET last_date = ? WHERE id = ?").run(latest.max_on ?? "", taskId);
    message = "Tarea marcada como realizada";
  }
  revalidateHygiene();
  revalidatePath("/");
  revalidatePath("/panel");
  revalidatePath("/rutas-limpieza");
  const sep = back.includes("?") ? "&" : "?";
  redirect(`${back}${sep}ok=${encodeURIComponent(message)}`);
}

export async function undoHygieneTaskAction(formData: FormData) {
  const user = await requireUser();
  const taskId = intValue(formData, "task_id", 0);
  const errorPath = (formData.get("error_path") as string) || "/plan-higiene";
  const task = db.prepare("SELECT id, center_id, title FROM hygiene_tasks WHERE id = ?").get(taskId) as
    | { id: number; center_id: number; title: string } | undefined;
  if (!task) fail(errorPath, "Tarea no encontrada.");
  if (!canAccessCenter(user, task!.center_id)) fail(errorPath, "No tienes permiso en este centro.");
  const on = new Date().toISOString().slice(0, 10);
  db.prepare("DELETE FROM hygiene_completions WHERE task_id = ? AND completed_on = ? AND user_id = ?").run(taskId, on, user.id);
  const latest = db.prepare("SELECT MAX(completed_on) AS max_on FROM hygiene_completions WHERE task_id = ?").get(taskId) as { max_on: string | null };
  db.prepare("UPDATE hygiene_tasks SET last_date = ? WHERE id = ?").run(latest.max_on ?? "", taskId);
  revalidateHygiene();
  revalidatePath("/");
  redirect("/plan-higiene?ok=" + encodeURIComponent("Marca de hecha quitada: " + task!.title) + "&centro=" + task!.center_id);
}
