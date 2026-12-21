"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, canAccessCenter } from "@/lib/auth";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function fail(path: string, text: string): never {
  redirect(`${path}?error=${encodeURIComponent(text)}`);
}

function parsePhones(raw: string): string[] {
  return raw
    .split(/[,;\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export async function createCenterAction(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") fail("/centros", "Solo un administrador puede crear centros.");

  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  const address = text(formData, "address");
  const contactName = text(formData, "contact_name");
  const phones = parsePhones(text(formData, "phones"));

  if (!code || !name) fail("/centros/nuevo", "El código y el nombre son obligatorios.");

  const duplicate = db.prepare("SELECT id FROM centers WHERE code = ?").get(code);
  if (duplicate) fail("/centros/nuevo", `Ya existe un centro con el código ${code}.`);

  db.prepare(
    "INSERT INTO centers (code, name, address, contact_name, phones) VALUES (?, ?, ?, ?, ?)"
  ).run(code, name, address, contactName, JSON.stringify(phones));

  revalidatePath("/centros");
  redirect("/centros?ok=" + encodeURIComponent("Centro creado."));
}

export async function updateCenterAction(formData: FormData) {
  const user = await requireUser();
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id)) fail("/centros", "Centro no válido.");

  const existing = db.prepare("SELECT id, code FROM centers WHERE id = ?").get(id) as
    | { id: number; code: string }
    | undefined;
  if (!existing) fail("/centros", "Centro no encontrado.");

  if (user.role !== "admin" && !(user.role === "center_admin" && canAccessCenter(user, id))) {
    fail("/centros", "No puedes modificar este centro.");
  }

  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  const address = text(formData, "address");
  const contactName = text(formData, "contact_name");
  const phones = parsePhones(text(formData, "phones"));

  if (!code || !name) fail(`/centros/${id}/editar`, "El código y el nombre son obligatorios.");

  const duplicate = db.prepare("SELECT id FROM centers WHERE code = ? AND id <> ?").get(code, id);
  if (duplicate) fail(`/centros/${id}/editar`, `Ya existe un centro con el código ${code}.`);

  db.prepare(
    "UPDATE centers SET code = ?, name = ?, address = ?, contact_name = ?, phones = ? WHERE id = ?"
  ).run(code, name, address, contactName, JSON.stringify(phones), id);

  revalidatePath("/centros");
  revalidatePath(`/centros/${id}`);
  redirect("/centros?ok=" + encodeURIComponent("Centro actualizado."));
}

export async function deleteCenterAction(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") fail("/centros", "Solo un administrador puede borrar centros.");

  const id = Number(formData.get("id"));
  db.prepare("DELETE FROM centers WHERE id = ?").run(id);

  revalidatePath("/centros");
  revalidatePath("/operarios");
  redirect("/centros?ok=" + encodeURIComponent("Centro borrado."));
}
