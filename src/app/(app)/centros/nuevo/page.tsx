import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import { createCenterAction } from "@/app/actions/centers";

export default async function NewCenterPage({
  searchParams
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role !== "admin") redirect("/centros?error=" + encodeURIComponent("Solo un administrador puede crear centros."));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Nuevo centro</h1>
          <p>Los teléfonos se separan con comas.</p>
        </div>
      </div>

      <Flash error={params.error} />

      <div className="card">
        <form action={createCenterAction}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="code">Código de centro *</label>
              <input id="code" name="code" type="text" placeholder="CT-003" required />
            </div>

            <div className="field">
              <label htmlFor="name">Nombre *</label>
              <input id="name" name="name" type="text" placeholder="Centro Este" required />
            </div>

            <div className="field full">
              <label htmlFor="address">Dirección</label>
              <input id="address" name="address" type="text" placeholder="Calle, número, CP y ciudad" />
            </div>

            <div className="field">
              <label htmlFor="contact_name">Persona de contacto</label>
              <input id="contact_name" name="contact_name" type="text" />
            </div>

            <div className="field">
              <label htmlFor="phones">Teléfonos</label>
              <input id="phones" name="phones" type="text" placeholder="910 000 111, 600 000 111" />
              <span className="hint">Separa cada teléfono con una coma.</span>
            </div>
          </div>

          <div className="form-actions">
            <button className="btn" type="submit">
              Crear centro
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
