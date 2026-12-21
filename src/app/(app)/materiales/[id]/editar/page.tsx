import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { canAccessCenter, requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import { updateMaterialAction } from "@/app/actions/materials";

export default async function EditMaterialPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/materiales?error=" + encodeURIComponent("No tienes permiso para editar materiales."));

  const material = db.prepare("SELECT * FROM materials WHERE id = ?").get(Number(id)) as
    | { id: number; center_id: number; provider_id: number | null; code: string; name: string; unit: string; category: string; kind: string; price: number | null; min_stock: number; stock_fabrica: number; stock_empresa: number; active: number }
    | undefined;
  if (!material) redirect("/materiales?error=" + encodeURIComponent("Material no encontrado."));
  if (user.role !== "admin" && !canAccessCenter(user, material.center_id)) {
    redirect("/materiales?error=" + encodeURIComponent("Este material no pertenece a tu centro."));
  }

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
          <h1>Editar material</h1>
          <p>
            {material.name} · Fábrica: {material.stock_fabrica} {material.unit} · Empresa: {material.stock_empresa} {material.unit}
          </p>
        </div>
      </div>

      <Flash error={query.error} />

      <div className="card">
        <form action={updateMaterialAction}>
          <input type="hidden" name="id" value={material.id} />
          <div className="form-grid">
            {user.role === "admin" ? (
              <div className="field">
                <label htmlFor="center_id">Centro *</label>
                <select id="center_id" name="center_id" defaultValue={material.center_id} required>
                  {centers.map((center) => (
                    <option key={center.id} value={center.id}>
                      {center.code} · {center.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div className="field">
              <label htmlFor="provider_id">Proveedor *</label>
              <select id="provider_id" name="provider_id" defaultValue={material.provider_id ? String(material.provider_id) : ""} required>
                <option value="">Elige un proveedor</option>
                {providers.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {[provider.code, provider.name].filter(Boolean).join(" · ")}
                  </option>
                ))}
              </select>
              <span className="hint">Todos los centros comparten los mismos proveedores.</span>
            </div>

            <div className="field">
              <label htmlFor="code">Identificador del producto *</label>
              <input id="code" name="code" type="text" defaultValue={material.code} required />
            </div>

            <div className="field">
              <label htmlFor="name">Nombre del producto *</label>
              <input id="name" name="name" type="text" defaultValue={material.name} required />
            </div>

            <div className="field">
              <label htmlFor="unit">Unidad</label>
              <input id="unit" name="unit" type="text" defaultValue={material.unit} />
            </div>

            <div className="field">
              <label htmlFor="category">Categoría</label>
              <input id="category" name="category" type="text" defaultValue={material.category} />
            </div>

            <div className="field">
              <label htmlFor="kind">Tipo de material</label>
              <select id="kind" name="kind" defaultValue={material.kind || "material"}>
                <option value="material">Material normal</option>
                <option value="epi">EPI (equipo de protección)</option>
                <option value="ropa">Ropa de trabajo</option>
              </select>
              <span className="hint">Los EPIs y la ropa se piden desde su proveedor y se entregan en Equipación.</span>
            </div>

            <div className="field">
              <label htmlFor="price">Precio por unidad (€)</label>
              <input id="price" name="price" type="number" min="0" step="0.01" placeholder="Opcional" defaultValue={material.price !== null && material.price !== undefined ? material.price : ""} />
              <span className="hint">Opcional. Déjalo vacío si no quieres poner precio.</span>
            </div>

            <div className="field">
              <label htmlFor="min_stock">Stock mínimo (aviso)</label>
              <input id="min_stock" name="min_stock" type="number" min="0" step="1" defaultValue={material.min_stock} required />
            </div>

            <label className="check">
              <input type="checkbox" name="active" defaultChecked={material.active === 1} /> Material activo
            </label>
          </div>

          <div className="form-actions">
            <button className="btn" type="submit">
              Guardar cambios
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
