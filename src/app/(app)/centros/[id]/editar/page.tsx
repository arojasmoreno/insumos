import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { canAccessCenter, requireUser } from "@/lib/auth";
import { parsePhones, type Center } from "@/lib/types";
import Flash from "@/components/Flash";
import { updateCenterAction } from "@/app/actions/centers";

export default async function EditCenterPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  const center = db.prepare("SELECT * FROM centers WHERE id = ?").get(Number(id)) as Center | undefined;

  if (!center) notFound();
  if (user.role !== "admin" && !canAccessCenter(user, center.id)) {
    redirect("/centros?error=" + encodeURIComponent("No puedes modificar este centro."));
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Editar centro {center.code}</h1>
          <p>Actualiza los datos de contacto del centro.</p>
        </div>
      </div>

      <Flash error={query.error} />

      <div className="card">
        <form action={updateCenterAction}>
          <input type="hidden" name="id" value={center.id} />

          <div className="form-grid">
            <div className="field">
              <label htmlFor="code">Código de centro *</label>
              <input id="code" name="code" type="text" defaultValue={center.code} required />
            </div>

            <div className="field">
              <label htmlFor="name">Nombre *</label>
              <input id="name" name="name" type="text" defaultValue={center.name} required />
            </div>

            <div className="field full">
              <label htmlFor="address">Dirección</label>
              <input id="address" name="address" type="text" defaultValue={center.address} />
            </div>

            <div className="field">
              <label htmlFor="contact_name">Persona de contacto</label>
              <input id="contact_name" name="contact_name" type="text" defaultValue={center.contact_name} />
            </div>

            <div className="field">
              <label htmlFor="phones">Teléfonos</label>
              <input
                id="phones"
                name="phones"
                type="text"
                defaultValue={parsePhones(center.phones).join(", ")}
              />
              <span className="hint">Separa cada teléfono con una coma.</span>
            </div>
          </div>

          <div className="form-actions">
            <button className="btn" type="submit">
              Guardar cambios
            </button>
            <Link className="btn btn-secondary" href="/centros">
              Cancelar
            </Link>
          </div>
        </form>
      </div>
    </>
  );
}
