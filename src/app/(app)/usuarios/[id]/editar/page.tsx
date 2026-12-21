import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import type { AppUser } from "@/lib/types";
import Flash from "@/components/Flash";
import RoleCentersFields from "@/components/RoleCentersFields";
import { updateUserAction } from "@/app/actions/users";

export default async function EditUserPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  await requireAdmin();

  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(Number(id)) as AppUser | undefined;
  if (!user) notFound();

  const centers = db.prepare("SELECT id, code, name FROM centers ORDER BY code").all() as {
    id: number;
    code: string;
    name: string;
  }[];
  const assignedIds = (
    db.prepare("SELECT center_id FROM user_centers WHERE user_id = ? ORDER BY center_id").all(user.id) as { center_id: number }[]
  ).map((row) => row.center_id);
  if (assignedIds.length === 0 && user.center_id !== null) assignedIds.push(user.center_id);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Editar usuario</h1>
          <p>{user.email}</p>
        </div>
      </div>

      <Flash error={query.error} />

      <div className="card">
        <form action={updateUserAction}>
          <input type="hidden" name="id" value={user.id} />

          <div className="form-grid">
            <div className="field">
              <label htmlFor="name">Nombre *</label>
              <input id="name" name="name" type="text" defaultValue={user.name} required />
            </div>

            <div className="field">
              <label htmlFor="email">Correo *</label>
              <input id="email" name="email" type="email" defaultValue={user.email} required />
            </div>

            <div className="field">
              <label htmlFor="password">Nueva contraseña</label>
              <input id="password" name="password" type="password" minLength={8} />
              <span className="hint">Déjalo vacío para mantener la contraseña actual.</span>
            </div>

            <RoleCentersFields
              centers={centers.map((center) => ({ id: center.id, label: `${center.code} · ${center.name}` }))}
              initialRole={user.role}
              initialCenterIds={assignedIds}
            />

            <div className="field full">
              <label className="check">
                <input type="checkbox" name="active" defaultChecked={Boolean(user.active)} />
                Usuario activo
              </label>
            </div>
          </div>

          <div className="form-actions">
            <button className="btn" type="submit">
              Guardar cambios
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
