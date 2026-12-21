import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { assignedCenterIds, canAccessCenter, requireUser } from "@/lib/auth";
import type { Operator } from "@/lib/types";
import Flash from "@/components/Flash";
import { updateOperatorAction } from "@/app/actions/operators";

export default async function EditOperatorPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();

  if (user.role === "user") {
    redirect("/?error=" + encodeURIComponent("No tienes permiso para editar operarios."));
  }

  const operator = db
    .prepare("SELECT * FROM operators WHERE id = ?")
    .get(Number(id)) as Operator | undefined;

  if (!operator) notFound();
  if (user.role !== "admin" && !canAccessCenter(user, operator.center_id)) {
    redirect("/operarios?error=" + encodeURIComponent("Este operario no pertenece a tu centro."));
  }

  const assigned = assignedCenterIds(user);
  const centers = (user.role === "admin"
    ? db.prepare("SELECT id, code, name FROM centers ORDER BY code").all()
    : assigned.length
      ? db.prepare(`SELECT id, code, name FROM centers WHERE id IN (${assigned.map(() => "?").join(",")}) ORDER BY code`).all(...assigned)
      : []) as {
    id: number;
    code: string;
    name: string;
  }[];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Editar operario</h1>
          <p>{operator.name}</p>
        </div>
      </div>

      <Flash error={query.error} />

      <div className="card">
        <form action={updateOperatorAction}>
          <input type="hidden" name="id" value={operator.id} />

          <div className="form-grid">
            <div className="field">
              <label htmlFor="center_id">Centro de trabajo *</label>
              <select
                id="center_id"
                name="center_id"
                required
                defaultValue={String(operator.center_id)}
                disabled={user.role !== "admin"}
              >
                {centers.map((center) => (
                  <option key={center.id} value={center.id}>
                    {center.code} · {center.name}
                  </option>
                ))}
              </select>
              {user.role !== "admin" ? (
                <span className="hint">Solo un administrador puede mover operarios de centro.</span>
              ) : null}
            </div>

            <div className="field">
              <label htmlFor="name">Nombre y apellidos *</label>
              <input id="name" name="name" type="text" defaultValue={operator.name} required />
            </div>

            <div className="field">
              <label htmlFor="document">Documento (DNI / NIE)</label>
              <input id="document" name="document" type="text" defaultValue={operator.document} />
            </div>

            <div className="field">
              <label htmlFor="job">Puesto</label>
              <input id="job" name="job" type="text" defaultValue={operator.job} />
            </div>

            <div className="field">
              <label htmlFor="email">Correo</label>
              <input id="email" name="email" type="email" defaultValue={operator.email} />
            </div>

            <div className="field">
              <label htmlFor="phone">Teléfono</label>
              <input id="phone" name="phone" type="tel" defaultValue={operator.phone} />
            </div>

            <div className="field full">
              <label className="check">
                <input type="checkbox" name="active" defaultChecked={Boolean(operator.active)} />
                Operario activo
              </label>
            </div>
          </div>

          <div className="form-actions">
            <button className="btn" type="submit">
              Guardar cambios
            </button>
            <Link className="btn btn-secondary" href="/operarios">
              Cancelar
            </Link>
          </div>
        </form>
      </div>
    </>
  );
}
