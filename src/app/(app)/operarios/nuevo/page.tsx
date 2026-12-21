import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { assignedCenterIds, requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import { createOperatorAction } from "@/app/actions/operators";

export default async function NewOperatorPage({
  searchParams
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();

  if (user.role === "user") {
    redirect("/?error=" + encodeURIComponent("No tienes permiso para crear operarios."));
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

  if (centers.length === 0) {
    redirect("/operarios?error=" + encodeURIComponent("Primero crea un centro de trabajo."));
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Nuevo operario</h1>
          <p>Asigna el operario a uno de tus centros asignados.</p>
        </div>
      </div>

      <Flash error={params.error} />

      <div className="card">
        <form action={createOperatorAction}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="center_id">Centro de trabajo *</label>
              <select id="center_id" name="center_id" required defaultValue={String(centers[0].id)}>
                {centers.map((center) => (
                  <option key={center.id} value={center.id}>
                    {center.code} · {center.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="name">Nombre y apellidos *</label>
              <input id="name" name="name" type="text" required />
            </div>

            <div className="field">
              <label htmlFor="document">Documento (DNI / NIE)</label>
              <input id="document" name="document" type="text" />
            </div>

            <div className="field">
              <label htmlFor="job">Puesto</label>
              <input id="job" name="job" type="text" placeholder="Técnico, almacén..." />
            </div>

            <div className="field">
              <label htmlFor="email">Correo</label>
              <input id="email" name="email" type="email" />
            </div>

            <div className="field">
              <label htmlFor="phone">Teléfono</label>
              <input id="phone" name="phone" type="tel" />
            </div>

            <div className="field full">
              <label className="check">
                <input type="checkbox" name="active" defaultChecked />
                Operario activo
              </label>
            </div>
          </div>

          <div className="form-actions">
            <button className="btn" type="submit">
              Crear operario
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
