import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import { updateProviderAction } from "@/app/actions/providers";

export default async function EditProviderPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/proveedores?error=" + encodeURIComponent("No tienes permiso para editar proveedores."));

  const provider = db.prepare("SELECT * FROM providers WHERE id = ?").get(Number(id)) as
    | { id: number; center_id: number; code: string; name: string; contact_name: string; email: string; phone: string; address: string; notes: string; active: number }
    | undefined;
  if (!provider) redirect("/proveedores?error=" + encodeURIComponent("Proveedor no encontrado."));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Editar proveedor</h1>
          <p>{provider.name}. Todos los centros usan este proveedor.</p>
        </div>
      </div>

      <Flash error={query.error} />

      <div className="card">
        <form action={updateProviderAction}>
          <input type="hidden" name="id" value={provider.id} />
          <div className="form-grid">
            <div className="field">
              <label htmlFor="code">Código del proveedor *</label>
              <input id="code" name="code" type="text" defaultValue={provider.code} required />
            </div>

            <div className="field">
              <label htmlFor="name">Nombre *</label>
              <input id="name" name="name" type="text" defaultValue={provider.name} required />
            </div>

            <div className="field">
              <label htmlFor="contact_name">Persona de contacto</label>
              <input id="contact_name" name="contact_name" type="text" defaultValue={provider.contact_name} />
            </div>

            <div className="field">
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" defaultValue={provider.email} />
            </div>

            <div className="field">
              <label htmlFor="phone">Teléfono</label>
              <input id="phone" name="phone" type="text" defaultValue={provider.phone} />
            </div>

            <div className="field full">
              <label htmlFor="address">Dirección</label>
              <input id="address" name="address" type="text" defaultValue={provider.address} />
            </div>

            <div className="field full">
              <label htmlFor="notes">Notas</label>
              <textarea id="notes" name="notes" defaultValue={provider.notes} />
            </div>

            <label className="check">
              <input type="checkbox" name="active" defaultChecked={provider.active === 1} /> Proveedor activo
            </label>
          </div>

          <div className="form-actions">
            <button className="btn" type="submit">
              Guardar cambios
            </button>
            <Link className="btn btn-secondary" href="/proveedores">
              Cancelar
            </Link>
          </div>
        </form>
      </div>
    </>
  );
}
