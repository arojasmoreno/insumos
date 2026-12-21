"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fail, text } from "@/lib/inventory";
import { LOGO_EXTENSIONS, deleteLogoFile, saveLogoFile } from "@/lib/company";
import path from "node:path";

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

function revalidateAll() {
  revalidatePath("/", "layout");
  revalidatePath("/empresa");
}

export async function saveCompanyAction(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") fail("/empresa", "Solo un administrador puede cambiar los datos de la empresa.");

  const name = text(formData, "name").slice(0, 80) || "Insumos";
  const current = db.prepare("SELECT logo_path FROM company_settings WHERE id = 1").get() as { logo_path: string } | undefined;
  let logoPath = current?.logo_path ?? "";

  const file = formData.get("logo");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_LOGO_BYTES) fail("/empresa", "El logo es demasiado grande. Máximo 2 MB.");
    const ext = path.extname(file.name).toLowerCase();
    const isImage = file.type.toLowerCase().startsWith("image/") || LOGO_EXTENSIONS.includes(ext);
    if (!isImage) fail("/empresa", "El logo debe ser una imagen: PNG, JPEG, WEBP, GIF, BMP o AVIF.");
    const saved = await saveLogoFile(file);
    if (!saved) fail("/empresa", "Formato de imagen no válido. Usa PNG, JPEG, WEBP, GIF, BMP o AVIF.");
    if (logoPath && logoPath !== saved) deleteLogoFile(logoPath);
    logoPath = saved;
  }

  db.prepare(
    "INSERT INTO company_settings (id, name, logo_path, updated_at) VALUES (1, ?, ?, datetime('now')) ON CONFLICT(id) DO UPDATE SET name = excluded.name, logo_path = excluded.logo_path, updated_at = datetime('now')"
  ).run(name, logoPath);
  revalidateAll();
  redirect("/empresa?ok=" + encodeURIComponent("Datos de la empresa guardados."));
}

export async function removeLogoAction() {
  const user = await requireUser();
  if (user.role !== "admin") fail("/empresa", "Solo un administrador puede quitar el logo.");
  const current = db.prepare("SELECT logo_path FROM company_settings WHERE id = 1").get() as { logo_path: string } | undefined;
  if (current?.logo_path) deleteLogoFile(current.logo_path);
  db.prepare("UPDATE company_settings SET logo_path = '', updated_at = datetime('now') WHERE id = 1").run();
  revalidateAll();
  redirect("/empresa?ok=" + encodeURIComponent("Logo quitado."));
}
