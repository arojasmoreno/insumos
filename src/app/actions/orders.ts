"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fail, text, intValue, resolveCenter, canAccessCenter, addStock } from "@/lib/inventory";
import { logActivity } from "@/lib/activity";
import { offerFor } from "@/lib/catalog";
import type { Destination } from "@/lib/types";

type NewLine = { material_id: number; quantity_ordered: number; destination: Destination; provider_id: number; unit_price: number | null; duplicate_code?: string };

type MaterialRow = {
  id: number; center_id: number; provider_id: number | null; product_id: number | null; code: string; name: string; price: number | null; active: number;
};

/** Provider can supply the material: it is the center's habitual provider or has an offer for the product. */
function providerCanSupply(material: MaterialRow, providerId: number): boolean {
  if (material.provider_id === providerId) return true;
  if (!material.product_id) return false;
  return Boolean(db.prepare("SELECT 1 FROM product_providers WHERE product_id = ? AND provider_id = ?").get(material.product_id, providerId));
}

/** Price for a product from a provider, or the price saved on the center material. */
function linePrice(material: MaterialRow, providerId: number): number | null {
  const offer = offerFor(material.product_id, providerId);
  if (offer && offer.price !== null && offer.price !== undefined) return offer.price;
  return material.price;
}

/** Pending order of the same center, provider and material. */
function pendingDuplicate(centerId: number, providerId: number, materialId: number, excludeOrderId?: number): string | null {
  const row = db
    .prepare(
      `SELECT po.code FROM purchase_orders po JOIN order_lines ol ON ol.order_id = po.id
        WHERE po.center_id = ? AND po.provider_id = ? AND po.status = 'pendiente' AND ol.material_id = ?
          AND (? IS NULL OR po.id <> ?) LIMIT 1`
    )
    .get(centerId, providerId, materialId, excludeOrderId ?? null, excludeOrderId ?? 0) as { code: string } | undefined;
  return row?.code ?? null;
}

/**
 * Read lines from the form. Each line carries its material, quantity,
 * destination and optionally the provider chosen for that line.
 * If fixedProvider is set (editing an order), every line must use it.
 */
function parseLines(formData: FormData, centerId: number, errorPath: string, fixedProvider?: number, excludeOrderId?: number): NewLine[] {
  const ids = formData.getAll("material_id").map((v) => Number(v));
  const qtys = formData.getAll("quantity").map((v) => Number(v));
  const dests = formData.getAll("destination").map((v) => String(v ?? ""));
  const lineProviders = formData.getAll("line_provider").map((v) => Number(v));
  const lines: NewLine[] = [];
  ids.forEach((materialId, i) => {
    const qty = qtys[i];
    if (!materialId || !qty || qty <= 0) return;
    const mat = db.prepare("SELECT id, center_id, provider_id, product_id, code, name, price, active FROM materials WHERE id = ?").get(materialId) as MaterialRow | undefined;
    if (!mat || mat.center_id !== centerId) fail(errorPath, "Un material del pedido no pertenece al centro elegido.");
    if (mat.active !== 1) fail(errorPath, `El material ${mat.code} está inactivo.`);
    let providerId = fixedProvider ?? (Number.isFinite(lineProviders[i]) ? lineProviders[i] : 0);
    if (!providerId && mat.provider_id) providerId = mat.provider_id;
    if (!providerId) fail(errorPath, `El material ${mat.code} no tiene proveedor. Ponle un proveedor en Materiales.`);
    const provider = db.prepare("SELECT id, active FROM providers WHERE id = ?").get(providerId) as { id: number; active: number } | undefined;
    if (!provider || provider.active !== 1) fail(errorPath, `El proveedor del material ${mat.code} no existe o está inactivo.`);
    if (!providerCanSupply(mat, providerId)) fail(errorPath, `El proveedor elegido no ofrece el producto ${mat.code}. Revisa sus proveedores en el catálogo.`);
    lines.push({
      material_id: materialId,
      quantity_ordered: Math.trunc(qty),
      destination: dests[i] === "empresa" ? "empresa" : "fabrica",
      provider_id: providerId,
      unit_price: linePrice(mat, providerId),
      duplicate_code: pendingDuplicate(centerId, providerId, materialId, excludeOrderId) ?? undefined
    });
  });
  return lines;
}

function nextOrderCode(centerId: number): string {
  const center = db.prepare("SELECT code FROM centers WHERE id = ?").get(centerId) as { code: string } | undefined;
  const prefix = center?.code ?? "CT";
  const row = db.prepare("SELECT COUNT(*) AS total FROM purchase_orders WHERE center_id = ?").get(centerId) as { total: number };
  let n = row.total + 1;
  while (db.prepare("SELECT id FROM purchase_orders WHERE code = ?").get(`${prefix}-PED-${String(n).padStart(3, "0")}`)) n++;
  return `${prefix}-PED-${String(n).padStart(3, "0")}`;
}

function validDate(raw: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : "";
}

/**
 * Create one pending order for one provider. The provider is chosen first,
 * then the products. Every line must belong to that provider.
 */
export async function createOrderAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/pedidos", "No tienes permiso para crear pedidos.");

  const rawCenter = intValue(formData, "center_id", 0) || null;
  const centerId = resolveCenter(user, rawCenter, "/pedidos/nuevo");
  const errorPath = "/pedidos/nuevo";

  const providerId = intValue(formData, "provider_id", 0);
  if (!providerId) fail(errorPath, "Elige primero un proveedor.");
  const provider = db.prepare("SELECT id, name, active FROM providers WHERE id = ?").get(providerId) as
    | { id: number; name: string; active: number }
    | undefined;
  if (!provider || provider.active !== 1) fail(errorPath, "Elige un proveedor activo.");

  const lines = parseLines(formData, centerId, errorPath, providerId);
  if (lines.length === 0) fail(errorPath, "Añade al menos una línea con cantidad mayor que cero.");

  const notes = text(formData, "notes");
  const expectedDate = validDate(text(formData, "expected_date"));
  const requestedCode = text(formData, "code").toUpperCase();
  const code = requestedCode || nextOrderCode(centerId);
  if (db.prepare("SELECT id FROM purchase_orders WHERE code = ?").get(code)) {
    fail(errorPath, `Ya existe un pedido con el código ${code}.`);
  }

  const insertOrder = db.prepare(
    "INSERT INTO purchase_orders (code, center_id, provider_id, status, notes, expected_date, created_by) VALUES (?, ?, ?, 'pendiente', ?, ?, ?)"
  );
  const insertLine = db.prepare(
    "INSERT INTO order_lines (order_id, material_id, quantity_ordered, destination, unit_price) VALUES (?, ?, ?, ?, ?)"
  );
  const orderId = db.transaction(() => {
    const id = Number(insertOrder.run(code, centerId, providerId, notes, expectedDate, user.id).lastInsertRowid);
    for (const line of lines) insertLine.run(id, line.material_id, line.quantity_ordered, line.destination, line.unit_price);
    return id;
  })();
  logActivity(user, "pedido", "pedido", orderId, `Creó el pedido ${code} (${provider.name}) con ${lines.length} líneas`);

  const duplicates = lines.filter((line) => line.duplicate_code);
  const dupNote = duplicates.length
    ? ` Aviso: ${duplicates.length === 1 ? "1 línea ya estaba" : `${duplicates.length} líneas ya estaban`} en un pedido pendiente (${[...new Set(duplicates.map((l) => l.duplicate_code))].join(", ")}).`
    : "";

  revalidatePath("/pedidos");
  redirect(`/pedidos/${orderId}?ok=` + encodeURIComponent(`Pedido creado en estado pendiente.${dupNote}`));
}

/** Confirm a pending order with the provider. Sets the confirmed date. */
export async function confirmOrderAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/pedidos", "No tienes permiso para confirmar pedidos.");
  const id = intValue(formData, "id", 0);
  const order = db.prepare("SELECT * FROM purchase_orders WHERE id = ?").get(id) as
    | { id: number; center_id: number; status: string; code: string; expected_date: string; confirmed_at: string }
    | undefined;
  if (!order) fail("/pedidos", "Pedido no encontrado.");
  if (!canAccessCenter(user, order.center_id)) fail("/pedidos", "Este pedido no pertenece a tu centro.");
  if (order.status !== "pendiente") fail(`/pedidos/${id}`, "Solo se puede confirmar un pedido pendiente.");
  if (order.confirmed_at) fail(`/pedidos/${id}`, "Este pedido ya está confirmado.");
  const expected = validDate(text(formData, "expected_date")) || order.expected_date;
  db.prepare("UPDATE purchase_orders SET confirmed_at = datetime('now'), confirmed_by = ?, expected_date = ? WHERE id = ?").run(user.id, expected, id);
  logActivity(user, "editar", "pedido", id, `Confirmó el pedido ${order.code}`);
  revalidatePath("/pedidos");
  revalidatePath(`/pedidos/${id}`);
  redirect(`/pedidos/${id}?ok=` + encodeURIComponent("Pedido confirmado con el proveedor."));
}

export async function updateOrderAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/pedidos", "No tienes permiso para editar pedidos.");

  const id = intValue(formData, "id", 0);
  const existing = db.prepare("SELECT * FROM purchase_orders WHERE id = ?").get(id) as
    | { id: number; center_id: number; provider_id: number; status: string; code: string }
    | undefined;
  if (!existing) fail("/pedidos", "Pedido no encontrado.");
  if (!canAccessCenter(user, existing.center_id)) fail("/pedidos", "Este pedido no pertenece a tu centro.");
  if (existing.status !== "pendiente") fail(`/pedidos/${id}`, "Solo se puede editar un pedido pendiente. Ya no se puede cambiar.");

  const errorPath = `/pedidos/${id}/editar`;
  const providerId = intValue(formData, "provider_id", 0) || existing.provider_id;
  const provider = db.prepare("SELECT id, active FROM providers WHERE id = ?").get(providerId) as
    | { id: number; active: number }
    | undefined;
  if (!provider || (provider.active !== 1 && providerId !== existing.provider_id)) fail(errorPath, "Elige un proveedor activo.");

  const lines = parseLines(formData, existing.center_id, errorPath, providerId, id);
  if (lines.length === 0) fail(errorPath, "Añade al menos una línea con cantidad mayor que cero.");

  const code = text(formData, "code").toUpperCase() || existing.code;
  const dup = db.prepare("SELECT id FROM purchase_orders WHERE code = ? AND id <> ?").get(code, id);
  if (dup) fail(errorPath, `Ya existe un pedido con el código ${code}.`);
  const expectedDate = validDate(text(formData, "expected_date"));

  const update = db.transaction(() => {
    db.prepare("UPDATE purchase_orders SET code = ?, provider_id = ?, notes = ?, expected_date = ? WHERE id = ?")
      .run(code, providerId, text(formData, "notes"), expectedDate, id);
    db.prepare("DELETE FROM order_lines WHERE order_id = ?").run(id);
    const insertLine = db.prepare(
      "INSERT INTO order_lines (order_id, material_id, quantity_ordered, destination, unit_price) VALUES (?, ?, ?, ?, ?)"
    );
    for (const line of lines) insertLine.run(id, line.material_id, line.quantity_ordered, line.destination, line.unit_price);
  });
  update();
  logActivity(user, "editar", "pedido", id, `Editó el pedido ${code}`);

  revalidatePath("/pedidos");
  revalidatePath(`/pedidos/${id}`);
  redirect(`/pedidos/${id}?ok=` + encodeURIComponent("Pedido actualizado."));
}

export async function cancelOrderAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/pedidos", "No tienes permiso para cancelar pedidos.");

  const id = intValue(formData, "id", 0);
  const existing = db.prepare("SELECT * FROM purchase_orders WHERE id = ?").get(id) as
    | { id: number; center_id: number; status: string; code: string }
    | undefined;
  if (!existing) fail("/pedidos", "Pedido no encontrado.");
  if (!canAccessCenter(user, existing.center_id)) fail("/pedidos", "Este pedido no pertenece a tu centro.");
  if (existing.status !== "pendiente") fail(`/pedidos/${id}`, "Solo se puede cancelar un pedido pendiente.");

  db.prepare("UPDATE purchase_orders SET status = 'cancelado' WHERE id = ?").run(id);
  logActivity(user, "editar", "pedido", id, `Canceló el pedido ${existing.code}`);
  revalidatePath("/pedidos");
  revalidatePath(`/pedidos/${id}`);
  redirect(`/pedidos/${id}?ok=` + encodeURIComponent("Pedido cancelado. No suma stock."));
}

export async function deleteOrderAction(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") fail("/pedidos", "Solo un administrador puede borrar pedidos.");

  const id = intValue(formData, "id", 0);
  const existing = db.prepare("SELECT code FROM purchase_orders WHERE id = ?").get(id) as { code: string } | undefined;
  db.prepare("DELETE FROM purchase_orders WHERE id = ?").run(id);
  logActivity(user, "borrar", "pedido", id, `Borró el pedido ${existing?.code ?? id}`);
  revalidatePath("/pedidos");
  redirect("/pedidos?ok=" + encodeURIComponent("Pedido borrado."));
}

/** Create a new pending order with the same lines as an old one. */
export async function repeatOrderAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/pedidos", "No tienes permiso para repetir pedidos.");
  const id = intValue(formData, "id", 0);
  const order = db.prepare("SELECT * FROM purchase_orders WHERE id = ?").get(id) as
    | { id: number; center_id: number; provider_id: number; code: string; notes: string; expected_date: string }
    | undefined;
  if (!order) fail("/pedidos", "Pedido no encontrado.");
  if (!canAccessCenter(user, order.center_id)) fail("/pedidos", "Este pedido no pertenece a tu centro.");
  const lines = db.prepare("SELECT material_id, quantity_ordered, destination, unit_price FROM order_lines WHERE order_id = ? ORDER BY id").all(id) as {
    material_id: number; quantity_ordered: number; destination: Destination; unit_price: number | null;
  }[];
  if (lines.length === 0) fail(`/pedidos/${id}`, "Este pedido no tiene líneas que repetir.");
  const provider = db.prepare("SELECT id FROM providers WHERE id = ?").get(order.provider_id) as { id: number } | undefined;
  if (!provider) fail(`/pedidos/${id}`, "El proveedor de este pedido ya no existe.");

  const code = nextOrderCode(order.center_id);
  const newId = db.transaction(() => {
    const created = db.prepare(
      "INSERT INTO purchase_orders (code, center_id, provider_id, status, notes, created_by) VALUES (?, ?, ?, 'pendiente', ?, ?)"
    ).run(code, order.center_id, order.provider_id, order.notes, user.id).lastInsertRowid as number;
    const insertLine = db.prepare("INSERT INTO order_lines (order_id, material_id, quantity_ordered, destination, unit_price) VALUES (?, ?, ?, ?, ?)");
    for (const line of lines) insertLine.run(created, line.material_id, line.quantity_ordered, line.destination, line.unit_price);
    return created;
  })();
  logActivity(user, "pedido", "pedido", newId, `Repitió el pedido ${order.code} como ${code} (${lines.length} líneas)`);
  revalidatePath("/pedidos");
  redirect(`/pedidos/${newId}?ok=` + encodeURIComponent(`Pedido repetido de ${order.code} como ${code}, en estado pendiente.`));
}

/** Read the albarán photo as a small data URL. Returns "" if there is none. */
async function readAlbaranPhoto(formData: FormData, errorPath: string): Promise<string> {
  const file = formData.get("albaran_photo");
  if (!(file instanceof File) || file.size === 0) return "";
  if (!file.type.startsWith("image/")) fail(errorPath, "La foto del albarán debe ser una imagen.");
  if (file.size > 1.5 * 1024 * 1024) fail(errorPath, "La foto del albarán es demasiado grande. Máximo 1,5 MB.");
  const buffer = Buffer.from(await file.arrayBuffer());
  return `data:${file.type};base64,${buffer.toString("base64")}`;
}

/**
 * Reception: the user types how many units arrived correctly for each line.
 * The received amount is added to stock in the line destination (fabrica/empresa).
 * It also saves the albarán number and photo, and the price of each line if given.
 * A partial reception keeps the order pending with the remaining quantity noted;
 * when everything ordered has arrived, the order becomes 'recibido'.
 */
export async function receiveOrderAction(formData: FormData) {
  // Any member of the center can check an arrival in planta. The received
  // amount is capped by what was ordered, so stock only grows correctly.
  const user = await requireUser();

  const id = intValue(formData, "id", 0);
  const order = db.prepare("SELECT * FROM purchase_orders WHERE id = ?").get(id) as
    | { id: number; center_id: number; provider_id: number; code: string; status: string }
    | undefined;
  if (!order) fail("/pedidos", "Pedido no encontrado.");
  if (!canAccessCenter(user, order.center_id)) fail("/pedidos", "Este pedido no pertenece a tu centro.");
  if (order.status !== "pendiente") fail(`/pedidos/${id}`, "Este pedido ya está cerrado. No se puede recepcionar otra vez.");

  const lines = db.prepare("SELECT * FROM order_lines WHERE order_id = ?").all(id) as {
    id: number; material_id: number; quantity_ordered: number; quantity_received: number; destination: Destination; unit_price: number | null;
  }[];

  const receiveNote = text(formData, "receive_note");
  const albaran = text(formData, "albaran");
  const albaranPhoto = await readAlbaranPhoto(formData, `/pedidos/${id}`);
  const receivedNow: { lineId: number; qty: number; price: number | null }[] = [];

  for (const line of lines) {
    const raw = Number(formData.get(`received_${line.id}`));
    const qty = Number.isFinite(raw) ? Math.trunc(raw) : 0;
    const remaining = line.quantity_ordered - line.quantity_received;
    if (qty < 0) fail(`/pedidos/${id}`, "La cantidad recibida no puede ser negativa.");
    if (qty > remaining) {
      fail(`/pedidos/${id}`, `Has recibido más de lo pedido en una línea. Quedan ${remaining} por recibir.`);
    }
    const priceRaw = text(formData, `price_${line.id}`).replace(",", ".");
    let price: number | null = null;
    if (priceRaw !== "") {
      const n = Number(priceRaw);
      if (!Number.isFinite(n) || n < 0) fail(`/pedidos/${id}`, "El precio debe ser un número mayor o igual que 0.");
      price = Math.round(n * 100) / 100;
    }
    if (qty > 0) receivedNow.push({ lineId: line.id, qty, price });
  }

  if (receivedNow.length === 0) fail(`/pedidos/${id}`, "Escribe la cantidad que ha llegado bien en al menos una línea.");

  const doReceive = db.transaction(() => {
    const updateLine = db.prepare("UPDATE order_lines SET quantity_received = quantity_received + ?, unit_price = COALESCE(?, unit_price) WHERE id = ?");
    for (const item of receivedNow) {
      const line = lines.find((l) => l.id === item.lineId)!;
      updateLine.run(item.qty, item.price, item.lineId);
      addStock(
        line.material_id, order.center_id, item.qty, line.destination, "entrada",
        `Recepción pedido ${order.code}${albaran ? " · albarán " + albaran : ""}${receiveNote ? " · " + receiveNote : ""}`,
        user.id, order.id
      );
      logActivity(user, "stock", "pedido", order.id, `Recepción del pedido ${order.code}: ${item.qty} unidades al almacén (${line.destination === "fabrica" ? "fábrica" : "empresa"})`);
      if (item.price !== null) {
        const material = db.prepare("SELECT product_id FROM materials WHERE id = ?").get(line.material_id) as { product_id: number | null } | undefined;
        if (material?.product_id) {
          db.prepare(
            `INSERT INTO product_providers (product_id, provider_id, price, updated_at) VALUES (?, ?, ?, datetime('now'))
             ON CONFLICT(product_id, provider_id) DO UPDATE SET price = excluded.price, updated_at = datetime('now')`
          ).run(material.product_id, order.provider_id, item.price);
          db.prepare("INSERT INTO product_price_history (product_id, provider_id, price, order_id) VALUES (?, ?, ?, ?)")
            .run(material.product_id, order.provider_id, item.price, order.id);
        }
        db.prepare("UPDATE materials SET price = ? WHERE id = ?").run(item.price, line.material_id);
      }
    }
    const fresh = db.prepare("SELECT quantity_ordered, quantity_received FROM order_lines WHERE order_id = ?").all(id) as {
      quantity_ordered: number; quantity_received: number;
    }[];
    const complete = fresh.every((l) => l.quantity_received >= l.quantity_ordered);
    db.prepare("UPDATE purchase_orders SET albaran = ?, albaran_photo = ?, receive_note = ? WHERE id = ?").run(albaran, albaranPhoto, receiveNote, id);
    if (complete) {
      db.prepare(
        "UPDATE purchase_orders SET status = 'recibido', received_by = ?, received_at = datetime('now') WHERE id = ?"
      ).run(user.id, id);
    } else {
      db.prepare("UPDATE purchase_orders SET received_by = ? WHERE id = ?").run(user.id, id);
    }
    return complete;
  });

  const complete = doReceive();
  logActivity(user, "editar", "pedido", id, complete ? `Recibió completo el pedido ${order.code}` : `Recepción parcial del pedido ${order.code}`);

  revalidatePath("/pedidos");
  revalidatePath(`/pedidos/${id}`);
  revalidatePath("/stock");
  revalidatePath("/materiales");
  revalidatePath("/productos");
  redirect(
    `/pedidos/${id}?ok=` +
      encodeURIComponent(
        complete
          ? "Recepción guardada. El pedido queda recibido y el stock se ha sumado."
          : "Recepción parcial guardada. El stock se ha sumado y el pedido sigue pendiente con lo que falta."
      )
  );
}
