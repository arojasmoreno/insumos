import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { assignedCenterIds, requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import { createProductAction } from "@/app/actions/products";

export default async function NewProductPage({
  searchParams
}: {
  searchParams: Promise<{ error?: string; centro?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/productos?error=" + encodeURIComponent("No tienes permiso para crear productos."));

  const centers = db.prepare("SELECT id, code, name FROM centers ORDER BY code").all() as { id: number; code: string; name: string }[];
  const visibleCenters = centers.filter((center) => user.role === "admin" || assignedCenterIds(user).includes(center.id));
  const providers = db.prepare("SELECT id, code, name FROM providers WHERE active = 1 ORDER BY name").all() as { id: number; code: string; name: string }[];
  const requestedCenter = params.centro ? Number(params.centro) : null;
  const defaultCenter = requestedCenter && visibleCenters.some((c) => c.id === requestedCenter) ? requestedCenter : visibleCenters[0]?.id;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Nuevo producto</h1>
          <p>El producto se guarda en el catálogo de todos los centros. Puedes añadir un proveedor con su precio y añadirlo a un centro ahora o después.</p>
        </div>
      </div>

      <Flash error={params.error} />

      <div className="card">
        <form action={createProductAction}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="code">Código del producto *</label>
              <input id="code" name="code" type="text" placeholder="MAT-010" required />
            </div>
            <div className="field">
              <label htmlFor="name">Nombre *</label>
              <input id="name" name="name" type="text" placeholder="Bolsas grandes" required />
            </div>
            <div className="field">
              <label htmlFor="unit">Unidad</label>
              <input id="unit" name="unit" type="text" placeholder="uds, pares, litros…" />
              <span className="hint">Si lo dejas vacío se usa «uds».</span>
            </div>
            <div className="field">
              <label htmlFor="category">Categoría</label>
              <input id="category" name="category" type="text" placeholder="Limpieza, Oficina…" />
            </div>
            <div className="field">
              <label htmlFor="kind">Tipo</label>
              <select id="kind" name="kind" defaultValue="material">
                <option value="material">Material normal</option>
                <option value="epi">EPI (equipo de protección)</option>
                <option value="ropa">Ropa de trabajo</option>
              </select>
            </div>
            <label className="check">
              <input type="checkbox" name="active" defaultChecked /> Producto activo
            </label>
          </div>

          <h2 style={{ margin: "22px 0 12px" }}>Proveedor y precio (opcional)</h2>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="provider_id">Proveedor</label>
              <select id="provider_id" name="provider_id" defaultValue="">
                <option value="">Sin proveedor por ahora</option>
                {providers.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {[provider.code, provider.name].filter(Boolean).join(" · ")}
                  </option>
                ))}
              </select>
              <span className="hint">Puedes añadir más proveedores después, en la ficha del producto.</span>
            </div>
            <div className="field">
              <label htmlFor="price">Precio por unidad (€)</label>
              <input id="price" name="price" type="number" min="0" step="0.01" placeholder="Opcional" />
            </div>
            <div className="field">
              <label htmlFor="lead_days">Días de entrega</label>
              <input id="lead_days" name="lead_days" type="number" min="0" step="1" defaultValue="0" />
              <span className="hint">Sirve para calcular cuánto pedir.</span>
            </div>
            <div className="field">
              <label htmlFor="supplier_ref">Referencia del proveedor</label>
              <input id="supplier_ref" name="supplier_ref" type="text" placeholder="Opcional" />
            </div>
          </div>

          <h2 style={{ margin: "22px 0 12px" }}>Añadir a un centro (opcional)</h2>
          <div className="form-grid">
            <label className="check">
              <input type="checkbox" name="add_center" defaultChecked={Boolean(defaultCenter && providers.length > 0)} /> Añadir este producto a un centro ahora
            </label>
            <div className="field">
              <label htmlFor="center_id">Centro</label>
              <select id="center_id" name="center_id" defaultValue={defaultCenter ? String(defaultCenter) : ""}>
                <option value="">Elige un centro</option>
                {visibleCenters.map((center) => (
                  <option key={center.id} value={center.id}>
                    {center.code} · {center.name}
                  </option>
                ))}
              </select>
              <span className="hint">Si añades el producto a un centro, elige también el proveedor habitual arriba.</span>
            </div>
            <div className="field">
              <label htmlFor="min_stock">Stock mínimo de ese centro</label>
              <input id="min_stock" name="min_stock" type="number" min="0" step="1" defaultValue="0" />
            </div>
          </div>

          <div className="form-actions">
            <button className="btn" type="submit">
              Crear producto
            </button>
            <Link className="btn btn-secondary" href="/productos">
              Cancelar
            </Link>
          </div>
        </form>
      </div>
    </>
  );
}
