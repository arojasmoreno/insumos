"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, canAccessCenter } from "@/lib/auth";
import { fail, text, intValue, addStock } from "@/lib/inventory";
import { logActivity } from "@/lib/activity";

function cleanBack(raw: string): string {
  const value = raw.trim();
  if (!value.startsWith("/") || value.startsWith("//")) return "/equipacion";
  return value;
}

function backWith(path: string, key: "ok" | "error", message: string): string {
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}${key}=${encodeURIComponent(message)}`;
}

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** Give a material (PPE or work clothes) to one operator. */
export async function createDeliveryAction(formData: FormData) {
  const user = await requireUser();
  const back = cleanBack(text(formData, "back"));
  if (user.role === "user") fail(back, "No tienes permiso para entregar equipación.");

  const operatorId = intValue(formData, "operator_id", 0);
  const materialId = intValue(formData, "material_id", 0);
  const quantity = intValue(formData, "quantity", 0);
  const size = text(formData, "size").slice(0, 40);
  const notes = text(formData, "notes").slice(0, 300);
  const deliveredOn = /^\d{4}-\d{2}-\d{2}$/.test(text(formData, "delivered_on")) ? text(formData, "delivered_on") : todayIso();

  const operator = db.prepare("SELECT id, center_id, name FROM operators WHERE id = ?").get(operatorId) as
    | { id: number; center_id: number; name: string }
    | undefined;
  if (!operator) fail(back, "Elige un operario.");
  if (!canAccessCenter(user, operator.center_id)) fail(back, "Este operario no pertenece a tu centro.");

  const material = db.prepare("SELECT id, center_id, kind, code, name, unit, stock_fabrica, stock_empresa FROM materials WHERE id = ?").get(materialId) as
    | { id: number; center_id: number; kind: string; code: string; name: string; unit: string; stock_fabrica: number; stock_empresa: number }
    | undefined;
  if (!material) fail(back, "Elige un material de tipo EPI o Ropa.");
  if (material!.kind !== "epi" && material!.kind !== "ropa") {
    fail(back, "Ese material no es de tipo EPI o Ropa. Cambia su tipo en Materiales para poder entregarlo.");
  }
  if (material!.center_id !== operator!.center_id) fail(back, "El material y el operario deben ser del mismo centro.");
  if (quantity <= 0) fail(back, "La cantidad debe ser mayor que cero.");

  const kind = material!.kind as "epi" | "ropa";
  const available = material!.stock_fabrica + material!.stock_empresa;
  let fromFabrica = 0;
  let fromEmpresa = 0;
  if (available >= quantity) {
    fromFabrica = Math.min(material!.stock_fabrica, quantity);
    fromEmpresa = quantity - fromFabrica;
  } else {
    fromFabrica = 0;
    fromEmpresa = 0;
  }

  const id = db
    .prepare(
      `INSERT INTO equipment_deliveries (operator_id, center_id, material_id, kind, size, quantity, delivered_on, notes, deducted_fabrica, deducted_empresa, user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(operatorId, operator!.center_id, materialId, kind, size, quantity, deliveredOn, notes, fromFabrica, fromEmpresa, user.id).lastInsertRowid as number;

  if (fromFabrica > 0) {
    addStock(materialId, operator!.center_id, fromFabrica, "fabrica", "salida", `Entrega a ${operator!.name}: ${material!.name}`, user.id, null);
  }
  if (fromEmpresa > 0) {
    addStock(materialId, operator!.center_id, fromEmpresa, "empresa", "salida", `Entrega a ${operator!.name}: ${material!.name}`, user.id, null);
  }
  logActivity(user, "entrega", "equipacion", id, `Entregó ${quantity} ${material!.unit || "uds"} de ${material!.name}${size ? ` (talla ${size})` : ""} a ${operator!.name}`);

  revalidatePath("/operarios");
  revalidatePath("/equipacion");
  revalidatePath("/stock");
  revalidatePath("/materiales");
  revalidatePath("/");
  const warn = available >= quantity ? "" : " No había stock suficiente: no se descontó del almacén.";
  redirect(backWith(back, "ok", `Entrega guardada: ${quantity} ${material!.name} para ${operator!.name}.${warn}`));
}

/** Remove a delivery and give back the stock it took. */
export async function deleteDeliveryAction(formData: FormData) {
  const user = await requireUser();
  const back = cleanBack(text(formData, "back"));
  if (user.role === "user") fail(back, "No tienes permiso para borrar entregas.");

  const id = intValue(formData, "id", 0);
  const row = db.prepare("SELECT id, operator_id, center_id, material_id, deducted_fabrica, deducted_empresa FROM equipment_deliveries WHERE id = ?").get(id) as
    | { id: number; operator_id: number; center_id: number; material_id: number; deducted_fabrica: number; deducted_empresa: number }
    | undefined;
  if (!row) fail(back, "Entrega no encontrada.");
  if (user.role !== "admin" && !canAccessCenter(user, row!.center_id)) fail(back, "Esta entrega no pertenece a tu centro.");

  const operator = db.prepare("SELECT name FROM operators WHERE id = ?").get(row!.operator_id) as { name: string } | undefined;
  const material = db.prepare("SELECT name FROM materials WHERE id = ?").get(row!.material_id) as { name: string } | undefined;
  db.prepare("DELETE FROM equipment_deliveries WHERE id = ?").run(id);
  if (row!.deducted_fabrica > 0) {
    addStock(row!.material_id, row!.center_id, row!.deducted_fabrica, "fabrica", "entrada", `Anulación de entrega a ${operator?.name ?? "operario"}: ${material?.name ?? "material"}`, user.id, null);
  }
  if (row!.deducted_empresa > 0) {
    addStock(row!.material_id, row!.center_id, row!.deducted_empresa, "empresa", "entrada", `Anulación de entrega a ${operator?.name ?? "operario"}: ${material?.name ?? "material"}`, user.id, null);
  }
  logActivity(user, "borrar", "equipacion", id, `Borró una entrega de ${material?.name ?? "material"} a ${operator?.name ?? "operario"}. Devolvió el stock descontado.`);

  revalidatePath("/operarios");
  revalidatePath("/equipacion");
  revalidatePath("/stock");
  revalidatePath("/materiales");
  revalidatePath("/");
  redirect(backWith(back, "ok", "Entrega borrada."));
}
