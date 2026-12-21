import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import Flash from "@/components/Flash";
import RoleCentersFields from "@/components/RoleCentersFields";
import { createUserAction } from "@/app/actions/users";

export default async function NewUserPage({
  searchParams
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  await requireAdmin();

  const centers = db.prepare("SELECT id, code, name FROM centers ORDER BY code").all() as {
    id: number;
    code: string;
    name: string;
  }[];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Nuevo usuario</h1>
          <p>Elige el rol y, si el rol no es administrador, uno o varios centros.</p>
        </div>
      </div>

      <Flash error={params.error} />

      <div className="card">
        <form action={createUserAction}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="name">Nombre *</label>
              <input id="name" name="name" type="text" required />
            </div>

            <div className="field">
              <label htmlFor="email">Correo *</label>
              <input id="email" name="email" type="email" required />
            </div>

            <div className="field">
              <label htmlFor="password">Contraseña *</label>
              <input id="password" name="password" type="password" minLength={8} required />
              <span className="hint">Mínimo 8 caracteres.</span>
            </div>

            <RoleCentersFields
              centers={centers.map((center) => ({ id: center.id, label: `${center.code} · ${center.name}` }))}
              initialRole="user"
              initialCenterIds={[]}
            />

            <div className="field full">
              <label className="check">
                <input type="checkbox" name="active" defaultChecked />
                Usuario activo
              </label>
            </div>
          </div>

          <div className="form-actions">
            <button className="btn" type="submit">
              Crear usuario
            </button>
            <Link className="btn btn-secondary" href="/usuarios">
              Cancelar
            </Link>
          </div>
        </form>
      </div>
    </>
  );
}
