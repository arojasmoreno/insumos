import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { assignedCenterIds, requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import { createMaterialAction } from "@/app/actions/materials";

export default async function NewMaterialPage({
  searchParams
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/materiales?error=" + encodeURIComponent("No tienes permiso para crear materiales."));

  const centers = db.prepare("SELECT id, code, name FROM centers ORDER BY code").all() as {
    id: number; code: string; name: string;
  }[];
  const providers = db.prepare("SELECT id, code, name FROM providers WHERE active = 1 ORDER BY name").all() as {
    id: number; code: string; name: string;
  }[];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Añadir producto a un centro</h1>
          <p>El producto se guarda en el catálogo de todos los centros. Si el código ya existe en el catálogo, el centro usa ese mismo producto. El stock de este centro empieza a cero y se suma al recepcionar pedidos o con movimientos en Stock. El proveedor, el código y el nombre son obligatorios.</p>
        </div>
      </div>

      <Flash error={params.error} />

      <div className="card">
        <form action={createMaterialAction}>
          <div className="form-grid">
            {user.role === "admin" || assignedCenterIds(user).length > 1 ? (
              <div className="field">
                <label htmlFor="center_id">Centro *</label>
                <select id="center_id" name="center_id" required defaultValue={assignedCenterIds(user)[0] ?? ""}>
                  <option value="">Elige un centro</option>
                  {centers.filter((center) => user.role === "admin" || assignedCenterIds(user).includes(center.id)).map((center) => (
                    <option key={center.id} value={center.id}>
                      {center.code} · {center.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div className="field">
              <label htmlFor="provider_id">Proveedor *</label>
              <select id="provider_id" name="provider_id" required>
                <option value="">Elige un proveedor</option>
                {providers.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {[provider.code, provider.name].filter(Boolean).join(" · ")}
                  </option>
                ))}
              </select>
              <span className="hint">Proveedor habitual de este centro para este producto. Todos los centros comparten los proveedores.</span>
            </div>

            <div className="field">
              <label htmlFor="code">Identificador del producto *</label>
              <input id="code" name="code" type="text" placeholder="MAT-001" required />
            </div>

            <div className="field">
              <label htmlFor="name">Nombre del producto *</label>
              <input id="name" name="name" type="text" placeholder="Tornillos M8" required />
            </div>

            <div className="field">
              <label htmlFor="unit">Unidad</label>
              <input id="unit" name="unit" type="text" placeholder="uds, pares, litros…" />
              <span className="hint">Si lo dejas vacío se usa «uds».</span>
            </div>

            <div className="field">
              <label htmlFor="category">Categoría</label>
              <input id="category" name="category" type="text" placeholder="Ferretería, Oficina…" />
            </div>

            <div className="field">
              <label htmlFor="kind">Tipo de material</label>
              <select id="kind" name="kind" defaultValue="material">
                <option value="material">Material normal</option>
                <option value="epi">EPI (equipo de protección)</option>
                <option value="ropa">Ropa de trabajo</option>
              </select>
              <span className="hint">Los EPIs y la ropa se piden igual que cualquier material, desde su proveedor. Después se entregan a los operarios en Equipación.</span>
            </div>

            <div className="field">
              <label htmlFor="price">Precio por unidad (€)</label>
              <input id="price" name="price" type="number" min="0" step="0.01" placeholder="Opcional" />
              <span className="hint">Opcional. Sirve para calcular el valor del stock y el gasto de los pedidos.</span>
            </div>

            <div className="field">
              <label htmlFor="min_stock">Stock mínimo (aviso)</label>
              <input id="min_stock" name="min_stock" type="number" min="0" step="1" defaultValue="0" required />
              <span className="hint">Opcional. Sirve para marcar existencias bajas.</span>
            </div>

            <label className="check">
              <input type="checkbox" name="active" defaultChecked /> Material activo
            </label>
          </div>

          <div className="form-actions">
            <button className="btn" type="submit">
              Crear material
            </button>
            <Link className="btn btn-secondary" href="/materiales">
              Cancelar
            </Link>
          </div>
        </form>
      </div>
    </>
  );
}
