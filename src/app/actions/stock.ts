"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fail, text, intValue, canAccessCenter, addStock } from "@/lib/inventory";
import { logActivity } from "@/lib/activity";
import type { Destination } from "@/lib/types";

type StockMaterial = {
  id: number; center_id: number; code: string; name: string; unit: string;
  stock_fabrica: number; stock_empresa: number;
};

function findMaterial(materialId: number): StockMaterial | undefined {
  return db.prepare("SELECT id, center_id, code, name, unit, stock_fabrica, stock_empresa FROM materials WHERE id = ?").get(materialId) as StockMaterial | undefined;
}

function checkMaterialForUser(materialId: number, user: Awaited<ReturnType<typeof requireUser>>, errorPath: string): StockMaterial | undefined {
  const material = findMaterial(materialId);
  if (!material) fail(errorPath, "Elige un material.");
  if (!canAccessCenter(user, material.center_id)) fail(errorPath, "Ese material no pertenece a tu centro.");
  return material;
}

/** Manual stock entry/exit/adjustment inside a center. Reception of an order uses orders.ts. */
export async function adjustStockAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/stock", "No tienes permiso para mover stock. Pide ayuda a tu administrador de centro.");

  const materialId = intValue(formData, "material_id", 0);
  const destination: Destination = String(formData.get("destination")) === "empresa" ? "empresa" : "fabrica";
  const typeRaw = String(formData.get("type") ?? "entrada");
  const type = typeRaw === "salida" || typeRaw === "ajuste" ? typeRaw : "entrada";
  const qty = intValue(formData, "quantity", 0);

  const material = checkMaterialForUser(materialId, user, "/stock");
  if (!material) return;

  if (type === "entrada" && qty <= 0) fail("/stock", "La entrada debe ser mayor que cero.");
  if (type === "salida" && qty <= 0) fail("/stock", "La salida debe ser mayor que cero.");
  if (type === "ajuste" && qty === 0) fail("/stock", "El ajuste no puede ser cero.");

  const current = destination === "fabrica" ? material.stock_fabrica : material.stock_empresa;
  if (type === "salida" && qty > current) {
    fail("/stock", `No puedes sacar ${qty} porque solo hay ${current} en ${destination === "fabrica" ? "fábrica" : "empresa"}.`);
  }
  if (type === "ajuste" && current + qty < 0) {
    fail("/stock", "El ajuste dejaría el stock en negativo.");
  }

  const note = text(formData, "note") || (type === "salida" ? "Salida manual" : type === "ajuste" ? "Ajuste de stock" : "Entrada manual");
  addStock(materialId, material.center_id, qty, destination, type, note, user.id, null);
  logActivity(user, "stock", "material", materialId, `Movimiento de stock ${type} de ${qty} en ${destination === "fabrica" ? "fábrica" : "empresa"}: ${material.code} · ${material.name}. ${note}`);

  revalidatePath("/stock");
  revalidatePath("/materiales");
  redirect("/stock?ok=" + encodeURIComponent("Movimiento de stock guardado."));
}

/** Move stock from fábrica to empresa or the other way round. */
export async function transferStockAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/stock", "No tienes permiso para mover stock.");

  const materialId = intValue(formData, "material_id", 0);
  const from: Destination = String(formData.get("from")) === "empresa" ? "empresa" : "fabrica";
  const to: Destination = from === "fabrica" ? "empresa" : "fabrica";
  const qty = intValue(formData, "quantity", 0);
  const material = checkMaterialForUser(materialId, user, "/stock");
  if (!material) return;
  if (qty <= 0) fail("/stock", "La cantidad del traspaso debe ser mayor que cero.");
  const current = from === "fabrica" ? material.stock_fabrica : material.stock_empresa;
  if (qty > current) {
    fail("/stock", `No puedes traspasar ${qty} porque solo hay ${current} en ${from === "fabrica" ? "fábrica" : "empresa"}.`);
  }
  const note = `Traspaso ${from === "fabrica" ? "fábrica → empresa" : "empresa → fábrica"}${text(formData, "note") ? ` · ${text(formData, "note")}` : ""}`;
  const run = db.transaction(() => {
    addStock(materialId, material.center_id, -qty, from, "salida", note, user.id, null);
    addStock(materialId, material.center_id, qty, to, "entrada", note, user.id, null);
  });
  run();
  logActivity(user, "stock", "material", materialId, `${note}: ${material.code} · ${material.name} (${qty})`);
  revalidatePath("/stock");
  revalidatePath("/materiales");
  redirect("/stock?ok=" + encodeURIComponent(`Traspaso guardado: ${qty} ${material.unit} de ${from === "fabrica" ? "fábrica" : "empresa"} a ${to === "fabrica" ? "fábrica" : "empresa"}.`));
}

/** Stock count of one material: the user types what is really on the shelf and the app records the difference. */
export async function countStockAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/stock", "No tienes permiso para hacer recuentos. Pide ayuda a tu administrador de centro.");

  const materialId = intValue(formData, "material_id", 0);
  const destination: Destination = String(formData.get("destination")) === "empresa" ? "empresa" : "fabrica";
  const countedRaw = text(formData, "counted");
  if (countedRaw === "") fail("/stock", "Escribe la cantidad contada.");
  const counted = Math.trunc(Number(countedRaw));
  if (!Number.isFinite(counted) || counted < 0) fail("/stock", "La cantidad contada debe ser 0 o mayor.");

  const material = checkMaterialForUser(materialId, user, "/stock");
  if (!material) return;

  const current = destination === "fabrica" ? material.stock_fabrica : material.stock_empresa;
  const diff = counted - current;
  const extra = text(formData, "note");
  db.prepare(
    "INSERT INTO stock_counts (center_id, material_id, destination, previous, counted, difference, note, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(material.center_id, materialId, destination, current, counted, diff, extra, user.id);
  if (diff === 0) {
    logActivity(user, "stock", "material", materialId, `Recuento sin diferencias en ${destination === "fabrica" ? "fábrica" : "empresa"}: ${material.code} · ${material.name} (${current})`);
    revalidatePath("/stock");
    redirect("/stock?ok=" + encodeURIComponent(`Recuento guardado sin diferencias: ${material.name} tiene ${current}.`));
  }
  const note = `Recuento: había ${current} y se contaron ${counted}${extra ? ` (${extra})` : ""}`;
  addStock(materialId, material.center_id, diff, destination, "ajuste", note, user.id, null);
  logActivity(
    user,
    "stock",
    "material",
    materialId,
    `Recuento en ${destination === "fabrica" ? "fábrica" : "empresa"}: ${material.code} · ${material.name}. Había ${current}, contado ${counted} (${diff > 0 ? "+" : ""}${diff}).`
  );

  revalidatePath("/stock");
  revalidatePath("/materiales");
  revalidatePath("/panel");
  redirect("/stock?ok=" + encodeURIComponent(`Recuento guardado: ${material.name} pasa de ${current} a ${counted} (${diff > 0 ? "+" : ""}${diff}).`));
}

/**
 * Count several products at once. Each filled field is "counted_<materialId>_<destino>".
 * Empty fields are skipped. Every count is saved in the history.
 */
export async function countStockBulkAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/stock", "No tienes permiso para hacer recuentos.");

  const note = text(formData, "note");
  const items: { materialId: number; destination: Destination; counted: number }[] = [];
  for (const [key, value] of formData.entries()) {
    const match = /^counted_(\d+)_(fabrica|empresa)$/.exec(key);
    if (!match) continue;
    const raw = String(value).trim();
    if (raw === "") continue;
    const counted = Math.trunc(Number(raw));
    if (!Number.isFinite(counted) || counted < 0) fail("/stock", "Las cantidades contadas deben ser 0 o mayores.");
    items.push({ materialId: Number(match[1]), destination: match[2] as Destination, counted });
  }
  if (items.length === 0) fail("/stock", "Escribe al menos una cantidad contada.");

  const results: { material: StockMaterial; destination: Destination; previous: number; counted: number; diff: number }[] = [];
  const run = db.transaction(() => {
    for (const item of items) {
      const material = checkMaterialForUser(item.materialId, user, "/stock");
      if (!material) return;
      const previous = item.destination === "fabrica" ? material.stock_fabrica : material.stock_empresa;
      const diff = item.counted - previous;
      db.prepare(
        "INSERT INTO stock_counts (center_id, material_id, destination, previous, counted, difference, note, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
      ).run(material.center_id, material.id, item.destination, previous, item.counted, diff, note, user.id);
      if (diff !== 0) {
        addStock(material.id, material.center_id, diff, item.destination, "ajuste", `Recuento: había ${previous} y se contaron ${item.counted}${note ? ` (${note})` : ""}`, user.id, null);
      }
      results.push({ material, destination: item.destination, previous, counted: item.counted, diff });
    }
  });
  run();

  const changed = results.filter((r) => r.diff !== 0);
  const lines = results.map((r) => `${r.material.code} ${r.destination === "fabrica" ? "fábrica" : "empresa"}: ${r.previous} → ${r.counted}`);
  logActivity(user, "stock", "material", null, `Recuento de ${results.length} líneas. ${lines.join("; ")}`);
  revalidatePath("/stock");
  revalidatePath("/materiales");
  revalidatePath("/panel");
  redirect(
    "/stock?ok=" +
      encodeURIComponent(
        `Recuento guardado: ${results.length} ${results.length === 1 ? "línea" : "líneas"}, ${changed.length} con diferencia. ${lines.slice(0, 4).join(" · ")}${lines.length > 4 ? "…" : ""}`
      )
  );
}

/** Register a lot with an expiry date for a material. */
export async function addStockLotAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/stock", "No tienes permiso para gestionar lotes.");

  const materialId = intValue(formData, "material_id", 0);
  const material = checkMaterialForUser(materialId, user, "/stock");
  if (!material) return;
  const expires = text(formData, "expires_on");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expires)) fail("/stock", "Escribe la fecha de caducidad del lote (AAAA-MM-DD).");
  const quantity = intValue(formData, "quantity", 0);
  if (quantity <= 0) fail("/stock", "La cantidad del lote debe ser mayor que cero.");
  const destination: Destination = String(formData.get("destination")) === "empresa" ? "empresa" : "fabrica";
  db.prepare(
    "INSERT INTO stock_lots (center_id, material_id, lot, expires_on, quantity, destination, note, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(material.center_id, materialId, text(formData, "lot"), expires, quantity, destination, text(formData, "note"), user.id);
  logActivity(user, "stock", "material", materialId, `Añadió el lote ${text(formData, "lot") || "sin código"} de ${material.code} · ${material.name}, caduca ${expires}, ${quantity} ${material.unit}`);
  revalidatePath("/stock");
  redirect("/stock?ok=" + encodeURIComponent(`Lote guardado para ${material.name}.`));
}

export async function deleteStockLotAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/stock", "No tienes permiso para gestionar lotes.");
  const id = intValue(formData, "id", 0);
  const lot = db.prepare("SELECT id, center_id, lot FROM stock_lots WHERE id = ?").get(id) as { id: number; center_id: number; lot: string } | undefined;
  if (!lot) fail("/stock", "Lote no encontrado.");
  if (!canAccessCenter(user, lot.center_id)) fail("/stock", "Ese lote no pertenece a tu centro.");
  db.prepare("DELETE FROM stock_lots WHERE id = ?").run(id);
  logActivity(user, "borrar", "material", id, `Borró el lote ${lot.lot || id}`);
  revalidatePath("/stock");
  redirect("/stock?ok=" + encodeURIComponent("Lote borrado."));
}
