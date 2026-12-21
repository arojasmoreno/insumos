"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fail, text, intValue } from "@/lib/inventory";

function getProvider(id: number) {
  return db.prepare("SELECT * FROM providers WHERE id = ?").get(id) as
    | { id: number; code: string; name: string }
    | undefined;
}

export async function createProviderAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/proveedores", "No tienes permiso para crear proveedores.");

  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!code) fail("/proveedores/nuevo", "El código del proveedor es obligatorio.");
  if (!name) fail("/proveedores/nuevo", "El nombre del proveedor es obligatorio.");
  const dup = db.prepare("SELECT id FROM providers WHERE UPPER(code) = ?").get(code);
  if (dup) fail("/proveedores/nuevo", "Ya existe un proveedor con ese código. Todos los centros comparten los mismos proveedores.");

  db.prepare(
    `INSERT INTO providers (code, name, contact_name, email, phone, address, notes, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    code, name, text(formData, "contact_name"), text(formData, "email"),
    text(formData, "phone"), text(formData, "address"), text(formData, "notes"),
    formData.get("active") ? 1 : 0
  );

  revalidatePath("/proveedores");
  redirect("/proveedores?ok=" + encodeURIComponent("Proveedor creado. Lo ven todos los centros."));
}

export async function updateProviderAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/proveedores", "No tienes permiso para editar proveedores.");

  const id = intValue(formData, "id", 0);
  const existing = getProvider(id);
  if (!existing) fail("/proveedores", "Proveedor no encontrado.");

  const name = text(formData, "name");
  const code = text(formData, "code").toUpperCase();
  if (!code) fail(`/proveedores/${id}/editar`, "El código del proveedor es obligatorio.");
  if (!name) fail(`/proveedores/${id}/editar`, "El nombre del proveedor es obligatorio.");
  const dup = db.prepare("SELECT id FROM providers WHERE UPPER(code) = ? AND id <> ?").get(code, id);
  if (dup) fail(`/proveedores/${id}/editar`, "Ya existe otro proveedor con ese código.");

  db.prepare(
    `UPDATE providers SET code = ?, name = ?, contact_name = ?, email = ?, phone = ?, address = ?, notes = ?, active = ? WHERE id = ?`
  ).run(
    code, name, text(formData, "contact_name"),
    text(formData, "email"), text(formData, "phone"), text(formData, "address"),
    text(formData, "notes"), formData.get("active") ? 1 : 0, id
  );

  revalidatePath("/proveedores");
  redirect("/proveedores?ok=" + encodeURIComponent("Proveedor actualizado."));
}

export async function deleteProviderAction(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") fail("/proveedores", "Solo un administrador puede borrar proveedores.");

  const id = intValue(formData, "id", 0);
  const inUse = db.prepare("SELECT COUNT(*) AS total FROM purchase_orders WHERE provider_id = ?").get(id) as { total: number };
  const withMaterials = db.prepare("SELECT COUNT(*) AS total FROM materials WHERE provider_id = ?").get(id) as { total: number };
  const withOffers = db.prepare("SELECT COUNT(*) AS total FROM product_providers WHERE provider_id = ?").get(id) as { total: number };
  if (inUse.total > 0 || withMaterials.total > 0 || withOffers.total > 0) fail("/proveedores", "No se puede borrar: este proveedor ya tiene pedidos, materiales u ofertas de productos. Déjalo inactivo.");
  db.prepare("DELETE FROM providers WHERE id = ?").run(id);
  revalidatePath("/proveedores");
  redirect("/proveedores?ok=" + encodeURIComponent("Proveedor borrado."));
}
