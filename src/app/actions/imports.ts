"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fail, resolveCenter } from "@/lib/inventory";
import { logActivity } from "@/lib/activity";
import type { SessionUser } from "@/lib/types";
import { readExcelTable, pick, parseActive, parseNonNegativeInt, normalizeHeader } from "@/lib/excel";
import { parseExcelDate } from "@/lib/hygiene";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 5000;

function providerLabel(code: string, name: string): string {
  return [code, name].filter(Boolean).join(" · ");
}

/** Where to go back: the import page when the upload form asks for it. */
function backPath(formData: FormData, fallback: string): string {
  const back = String(formData.get("back") ?? "").trim();
  if (back.startsWith("/") && !back.startsWith("//") && !back.includes("?")) return back;
  return fallback;
}

function errorMessage(errors: string[]): string {
  return `No se importó nada. ${errors.slice(0, 8).join(" ")}${errors.length > 8 ? ` Y ${errors.length - 8} errores más.` : ""}`;
}

function findProviderByCodeOrId(raw: string): { id: number; code: string; name: string } | undefined {
  const value = raw.trim();
  if (!value) return undefined;
  const byCode = db
    .prepare("SELECT id, code, name FROM providers WHERE UPPER(code) = UPPER(?)")
    .get(value) as { id: number; code: string; name: string } | undefined;
  if (byCode) return byCode;
  if (/^\d+$/.test(value)) {
    return db.prepare("SELECT id, code, name FROM providers WHERE id = ?").get(Number(value)) as
      | { id: number; code: string; name: string }
      | undefined;
  }
  return undefined;
}

function findMachineType(raw: string): { id: number; code: string; name: string } | undefined {
  const value = raw.trim();
  if (!value) return undefined;
  const row = db
    .prepare("SELECT id, code, name FROM machine_types WHERE UPPER(code) = UPPER(?) OR LOWER(name) = LOWER(?)")
    .get(value, value) as { id: number; code: string; name: string } | undefined;
  if (row) return row;
  if (/^\d+$/.test(value)) {
    return db.prepare("SELECT id, code, name FROM machine_types WHERE id = ?").get(Number(value)) as
      | { id: number; code: string; name: string }
      | undefined;
  }
  return undefined;
}

function findMachineState(raw: string): { id: number; code: string; name: string } | undefined {
  const value = raw.trim();
  if (!value) return undefined;
  const row = db
    .prepare("SELECT id, code, name FROM machine_states WHERE UPPER(code) = UPPER(?) OR LOWER(name) = LOWER(?)")
    .get(value, value) as { id: number; code: string; name: string } | undefined;
  if (row) return row;
  if (/^\d+$/.test(value)) {
    return db.prepare("SELECT id, code, name FROM machine_states WHERE id = ?").get(Number(value)) as
      | { id: number; code: string; name: string }
      | undefined;
  }
  return undefined;
}

function findSubzone(centerId: number, raw: string): { id: number; code: string } | undefined {
  const value = raw.trim();
  if (!value) return undefined;
  return db
    .prepare("SELECT id, code FROM subzones WHERE center_id = ? AND UPPER(code) = UPPER(?)")
    .get(centerId, value) as { id: number; code: string } | undefined;
}

async function readFile(formData: FormData, errorPath: string): Promise<File> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) fail(errorPath, "Elige un archivo Excel (.xlsx).");
  if (!file.name.toLowerCase().endsWith(".xlsx")) fail(errorPath, "El archivo debe ser Excel .xlsx.");
  if (file.size > MAX_FILE_BYTES) fail(errorPath, "El archivo es demasiado grande. Máximo 5 MB.");
  return file;
}

async function readTableOrFail(file: File, errorPath: string) {
  try {
    return await readExcelTable(file);
  } catch {
    fail(errorPath, "No se pudo leer el archivo. Usa un Excel .xlsx con cabeceras en la primera fila.");
  }
}

function resolveImportCenter(user: SessionUser, formData: FormData, errorPath: string): number {
  const raw = Number(formData.get("center_id"));
  const rawCenter = Number.isFinite(raw) && raw > 0 ? Math.trunc(raw) : null;
  return resolveCenter(user, rawCenter, errorPath);
}

function parseKind(raw: string): "material" | "epi" | "ropa" | null {
  const v = normalizeHeader(raw);
  if (!v || ["material", "material_normal", "normal", "producto"].includes(v)) return "material";
  if (["epi", "epis", "equipo_de_proteccion", "equipo_proteccion", "proteccion"].includes(v)) return "epi";
  if (["ropa", "ropa_de_trabajo", "ropa_trabajo", "prenda", "uniforme"].includes(v)) return "ropa";
  return null;
}

/** Empty text returns null. Bad numbers return NaN. */
function parseOptionalPrice(raw: string): number | null {
  const value = raw.trim().replace(",", ".");
  if (!value) return null;
  const n = Number(value.replace("€", "").replace(/\s/g, ""));
  if (!Number.isFinite(n) || n < 0) return Number.NaN;
  return Math.round(n * 100) / 100;
}

// ---------- Centers ----------
export async function importCentersAction(formData: FormData) {
  const user = await requireUser();
  const errorPath = backPath(formData, "/importar");
  if (user.role !== "admin") fail(errorPath, "Solo un administrador puede importar centros.");

  const file = await readFile(formData, errorPath);
  const table = await readTableOrFail(file, errorPath);
  const errors: string[] = [];
  const seenCodes = new Map<string, number>();
  type Row = { code: string; name: string; address: string; contact_name: string; phones: string };
  const rows: Row[] = [];

  table.rows.forEach((row, index) => {
    const line = index + 2;
    const code = pick(row, ["codigo", "codigo_centro", "code"]).toUpperCase();
    const name = pick(row, ["nombre", "nombre_centro", "name"]);
    if (!code) errors.push(`Fila ${line}: falta el código del centro.`);
    if (!name) errors.push(`Fila ${line}: falta el nombre del centro.`);
    if (code) {
      if (seenCodes.has(code)) errors.push(`Fila ${line}: el código ${code} se repite en el archivo.`);
      seenCodes.set(code, line);
      const dup = db.prepare("SELECT id FROM centers WHERE UPPER(code) = UPPER(?)").get(code);
      if (dup) errors.push(`Fila ${line}: ya existe un centro con el código ${code}.`);
    }
    const phonesRaw = pick(row, ["telefonos", "telefono", "phones", "movil"]);
    const phones = phonesRaw
      .split(/[,;\n]/)
      .map((item) => item.trim())
      .filter(Boolean);
    rows.push({
      code,
      name,
      address: pick(row, ["direccion", "address"]),
      contact_name: pick(row, ["persona_de_contacto", "contacto", "contact_name"]),
      phones: JSON.stringify(phones)
    });
  });

  if (table.rows.length === 0) errors.push("El archivo no tiene filas de datos.");
  if (table.rows.length > MAX_ROWS) errors.push(`El archivo tiene más de ${MAX_ROWS} filas.`);
  if (errors.length > 0) fail(errorPath, errorMessage(errors));

  const insert = db.prepare("INSERT INTO centers (code, name, address, contact_name, phones) VALUES (?, ?, ?, ?, ?)");
  const run = db.transaction(() => {
    for (const row of rows) insert.run(row.code, row.name, row.address, row.contact_name, row.phones);
  });
  run();
  logActivity(user, "importar", "centro", null, `Importó ${rows.length} centros desde Excel`);
  revalidatePath("/centros");
  redirect(`${errorPath}?ok=` + encodeURIComponent(`Se importaron ${rows.length} centros.`));
}

// ---------- Providers ----------
export async function importProvidersAction(formData: FormData) {
  const user = await requireUser();
  const errorPath = backPath(formData, "/proveedores");
  if (user.role === "user") fail(errorPath, "No tienes permiso para importar proveedores.");

  const file = await readFile(formData, errorPath);
  const table = await readTableOrFail(file, errorPath);

  const errors: string[] = [];
  const seenCodes = new Map<string, number>();
  type Row = {
    code: string; name: string; contact_name: string; email: string; phone: string;
    address: string; notes: string; active: number;
  };
  const rows: Row[] = [];

  table.rows.forEach((row, index) => {
    const line = index + 2;
    const code = pick(row, ["codigo", "codigo_proveedor", "codigo_del_proveedor", "code", "provider_code", "id_proveedor"]).toUpperCase();
    const name = pick(row, ["nombre", "nombre_proveedor", "provider_name", "name"]);
    if (!code) errors.push(`Fila ${line}: falta el código del proveedor.`);
    if (!name) errors.push(`Fila ${line}: falta el nombre del proveedor.`);
    if (code) {
      if (seenCodes.has(code)) errors.push(`Fila ${line}: el código ${code} se repite en el archivo.`);
      seenCodes.set(code, line);
    }
    rows.push({
      code,
      name,
      contact_name: pick(row, ["persona_de_contacto", "contacto", "contact_name"]),
      email: pick(row, ["email", "correo", "correo_electronico"]),
      phone: pick(row, ["telefono", "phone", "movil"]),
      address: pick(row, ["direccion", "address"]),
      notes: pick(row, ["notas", "notes", "observaciones"]),
      active: parseActive(pick(row, ["activo", "active", "estado"]))
    });
  });

  if (table.rows.length === 0) errors.push("El archivo no tiene filas de datos.");
  if (table.rows.length > MAX_ROWS) errors.push(`El archivo tiene más de ${MAX_ROWS} filas.`);

  for (const row of rows) {
    if (!row.code) continue;
    const dup = db.prepare("SELECT id FROM providers WHERE UPPER(code) = ?").get(row.code);
    if (dup) errors.push(`Proveedor ${providerLabel(row.code, row.name)}: ya existe un proveedor con ese código.`);
  }

  if (errors.length > 0) fail(errorPath, errorMessage(errors));

  const insert = db.prepare(
    `INSERT INTO providers (code, name, contact_name, email, phone, address, notes, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const run = db.transaction(() => {
    for (const row of rows) insert.run(row.code, row.name, row.contact_name, row.email, row.phone, row.address, row.notes, row.active);
  });
  run();
  logActivity(user, "importar", "proveedor", null, `Importó ${rows.length} proveedores desde Excel`);

  revalidatePath("/proveedores");
  revalidatePath("/materiales");
  revalidatePath("/pedidos");
  redirect(`${errorPath}?ok=` + encodeURIComponent(`Se importaron ${rows.length} proveedores. Todos los centros los comparten.`));
}

// ---------- Materials ----------
export async function importMaterialsAction(formData: FormData) {
  const user = await requireUser();
  const errorPath = backPath(formData, "/materiales");
  if (user.role === "user") fail(errorPath, "No tienes permiso para importar materiales.");

  const centerId = resolveImportCenter(user, formData, errorPath);
  const file = await readFile(formData, errorPath);
  const table = await readTableOrFail(file, errorPath);

  const errors: string[] = [];
  const seenCodes = new Map<string, number>();
  type Row = {
    providerId: number; providerLabel: string; code: string; name: string;
    unit: string; category: string; kind: "material" | "epi" | "ropa"; price: number | null;
    minStock: number; active: number;
  };
  const rows: Row[] = [];

  table.rows.forEach((row, index) => {
    const line = index + 2;
    const providerRef = pick(row, [
      "codigo_proveedor", "proveedor_codigo", "identificador_proveedor", "id_proveedor", "provider_code", "proveedor"
    ]);
    const code = pick(row, ["codigo_producto", "identificador_producto", "codigo", "producto_codigo", "code", "product_code", "id_producto"]).toUpperCase();
    const name = pick(row, ["nombre_producto", "nombre", "producto", "product_name", "name"]);
    const provider = findProviderByCodeOrId(providerRef);
    if (!providerRef) errors.push(`Fila ${line}: falta el identificador del proveedor.`);
    else if (!provider) errors.push(`Fila ${line}: no existe un proveedor con el identificador «${providerRef}».`);
    if (!code) errors.push(`Fila ${line}: falta el identificador del producto.`);
    if (!name) errors.push(`Fila ${line}: falta el nombre del producto.`);
    const kindRaw = pick(row, ["tipo", "kind", "tipo_material"]);
    const kind = parseKind(kindRaw);
    if (!kind) errors.push(`Fila ${line}: el tipo «${kindRaw}» no es válido. Usa material, epi o ropa.`);
    const priceRaw = pick(row, ["precio", "precio_unidad", "price"]);
    const price = parseOptionalPrice(priceRaw);
    if (price !== null && Number.isNaN(price)) errors.push(`Fila ${line}: el precio «${priceRaw}» no es un número válido.`);
    if (code) {
      if (seenCodes.has(code)) errors.push(`Fila ${line}: el código ${code} se repite en el archivo.`);
      seenCodes.set(code, line);
      const dup =
        (db.prepare("SELECT id FROM materials WHERE center_id = ? AND UPPER(code) = UPPER(?)").get(centerId, code) as { id: number } | undefined) ??
        (db
          .prepare("SELECT m.id FROM materials m JOIN products p ON p.id = m.product_id WHERE m.center_id = ? AND UPPER(p.code) = UPPER(?)")
          .get(centerId, code) as { id: number } | undefined);
      if (dup) errors.push(`Fila ${line}: ya existe un producto con el código ${code} en este centro.`);
    }
    rows.push({
      providerId: provider?.id ?? 0,
      providerLabel: provider ? providerLabel(provider.code, provider.name) : providerRef,
      code,
      name,
      unit: pick(row, ["unidad", "unit"]) || "uds",
      category: pick(row, ["categoria", "category"]),
      kind: kind ?? "material",
      price: price !== null && !Number.isNaN(price) ? price : null,
      minStock: parseNonNegativeInt(pick(row, ["stock_minimo", "min_stock"])),
      active: parseActive(pick(row, ["activo", "active", "estado"]))
    });
  });

  if (table.rows.length === 0) errors.push("El archivo no tiene filas de datos.");
  if (table.rows.length > MAX_ROWS) errors.push(`El archivo tiene más de ${MAX_ROWS} filas.`);

  if (errors.length > 0) fail(errorPath, errorMessage(errors));

  const insert = db.prepare(
    `INSERT INTO materials (center_id, product_id, provider_id, code, name, unit, category, kind, price, min_stock, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const findProduct = db.prepare("SELECT id FROM products WHERE UPPER(code) = UPPER(?)");
  const insertProduct = db.prepare("INSERT INTO products (code, name, unit, category, kind, active) VALUES (?, ?, ?, ?, ?, ?)");
  const offer = db.prepare(
    `INSERT INTO product_providers (product_id, provider_id, price, updated_at) VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(product_id, provider_id) DO UPDATE SET price = COALESCE(excluded.price, product_providers.price), updated_at = datetime('now')`
  );
  const run = db.transaction(() => {
    for (const row of rows) {
      let product = findProduct.get(row.code) as { id: number } | undefined;
      if (!product) {
        product = { id: Number(insertProduct.run(row.code, row.name, row.unit, row.category, row.kind, 1).lastInsertRowid) };
      }
      offer.run(product.id, row.providerId, row.price);
      insert.run(centerId, product.id, row.providerId, row.code, row.name, row.unit, row.category, row.kind, row.price, row.minStock, row.active);
    }
  });
  run();
  logActivity(user, "importar", "material", null, `Importó ${rows.length} productos desde Excel`);

  revalidatePath("/productos");
  revalidatePath("/materiales");
  revalidatePath("/stock");
  revalidatePath("/pedidos");
  redirect(`${errorPath}?ok=` + encodeURIComponent(`Se importaron ${rows.length} productos en este centro.`));
}

// ---------- Operators ----------
export async function importOperatorsAction(formData: FormData) {
  const user = await requireUser();
  const errorPath = backPath(formData, "/importar");
  if (user.role === "user") fail(errorPath, "No tienes permiso para importar operarios.");

  const centerId = resolveImportCenter(user, formData, errorPath);
  const file = await readFile(formData, errorPath);
  const table = await readTableOrFail(file, errorPath);

  const errors: string[] = [];
  type Row = { name: string; document: string; email: string; phone: string; job: string; active: number };
  const rows: Row[] = [];

  table.rows.forEach((row, index) => {
    const line = index + 2;
    const name = pick(row, ["nombre", "nombre_y_apellidos", "name", "operario"]);
    if (!name) errors.push(`Fila ${line}: falta el nombre del operario.`);
    rows.push({
      name,
      document: pick(row, ["documento", "dni", "nie", "document"]),
      email: pick(row, ["correo", "email", "correo_electronico"]),
      phone: pick(row, ["telefono", "phone", "movil"]),
      job: pick(row, ["puesto", "job", "categoria"]),
      active: parseActive(pick(row, ["activo", "active", "estado"]))
    });
  });

  if (table.rows.length === 0) errors.push("El archivo no tiene filas de datos.");
  if (table.rows.length > MAX_ROWS) errors.push(`El archivo tiene más de ${MAX_ROWS} filas.`);
  if (errors.length > 0) fail(errorPath, errorMessage(errors));

  const insert = db.prepare(
    "INSERT INTO operators (center_id, name, document, email, phone, job, active) VALUES (?, ?, ?, ?, ?, ?, ?)"
  );
  const run = db.transaction(() => {
    for (const row of rows) insert.run(centerId, row.name, row.document, row.email, row.phone, row.job, row.active);
  });
  run();
  logActivity(user, "importar", "operario", null, `Importó ${rows.length} operarios desde Excel`);

  revalidatePath("/operarios");
  redirect(`${errorPath}?ok=` + encodeURIComponent(`Se importaron ${rows.length} operarios en este centro.`));
}

// ---------- Machines ----------
export async function importMachinesAction(formData: FormData) {
  const user = await requireUser();
  const errorPath = backPath(formData, "/importar");
  if (user.role === "user") fail(errorPath, "No tienes permiso para importar máquinas.");

  const centerId = resolveImportCenter(user, formData, errorPath);
  const file = await readFile(formData, errorPath);
  const table = await readTableOrFail(file, errorPath);

  const errors: string[] = [];
  const seenCodes = new Map<string, number>();
  type Row = {
    code: string; typeId: number; statusId: number; subzoneId: number | null; brand: string; model: string;
    serial: string; purchaseDate: string; nextDate: string; useNotes: string; notes: string; active: number;
  };
  const rows: Row[] = [];

  table.rows.forEach((row, index) => {
    const line = index + 2;
    const code = pick(row, ["codigo", "codigo_maquina", "code"]).toUpperCase();
    if (!code) errors.push(`Fila ${line}: falta el código de la máquina.`);
    if (code) {
      if (seenCodes.has(code)) errors.push(`Fila ${line}: el código ${code} se repite en el archivo.`);
      seenCodes.set(code, line);
      const dup = db.prepare("SELECT id FROM machines WHERE center_id = ? AND UPPER(code) = UPPER(?)").get(centerId, code);
      if (dup) errors.push(`Fila ${line}: ya existe una máquina con el código ${code} en este centro.`);
    }
    const typeRef = pick(row, ["tipo_maquina", "tipo_de_maquina", "tipo", "machine_type", "type"]);
    const type = findMachineType(typeRef);
    if (!typeRef) errors.push(`Fila ${line}: falta el tipo de máquina.`);
    else if (!type) errors.push(`Fila ${line}: no existe el tipo de máquina «${typeRef}».`);
    const stateRef = pick(row, ["situacion", "estado", "estado_maquina", "status"]);
    const state = stateRef ? findMachineState(stateRef) : db.prepare("SELECT id, code, name FROM machine_states WHERE UPPER(code) = 'ACTIVA'").get() as { id: number; code: string; name: string } | undefined;
    if (stateRef && !state) errors.push(`Fila ${line}: no existe la situación «${stateRef}».`);
    if (state?.code === "EN_USO") errors.push(`Fila ${line}: una máquina nueva no puede estar «En uso».`);
    const subzoneRef = pick(row, ["subzona", "subzone"]);
    const subzone = findSubzone(centerId, subzoneRef);
    if (subzoneRef && !subzone) errors.push(`Fila ${line}: no existe la subzona «${subzoneRef}» en este centro.`);
    const purchaseRaw = pick(row, ["fecha_compra", "fecha_de_compra", "purchase_date"]);
    const purchaseDate = purchaseRaw ? parseExcelDate(purchaseRaw) : "";
    if (purchaseRaw && !purchaseDate) errors.push(`Fila ${line}: la fecha de compra no es válida. Usa AAAA-MM-DD.`);
    const nextRaw = pick(row, ["proximo_mantenimiento", "proximo_mantenimiento_fecha", "next_maintenance_date"]);
    const nextDate = nextRaw ? parseExcelDate(nextRaw) : "";
    if (nextRaw && !nextDate) errors.push(`Fila ${line}: la fecha de próximo mantenimiento no es válida. Usa AAAA-MM-DD.`);
    rows.push({
      code,
      typeId: type?.id ?? 0,
      statusId: state?.id ?? 0,
      subzoneId: subzone?.id ?? null,
      brand: pick(row, ["marca", "brand"]),
      model: pick(row, ["modelo", "model"]),
      serial: pick(row, ["numero_de_serie", "numero_serie", "n_serie", "serial", "serial_number"]),
      purchaseDate,
      nextDate,
      useNotes: pick(row, ["uso", "use_notes"]),
      notes: pick(row, ["notas", "notes", "observaciones"]),
      active: parseActive(pick(row, ["activo", "active", "estado_activo"]))
    });
  });

  if (table.rows.length === 0) errors.push("El archivo no tiene filas de datos.");
  if (table.rows.length > MAX_ROWS) errors.push(`El archivo tiene más de ${MAX_ROWS} filas.`);
  if (errors.length > 0) fail(errorPath, errorMessage(errors));

  const insert = db.prepare(
    `INSERT INTO machines (center_id, machine_type_id, status_id, subzone_id, code, brand, model, serial_number, use_notes, photo_path, purchase_date, next_maintenance_date, notes, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?)`
  );
  const run = db.transaction(() => {
    for (const row of rows) {
      insert.run(centerId, row.typeId, row.statusId, row.subzoneId, row.code, row.brand, row.model, row.serial, row.useNotes, row.purchaseDate, row.nextDate, row.notes, row.active);
    }
  });
  run();
  logActivity(user, "importar", "maquina", null, `Importó ${rows.length} máquinas desde Excel`);

  revalidatePath("/control-maquinaria");
  revalidatePath("/maquinas");
  redirect(`${errorPath}?ok=` + encodeURIComponent(`Se importaron ${rows.length} máquinas en este centro.`));
}
