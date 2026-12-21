import { redirect } from "next/navigation";
import { db } from "./db";
import { assignedCenterIds } from "./auth";
import { logError } from "./errors";
import type { SessionUser, Destination } from "./types";

export function fail(path: string, message: string): never {
  // Save each failed action in the error log, so the admin can review it.
  logError(message, path, "Acción rechazada");
  const separator = path.includes("?") ? "&" : "?";
  redirect(`${path}${separator}error=${encodeURIComponent(message)}`);
}

export function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

export function intValue(formData: FormData, key: string, fallback = 0): number {
  const n = Number(formData.get(key));
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

export function resolveCenter(
  user: SessionUser,
  rawCenterId: number | null,
  errorPath: string
): number {
  if (user.role === "admin") {
    if (!rawCenterId) fail(errorPath, "Debes seleccionar un centro.");
    return rawCenterId;
  }
  const assigned = assignedCenterIds(user);
  if (assigned.length === 0) fail(errorPath, "Tu cuenta no tiene un centro asignado.");
  if (rawCenterId) {
    if (!assigned.includes(rawCenterId)) fail(errorPath, "Ese centro no está asignado a tu cuenta.");
    return rawCenterId;
  }
  if (assigned.length !== 1) fail(errorPath, "Debes seleccionar un centro.");
  return assigned[0];
}

export function requireProvider(formData: FormData, errorPath: string): number {
  const raw = Number(formData.get("provider_id"));
  const providerId = Number.isFinite(raw) && raw > 0 ? Math.trunc(raw) : 0;
  if (!providerId) fail(errorPath, "Debes indicar el proveedor del producto.");
  const provider = db.prepare("SELECT id FROM providers WHERE id = ?").get(providerId) as { id: number } | undefined;
  if (!provider) fail(errorPath, "El proveedor indicado no existe.");
  return providerId;
}

export function canAccessCenter(user: SessionUser, centerId: number): boolean {
  return user.role === "admin" || assignedCenterIds(user).includes(centerId);
}

export function requireCatalog(formData: FormData, key: string, table: string, label: string, errorPath: string, centerId?: number): number {
  const raw = intValue(formData, key, 0);
  if (!raw) fail(errorPath, `Debes indicar ${label}.`);
  const row = db.prepare(`SELECT id, active${table === "subzones" || table === "zones" ? ", center_id" : ""} FROM ${table} WHERE id = ?`).get(raw) as
    | { id: number; active: number; center_id?: number }
    | undefined;
  if (!row) fail(errorPath, `${label} no existe.`);
  if (centerId !== undefined && row.center_id !== undefined && row.center_id !== centerId) fail(errorPath, `${label} no pertenece a este centro.`);
  return raw;
}

export function stockColumn(destination: Destination): "stock_fabrica" | "stock_empresa" {
  return destination === "fabrica" ? "stock_fabrica" : "stock_empresa";
}

export function destinationLabel(destination: Destination): string {
  return destination === "fabrica" ? "Fábrica" : "Empresa";
}

export function addStock(
  materialId: number,
  centerId: number,
  qty: number,
  destination: Destination,
  type: "entrada" | "salida" | "ajuste",
  note: string,
  userId: number | null,
  orderId: number | null
) {
  if (qty === 0) return;
  const col = stockColumn(destination);
  // For 'salida' qty is positive amount removed; for 'entrada'/'ajuste' qty is signed delta already.
  const delta = type === "salida" ? -Math.abs(qty) : qty;
  db.prepare(`UPDATE materials SET ${col} = ${col} + ? WHERE id = ? AND center_id = ?`).run(delta, materialId, centerId);
  db.prepare(
    "INSERT INTO stock_movements (center_id, material_id, destination, type, quantity, note, user_id, order_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(centerId, materialId, destination, type, delta, note, userId, orderId);
}
