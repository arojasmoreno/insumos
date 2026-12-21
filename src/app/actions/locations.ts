"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fail, text, intValue, resolveCenter, canAccessCenter, addStock } from "@/lib/inventory";
import { logActivity } from "@/lib/activity";
import type { Destination } from "@/lib/types";

function activeFlag(formData: FormData): number {
  return formData.get("active") ? 1 : 0;
}

function revalidateAll() {
  revalidatePath("/zonas");
  revalidatePath("/subzonas");
  revalidatePath("/soportes");
  revalidatePath("/consumibles");
  revalidatePath("/puntos");
}

// ---------- Zones (per center) ----------
export async function createZoneAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/zonas", "No tienes permiso para crear zonas.");
  const centerId = resolveCenter(user, intValue(formData, "center_id", 0) || null, "/zonas/nueva");
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!code) fail("/zonas/nueva", "El código de la zona es obligatorio.");
  if (!name) fail("/zonas/nueva", "El nombre de la zona es obligatorio.");
  const dup = db.prepare("SELECT id FROM zones WHERE center_id = ? AND UPPER(code) = ?").get(centerId, code);
  if (dup) fail("/zonas/nueva", `Ya existe una zona con el código ${code} en este centro.`);
  db.prepare("INSERT INTO zones (center_id, code, name, description, active) VALUES (?, ?, ?, ?, ?)")
    .run(centerId, code, name, text(formData, "description"), activeFlag(formData));
  revalidateAll();
  redirect("/zonas?ok=" + encodeURIComponent("Zona creada."));
}

export async function updateZoneAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/zonas", "No tienes permiso para editar zonas.");
  const id = intValue(formData, "id", 0);
  const existing = db.prepare("SELECT * FROM zones WHERE id = ?").get(id) as { id: number; center_id: number } | undefined;
  if (!existing) fail("/zonas", "Zona no encontrada.");
  if (!canAccessCenter(user, existing.center_id)) fail("/zonas", "Esta zona no pertenece a tu centro.");
  const centerId = user.role === "admin" ? intValue(formData, "center_id", 0) || existing.center_id : existing.center_id;
  if (centerId !== existing.center_id) {
    const booked = db.prepare("SELECT COUNT(*) AS total FROM subzones WHERE zone_id = ?").get(id) as { total: number };
    if (booked.total > 0) fail(`/zonas/${id}/editar`, "No puedes mover la zona: ya tiene subzonas. Mueve o borra primero las subzonas.");
  }
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!code) fail(`/zonas/${id}/editar`, "El código de la zona es obligatorio.");
  if (!name) fail(`/zonas/${id}/editar`, "El nombre de la zona es obligatorio.");
  const dup = db.prepare("SELECT id FROM zones WHERE center_id = ? AND UPPER(code) = ? AND id <> ?").get(centerId, code, id);
  if (dup) fail(`/zonas/${id}/editar`, `Ya existe otra zona con el código ${code} en este centro.`);
  db.prepare("UPDATE zones SET center_id = ?, code = ?, name = ?, description = ?, active = ? WHERE id = ?")
    .run(centerId, code, name, text(formData, "description"), activeFlag(formData), id);
  revalidateAll();
  redirect("/zonas?ok=" + encodeURIComponent("Zona actualizada."));
}

export async function deleteZoneAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/zonas", "No tienes permiso para borrar zonas.");
  const id = intValue(formData, "id", 0);
  const existing = db.prepare("SELECT center_id FROM zones WHERE id = ?").get(id) as { center_id: number } | undefined;
  if (!existing) fail("/zonas", "Zona no encontrada.");
  if (!canAccessCenter(user, existing.center_id)) fail("/zonas", "Esta zona no pertenece a tu centro.");
  db.prepare("DELETE FROM zones WHERE id = ?").run(id);
  revalidateAll();
  redirect("/zonas?ok=" + encodeURIComponent("Zona borrada. Se borraron también sus subzonas y puntos."));
}

// ---------- Subzones (per zone + center) ----------
export async function createSubzoneAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/subzonas", "No tienes permiso para crear subzonas.");
  const centerId = resolveCenter(user, intValue(formData, "center_id", 0) || null, "/subzonas/nueva");
  const zoneId = intValue(formData, "zone_id", 0);
  if (!zoneId) fail("/subzonas/nueva", "Debes indicar la zona.");
  const zone = db.prepare("SELECT id, center_id FROM zones WHERE id = ?").get(zoneId) as { id: number; center_id: number } | undefined;
  if (!zone) fail("/subzonas/nueva", "La zona indicada no existe.");
  if (zone.center_id !== centerId) fail("/subzonas/nueva", "La zona no pertenece a este centro.");
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!code) fail("/subzonas/nueva", "El código de la subzona es obligatorio.");
  if (!name) fail("/subzonas/nueva", "El nombre de la subzona es obligatorio.");
  const dup = db.prepare("SELECT id FROM subzones WHERE zone_id = ? AND UPPER(code) = ?").get(zoneId, code);
  if (dup) fail("/subzonas/nueva", `Ya existe una subzona con el código ${code} en esta zona.`);
  db.prepare("INSERT INTO subzones (center_id, zone_id, code, name, description, active) VALUES (?, ?, ?, ?, ?, ?)")
    .run(centerId, zoneId, code, name, text(formData, "description"), activeFlag(formData));
  revalidateAll();
  redirect("/subzonas?ok=" + encodeURIComponent("Subzona creada."));
}

export async function updateSubzoneAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/subzonas", "No tienes permiso para editar subzonas.");
  const id = intValue(formData, "id", 0);
  const existing = db.prepare("SELECT * FROM subzones WHERE id = ?").get(id) as
    | { id: number; center_id: number; zone_id: number }
    | undefined;
  if (!existing) fail("/subzonas", "Subzona no encontrada.");
  if (!canAccessCenter(user, existing.center_id)) fail("/subzonas", "Esta subzona no pertenece a tu centro.");

  const zoneId = intValue(formData, "zone_id", 0);
  if (!zoneId) fail(`/subzonas/${id}/editar`, "Debes indicar la zona.");
  const zone = db.prepare("SELECT id, center_id FROM zones WHERE id = ?").get(zoneId) as { id: number; center_id: number } | undefined;
  if (!zone) fail(`/subzonas/${id}/editar`, "La zona indicada no existe.");
  if (zone.center_id !== existing.center_id) fail(`/subzonas/${id}/editar`, "La zona no pertenece a este centro.");

  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!code) fail(`/subzonas/${id}/editar`, "El código de la subzona es obligatorio.");
  if (!name) fail(`/subzonas/${id}/editar`, "El nombre de la subzona es obligatorio.");
  const dup = db.prepare("SELECT id FROM subzones WHERE zone_id = ? AND UPPER(code) = ? AND id <> ?").get(zoneId, code, id);
  if (dup) fail(`/subzonas/${id}/editar`, `Ya existe otra subzona con el código ${code} en esta zona.`);
  db.prepare("UPDATE subzones SET zone_id = ?, code = ?, name = ?, description = ?, active = ? WHERE id = ?")
    .run(zoneId, code, name, text(formData, "description"), activeFlag(formData), id);
  revalidateAll();
  redirect("/subzonas?ok=" + encodeURIComponent("Subzona actualizada."));
}

export async function deleteSubzoneAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/subzonas", "No tienes permiso para borrar subzonas.");
  const id = intValue(formData, "id", 0);
  const existing = db.prepare("SELECT center_id FROM subzones WHERE id = ?").get(id) as { center_id: number } | undefined;
  if (!existing) fail("/subzonas", "Subzona no encontrada.");
  if (!canAccessCenter(user, existing.center_id)) fail("/subzonas", "Esta subzona no pertenece a tu centro.");
  db.prepare("DELETE FROM subzones WHERE id = ?").run(id);
  revalidateAll();
  redirect("/subzonas?ok=" + encodeURIComponent("Subzona borrada. Se borraron también sus puntos de consumo."));
}

// ---------- Supports (shared) ----------
export async function createSupportAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/soportes", "No tienes permiso para crear soportes.");
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!code) fail("/soportes/nuevo", "El código del soporte es obligatorio.");
  if (!name) fail("/soportes/nuevo", "El nombre del soporte es obligatorio.");
  const dup = db.prepare("SELECT id FROM supports WHERE UPPER(code) = ?").get(code);
  if (dup) fail("/soportes/nuevo", `Ya existe un soporte con el código ${code}.`);
  db.prepare("INSERT INTO supports (code, name, description, active) VALUES (?, ?, ?, ?)")
    .run(code, name, text(formData, "description"), activeFlag(formData));
  revalidateAll();
  redirect("/soportes?ok=" + encodeURIComponent("Soporte creado. Lo ven todos los centros."));
}

export async function updateSupportAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/soportes", "No tienes permiso para editar soportes.");
  const id = intValue(formData, "id", 0);
  const existing = db.prepare("SELECT id FROM supports WHERE id = ?").get(id) as { id: number } | undefined;
  if (!existing) fail("/soportes", "Soporte no encontrado.");
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!code) fail(`/soportes/${id}/editar`, "El código del soporte es obligatorio.");
  if (!name) fail(`/soportes/${id}/editar`, "El nombre del soporte es obligatorio.");
  const dup = db.prepare("SELECT id FROM supports WHERE UPPER(code) = ? AND id <> ?").get(code, id);
  if (dup) fail(`/soportes/${id}/editar`, `Ya existe otro soporte con el código ${code}.`);
  db.prepare("UPDATE supports SET code = ?, name = ?, description = ?, active = ? WHERE id = ?")
    .run(code, name, text(formData, "description"), activeFlag(formData), id);
  revalidateAll();
  redirect("/soportes?ok=" + encodeURIComponent("Soporte actualizado."));
}

export async function deleteSupportAction(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") fail("/soportes", "Solo un administrador puede borrar soportes.");
  const id = intValue(formData, "id", 0);
  const used = db.prepare("SELECT COUNT(*) AS total FROM consumption_points WHERE support_id = ?").get(id) as { total: number };
  if (used.total > 0) fail("/soportes", "No se puede borrar: ya hay puntos de consumo con este soporte. Déjalo inactivo.");
  db.prepare("DELETE FROM supports WHERE id = ?").run(id);
  revalidateAll();
  redirect("/soportes?ok=" + encodeURIComponent("Soporte borrado."));
}

// ---------- Consumable types (shared) ----------
export async function createConsumableAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/consumibles", "No tienes permiso para crear tipos de consumible.");
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!code) fail("/consumibles/nuevo", "El código del tipo de consumible es obligatorio.");
  if (!name) fail("/consumibles/nuevo", "El nombre del tipo de consumible es obligatorio.");
  const dup = db.prepare("SELECT id FROM consumable_types WHERE UPPER(code) = ?").get(code);
  if (dup) fail("/consumibles/nuevo", `Ya existe un tipo de consumible con el código ${code}.`);
  db.prepare("INSERT INTO consumable_types (code, name, description, unit, active) VALUES (?, ?, ?, ?, ?)")
    .run(code, name, text(formData, "description"), text(formData, "unit") || "uds", activeFlag(formData));
  revalidateAll();
  redirect("/consumibles?ok=" + encodeURIComponent("Tipo de consumible creado. Lo ven todos los centros."));
}

export async function updateConsumableAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/consumibles", "No tienes permiso para editar tipos de consumible.");
  const id = intValue(formData, "id", 0);
  const existing = db.prepare("SELECT id FROM consumable_types WHERE id = ?").get(id) as { id: number } | undefined;
  if (!existing) fail("/consumibles", "Tipo de consumible no encontrado.");
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!code) fail(`/consumibles/${id}/editar`, "El código del tipo de consumible es obligatorio.");
  if (!name) fail(`/consumibles/${id}/editar`, "El nombre del tipo de consumible es obligatorio.");
  const dup = db.prepare("SELECT id FROM consumable_types WHERE UPPER(code) = ? AND id <> ?").get(code, id);
  if (dup) fail(`/consumibles/${id}/editar`, `Ya existe otro tipo de consumible con el código ${code}.`);
  db.prepare("UPDATE consumable_types SET code = ?, name = ?, description = ?, unit = ?, active = ? WHERE id = ?")
    .run(code, name, text(formData, "description"), text(formData, "unit") || "uds", activeFlag(formData), id);
  revalidateAll();
  redirect("/consumibles?ok=" + encodeURIComponent("Tipo de consumible actualizado."));
}

export async function deleteConsumableAction(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") fail("/consumibles", "Solo un administrador puede borrar tipos de consumible.");
  const id = intValue(formData, "id", 0);
  const used = db.prepare("SELECT COUNT(*) AS total FROM consumption_points WHERE consumable_type_id = ?").get(id) as { total: number };
  if (used.total > 0) fail("/consumibles", "No se puede borrar: ya hay puntos de consumo con este tipo. Déjalo inactivo.");
  db.prepare("DELETE FROM consumable_types WHERE id = ?").run(id);
  revalidateAll();
  redirect("/consumibles?ok=" + encodeURIComponent("Tipo de consumible borrado."));
}

// ---------- Consumption points (per center + subzone) ----------
function parsePoint(formData: FormData, errorPath: string, user: import("@/lib/types").SessionUser, fixedCenterId?: number) {
  const centerId = fixedCenterId ?? resolveCenter(user, intValue(formData, "center_id", 0) || null, errorPath);
  const subzoneId = intValue(formData, "subzone_id", 0);
  if (!subzoneId) fail(errorPath, "Debes indicar la subzona.");
  const subzone = db.prepare("SELECT id, center_id FROM subzones WHERE id = ?").get(subzoneId) as
    | { id: number; center_id: number }
    | undefined;
  if (!subzone) fail(errorPath, "La subzona indicada no existe.");
  if (subzone.center_id !== centerId) fail(errorPath, "La subzona no pertenece a este centro.");
  if (!canAccessCenter(user, centerId)) fail(errorPath, "Este centro no está asignado a tu cuenta.");

  const supportId = intValue(formData, "support_id", 0);
  if (!supportId) fail(errorPath, "Debes indicar el soporte.");
  if (!db.prepare("SELECT id FROM supports WHERE id = ?").get(supportId)) fail(errorPath, "El soporte indicado no existe.");

  const consumableTypeId = intValue(formData, "consumable_type_id", 0);
  if (!consumableTypeId) fail(errorPath, "Debes indicar el tipo de consumible.");
  if (!db.prepare("SELECT id FROM consumable_types WHERE id = ?").get(consumableTypeId))
    fail(errorPath, "El tipo de consumible indicado no existe.");

  const materialRaw = intValue(formData, "material_id", 0);
  let materialId: number | null = null;
  if (materialRaw) {
    const material = db.prepare("SELECT id, center_id FROM materials WHERE id = ?").get(materialRaw) as
      | { id: number; center_id: number }
      | undefined;
    if (!material) fail(errorPath, "El artículo indicado no existe.");
    if (material.center_id !== centerId) fail(errorPath, "El artículo no pertenece a este centro.");
    materialId = materialRaw;
  }

  const code = text(formData, "code").toUpperCase();
  if (!code) fail(errorPath, "El código del punto de consumo es obligatorio.");
  return { centerId, subzoneId, supportId, consumableTypeId, materialId, code };
}

export async function createPointAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/puntos", "No tienes permiso para crear puntos de consumo.");
  const errorPath = "/puntos/nuevo";
  const data = parsePoint(formData, errorPath, user);
  const dup = db.prepare("SELECT id FROM consumption_points WHERE center_id = ? AND UPPER(code) = ?").get(data.centerId, data.code);
  if (dup) fail(errorPath, `Ya existe un punto de consumo con el código ${data.code} en este centro.`);
  db.prepare(
    "INSERT INTO consumption_points (center_id, subzone_id, support_id, consumable_type_id, material_id, code, name, notes, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(data.centerId, data.subzoneId, data.supportId, data.consumableTypeId, data.materialId, data.code, text(formData, "name"), text(formData, "notes"), activeFlag(formData));
  revalidateAll();
  redirect("/puntos?ok=" + encodeURIComponent("Punto de consumo creado."));
}

export async function updatePointAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/puntos", "No tienes permiso para editar puntos de consumo.");
  const id = intValue(formData, "id", 0);
  const existing = db.prepare("SELECT * FROM consumption_points WHERE id = ?").get(id) as
    | { id: number; center_id: number }
    | undefined;
  if (!existing) fail("/puntos", "Punto de consumo no encontrado.");
  if (!canAccessCenter(user, existing.center_id)) fail("/puntos", "Este punto no pertenece a tu centro.");
  const errorPath = `/puntos/${id}/editar`;
  // Center is fixed on edit (subzone already belongs to it). Admin cannot move a point to another center here.
  const data = parsePoint(formData, errorPath, user, existing.center_id);
  const dup = db.prepare("SELECT id FROM consumption_points WHERE center_id = ? AND UPPER(code) = ? AND id <> ?").get(data.centerId, data.code, id);
  if (dup) fail(errorPath, `Ya existe otro punto de consumo con el código ${data.code} en este centro.`);
  db.prepare(
    "UPDATE consumption_points SET subzone_id = ?, support_id = ?, consumable_type_id = ?, material_id = ?, code = ?, name = ?, notes = ?, active = ? WHERE id = ?"
  ).run(data.subzoneId, data.supportId, data.consumableTypeId, data.materialId, data.code, text(formData, "name"), text(formData, "notes"), activeFlag(formData), id);
  revalidateAll();
  redirect("/puntos?ok=" + encodeURIComponent("Punto de consumo actualizado."));
}

/** Safe internal path to return to after a consumption. */
function backPath(formData: FormData, fallback = "/puntos"): string {
  const raw = String(formData.get("back") ?? "").trim();
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  return fallback;
}

/** Subtract one unit of the station's article from stock. */
export async function consumePointAction(formData: FormData) {
  const user = await requireUser();
  const back = backPath(formData);
  const id = intValue(formData, "id", 0);
  const point = db.prepare("SELECT * FROM consumption_points WHERE id = ?").get(id) as
    | { id: number; center_id: number; code: string; name: string; material_id: number | null; active: number }
    | undefined;
  if (!point) fail(back, "Punto de consumo no encontrado.");
  if (!canAccessCenter(user, point.center_id)) fail(back, "Este punto no pertenece a tu centro.");
  if (!point.active) fail(back, "Este punto de consumo está inactivo.");
  if (!point.material_id) fail(back, "Este punto no tiene artículo de stock asignado. Edítalo para elegirlo.");

  const material = db.prepare("SELECT id, center_id, code, name, unit, stock_fabrica, stock_empresa FROM materials WHERE id = ?")
    .get(point.material_id) as
    | { id: number; center_id: number; code: string; name: string; unit: string; stock_fabrica: number; stock_empresa: number }
    | undefined;
  if (!material) fail(back, "El artículo asignado a este punto ya no existe.");
  if (material.center_id !== point.center_id) fail(back, "El artículo no pertenece al centro de este punto.");

  const total = material.stock_fabrica + material.stock_empresa;
  if (total <= 0) fail(back, `No hay stock de ${material.code} · ${material.name}. Pide reposición antes de consumir.`);
  const destination = material.stock_fabrica > 0 ? "fabrica" : "empresa";
  const label = point.name || point.code;

  db.transaction(() => {
    addStock(material.id, point.center_id, 1, destination, "salida", `Consumo en ${point.code} · ${label}`, user.id, null);
    db.prepare("INSERT INTO consumption_log (point_id, center_id, material_id, quantity, destination, user_id) VALUES (?, ?, ?, 1, ?, ?)")
      .run(point.id, point.center_id, material.id, destination, user.id);
  })();
  logActivity(
    user,
    "consumo",
    "punto",
    point.id,
    `Consumió 1 ${material.unit} de ${material.code} · ${material.name} en ${point.code} · ${label}.`
  );

  revalidateAll();
  revalidatePath("/puntos");
  revalidatePath("/consumos");
  revalidatePath("/stock");
  revalidatePath("/materiales");
  revalidatePath(back.split("?")[0] || "/");
  const separator = back.includes("?") ? "&" : "?";
  redirect(`${back}${separator}ok=` + encodeURIComponent(`Consumo registrado: -1 ${material.unit} de ${material.name}.`));
}

/** Undo the last consumption of a station (only within 24 hours). */
export async function undoConsumePointAction(formData: FormData) {
  const user = await requireUser();
  const back = backPath(formData);
  const id = intValue(formData, "id", 0);
  const point = db.prepare("SELECT id, center_id, code, name FROM consumption_points WHERE id = ?").get(id) as
    | { id: number; center_id: number; code: string; name: string }
    | undefined;
  if (!point) fail(back, "Punto de consumo no encontrado.");
  if (!canAccessCenter(user, point.center_id)) fail(back, "Este punto no pertenece a tu centro.");

  const last = db
    .prepare(
      `SELECT cl.id, cl.material_id, cl.quantity, cl.destination, cl.created_at,
              CASE WHEN cl.created_at >= datetime('now', '-1 day') THEN 1 ELSE 0 END AS recent
         FROM consumption_log cl
        WHERE cl.point_id = ?
        ORDER BY cl.id DESC LIMIT 1`
    )
    .get(point.id) as
    | { id: number; material_id: number | null; quantity: number; destination: string; created_at: string; recent: number }
    | undefined;
  if (!last) fail(back, "Esta estación no tiene consumos para deshacer.");
  if (!last.recent) fail(back, "Solo se puede deshacer el último consumo si tiene menos de 24 horas.");
  if (!last.material_id) fail(back, "El consumo no tiene artículo de stock relacionado.");

  const material = db.prepare("SELECT id, center_id, code, name, unit FROM materials WHERE id = ?").get(last.material_id) as
    | { id: number; center_id: number; code: string; name: string; unit: string }
    | undefined;
  if (!material) fail(back, "El artículo del consumo ya no existe.");
  const destination: Destination = last.destination === "empresa" ? "empresa" : "fabrica";
  const label = point.name || point.code;

  db.transaction(() => {
    addStock(material.id, point.center_id, 1, destination, "entrada", `Deshacer consumo en ${point.code} · ${label}`, user.id, null);
    db.prepare("DELETE FROM consumption_log WHERE id = ?").run(last.id);
  })();
  logActivity(
    user,
    "consumo",
    "punto",
    point.id,
    `Deshizo el último consumo: +1 ${material.unit} de ${material.code} · ${material.name} en ${point.code} · ${label}.`
  );

  revalidateAll();
  revalidatePath("/puntos");
  revalidatePath("/consumos");
  revalidatePath("/stock");
  revalidatePath("/materiales");
  revalidatePath(back.split("?")[0] || "/");
  const separator = back.includes("?") ? "&" : "?";
  redirect(`${back}${separator}ok=` + encodeURIComponent(`Consumo deshecho: +1 ${material.unit} de ${material.name}.`));
}

export async function deletePointAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/puntos", "No tienes permiso para borrar puntos de consumo.");
  const id = intValue(formData, "id", 0);
  const existing = db.prepare("SELECT center_id FROM consumption_points WHERE id = ?").get(id) as { center_id: number } | undefined;
  if (!existing) fail("/puntos", "Punto de consumo no encontrado.");
  if (!canAccessCenter(user, existing.center_id)) fail("/puntos", "Este punto no pertenece a tu centro.");
  db.prepare("DELETE FROM consumption_points WHERE id = ?").run(id);
  revalidateAll();
  redirect("/puntos?ok=" + encodeURIComponent("Punto de consumo borrado."));
}
