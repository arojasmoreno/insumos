import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdmin, roleLabel } from "@/lib/auth";
import type { AppUser } from "@/lib/types";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import { deleteUserAction } from "@/app/actions/users";

export default async function UsersPage({
  searchParams
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const params = await searchParams;
  const current = await requireAdmin();

  const users = db
    .prepare(
      `SELECT u.id, u.email, u.name, u.role, u.center_id, u.active, u.created_at,
              (SELECT GROUP_CONCAT(c.code || ' · ' || c.name, ', ')
                 FROM user_centers uc JOIN centers c ON c.id = uc.center_id
                WHERE uc.user_id = u.id) AS center_names,
              (SELECT GROUP_CONCAT(uc.center_id, ',')
                 FROM user_centers uc WHERE uc.user_id = u.id) AS center_ids
         FROM users u
        ORDER BY u.role, u.name`
    )
    .all() as AppUser[];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Usuarios</h1>
          <p>Solo un administrador puede crear y modificar usuarios. Cada usuario puede tener uno o varios centros.</p>
        </div>
        <Link className="btn" href="/usuarios/nuevo">
          + Nuevo usuario
        </Link>
      </div>

      <Flash ok={params.ok} error={params.error} />

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Correo</th>
              <th>Rol</th>
              <th>Centros</th>
              <th>Estado</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id}>
                <td>
                  <strong>{user.name}</strong>
                  {user.id === current.id ? <span className="muted"> (tú)</span> : null}
                </td>
                <td>{user.email}</td>
                <td>
                  <span className="badge role">{roleLabel(user.role)}</span>
                </td>
                <td>
                  {user.role === "admin" ? (
                    <span className="muted">Todos</span>
                  ) : user.center_names ? (
                    user.center_names
                  ) : (
                    <span className="muted">Sin centro</span>
                  )}
                </td>
                <td>
                  <span className={user.active ? "badge on" : "badge off"}>
                    {user.active ? "Activo" : "Inactivo"}
                  </span>
                </td>
                <td className="actions">
                  <Link href={`/usuarios/${user.id}/editar`}>Editar</Link>
                  {user.id === current.id ? null : (
                    <form action={deleteUserAction}>
                      <input type="hidden" name="id" value={user.id} />
                      <ConfirmButton message={`¿Borrar el usuario ${user.email}?`} />
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
