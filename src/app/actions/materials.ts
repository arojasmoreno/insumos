"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fail, text, intValue, resolveCenter, canAccessCenter, requireProvider } from "@/lib/inventory";
import { parseMaterialKind } from "@/lib/types";
import { logActivity } from "@/lib/activity";

/** Optional price per unit. Empty = no price. */
function parsePrice(raw: string, errorPath: string): number | null {
  const value = raw.trim().replace(",", ".");
  if (!value) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) {
    fail(errorPath, "El precio debe ser un número mayor o igual que 0. Déjalo vacío si no quieres poner precio.");
  }
  return Math.round(n * 100) / 100;
}

function getMaterial(id: number) {
  return db.prepare("SELECT * FROM materials WHERE id = ?").get(id) as
    | { id: number; center_id: number; product_id: number | null; provider_id: number | null; code: string; name: string; price: number | null }
    | undefined;
}

/** Save the provider offer for a product, so all centers see the price. */
function saveOffer(productId: number, providerId: number, price: number | null) {
  db.prepare(
    `INSERT INTO product_providers (product_id, provider_id, price, updated_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(product_id, provider_id) DO UPDATE SET
       price = COALESCE(excluded.price, product_providers.price), updated_at = datetime('now')`
  ).run(productId, providerId, price);
}

/**
 * Add a product to a center. The product is global: if the code exists in
 * the catalog, the center reuses it. Otherwise it is created in the catalog.
 */
export async function createMaterialAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/materiales", "No tienes permiso para crear materiales.");

  const errorPath = "/materiales/nuevo";
  const rawCenter = intValue(formData, "center_id", 0) || null;
  const centerId = resolveCenter(user, rawCenter, errorPath);

  const providerId = requireProvider(formData, errorPath);
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!code) fail(errorPath, "El identificador del producto es obligatorio.");
  if (!name) fail(errorPath, "El nombre del producto es obligatorio.");

  const kind = parseMaterialKind(formData.get("kind"));
  const unit = text(formData, "unit") || "uds";
  const category = text(formData, "category");
  const price = parsePrice(text(formData, "price"), errorPath);
  const minStock = Math.max(0, intValue(formData, "min_stock", 0));
  const active = formData.get("active") ? 1 : 0;

  const dupCenter =
    (db.prepare("SELECT id FROM materials WHERE center_id = ? AND UPPER(code) = UPPER(?)").get(centerId, code) as { id: number } | undefined) ??
    (db
      .prepare("SELECT m.id FROM materials m JOIN products p ON p.id = m.product_id WHERE m.center_id = ? AND UPPER(p.code) = UPPER(?)")
      .get(centerId, code) as { id: number } | undefined);
  if (dupCenter) fail(errorPath, `Este centro ya tiene el producto ${code}. Puedes editarlo en Materiales.`);

  const run = db.transaction(() => {
    let product = db.prepare("SELECT id FROM products WHERE UPPER(code) = UPPER(?)").get(code) as { id: number } | undefined;
    if (!product) {
      const productId = Number(
        db.prepare("INSERT INTO products (code, name, unit, category, kind, active) VALUES (?, ?, ?, ?, ?, ?)").run(code, name, unit, category, kind, active).lastInsertRowid
      );
      product = { id: productId };
    }
    const productId = product.id;
    saveOffer(productId, providerId, price);
    return db
      .prepare(
        `INSERT INTO materials (center_id, product_id, provider_id, code, name, unit, category, kind, price, min_stock, active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(centerId, productId, providerId, code, name, unit, category, kind, price, minStock, active).lastInsertRowid;
  });
  const id = Number(run());
  logActivity(user, "crear", "material", id, `Añadió el producto ${code} · ${name} al centro`);

  revalidatePath("/productos");
  revalidatePath("/materiales");
  revalidatePath("/stock");
  redirect("/materiales?ok=" + encodeURIComponent("Producto añadido al centro. El stock se suma al recibir pedidos o con movimientos en Stock."));
}

/**
 * Edit a center material. The name, unit, category and type are from the
 * global product (they change for all centers). The provider, minimum,
 * price and active flag are from this center.
 */
export async function updateMaterialAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/materiales", "No tienes permiso para editar materiales.");

  const id = intValue(formData, "id", 0);
  const existing = getMaterial(id);
  if (!existing) fail("/materiales", "Material no encontrado.");
  if (!canAccessCenter(user, existing.center_id)) fail("/materiales", "Este material no pertenece a tu centro.");
  const errorPath = `/materiales/${id}/editar`;

  const centerId = user.role === "admin" ? (intValue(formData, "center_id", 0) || existing.center_id) : existing.center_id;
  const providerId = requireProvider(formData, errorPath);
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!code) fail(errorPath, "El identificador del producto es obligatorio.");
  if (!name) fail(errorPath, "El nombre del producto es obligatorio.");

  const dup = db.prepare("SELECT id FROM materials WHERE center_id = ? AND UPPER(code) = UPPER(?) AND id <> ?").get(centerId, code, id);
  if (dup) fail(errorPath, `Ya existe un producto con el código ${code} en este centro.`);

  const kind = parseMaterialKind(formData.get("kind"));
  const unit = text(formData, "unit") || "uds";
  const category = text(formData, "category");
  const price = parsePrice(text(formData, "price"), errorPath);
  const minStock = Math.max(0, intValue(formData, "min_stock", 0));
  const active = formData.get("active") ? 1 : 0;

  const run = db.transaction(() => {
    let productId = existing.product_id;
    if (productId) {
      db.prepare("UPDATE products SET code = ?, name = ?, unit = ?, category = ?, kind = ?, active = ? WHERE id = ?")
        .run(code, name, unit, category, kind, active, productId);
    } else {
      const dupProduct = db.prepare("SELECT id FROM products WHERE UPPER(code) = UPPER(?) AND id <> ?").get(code, 0);
      if (dupProduct) {
        productId = (dupProduct as { id: number }).id;
      } else {
        productId = Number(
          db.prepare("INSERT INTO products (code, name, unit, category, kind, active) VALUES (?, ?, ?, ?, ?, ?)").run(code, name, unit, category, kind, active).lastInsertRowid
        );
      }
    }
    saveOffer(productId, providerId, price);
    db.prepare(
      "UPDATE materials SET center_id = ?, product_id = ?, provider_id = ?, code = ?, name = ?, unit = ?, category = ?, kind = ?, price = ?, min_stock = ?, active = ? WHERE id = ?"
    ).run(centerId, productId, providerId, code, name, unit, category, kind, price, minStock, active, id);
  });
  run();
  logActivity(user, "editar", "material", id, `Editó el material ${code} · ${name}`);

  revalidatePath("/productos");
  revalidatePath("/materiales");
  revalidatePath("/stock");
  redirect("/materiales?ok=" + encodeURIComponent("Material actualizado. Los datos del producto valen para todos los centros."));
}

/** Remove the material from its center. The global product stays in the catalog. */
export async function deleteMaterialAction(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") fail("/materiales", "Solo un administrador puede quitar materiales de un centro.");

  const id = intValue(formData, "id", 0);
  const existing = db.prepare("SELECT code, name FROM materials WHERE id = ?").get(id) as { code: string; name: string } | undefined;
  db.prepare("DELETE FROM materials WHERE id = ?").run(id);
  logActivity(user, "borrar", "material", id, `Quitó el material ${existing ? `${existing.code} · ${existing.name}` : id} del centro`);
  revalidatePath("/materiales");
  revalidatePath("/stock");
  redirect("/materiales?ok=" + encodeURIComponent("Material quitado del centro. El producto sigue en el catálogo global."));
}
