"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, assignedCenterIds, canAccessCenter } from "@/lib/auth";
import { parseFields, type FormField } from "@/lib/types";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function fail(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

const ALLOWED_TYPES = new Set(["text", "textarea", "number", "date", "email", "tel", "checkbox", "foto", "firma"]);

function readFields(raw: string): FormField[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((item) => item as Record<string, unknown>)
    .filter((item) => typeof item.label === "string" && item.label.trim() !== "")
    .map((item) => ({
      label: String(item.label).trim().slice(0, 120),
      type: ALLOWED_TYPES.has(String(item.type)) ? (String(item.type) as FormField["type"]) : "text",
      required: Boolean(item.required)
    }));
}

export async function createFormAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/formularios", "No tienes permiso para crear formularios.");

  const title = text(formData, "title");
  const description = text(formData, "description");
  const fields = readFields(text(formData, "fields"));
  const rawCenter = text(formData, "center_id");
  const assigned = assignedCenterIds(user);
  const centerId = user.role === "admin" ? (rawCenter ? Number(rawCenter) : null) : (rawCenter ? Number(rawCenter) : assigned[0] ?? null);

  if (!title) fail("/formularios/nuevo", "El título es obligatorio.");
  if (fields.length === 0) fail("/formularios/nuevo", "Añade al menos un campo.");
  if (user.role === "center_admin" && centerId !== null && !assigned.includes(centerId)) {
    fail("/formularios/nuevo", "Ese centro no está asignado a tu cuenta.");
  }
  if (user.role === "center_admin" && !centerId) {
    fail("/formularios/nuevo", "Tu cuenta no tiene un centro asignado.");
  }

  db.prepare(
    "INSERT INTO forms (title, description, center_id, fields, active, created_by) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(title, description, centerId, JSON.stringify(fields), formData.get("active") ? 1 : 0, user.id);

  revalidatePath("/formularios");
  redirect("/formularios?ok=" + encodeURIComponent("Formulario creado."));
}

export async function updateFormAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/formularios", "No tienes permiso para editar formularios.");

  const id = Number(formData.get("id"));
  const existing = db.prepare("SELECT id, center_id FROM forms WHERE id = ?").get(id) as
    | { id: number; center_id: number | null }
    | undefined;
  if (!existing) fail("/formularios", "Formulario no encontrado.");
  if (user.role === "center_admin" && existing.center_id !== null && !canAccessCenter(user, existing.center_id)) {
    fail("/formularios", "Este formulario no pertenece a tu centro.");
  }

  const title = text(formData, "title");
  const description = text(formData, "description");
  const fields = readFields(text(formData, "fields"));
  const rawCenter = text(formData, "center_id");
  const centerId =
    user.role === "admin" ? (rawCenter ? Number(rawCenter) : null) : existing.center_id;
  const active = formData.get("active") ? 1 : 0;

  if (!title) fail(`/formularios/${id}/editar`, "El título es obligatorio.");
  if (fields.length === 0) fail(`/formularios/${id}/editar`, "Añade al menos un campo.");

  db.prepare("UPDATE forms SET title = ?, description = ?, center_id = ?, fields = ?, active = ? WHERE id = ?").run(
    title,
    description,
    centerId,
    JSON.stringify(fields),
    active,
    id
  );

  revalidatePath("/formularios");
  redirect("/formularios?ok=" + encodeURIComponent("Formulario actualizado."));
}

export async function deleteFormAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/formularios", "No tienes permiso para borrar formularios.");

  const id = Number(formData.get("id"));
  const existing = db.prepare("SELECT id, center_id FROM forms WHERE id = ?").get(id) as
    | { id: number; center_id: number | null }
    | undefined;
  if (!existing) fail("/formularios", "Formulario no encontrado.");
  if (user.role === "center_admin" && existing.center_id !== null && !canAccessCenter(user, existing.center_id)) {
    fail("/formularios", "Este formulario no pertenece a tu centro.");
  }

  db.prepare("DELETE FROM forms WHERE id = ?").run(id);
  revalidatePath("/formularios");
  redirect("/formularios?ok=" + encodeURIComponent("Formulario borrado."));
}

export async function submitResponseAction(formData: FormData) {
  const user = await requireUser();
  const formId = Number(formData.get("form_id"));
  const form = db.prepare("SELECT id, center_id, fields, active FROM forms WHERE id = ?").get(formId) as
    | { id: number; center_id: number | null; fields: string; active: number }
    | undefined;

  if (!form || !form.active) fail("/formularios", "Formulario no disponible.");
  if (form.center_id !== null && !canAccessCenter(user, form.center_id)) {
    fail("/formularios", "Este formulario no está asignado a tu centro.");
  }

  const fields = parseFields(form.fields);
  const answers: { label: string; value: string }[] = [];

  fields.forEach((field, index) => {
    if (field.type === "checkbox") {
      answers.push({ label: field.label, value: formData.get(`field_${index}`) ? "Sí" : "No" });
      return;
    }
    if (field.type === "foto" || field.type === "firma") {
      const media = String(formData.get(`field_${index}`) ?? "").trim();
      if (field.required && !media) fail(`/formularios/${formId}`, `El campo "${field.label}" es obligatorio.`);
      if (media && !/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(media)) {
        fail(`/formularios/${formId}`, `La imagen de "${field.label}" no es válida.`);
      }
      if (media.length > 3_000_000) fail(`/formularios/${formId}`, `La imagen de "${field.label}" es demasiado grande.`);
      answers.push({ label: field.label, value: media });
      return;
    }
    const value = String(formData.get(`field_${index}`) ?? "").trim();
    if (field.required && !value) {
      fail(`/formularios/${formId}`, `El campo "${field.label}" es obligatorio.`);
    }
    answers.push({ label: field.label, value });
  });

  db.prepare(
    `INSERT INTO responses (form_id, user_id, data) VALUES (?, ?, ?)
     ON CONFLICT(form_id, user_id) DO UPDATE SET data = excluded.data, created_at = datetime('now')`
  ).run(formId, user.id, JSON.stringify(answers));

  revalidatePath(`/formularios/${formId}`);
  revalidatePath("/respuestas");
  redirect(`/formularios/${formId}?ok=` + encodeURIComponent("Respuesta guardada."));
}
