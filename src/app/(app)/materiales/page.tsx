import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { assignedCenterIds, centerScope, centerPlaceholders, requireUser } from "@/lib/auth";
import type { Material } from "@/lib/types";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import SearchSelect from "@/components/SearchSelect";
import { deleteMaterialAction } from "@/app/actions/materials";
import { addProductToCenterAction } from "@/app/actions/products";
import { importMaterialsAction } from "@/app/actions/imports";
import { importCenterOptions } from "@/lib/importCenters";
import ImportExcel from "@/components/ImportExcel";
import { normalizeSearch } from "@/lib/catalog";

export default async function MaterialsPage({
  searchParams
}: {
  searchParams: Promise<{ ok?: string; error?: string; centro?: string; destino?: string; q?: string; pagina?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") {
    redirect("/?error=" + encodeURIComponent("No tienes permiso para ver los materiales."));
  }

  const scope = centerScope(user);
  const filter = params.centro ? Number(params.centro) : null;
  const destino = params.destino === "empresa" ? "empresa" : params.destino === "fabrica" ? "fabrica" : null;
  const q = (params.q ?? "").trim();

  const query = `
    SELECT m.*, c.name AS center_name, c.code AS center_code,
           p.name AS provider_name, p.code AS provider_code
      FROM materials m JOIN centers c ON c.id = m.center_id
      LEFT JOIN providers p ON p.id = m.provider_id`;

  let materials: Material[];
  if (scope !== null) {
    materials = scope.length
      ? (db.prepare(query + ` WHERE m.center_id IN (${centerPlaceholders(scope)})${filter && scope.includes(filter) ? " AND m.center_id = ?" : ""} ORDER BY c.code, m.name`).all(...(filter && scope.includes(filter) ? [...scope, filter] : scope)) as Material[])
      : [];
  } else if (filter) {
    materials = db.prepare(query + " WHERE m.center_id = ? ORDER BY m.name").all(filter) as Material[];
  } else {
    materials = db.prepare(query + " ORDER BY c.code, m.name").all() as Material[];
  }

  const needle = normalizeSearch(q);
  if (needle) {
    materials = materials.filter((m) =>
      normalizeSearch(`${m.code} ${m.name} ${m.category} ${m.provider_name ?? ""} ${m.center_code ?? ""} ${m.center_name ?? ""}`).includes(needle)
    );
  }

  const centers = db.prepare("SELECT id, code, name FROM centers ORDER BY code").all() as { id: number; code: string; name: string }[];
  const visibleCenters = centers.filter((center) => user.role === "admin" || assignedCenterIds(user).includes(center.id));
  const importCenters = importCenterOptions(user);

  const chosenCenter = filter && visibleCenters.some((center) => center.id === filter) ? filter : visibleCenters[0]?.id ?? null;
  const activeProviders = db.prepare("SELECT id, code, name FROM providers WHERE active = 1 ORDER BY name").all() as { id: number; code: string; name: string }[];
  const visibleMaterials = materials.filter((m) => destino === null || (destino === "fabrica" ? m.stock_fabrica > 0 : m.stock_empresa > 0));
  const PAGE_SIZE = 100;
  const totalPages = Math.max(1, Math.ceil(visibleMaterials.length / PAGE_SIZE));
  const page = Math.min(totalPages, Math.max(1, Math.trunc(Number(params.pagina) || 1)));
  const pageMaterials = visibleMaterials.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const pageHref = (n: number) => {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (destino) sp.set("destino", destino);
    if (filter) sp.set("centro", String(filter));
    if (n > 1) sp.set("pagina", String(n));
    const s = sp.toString();
    return "/materiales" + (s ? `?${s}` : "");
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Materiales por centro</h1>
          <p>
            {scope === null
              ? "Cada centro elige qué productos del catálogo usa y su proveedor habitual. El stock se reparte entre fábrica y empresa."
              : user.center_names.length
                ? `Materiales de ${user.center_names.join(", ")}.`
                : "Materiales de tus centros asignados."}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link className="btn btn-secondary" href="/productos">
            📚 Catálogo de productos
          </Link>
          <ImportExcel
            action={importMaterialsAction}
            title="Subir Excel de productos"
            description="Excel .xlsx con cabeceras en la primera fila: codigo_proveedor (obligatorio), codigo_producto (obligatorio), nombre_producto (obligatorio), unidad, categoria, stock_minimo (opcionales). El codigo_proveedor debe ser el código de un proveedor ya creado. Si hay errores, no se importa nada."
            submitLabel="Importar productos"
            showCenter
            centers={importCenters}
            centerValue={importCenters[0]?.id}
          />
          <Link className="btn btn-secondary" href="/importar">
            📥 Plantillas e importar
          </Link>
          <Link className="btn" href="/materiales/nuevo">
            + Nuevo material
          </Link>
        </div>
      </div>

      <Flash ok={params.ok} error={params.error} />

      <div className="dest-tabs">
        <Link href="/materiales" className={destino === null ? "active" : undefined}>
          Todo el material
        </Link>
        <Link href="/materiales?destino=fabrica" className={destino === "fabrica" ? "active" : undefined}>
          Fábrica
        </Link>
        <Link href="/materiales?destino=empresa" className={destino === "empresa" ? "active" : undefined}>
          Empresa
        </Link>
      </div>

      <form method="get" className="inline" style={{ marginBottom: 16 }}>
        {destino ? <input type="hidden" name="destino" value={destino} /> : null}
        <label htmlFor="q">Buscar</label>
        <input id="q" name="q" type="search" defaultValue={q} placeholder="Código, nombre, proveedor…" style={{ maxWidth: 240 }} />
        {scope === null || (scope !== null && scope.length > 1) ? (
          <>
            <label htmlFor="centro">Centro</label>
            <select id="centro" name="centro" defaultValue={filter ? String(filter) : ""} style={{ maxWidth: 240 }}>
              <option value="">Todos los centros</option>
              {centers.filter((center) => scope === null || scope.includes(center.id)).map((center) => (
                <option key={center.id} value={center.id}>
                  {center.code} · {center.name}
                </option>
              ))}
            </select>
          </>
        ) : null}
        <button className="btn btn-secondary btn-sm" type="submit">
          Filtrar
        </button>
        {q ? (
          <Link className="btn btn-ghost btn-sm" href="/materiales">
            Limpiar
          </Link>
        ) : null}
      </form>

      {chosenCenter && activeProviders.length > 0 && !q ? (
        <div className="card" style={{ marginBottom: 18 }}>
          <h2>Añadir un producto del catálogo a un centro</h2>
          <p className="muted" style={{ marginTop: 4 }}>El catálogo es el mismo para todos los centros. Aquí eliges el producto, el centro y su proveedor habitual.</p>
          <form action={addProductToCenterAction} style={{ marginTop: 12 }}>
            <input type="hidden" name="back" value="/materiales" />
            <div className="form-grid">
              <div className="field full">
                <label htmlFor="add_product_id">Producto del catálogo *</label>
                <SearchSelect
                  id="add_product_id"
                  name="product_id"
                  required
                  placeholder="Escribe para buscar un producto…"
                  options={[]}
                  remoteUrl={`/api/catalogo/opciones?tipo=productos_centro&centro=${chosenCenter}`}
                  emptyText="Ningún producto del catálogo coincide. Crea uno nuevo con «+ Nuevo material»."
                />
              </div>
              <div className="field">
                <label htmlFor="add_center_id">Centro *</label>
                <select id="add_center_id" name="center_id" defaultValue={String(chosenCenter)} required>
                  {visibleCenters.map((center) => (
                    <option key={center.id} value={center.id}>{center.code} · {center.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="add_provider_id">Proveedor habitual *</label>
                <select id="add_provider_id" name="provider_id" defaultValue="" required>
                  <option value="">Elige un proveedor</option>
                  {activeProviders.map((provider) => (
                    <option key={provider.id} value={provider.id}>{[provider.code, provider.name].filter(Boolean).join(" · ")}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="add_min_stock">Stock mínimo</label>
                <input id="add_min_stock" name="min_stock" type="number" min="0" step="1" defaultValue="0" />
              </div>
            </div>
            <div className="form-actions">
              <button className="btn btn-secondary" type="submit">Añadir al centro</button>
            </div>
          </form>
        </div>
      ) : null}

      <div className="table-wrap">
        {materials.length === 0 ? (
          <p className="empty">{q ? `Ningún material coincide con «${q}».` : "No hay materiales. Crea el primero con «+ Nuevo material» o añade uno del catálogo."}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th>Proveedor habitual</th>
                <th>Centro</th>
                <th>Stock fábrica</th>
                <th>Stock empresa</th>
                <th>Total</th>
                <th>Stock mínimo</th>
                <th>Estado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {pageMaterials
                .map((material) => {
                  const total = material.stock_fabrica + material.stock_empresa;
                  const low = material.min_stock > 0 && total <= material.min_stock;
                  return (
                    <tr key={material.id}>
                      <td>
                        {material.product_id ? (
                          <Link href={`/productos/${material.product_id}`}><strong>{material.name}</strong></Link>
                        ) : (
                          <strong>{material.name}</strong>
                        )}{" "}
                        {material.kind === "epi" ? <span className="badge epi">EPI</span> : material.kind === "ropa" ? <span className="badge ropa">Ropa</span> : null}
                        <div className="muted">
                          {[material.code, material.unit, material.category, material.price !== null && material.price !== undefined ? `${material.price.toFixed(2).replace(".", ",")} €/${material.unit}` : ""].filter(Boolean).join(" · ")}
                        </div>
                      </td>
                      <td>
                        {material.provider_code || material.provider_name ? (
                          <>
                            <strong>{material.provider_name ?? ""}</strong>
                            <div className="muted">{material.provider_code}</div>
                          </>
                        ) : (
                          <span className="muted">Sin proveedor</span>
                        )}
                      </td>
                      <td>
                        {material.center_code} · {material.center_name}
                      </td>
                      <td>{material.stock_fabrica} {material.unit}</td>
                      <td>{material.stock_empresa} {material.unit}</td>
                      <td>
                        <strong>{total}</strong>{" "}
                        {low ? <span className="badge warn">Bajo mínimo</span> : null}
                      </td>
                      <td>{material.min_stock} {material.unit}</td>
                      <td>
                        <span className={material.active ? "badge on" : "badge off"}>
                          {material.active ? "Activo" : "Inactivo"}
                        </span>
                      </td>
                      <td className="actions">
                        <Link href={`/materiales/${material.id}/editar`}>Editar</Link>
                        {user.role === "admin" ? (
                          <form action={deleteMaterialAction}>
                            <input type="hidden" name="id" value={material.id} />
                            <ConfirmButton message={`¿Quitar el material ${material.name} de este centro? El producto sigue en el catálogo.`} />
                          </form>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        )}
      </div>
      {totalPages > 1 ? (
        <div className="pager" style={{ marginTop: 12 }}>
          {page > 1 ? <Link className="btn btn-secondary btn-sm" href={pageHref(page - 1)}>← Anterior</Link> : null}
          <span className="muted">Página {page} de {totalPages} · {visibleMaterials.length} materiales</span>
          {page < totalPages ? <Link className="btn btn-secondary btn-sm" href={pageHref(page + 1)}>Siguiente →</Link> : null}
        </div>
      ) : null}
    </>
  );
}
