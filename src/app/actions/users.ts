"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { hashPassword } from "@/lib/password";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function fail(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

function readRole(value: string): "admin" | "center_admin" | "user" | null {
  return value === "admin" || value === "center_admin" || value === "user" ? value : null;
}

function readCenterIds(formData: FormData): number[] {
  const values = formData.getAll("center_ids").map((value) => Number(value)).filter((value) => Number.isInteger(value) && value > 0);
  return [...new Set(values)];
}

function replaceUserCenters(userId: number, centerIds: number[]) {
  const replace = db.transaction(() => {
    db.prepare("DELETE FROM user_centers WHERE user_id = ?").run(userId);
    const insert = db.prepare("INSERT OR IGNORE INTO user_centers (user_id, center_id) VALUES (?, ?)");
    for (const centerId of centerIds) insert.run(userId, centerId);
    db.prepare("UPDATE users SET center_id = ? WHERE id = ?").run(centerIds[0] ?? null, userId);
  });
  replace();
}

export async function createUserAction(formData: FormData) {
  const current = await requireUser();
  if (current.role !== "admin") fail("/usuarios", "Solo un administrador puede crear usuarios.");

  const email = text(formData, "email").toLowerCase();
  const name = text(formData, "name");
  const password = String(formData.get("password") ?? "");
  const role = readRole(text(formData, "role"));
  const centerIds = role === "admin" ? [] : readCenterIds(formData);
  const active = formData.get("active") ? 1 : 0;

  if (!email || !name) fail("/usuarios/nuevo", "El nombre y el correo son obligatorios.");
  if (password.length < 8) fail("/usuarios/nuevo", "La contraseña debe tener al menos 8 caracteres.");
  if (!role) fail("/usuarios/nuevo", "Rol no válido.");
  if (role !== "admin" && centerIds.length === 0) fail("/usuarios/nuevo", "Asigna al menos un centro a este usuario.");

  const duplicate = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (duplicate) fail("/usuarios/nuevo", "Ya existe un usuario con ese correo.");

  const created = db.prepare(
    "INSERT INTO users (email, name, password_hash, role, center_id, active) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(email, name, hashPassword(password), role, centerIds[0] ?? null, active);
  replaceUserCenters(Number(created.lastInsertRowid), centerIds);

  revalidatePath("/usuarios");
  redirect("/usuarios?ok=" + encodeURIComponent("Usuario creado."));
}

export async function updateUserAction(formData: FormData) {
  const current = await requireUser();
  if (current.role !== "admin") fail("/usuarios", "Solo un administrador puede modificar usuarios.");

  const id = Number(formData.get("id"));
  const existing = db.prepare("SELECT id, email FROM users WHERE id = ?").get(id) as
    | { id: number; email: string }
    | undefined;
  if (!existing) fail("/usuarios", "Usuario no encontrado.");

  const email = text(formData, "email").toLowerCase();
  const name = text(formData, "name");
  const password = String(formData.get("password") ?? "");
  const role = readRole(text(formData, "role"));
  const centerIds = role === "admin" ? [] : readCenterIds(formData);
  const active = formData.get("active") ? 1 : 0;

  if (!email || !name) fail(`/usuarios/${id}/editar`, "El nombre y el correo son obligatorios.");
  if (!role) fail(`/usuarios/${id}/editar`, "Rol no válido.");
  if (role !== "admin" && centerIds.length === 0) fail(`/usuarios/${id}/editar`, "Asigna al menos un centro a este usuario.");
  if (password && password.length < 8) {
    fail(`/usuarios/${id}/editar`, "La contraseña debe tener al menos 8 caracteres.");
  }

  const duplicate = db.prepare("SELECT id FROM users WHERE email = ? AND id <> ?").get(email, id);
  if (duplicate) fail(`/usuarios/${id}/editar`, "Ya existe un usuario con ese correo.");

  db.prepare(
    "UPDATE users SET email = ?, name = ?, role = ?, center_id = ?, active = ? WHERE id = ?"
  ).run(email, name, role, centerIds[0] ?? null, active, id);
  replaceUserCenters(id, centerIds);

  if (password) {
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(password), id);
  }

  revalidatePath("/usuarios");
  redirect("/usuarios?ok=" + encodeURIComponent("Usuario actualizado."));
}

export async function deleteUserAction(formData: FormData) {
  const current = await requireUser();
  if (current.role !== "admin") fail("/usuarios", "Solo un administrador puede borrar usuarios.");

  const id = Number(formData.get("id"));
  if (id === current.id) fail("/usuarios", "No puedes borrar tu propio usuario.");
  db.prepare("DELETE FROM users WHERE id = ?").run(id);

  revalidatePath("/usuarios");
  redirect("/usuarios?ok=" + encodeURIComponent("Usuario borrado."));
}
