"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, assignedCenterIds, canAccessCenter } from "@/lib/auth";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function fail(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

function allowedCenters(role: string, centerIds: number[]): number[] {
  if (role === "admin") {
    return (db.prepare("SELECT id FROM centers").all() as { id: number }[]).map((row) => row.id);
  }
  return centerIds;
}

export async function createOperatorAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/operarios", "No tienes permiso para crear operarios.");

  const allowed = allowedCenters(user.role, assignedCenterIds(user));
  if (allowed.length === 0) fail("/operarios", "Tu cuenta no tiene un centro asignado.");

  const centerId = user.role === "admin" ? Number(formData.get("center_id")) : Number(formData.get("center_id")) || allowed[0];
  const name = text(formData, "name");
  const document = text(formData, "document");
  const email = text(formData, "email");
  const phone = text(formData, "phone");
  const job = text(formData, "job");
  const active = formData.get("active") ? 1 : 0;

  if (!name) fail("/operarios/nuevo", "El nombre es obligatorio.");
  if (!allowed.includes(centerId)) fail("/operarios/nuevo", "Centro no válido.");

  db.prepare(
    "INSERT INTO operators (center_id, name, document, email, phone, job, active) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(centerId, name, document, email, phone, job, active);

  revalidatePath("/operarios");
  redirect("/operarios?ok=" + encodeURIComponent("Operario creado."));
}

export async function updateOperatorAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/operarios", "No tienes permiso para editar operarios.");

  const id = Number(formData.get("id"));
  const existing = db.prepare("SELECT id, center_id FROM operators WHERE id = ?").get(id) as
    | { id: number; center_id: number }
    | undefined;
  if (!existing) fail("/operarios", "Operario no encontrado.");
  if (user.role !== "admin" && !canAccessCenter(user, existing.center_id)) {
    fail("/operarios", "Este operario no pertenece a tu centro.");
  }

  const allowed = allowedCenters(user.role, assignedCenterIds(user));
  const centerId = user.role === "admin" ? Number(formData.get("center_id")) : existing.center_id;
  const name = text(formData, "name");
  const document = text(formData, "document");
  const email = text(formData, "email");
  const phone = text(formData, "phone");
  const job = text(formData, "job");
  const active = formData.get("active") ? 1 : 0;

  if (!name) fail(`/operarios/${id}/editar`, "El nombre es obligatorio.");
  if (!allowed.includes(centerId)) fail(`/operarios/${id}/editar`, "Centro no válido.");

  db.prepare(
    "UPDATE operators SET center_id = ?, name = ?, document = ?, email = ?, phone = ?, job = ?, active = ? WHERE id = ?"
  ).run(centerId, name, document, email, phone, job, active, id);

  revalidatePath("/operarios");
  redirect("/operarios?ok=" + encodeURIComponent("Operario actualizado."));
}

export async function deleteOperatorAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/operarios", "No tienes permiso para borrar operarios.");

  const id = Number(formData.get("id"));
  const existing = db.prepare("SELECT id, center_id FROM operators WHERE id = ?").get(id) as
    | { id: number; center_id: number }
    | undefined;
  if (!existing) fail("/operarios", "Operario no encontrado.");
  if (user.role !== "admin" && !canAccessCenter(user, existing.center_id)) {
    fail("/operarios", "Este operario no pertenece a tu centro.");
  }

  db.prepare("DELETE FROM operators WHERE id = ?").run(id);
  revalidatePath("/operarios");
  redirect("/operarios?ok=" + encodeURIComponent("Operario borrado."));
}
