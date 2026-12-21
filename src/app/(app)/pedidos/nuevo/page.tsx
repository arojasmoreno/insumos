import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { assignedCenterIds, requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import OrderLinesEditor, { type OrderMaterialOption } from "@/components/OrderLinesEditor";
import AutoSubmitSelect from "@/components/AutoSubmitSelect";
import { createOrderAction } from "@/app/actions/orders";

export default async function NewOrderPage({
  searchParams
}: {
  searchParams: Promise<{ error?: string; centro?: string; proveedor?: string; material?: string; cantidad?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/pedidos?error=" + encodeURIComponent("No tienes permiso para crear pedidos."));

  const centers = db.prepare("SELECT id, code, name FROM centers ORDER BY code").all() as {
    id: number; code: string; name: string;
  }[];

  const assigned = assignedCenterIds(user);
  const requestedCenter = params.centro ? Number(params.centro) : null;
  const chosenCenter = user.role === "admin" ? (requestedCenter ?? centers[0]?.id ?? null) : (requestedCenter && assigned.includes(requestedCenter) ? requestedCenter : assigned[0] ?? null);

  const materialCount = chosenCenter
    ? (db.prepare("SELECT COUNT(*) AS total FROM materials WHERE center_id = ? AND active = 1").get(chosenCenter) as { total: number }).total
    : 0;

  // Active providers that can supply at least one product of the center.
  // Two grouped queries avoid one COUNT per provider on big centers.
  const providers = chosenCenter
    ? (db
        .prepare(
          `SELECT p.id, p.name,
                  COALESCE(a.cnt, 0) + COALESCE(b.cnt, 0) AS product_count
             FROM providers p
             LEFT JOIN (
               SELECT provider_id, COUNT(*) AS cnt
                 FROM materials
                WHERE center_id = ? AND active = 1 AND provider_id IS NOT NULL
                GROUP BY provider_id
             ) a ON a.provider_id = p.id
             LEFT JOIN (
               SELECT pp.provider_id, COUNT(DISTINCT m.id) AS cnt
                 FROM materials m
                 JOIN product_providers pp ON pp.product_id = m.product_id
                WHERE m.center_id = ? AND m.active = 1
                  AND (m.provider_id IS NULL OR m.provider_id <> pp.provider_id)
                GROUP BY pp.provider_id
             ) b ON b.provider_id = p.id
            WHERE p.active = 1
            ORDER BY p.name`
        )
        .all(chosenCenter, chosenCenter) as { id: number; name: string; product_count: number }[]).filter((p) => p.product_count > 0)
    : [];

  // The prefilled product (from an alert or low-stock link).
  const requestedMaterial = params.material ? Number(params.material) : null;
  const prefillRow =
    chosenCenter && requestedMaterial
      ? (db
          .prepare(
            `SELECT m.id, m.code, m.name, m.unit, m.provider_id, m.product_id, m.stock_fabrica, m.stock_empresa, m.min_stock, p.name AS provider_name
               FROM materials m LEFT JOIN providers p ON p.id = m.provider_id
              WHERE m.id = ? AND m.center_id = ? AND m.active = 1`
          )
          .get(requestedMaterial, chosenCenter) as (OrderMaterialOption & { product_id: number | null }) | undefined)
      : undefined;

  // Provider: first from the URL, then from the prefilled product.
  const requestedProvider = params.proveedor ? Number(params.proveedor) : null;
  let chosenProviderId: number | null = null;
  if (requestedProvider && providers.some((p) => p.id === requestedProvider)) {
    chosenProviderId = requestedProvider;
  } else if (prefillRow) {
    if (prefillRow.provider_id && providers.some((p) => p.id === prefillRow.provider_id)) {
      chosenProviderId = prefillRow.provider_id;
    } else if (prefillRow.product_id) {
      const offer = db
        .prepare(
          `SELECT pp.provider_id FROM product_providers pp JOIN providers pr ON pr.id = pp.provider_id AND pr.active = 1
            WHERE pp.product_id = ? ORDER BY pp.price IS NULL, pp.price, pr.name LIMIT 1`
        )
        .get(prefillRow.product_id) as { provider_id: number } | undefined;
      if (offer && providers.some((p) => p.id === offer.provider_id)) chosenProviderId = offer.provider_id;
    }
  }
  const chosenProvider = chosenProviderId ? providers.find((p) => p.id === chosenProviderId) ?? null : null;

  // Only the prefilled product is sent to the page. The rest are searched on the server.
  const materials: OrderMaterialOption[] = [];
  if (chosenProvider && prefillRow) {
    const supplies =
      prefillRow.provider_id === chosenProvider.id ||
      (prefillRow.product_id
        ? Boolean(db.prepare("SELECT 1 FROM product_providers WHERE product_id = ? AND provider_id = ?").get(prefillRow.product_id, chosenProvider.id))
        : false);
    if (supplies) materials.push(prefillRow);
  }

  // Lines already pending: same center, provider and material.
  const pendingRows = chosenCenter
    ? (db
        .prepare(
          `SELECT ol.material_id, po.provider_id, po.code
             FROM order_lines ol JOIN purchase_orders po ON po.id = ol.order_id
            WHERE po.center_id = ? AND po.status = 'pendiente'
            ORDER BY po.id DESC`
        )
        .all(chosenCenter) as { material_id: number; provider_id: number; code: string }[])
    : [];
  const pending: Record<string, string> = {};
  for (const row of pendingRows) {
    const key = `${row.material_id}:${row.provider_id}`;
    if (!pending[key]) pending[key] = row.code;
  }

  const prefillMaterial = chosenProvider ? materials.find((material) => material.id === requestedMaterial) ?? null : null;
  const prefillQuantity = Math.max(1, Math.trunc(Number(params.cantidad) || 1));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Nuevo pedido</h1>
          <p>Elige el centro y el proveedor. Después añade los productos que pides a ese proveedor. Cada pedido es de un solo proveedor.</p>
        </div>
      </div>

      <Flash error={params.error} />

      {user.role === "admin" || assigned.length > 1 ? (
        <div className="card" style={{ marginBottom: 16 }}>
          <form method="get" className="inline">
            <label htmlFor="centro">Centro del pedido</label>
            <AutoSubmitSelect id="centro" name="centro" defaultValue={chosenCenter ? String(chosenCenter) : ""} style={{ maxWidth: 280 }}>
              {centers.filter((center) => user.role === "admin" || assigned.includes(center.id)).map((center) => (
                <option key={center.id} value={center.id}>
                  {center.code} · {center.name}
                </option>
              ))}
            </AutoSubmitSelect>
          </form>
          <p className="hint" style={{ marginTop: 8 }}>
Al elegir otro centro se cargan sus proveedores y productos. Los proveedores y el catálogo son los mismos para todos los centros.
          </p>
        </div>
      ) : null}

      {materialCount === 0 ? (
        <div className="card">
          <p className="empty">
            Este centro aún no tiene materiales activos. Añade productos del catálogo en <Link href="/materiales">Materiales por centro</Link>.
          </p>
        </div>
      ) : providers.length === 0 ? (
        <div className="card">
          <p className="empty">
            Los productos de este centro no tienen proveedor. Ponle un proveedor en <Link href="/materiales">Materiales por centro</Link> o en su ficha del <Link href="/productos">catálogo</Link>.
          </p>
        </div>
      ) : (
        <>
          <div className="card" style={{ marginBottom: 16 }}>
            <form method="get" className="inline">
              {chosenCenter ? <input type="hidden" name="centro" value={chosenCenter} /> : null}
              <label htmlFor="proveedor">Proveedor del pedido</label>
              <AutoSubmitSelect id="proveedor" name="proveedor" defaultValue={chosenProvider ? String(chosenProvider.id) : ""} style={{ maxWidth: 360 }}>
                <option value="">Elige un proveedor…</option>
                {providers.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.name} · {provider.product_count} {provider.product_count === 1 ? "producto" : "productos"}
                  </option>
                ))}
              </AutoSubmitSelect>
            </form>
            <p className="hint" style={{ marginTop: 8 }}>
Elige un proveedor. La página cambia sola y muestra solo los productos que ese proveedor puede vender en este centro.
            </p>
          </div>

          {chosenProvider ? (
            <div className="card">
              <form action={createOrderAction}>
                {chosenCenter ? <input type="hidden" name="center_id" value={chosenCenter} /> : null}
                <input type="hidden" name="provider_id" value={chosenProvider.id} />

                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="code">Código del pedido</label>
                    <input id="code" name="code" type="text" placeholder="Se genera solo si lo dejas vacío" />
                    <span className="hint">Si lo dejas vacío, se genera solo.</span>
                  </div>
                  <div className="field">
                    <label htmlFor="expected_date">Fecha de entrega prevista</label>
                    <input id="expected_date" name="expected_date" type="date" />
                    <span className="hint">Opcional. Si llega más tarde, el pedido se marca en rojo.</span>
                  </div>
                  <div className="field full">
                    <label htmlFor="notes">Notas del pedido</label>
                    <textarea id="notes" name="notes" placeholder="Plazo, referencia del proveedor…" />
                  </div>
                </div>

                <h2 style={{ margin: "22px 0 12px" }}>Productos del pedido · {chosenProvider.name}</h2>
                <OrderLinesEditor
                  materials={materials}
                  remoteUrl={`/api/catalogo/opciones?tipo=pedido&centro=${chosenCenter}&proveedor=${chosenProvider.id}`}
                  pending={pending}
                  fixedProviderId={chosenProvider.id}
                  fixedProviderName={chosenProvider.name}
                  initialLines={
                    prefillMaterial
                      ? [{ material_id: String(prefillMaterial.id), quantity: String(prefillQuantity), destination: "fabrica" }]
                      : undefined
                  }
                />

                <div className="form-actions">
                  <button className="btn" type="submit">
                    Crear pedido pendiente
                  </button>
                  <Link className="btn btn-secondary" href="/pedidos">
                    Cancelar
                  </Link>
                </div>
              </form>
            </div>
          ) : (
            <div className="card">
              <p className="empty">Elige primero un proveedor para ver sus productos.</p>
            </div>
          )}
        </>
      )}
    </>
  );
}
