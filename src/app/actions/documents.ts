"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, assignedCenterIds } from "@/lib/auth";
import { fail, text, intValue } from "@/lib/inventory";
import type { SessionUser } from "@/lib/types";

const PAGE = "/documentacion";

function canManage(user: SessionUser): boolean {
  return user.role === "admin" || user.role === "center_admin";
}

function readTitle(formData: FormData, errorPath: string): string {
  const title = text(formData, "title");
  if (!title) fail(errorPath, "El nombre de la ficha es obligatorio.");
  if (title.length > 160) fail(errorPath, "El nombre de la ficha es demasiado largo (máximo 160 letras).");
  return title;
}

function readUrl(formData: FormData, errorPath: string): string {
  const url = text(formData, "url");
  if (!url) fail(errorPath, "El enlace del documento es obligatorio.");
  if (!/^https?:\/\//i.test(url)) fail(errorPath, "El enlace debe empezar por http:// o https://.");
  if (url.length > 2000) fail(errorPath, "El enlace es demasiado largo.");
  try {
    const parsed = new URL(url);
    if (!parsed.hostname) throw new Error("empty host");
  } catch {
    fail(errorPath, "El enlace no es válido. Revisa la URL del documento.");
  }
  return url;
}

/** The type of the ficha. A new type name creates it. */
function readTypeId(formData: FormData, errorPath: string): number {
  const newName = text(formData, "new_type");
  if (newName) {
    if (newName.length > 80) fail(errorPath, "El nombre del tipo es demasiado largo.");
    const existing = db.prepare("SELECT id FROM document_types WHERE name = ? COLLATE NOCASE").get(newName) as
      | { id: number }
      | undefined;
    if (existing) return existing.id;
    return Number(db.prepare("INSERT INTO document_types (name) VALUES (?)").run(newName).lastInsertRowid);
  }
  const id = intValue(formData, "type_id", 0);
  if (!id) fail(errorPath, "Debes indicar el tipo de ficha.");
  const row = db.prepare("SELECT id FROM document_types WHERE id = ?").get(id) as { id: number } | undefined;
  if (!row) fail(errorPath, "El tipo de ficha no existe.");
  return id;
}

/** At least one center. A non-admin only picks centers of the account. */
function readCenterIds(user: SessionUser, formData: FormData, errorPath: string): number[] {
  const raw = formData
    .getAll("centers")
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value > 0)
    .map((value) => Math.trunc(value));
  const ids = [...new Set(raw)];
  if (ids.length === 0) fail(errorPath, "Marca al menos un centro para la ficha.");
  if (user.role !== "admin") {
    const allowed = new Set(assignedCenterIds(user));
    for (const id of ids) {
      if (!allowed.has(id)) fail(errorPath, "Solo puedes usar los centros de tu cuenta.");
    }
  }
  for (const id of ids) {
    const row = db.prepare("SELECT id FROM centers WHERE id = ?").get(id) as { id: number } | undefined;
    if (!row) fail(errorPath, "Uno de los centros seleccionados no existe.");
  }
  return ids;
}

function centerIdsOf(documentId: number): number[] {
  return (
    db.prepare("SELECT center_id FROM document_centers WHERE document_id = ?").all(documentId) as {
      center_id: number;
    }[]
  ).map((row) => row.center_id);
}

function canEditDocument(user: SessionUser, documentId: number, errorPath: string) {
  if (!canManage(user)) fail(errorPath, "No tienes permiso para cambiar fichas.");
  const existing = db.prepare("SELECT id, title FROM documents WHERE id = ?").get(documentId) as
    | { id: number; title: string }
    | undefined;
  if (!existing) fail(errorPath, "Ficha no encontrada.");
  if (user.role !== "admin") {
    const allowed = new Set(assignedCenterIds(user));
    const centers = centerIdsOf(documentId);
    if (!centers.length || centers.some((id) => !allowed.has(id))) {
      fail(errorPath, "Esta ficha no pertenece a tus centros.");
    }
  }
  return existing;
}

function revalidateDocuments() {
  revalidatePath(PAGE);
  revalidatePath("/");
}

export async function createDocumentAction(formData: FormData) {
  const user = await requireUser();
  if (!canManage(user)) fail(PAGE, "No tienes permiso para crear fichas.");
  const title = readTitle(formData, PAGE);
  const url = readUrl(formData, PAGE);
  const typeId = readTypeId(formData, PAGE);
  const centerIds = readCenterIds(user, formData, PAGE);
  const description = text(formData, "description").slice(0, 500);
  const product = text(formData, "product").slice(0, 160);
  const manufacturer = text(formData, "manufacturer").slice(0, 160);

  const insert = db.transaction(() => {
    const id = db
      .prepare(
        `INSERT INTO documents (type_id, title, description, url, product, manufacturer, created_by, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(typeId, title, description, url, product, manufacturer, user.id, user.id).lastInsertRowid as number;
    const link = db.prepare("INSERT INTO document_centers (document_id, center_id) VALUES (?, ?)");
    for (const centerId of centerIds) link.run(id, centerId);
    return id;
  });
  insert();

  revalidateDocuments();
  redirect(`${PAGE}?ok=${encodeURIComponent("Ficha creada: " + title)}`);
}

export async function updateDocumentAction(formData: FormData) {
  const user = await requireUser();
  const id = intValue(formData, "id", 0);
  const existing = canEditDocument(user, id, PAGE);
  const title = readTitle(formData, PAGE);
  const url = readUrl(formData, PAGE);
  const typeId = readTypeId(formData, PAGE);
  const centerIds = readCenterIds(user, formData, PAGE);
  const description = text(formData, "description").slice(0, 500);
  const product = text(formData, "product").slice(0, 160);
  const manufacturer = text(formData, "manufacturer").slice(0, 160);

  const update = db.transaction(() => {
    db.prepare(
      `UPDATE documents SET type_id = ?, title = ?, description = ?, url = ?, product = ?, manufacturer = ?,
              updated_by = ?, updated_at = datetime('now')
        WHERE id = ?`
    ).run(typeId, title, description, url, product, manufacturer, user.id, id);
    db.prepare("DELETE FROM document_centers WHERE document_id = ?").run(id);
    const link = db.prepare("INSERT INTO document_centers (document_id, center_id) VALUES (?, ?)");
    for (const centerId of centerIds) link.run(id, centerId);
  });
  update();

  revalidateDocuments();
  redirect(`${PAGE}?ok=${encodeURIComponent("Ficha actualizada: " + title)}`);
}

export async function deleteDocumentAction(formData: FormData) {
  const user = await requireUser();
  const id = intValue(formData, "id", 0);
  const existing = canEditDocument(user, id, PAGE);
  db.prepare("DELETE FROM documents WHERE id = ?").run(id);
  revalidateDocuments();
  redirect(`${PAGE}?ok=${encodeURIComponent("Ficha borrada: " + existing!.title)}`);
}
