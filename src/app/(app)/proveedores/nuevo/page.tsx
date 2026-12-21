import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import { createProviderAction } from "@/app/actions/providers";

export default async function NewProviderPage({
  searchParams
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/proveedores?error=" + encodeURIComponent("No tienes permiso para crear proveedores."));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Nuevo proveedor</h1>
          <p>El proveedor es el mismo para todos los centros. Cada centro hará su pedido a un proveedor.</p>
        </div>
      </div>

      <Flash error={params.error} />

      <div className="card">
        <form action={createProviderAction}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="code">Código del proveedor *</label>
              <input id="code" name="code" type="text" placeholder="PROV-01" required />
            </div>

            <div className="field">
              <label htmlFor="name">Nombre *</label>
              <input id="name" name="name" type="text" placeholder="Suministros …" required />
            </div>

            <div className="field">
              <label htmlFor="contact_name">Persona de contacto</label>
              <span className="hint">Los datos de contacto son opcionales.</span>
              <input id="contact_name" name="contact_name" type="text" />
            </div>

            <div className="field">
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" />
            </div>

            <div className="field">
              <label htmlFor="phone">Teléfono</label>
              <input id="phone" name="phone" type="text" />
            </div>

            <div className="field full">
              <label htmlFor="address">Dirección</label>
              <input id="address" name="address" type="text" />
            </div>

            <div className="field full">
              <label htmlFor="notes">Notas</label>
              <textarea id="notes" name="notes" />
            </div>

            <label className="check">
              <input type="checkbox" name="active" defaultChecked /> Proveedor activo
            </label>
          </div>

          <div className="form-actions">
            <button className="btn" type="submit">
              Crear proveedor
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
