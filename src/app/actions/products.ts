"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fail, text, intValue, resolveCenter, canAccessCenter } from "@/lib/inventory";
import { parseMaterialKind } from "@/lib/types";
import { logActivity } from "@/lib/activity";

function parsePrice(raw: string, errorPath: string): number | null {
  const value = raw.trim().replace(",", ".");
  if (!value) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) fail(errorPath, "El precio debe ser un número mayor o igual que 0. Déjalo vacío si no quieres poner precio.");
  return Math.round(n * 100) / 100;
}

function getProduct(id: number) {
  return db.prepare("SELECT * FROM products WHERE id = ?").get(id) as
    | { id: number; code: string; name: string; unit: string; category: string; kind: string; active: number }
    | undefined;
}

function saveOffer(productId: number, providerId: number, price: number | null, leadDays: number, supplierRef: string) {
  const provider = db.prepare("SELECT id FROM providers WHERE id = ?").get(providerId);
  if (!provider) return;
  db.prepare(
    `INSERT INTO product_providers (product_id, provider_id, price, lead_days, supplier_ref, updated_at)
     VALUES (?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(product_id, provider_id) DO UPDATE SET
       price = excluded.price, lead_days = excluded.lead_days,
       supplier_ref = excluded.supplier_ref, updated_at = datetime('now')`
  ).run(productId, providerId, price, Math.max(0, leadDays), supplierRef);
}

/** Create a global product. Optionally add one provider offer and one center. */
export async function createProductAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/productos", "No tienes permiso para crear productos.");

  const errorPath = "/productos/nuevo";
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!code) fail(errorPath, "El código del producto es obligatorio.");
  if (!name) fail(errorPath, "El nombre del producto es obligatorio.");
  const dup = db.prepare("SELECT id FROM products WHERE UPPER(code) = UPPER(?)").get(code);
  if (dup) fail(errorPath, `Ya existe un producto con el código ${code} en el catálogo.`);

  const kind = parseMaterialKind(formData.get("kind"));
  const active = formData.get("active") ? 1 : 0;
  const providerId = intValue(formData, "provider_id", 0);
  const price = parsePrice(text(formData, "price"), errorPath);
  const leadDays = intValue(formData, "lead_days", 0);

  let centerId: number | null = null;
  const wantsCenter = Boolean(formData.get("add_center"));
  if (wantsCenter) {
    centerId = resolveCenter(user, intValue(formData, "center_id", 0) || null, errorPath);
  }

  const run = db.transaction(() => {
    const productId = Number(
      db
        .prepare("INSERT INTO products (code, name, unit, category, kind, active) VALUES (?, ?, ?, ?, ?, ?)")
        .run(code, name, text(formData, "unit") || "uds", text(formData, "category"), kind, active).lastInsertRowid
    );
    if (providerId) saveOffer(productId, providerId, price, leadDays, text(formData, "supplier_ref"));
    if (centerId) {
      const minStock = Math.max(0, intValue(formData, "min_stock", 0));
      db.prepare(
        "INSERT INTO materials (center_id, product_id, provider_id, code, name, unit, category, kind, price, min_stock, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)"
      ).run(centerId, productId, providerId || null, code, name, text(formData, "unit") || "uds", text(formData, "category"), kind, price, minStock);
    }
    return productId;
  });
  const productId = run();
  logActivity(user, "crear", "producto", productId, `Creó el producto ${code} · ${name} en el catálogo`);

  revalidatePath("/productos");
  revalidatePath("/materiales");
  revalidatePath("/stock");
  redirect("/productos?ok=" + encodeURIComponent("Producto creado en el catálogo de todos los centros."));
}

export async function updateProductAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/productos", "No tienes permiso para editar productos.");

  const id = intValue(formData, "id", 0);
  const existing = getProduct(id);
  if (!existing) fail("/productos", "Producto no encontrado.");
  const errorPath = `/productos/${id}`;
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!code) fail(errorPath, "El código del producto es obligatorio.");
  if (!name) fail(errorPath, "El nombre del producto es obligatorio.");
  const dup = db.prepare("SELECT id FROM products WHERE UPPER(code) = UPPER(?) AND id <> ?").get(code, id);
  if (dup) fail(errorPath, `Ya existe otro producto con el código ${code}.`);

  const unit = text(formData, "unit") || "uds";
  const category = text(formData, "category");
  const kind = parseMaterialKind(formData.get("kind"));
  const active = formData.get("active") ? 1 : 0;
  db.prepare("UPDATE products SET code = ?, name = ?, unit = ?, category = ?, kind = ?, active = ? WHERE id = ?")
    .run(code, name, unit, category, kind, active, id);
  // Keep the center copies in sync with the catalog name and unit.
  db.prepare("UPDATE materials SET code = ?, name = ?, unit = ?, category = ?, kind = ?, active = ? WHERE product_id = ?")
    .run(code, name, unit, category, kind, active, id);
  logActivity(user, "editar", "producto", id, `Editó el producto ${code} · ${name} del catálogo`);

  revalidatePath("/productos");
  revalidatePath("/materiales");
  revalidatePath("/stock");
  redirect(`${errorPath}?ok=` + encodeURIComponent("Producto actualizado. Los cambios valen para todos los centros."));
}

export async function deleteProductAction(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") fail("/productos", "Solo un administrador puede borrar productos del catálogo.");

  const id = intValue(formData, "id", 0);
  const existing = getProduct(id);
  const used = db.prepare("SELECT COUNT(*) AS total FROM materials WHERE product_id = ?").get(id) as { total: number };
  const inOrders = db
    .prepare("SELECT COUNT(*) AS total FROM order_lines ol JOIN materials m ON m.id = ol.material_id WHERE m.product_id = ?")
    .get(id) as { total: number };
  if (used.total > 0 || inOrders.total > 0) {
    fail(`/productos/${id}`, "No se puede borrar: el producto está en algún centro o tiene pedidos. Déjalo inactivo.");
  }
  db.prepare("DELETE FROM products WHERE id = ?").run(id);
  logActivity(user, "borrar", "producto", id, `Borró el producto ${existing ? `${existing.code} · ${existing.name}` : id} del catálogo`);
  revalidatePath("/productos");
  redirect("/productos?ok=" + encodeURIComponent("Producto borrado del catálogo."));
}

/** Add or update the offer of one provider for a product. */
export async function saveProductOfferAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/productos", "No tienes permiso para cambiar proveedores de productos.");

  const productId = intValue(formData, "product_id", 0);
  const errorPath = `/productos/${productId}`;
  const product = getProduct(productId);
  if (!product) fail("/productos", "Producto no encontrado.");
  const providerId = intValue(formData, "provider_id", 0);
  if (!providerId) fail(errorPath, "Elige un proveedor.");
  const provider = db.prepare("SELECT id, code, name FROM providers WHERE id = ?").get(providerId) as
    | { id: number; code: string; name: string }
    | undefined;
  if (!provider) fail(errorPath, "El proveedor no existe.");

  const price = parsePrice(text(formData, "price"), errorPath);
  const leadDays = Math.max(0, intValue(formData, "lead_days", 0));
  saveOffer(productId, providerId, price, leadDays, text(formData, "supplier_ref"));
  // Keep the price of the centers that use this provider as habitual.
  if (price !== null) {
    db.prepare("UPDATE materials SET price = ? WHERE product_id = ? AND provider_id = ?").run(price, productId, providerId);
  }
  logActivity(user, "editar", "producto", productId, `Actualizó la oferta de ${provider.name} para ${product.code}`);
  revalidatePath(`/productos/${productId}`);
  revalidatePath("/materiales");
  revalidatePath("/pedidos");
  redirect(`${errorPath}?ok=` + encodeURIComponent(`Oferta de ${provider.name} guardada.`));
}

export async function removeProductOfferAction(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") fail("/productos", "Solo un administrador puede quitar un proveedor del producto.");

  const productId = intValue(formData, "product_id", 0);
  const providerId = intValue(formData, "provider_id", 0);
  const used = db
    .prepare(
      `SELECT COUNT(*) AS total FROM materials m
        WHERE m.product_id = ? AND m.provider_id = ?`
    )
    .get(productId, providerId) as { total: number };
  if (used.total > 0) {
    fail(`/productos/${productId}`, "No se puede quitar: hay centros que usan este proveedor como habitual para este producto. Cambia primero su proveedor habitual.");
  }
  db.prepare("DELETE FROM product_providers WHERE product_id = ? AND provider_id = ?").run(productId, providerId);
  logActivity(user, "editar", "producto", productId, `Quitó el proveedor ${providerId} del producto`);
  revalidatePath(`/productos/${productId}`);
  redirect(`/productos/${productId}?ok=` + encodeURIComponent("Proveedor quitado del producto."));
}

/** A center chooses a catalog product and its habitual provider. */
export async function addProductToCenterAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/materiales", "No tienes permiso para añadir productos a un centro.");

  const productId = intValue(formData, "product_id", 0);
  const back = text(formData, "back") || "/materiales";
  const errorPath = back.startsWith("/") && !back.startsWith("//") ? back : "/materiales";
  const product = getProduct(productId);
  if (!product) fail(errorPath, "Producto no encontrado.");
  const centerId = resolveCenter(user, intValue(formData, "center_id", 0) || null, errorPath);
  const providerId = intValue(formData, "provider_id", 0);
  if (!providerId) fail(errorPath, "Elige el proveedor habitual para este centro.");
  const provider = db.prepare("SELECT id FROM providers WHERE id = ?").get(providerId);
  if (!provider) fail(errorPath, "El proveedor no existe.");
  const dup = db.prepare("SELECT id FROM materials WHERE center_id = ? AND (product_id = ? OR UPPER(code) = UPPER(?))").get(centerId, productId, product.code);
  if (dup) fail(errorPath, `Este centro ya tiene el producto ${product.code}.`);

  const offer = db.prepare("SELECT price FROM product_providers WHERE product_id = ? AND provider_id = ?").get(productId, providerId) as
    | { price: number | null }
    | undefined;
  db.prepare(
    "INSERT INTO materials (center_id, product_id, provider_id, code, name, unit, category, kind, price, min_stock, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)"
  ).run(
    centerId, productId, providerId, product.code, product.name, product.unit, product.category, product.kind,
    offer?.price ?? null, Math.max(0, intValue(formData, "min_stock", 0))
  );
  logActivity(user, "crear", "material", productId, `Añadió el producto ${product.code} al centro ${centerId}`);
  revalidatePath("/materiales");
  revalidatePath("/stock");
  revalidatePath(`/productos/${productId}`);
  const target = errorPath === "/materiales" || errorPath === "/productos" ? "/materiales" : errorPath;
  redirect(`${target}?ok=` + encodeURIComponent(`${product.code} · ${product.name} añadido al centro.`));
}

/** Remove the center copy of a product (keeps the global product and the orders). */
export async function removeProductFromCenterAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/materiales", "No tienes permiso para quitar productos de un centro.");
  const materialId = intValue(formData, "material_id", 0);
  const material = db.prepare("SELECT id, center_id, product_id FROM materials WHERE id = ?").get(materialId) as
    | { id: number; center_id: number; product_id: number | null }
    | undefined;
  if (!material) fail("/materiales", "Producto del centro no encontrado.");
  if (!canAccessCenter(user, material.center_id)) fail("/materiales", "Este material no pertenece a tu centro.");
  if (material.product_id) {
    const back = text(formData, "back") || "/materiales";
    const target = back.startsWith("/") && !back.startsWith("//") ? back : "/materiales";
    db.prepare("DELETE FROM materials WHERE id = ?").run(materialId);
    logActivity(user, "borrar", "material", materialId, `Quitó el producto del centro ${material.center_id}`);
    revalidatePath("/materiales");
    revalidatePath("/stock");
    redirect(`${target}?ok=` + encodeURIComponent("Producto quitado del centro. El catálogo global sigue igual."));
  }
  fail("/materiales", "Material no encontrado.");
}
