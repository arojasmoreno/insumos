import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import type { Product } from "@/lib/types";
import Flash from "@/components/Flash";
import { normalizeSearch } from "@/lib/catalog";

export default async function ProductsPage({
  searchParams
}: {
  searchParams: Promise<{ ok?: string; error?: string; q?: string; pagina?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/?error=" + encodeURIComponent("No tienes permiso para ver el catálogo de productos."));

  const q = (params.q ?? "").trim();
  const needle = normalizeSearch(q);
  const products = db
    .prepare(
      `SELECT p.*,
              (SELECT COUNT(*) FROM product_providers pp JOIN providers pr ON pr.id = pp.provider_id WHERE pp.product_id = p.id AND pr.active = 1) AS offers_count,
              (SELECT COUNT(*) FROM materials m WHERE m.product_id = p.id) AS centers_count,
              (SELECT MIN(pp.price) FROM product_providers pp JOIN providers pr ON pr.id = pp.provider_id WHERE pp.product_id = p.id AND pr.active = 1) AS min_offer_price,
              (SELECT GROUP_CONCAT(pr.name, ', ') FROM product_providers pp JOIN providers pr ON pr.id = pp.provider_id WHERE pp.product_id = p.id AND pr.active = 1) AS provider_ids
         FROM products p
        ORDER BY p.active DESC, p.name`
    )
    .all() as Product[];
  const visible = needle
    ? products.filter((p) => normalizeSearch(`${p.code} ${p.name} ${p.category} ${p.provider_ids ?? ""}`).includes(needle))
    : products;
  const PAGE_SIZE = 100;
  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const page = Math.min(totalPages, Math.max(1, Math.trunc(Number(params.pagina) || 1)));
  const pageProducts = visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const pageHref = (n: number) => {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (n > 1) sp.set("pagina", String(n));
    const s = sp.toString();
    return "/productos" + (s ? `?${s}` : "");
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Catálogo de productos</h1>
          <p>Productos y proveedores son para todos los centros. Cada centro elige qué productos usa y su proveedor habitual.</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link className="btn btn-secondary" href="/materiales">
            Materiales por centro
          </Link>
          <Link className="btn" href="/productos/nuevo">
            + Nuevo producto
          </Link>
        </div>
      </div>

      <Flash ok={params.ok} error={params.error} />

      <form method="get" className="inline" style={{ marginBottom: 16 }}>
        <label htmlFor="q">Buscar producto</label>
        <input id="q" name="q" type="search" defaultValue={q} placeholder="Código, nombre, categoría o proveedor…" style={{ maxWidth: 320 }} />
        <button className="btn btn-secondary btn-sm" type="submit">
          Buscar
        </button>
        {q ? (
          <Link className="btn btn-ghost btn-sm" href="/productos">
            Limpiar
          </Link>
        ) : null}
      </form>

      <div className="table-wrap">
        {visible.length === 0 ? (
          <p className="empty">{q ? `Ningún producto coincide con «${q}».` : "Aún no hay productos en el catálogo. Crea el primero con «+ Nuevo producto»."}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th>Categoría</th>
                <th>Proveedores</th>
                <th>Mejor precio</th>
                <th>Centros</th>
                <th>Estado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {pageProducts.map((product) => (
                <tr key={product.id}>
                  <td>
                    <Link href={`/productos/${product.id}`}>
                      <strong>{product.name}</strong>
                    </Link>
                    <div className="muted">{[product.code, product.unit].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td>{product.category || <span className="muted">—</span>}</td>
                  <td>
                    {product.provider_ids ? (
                      <>
                        <strong>{product.offers_count}</strong>
                        <div className="muted">{product.provider_ids}</div>
                      </>
                    ) : (
                      <span className="muted">Sin proveedor</span>
                    )}
                  </td>
                  <td>
                    {product.min_offer_price !== null && product.min_offer_price !== undefined ? (
                      `${Number(product.min_offer_price).toFixed(2).replace(".", ",")} €/${product.unit}`
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td>{product.centers_count ?? 0}</td>
                  <td>
                    <span className={product.active ? "badge on" : "badge off"}>{product.active ? "Activo" : "Inactivo"}</span>
                  </td>
                  <td className="actions">
                    <Link href={`/productos/${product.id}`}>Ver / editar</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {totalPages > 1 ? (
        <div className="pager" style={{ marginTop: 12 }}>
          {page > 1 ? <Link className="btn btn-secondary btn-sm" href={pageHref(page - 1)}>← Anterior</Link> : null}
          <span className="muted">Página {page} de {totalPages}</span>
          {page < totalPages ? <Link className="btn btn-secondary btn-sm" href={pageHref(page + 1)}>Siguiente →</Link> : null}
        </div>
      ) : null}
      <p className="hint" style={{ marginTop: 12 }}>
        Se muestran {pageProducts.length} de {visible.length} productos visibles ({products.length} en el catálogo).
      </p>
    </>
  );
}
