import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { assignedCenterIds, requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import { productOffers } from "@/lib/catalog";
import {
  updateProductAction,
  deleteProductAction,
  saveProductOfferAction,
  removeProductOfferAction,
  addProductToCenterAction
} from "@/app/actions/products";

export default async function ProductDetailPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/?error=" + encodeURIComponent("No tienes permiso para ver el catálogo de productos."));

  const product = db.prepare("SELECT * FROM products WHERE id = ?").get(Number(id)) as
    | { id: number; code: string; name: string; unit: string; category: string; kind: string; active: number; created_at: string }
    | undefined;
  if (!product) redirect("/productos?error=" + encodeURIComponent("Producto no encontrado."));

  const offers = productOffers(product.id);
  const providers = db.prepare("SELECT id, code, name FROM providers WHERE active = 1 ORDER BY name").all() as { id: number; code: string; name: string }[];
  const offerProviderIds = new Set(offers.map((offer) => offer.provider_id));
  const availableProviders = providers.filter((provider) => !offerProviderIds.has(provider.id));

  const centers = db.prepare("SELECT id, code, name FROM centers ORDER BY code").all() as { id: number; code: string; name: string }[];
  const visibleCenters = centers.filter((center) => user.role === "admin" || assignedCenterIds(user).includes(center.id));
  const centerRows = db
    .prepare(
      `SELECT m.id, m.center_id, m.provider_id, m.min_stock, m.stock_fabrica, m.stock_empresa, m.active, m.price,
              c.code AS center_code, c.name AS center_name, p.name AS provider_name
         FROM materials m JOIN centers c ON c.id = m.center_id LEFT JOIN providers p ON p.id = m.provider_id
        WHERE m.product_id = ? ORDER BY c.code`
    )
    .all(product.id) as {
    id: number; center_id: number; provider_id: number | null; min_stock: number; stock_fabrica: number; stock_empresa: number;
    active: number; price: number | null; center_code: string; center_name: string; provider_name: string | null;
  }[];
  const usedCenterIds = new Set(centerRows.map((row) => row.center_id));
  const freeCenters = visibleCenters.filter((center) => !usedCenterIds.has(center.id));

  const history = db
    .prepare(
      `SELECT h.price, h.recorded_at, h.order_id, p.name AS provider_name, po.code AS order_code
         FROM product_price_history h
         JOIN providers p ON p.id = h.provider_id
         LEFT JOIN purchase_orders po ON po.id = h.order_id
        WHERE h.product_id = ? ORDER BY h.recorded_at DESC, h.id DESC LIMIT 15`
    )
    .all(product.id) as { price: number; recorded_at: string; order_id: number | null; provider_name: string; order_code: string | null }[];

  const back = `/productos/${product.id}`;
  const money = (value: number) => `${value.toFixed(2).replace(".", ",")} €`;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{product.name}</h1>
          <p>
            {product.code} · {product.unit} · Catálogo global de todos los centros
          </p>
        </div>
        <Link className="btn btn-secondary" href="/productos">
          Volver al catálogo
        </Link>
      </div>

      <Flash ok={query.ok} error={query.error} />

      <div className="card" style={{ marginBottom: 18 }}>
        <h2>Datos del producto</h2>
        <p className="muted" style={{ marginTop: 4 }}>Estos datos son para todos los centros. Cambiarlos afecta a cada centro que usa el producto.</p>
        <form action={updateProductAction} style={{ marginTop: 14 }}>
          <input type="hidden" name="id" value={product.id} />
          <div className="form-grid">
            <div className="field">
              <label htmlFor="code">Código *</label>
              <input id="code" name="code" type="text" defaultValue={product.code} required />
            </div>
            <div className="field">
              <label htmlFor="name">Nombre *</label>
              <input id="name" name="name" type="text" defaultValue={product.name} required />
            </div>
            <div className="field">
              <label htmlFor="unit">Unidad</label>
              <input id="unit" name="unit" type="text" defaultValue={product.unit} />
            </div>
            <div className="field">
              <label htmlFor="category">Categoría</label>
              <input id="category" name="category" type="text" defaultValue={product.category} />
            </div>
            <div className="field">
              <label htmlFor="kind">Tipo</label>
              <select id="kind" name="kind" defaultValue={product.kind || "material"}>
                <option value="material">Material normal</option>
                <option value="epi">EPI</option>
                <option value="ropa">Ropa de trabajo</option>
              </select>
            </div>
            <label className="check">
              <input type="checkbox" name="active" defaultChecked={product.active === 1} /> Producto activo
            </label>
          </div>
          <div className="form-actions">
            <button className="btn" type="submit">Guardar cambios</button>
          </div>
        </form>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <h2>Proveedores del producto</h2>
        <p className="muted" style={{ marginTop: 4 }}>Un producto puede tener varios proveedores con precios distintos. Cada centro elige su proveedor habitual abajo.</p>
        {offers.length === 0 ? (
          <p className="muted" style={{ marginTop: 10 }}>Este producto aún no tiene proveedores.</p>
        ) : (
          <div className="table-wrap" style={{ border: 0, marginTop: 12 }}>
            <table>
              <thead>
                <tr>
                  <th>Proveedor</th>
                  <th>Precio</th>
                  <th>Días de entrega</th>
                  <th>Referencia</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {offers.map((offer) => (
                  <tr key={offer.provider_id}>
                    <td>
                      <strong>{offer.provider_name}</strong>
                      <div className="muted">{offer.provider_code}{offer.provider_active ? "" : " · inactivo"}</div>
                    </td>
                    <td>{offer.price !== null && offer.price !== undefined ? `${money(offer.price)}/${product.unit}` : <span className="muted">—</span>}</td>
                    <td>{offer.lead_days > 0 ? `${offer.lead_days} días` : <span className="muted">—</span>}</td>
                    <td>{offer.supplier_ref || <span className="muted">—</span>}</td>
                    <td className="actions">
                      {user.role === "admin" ? (
                        <form action={removeProductOfferAction}>
                          <input type="hidden" name="product_id" value={product.id} />
                          <input type="hidden" name="provider_id" value={offer.provider_id} />
                          <ConfirmButton message={`¿Quitar ${offer.provider_name} de este producto?`} label="Quitar" />
                        </form>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {availableProviders.length > 0 ? (
          <form action={saveProductOfferAction} style={{ marginTop: 16 }}>
            <input type="hidden" name="product_id" value={product.id} />
            <h3 style={{ marginBottom: 10 }}>Añadir o actualizar un proveedor</h3>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="offer_provider_id">Proveedor *</label>
                <select id="offer_provider_id" name="provider_id" required defaultValue="">
                  <option value="">Elige un proveedor</option>
                  {providers.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {[provider.code, provider.name].filter(Boolean).join(" · ")}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="offer_price">Precio (€)</label>
                <input id="offer_price" name="price" type="number" min="0" step="0.01" placeholder="Opcional" />
              </div>
              <div className="field">
                <label htmlFor="offer_lead_days">Días de entrega</label>
                <input id="offer_lead_days" name="lead_days" type="number" min="0" step="1" defaultValue="0" />
              </div>
              <div className="field">
                <label htmlFor="offer_supplier_ref">Referencia</label>
                <input id="offer_supplier_ref" name="supplier_ref" type="text" placeholder="Opcional" />
              </div>
            </div>
            <div className="form-actions">
              <button className="btn btn-secondary" type="submit">Guardar proveedor</button>
            </div>
          </form>
        ) : null}
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <h2>Centros que usan este producto</h2>
        {centerRows.length === 0 ? (
          <p className="muted" style={{ marginTop: 10 }}>Ningún centro usa este producto todavía.</p>
        ) : (
          <div className="table-wrap" style={{ border: 0, marginTop: 12 }}>
            <table>
              <thead>
                <tr>
                  <th>Centro</th>
                  <th>Proveedor habitual</th>
                  <th>Stock fábrica</th>
                  <th>Stock empresa</th>
                  <th>Mínimo</th>
                  <th>Estado</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {centerRows.map((row) => (
                  <tr key={row.id}>
                    <td><strong>{row.center_code}</strong> · {row.center_name}</td>
                    <td>{row.provider_name || <span className="muted">Sin proveedor</span>}</td>
                    <td>{row.stock_fabrica} {product.unit}</td>
                    <td>{row.stock_empresa} {product.unit}</td>
                    <td>{row.min_stock}</td>
                    <td><span className={row.active ? "badge on" : "badge off"}>{row.active ? "Activo" : "Inactivo"}</span></td>
                    <td className="actions">
                      <Link href={`/materiales/${row.id}/editar`}>Editar</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {freeCenters.length > 0 && offers.length > 0 ? (
          <form action={addProductToCenterAction} style={{ marginTop: 16 }}>
            <input type="hidden" name="product_id" value={product.id} />
            <input type="hidden" name="back" value={back} />
            <h3 style={{ marginBottom: 10 }}>Añadir a otro centro</h3>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="add_center_id">Centro *</label>
                <select id="add_center_id" name="center_id" required defaultValue="">
                  <option value="">Elige un centro</option>
                  {freeCenters.map((center) => (
                    <option key={center.id} value={center.id}>{center.code} · {center.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="add_provider_id">Proveedor habitual *</label>
                <select id="add_provider_id" name="provider_id" required defaultValue="">
                  <option value="">Elige un proveedor</option>
                  {offers.map((offer) => (
                    <option key={offer.provider_id} value={offer.provider_id}>{offer.provider_name}</option>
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
        ) : centerRows.length === 0 && offers.length === 0 ? (
          <p className="hint" style={{ marginTop: 10 }}>Añade primero un proveedor para poder dar el producto a un centro.</p>
        ) : null}
      </div>

      {history.length > 0 ? (
        <div className="card" style={{ marginBottom: 18 }}>
          <h2>Historial de precios</h2>
          <p className="muted" style={{ marginTop: 4 }}>Precios guardados al recibir pedidos.</p>
          <div className="table-wrap" style={{ border: 0, marginTop: 12 }}>
            <table>
              <thead>
                <tr><th>Fecha</th><th>Proveedor</th><th>Precio</th><th>Pedido</th></tr>
              </thead>
              <tbody>
                {history.map((row, index) => (
                  <tr key={index}>
                    <td>{row.recorded_at.slice(0, 16)}</td>
                    <td>{row.provider_name}</td>
                    <td><strong>{money(row.price)}</strong></td>
                    <td>{row.order_id ? <Link href={`/pedidos/${row.order_id}`}>{row.order_code ?? row.order_id}</Link> : <span className="muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {user.role === "admin" && centerRows.length === 0 && offers.length === 0 ? (
        <div className="card">
          <form action={deleteProductAction}>
            <input type="hidden" name="id" value={product.id} />
            <ConfirmButton message={`¿Borrar el producto ${product.name} del catálogo?`} label="Borrar producto" className="btn btn-danger" />
          </form>
        </div>
      ) : null}
    </>
  );
}
