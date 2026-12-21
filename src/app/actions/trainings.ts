"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, canAccessCenter } from "@/lib/auth";
import { fail, text, intValue } from "@/lib/inventory";
import { isValidDate, getTrainingType } from "@/lib/trainings";

function activeFlag(formData: FormData): number {
  return formData.get("active") ? 1 : 0;
}

function revalidateTrainings() {
  revalidatePath("/formaciones");
  revalidatePath("/formaciones-catalogo");
  revalidatePath("/operarios");
  revalidatePath("/avisos-formaciones");
  revalidatePath("/formaciones-catalogo");
  revalidatePath("/"); // dashboard counters
}

const CATEGORIES = new Set(["formacion", "carnet", "medica"]);

function readCategory(formData: FormData, errorPath: string): string {
  const raw = text(formData, "category") || "formacion";
  if (!CATEGORIES.has(raw)) fail(errorPath, "La categoría no es válida.");
  return raw;
}

function readValidity(formData: FormData): number | null {
  const raw = text(formData, "validity_months");
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.trunc(n);
}

function backPath(formData: FormData, fallback: string): string {
  const raw = String(formData.get("back") ?? "").trim();
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  return fallback;
}

function readOperator(user: { role: string }, operatorId: number, errorPath: string) {
  const row = db.prepare("SELECT id, center_id, active FROM operators WHERE id = ?").get(operatorId) as
    | { id: number; center_id: number; active: number }
    | undefined;
  if (!row) fail(errorPath, "El operario no existe.");
  if (!canAccessCenter(user as never, row.center_id)) fail(errorPath, "Ese operario no pertenece a tu centro.");
  return row;
}

// ---------- Catalog ----------
export async function createTrainingTypeAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/formaciones-catalogo", "No tienes permiso para crear formaciones.");
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!code) fail("/formaciones-catalogo/nuevo", "El código es obligatorio.");
  if (!name) fail("/formaciones-catalogo/nuevo", "El nombre es obligatorio.");
  const category = readCategory(formData, "/formaciones-catalogo/nuevo");
  const dup = db.prepare("SELECT id FROM training_types WHERE UPPER(code) = ?").get(code);
  if (dup) fail("/formaciones-catalogo/nuevo", `Ya existe una formación con el código ${code}.`);
  db.prepare("INSERT INTO training_types (code, name, category, description, validity_months, active) VALUES (?, ?, ?, ?, ?, ?)")
    .run(code, name, category, text(formData, "description"), readValidity(formData), activeFlag(formData));
  revalidateTrainings();
  redirect("/formaciones-catalogo?ok=" + encodeURIComponent("Formación creada en el catálogo."));
}

export async function updateTrainingTypeAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/formaciones-catalogo", "No tienes permiso para editar formaciones.");
  const id = intValue(formData, "id", 0);
  const existing = getTrainingType(id);
  if (!existing) fail("/formaciones-catalogo", "Formación no encontrada.");
  const errorPath = `/formaciones-catalogo/${id}/editar`;
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!code) fail(errorPath, "El código es obligatorio.");
  if (!name) fail(errorPath, "El nombre es obligatorio.");
  const category = readCategory(formData, errorPath);
  const dup = db.prepare("SELECT id FROM training_types WHERE UPPER(code) = ? AND id <> ?").get(code, id);
  if (dup) fail(errorPath, `Ya existe otra formación con el código ${code}.`);
  db.prepare("UPDATE training_types SET code = ?, name = ?, category = ?, description = ?, validity_months = ?, active = ? WHERE id = ?")
    .run(code, name, category, text(formData, "description"), readValidity(formData), activeFlag(formData), id);
  revalidateTrainings();
  redirect("/formaciones-catalogo?ok=" + encodeURIComponent("Formación actualizada."));
}

export async function deleteTrainingTypeAction(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") fail("/formaciones-catalogo", "Solo un administrador puede borrar formaciones.");
  const id = intValue(formData, "id", 0);
  const used = db.prepare("SELECT COUNT(*) AS total FROM operator_trainings WHERE training_type_id = ?").get(id) as { total: number };
  if (used.total > 0) fail("/formaciones-catalogo", "No se puede borrar: ya hay operarios con esta formación. Déjala inactiva.");
  db.prepare("DELETE FROM training_types WHERE id = ?").run(id);
  revalidateTrainings();
  redirect("/formaciones-catalogo?ok=" + encodeURIComponent("Formación borrada."));
}

// ---------- Operator trainings ----------
export async function createOperatorTrainingAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/formaciones", "No tienes permiso para añadir formaciones.");
  const operatorId = intValue(formData, "operator_id", 0);
  const errorPath = operatorId ? `/operarios/${operatorId}/formaciones/nueva` : "/formaciones";
  if (!operatorId) fail("/formaciones", "Debes indicar el operario.");
  readOperator(user, operatorId, errorPath);
  const typeId = intValue(formData, "training_type_id", 0);
  if (!typeId) fail(errorPath, "Debes indicar la formación.");
  const type = getTrainingType(typeId);
  if (!type) fail(errorPath, "La formación indicada no existe.");
  if (!type.active) fail(errorPath, "La formación indicada ya no está activa.");
  const completed = text(formData, "completed_date");
  if (completed && !isValidDate(completed)) fail(errorPath, "La fecha no es válida.");
  db.prepare("INSERT INTO operator_trainings (operator_id, training_type_id, completed_date, notes) VALUES (?, ?, ?, ?)")
    .run(operatorId, typeId, completed, text(formData, "notes"));
  revalidateTrainings();
  const back = backPath(formData, `/operarios/${operatorId}`);
  const separator = back.includes("?") ? "&" : "?";
  redirect(`${back}${separator}ok=` + encodeURIComponent("Formación añadida al operario."));
}

export async function updateOperatorTrainingAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/formaciones", "No tienes permiso para editar formaciones.");
  const id = intValue(formData, "id", 0);
  const existing = db.prepare("SELECT * FROM operator_trainings WHERE id = ?").get(id) as
    | { id: number; operator_id: number; training_type_id: number }
    | undefined;
  if (!existing) fail("/formaciones", "Formación del operario no encontrada.");
  const operator = db.prepare("SELECT id, center_id FROM operators WHERE id = ?").get(existing.operator_id) as
    | { id: number; center_id: number }
    | undefined;
  if (!operator) fail("/formaciones", "El operario no existe.");
  if (!canAccessCenter(user, operator.center_id)) fail("/formaciones", "Ese operario no pertenece a tu centro.");
  const errorPath = `/operarios/${operator.id}/formaciones/${id}/editar`;
  const typeId = intValue(formData, "training_type_id", 0);
  if (!typeId) fail(errorPath, "Debes indicar la formación.");
  const type = getTrainingType(typeId);
  if (!type) fail(errorPath, "La formación indicada no existe.");
  const completed = text(formData, "completed_date");
  if (completed && !isValidDate(completed)) fail(errorPath, "La fecha no es válida.");
  db.prepare("UPDATE operator_trainings SET training_type_id = ?, completed_date = ?, notes = ? WHERE id = ?")
    .run(typeId, completed, text(formData, "notes"), id);
  revalidateTrainings();
  const back = backPath(formData, `/operarios/${operator.id}`);
  const separator = back.includes("?") ? "&" : "?";
  redirect(`${back}${separator}ok=` + encodeURIComponent("Formación actualizada."));
}

export async function deleteOperatorTrainingAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/formaciones", "No tienes permiso para borrar formaciones.");
  const id = intValue(formData, "id", 0);
  const existing = db.prepare("SELECT operator_id FROM operator_trainings WHERE id = ?").get(id) as
    | { operator_id: number }
    | undefined;
  if (!existing) fail("/formaciones", "Formación del operario no encontrada.");
  const operator = db.prepare("SELECT id, center_id FROM operators WHERE id = ?").get(existing.operator_id) as
    | { id: number; center_id: number }
    | undefined;
  if (!operator) fail("/formaciones", "El operario no existe.");
  if (!canAccessCenter(user, operator.center_id)) fail("/formaciones", "Ese operario no pertenece a tu centro.");
  db.prepare("DELETE FROM operator_trainings WHERE id = ?").run(id);
  revalidateTrainings();
  redirect(`/operarios/${operator.id}?ok=` + encodeURIComponent("Formación borrada del operario."));
}

export async function renewTrainingAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/avisos-formaciones", "No tienes permiso para renovar formaciones.");
  const id = intValue(formData, "id", 0);
  const existing = db.prepare("SELECT operator_id FROM operator_trainings WHERE id = ?").get(id) as
    | { operator_id: number }
    | undefined;
  if (!existing) fail("/avisos-formaciones", "Formación del operario no encontrada.");
  const operator = db.prepare("SELECT id, center_id FROM operators WHERE id = ?").get(existing.operator_id) as
    | { id: number; center_id: number }
    | undefined;
  if (!operator) fail("/avisos-formaciones", "El operario no existe.");
  if (!canAccessCenter(user, operator.center_id)) fail("/avisos-formaciones", "Ese operario no pertenece a tu centro.");
  const completed = text(formData, "completed_date");
  if (!completed || !isValidDate(completed)) fail(`/operarios/${operator.id}`, "Indica la fecha de la renovación.");
  db.prepare("UPDATE operator_trainings SET completed_date = ? WHERE id = ?").run(completed, id);
  revalidateTrainings();
  redirect(`/operarios/${operator.id}?ok=` + encodeURIComponent("Formación renovada."));
}
