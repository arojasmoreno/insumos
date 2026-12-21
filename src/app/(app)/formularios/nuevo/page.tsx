import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { assignedCenterIds, canManageForms, requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import FieldBuilder from "@/components/FieldBuilder";
import { createFormAction } from "@/app/actions/forms";

export default async function NewFormPage({
  searchParams
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  if (!canManageForms(user)) {
    redirect("/formularios?error=" + encodeURIComponent("No tienes permiso para crear formularios."));
  }

  const assigned = assignedCenterIds(user);
  const centers = db.prepare("SELECT id, code, name FROM centers ORDER BY code").all() as {
    id: number;
    code: string;
    name: string;
  }[];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Nuevo formulario</h1>
          <p>Define los datos que quieres pedir a los usuarios.</p>
        </div>
      </div>

      <Flash error={params.error} />

      <div className="card">
        <form action={createFormAction}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="title">Título *</label>
              <input id="title" name="title" type="text" placeholder="Parte de incidencia" required />
            </div>

            <div className="field">
              <label htmlFor="center_id">Centro</label>
              {user.role === "admin" ? (
                <select id="center_id" name="center_id" defaultValue="">
                  <option value="">Todos los centros</option>
                  {centers.map((center) => (
                    <option key={center.id} value={center.id}>
                      {center.code} · {center.name}
                    </option>
                  ))}
                </select>
              ) : assigned.length === 1 ? (
                <>
                  <input type="hidden" name="center_id" value={assigned[0]} />
                  <input type="text" value={user.center_names[0] ?? "Sin centro"} disabled />
                </>
              ) : (
                <select id="center_id" name="center_id" defaultValue={assigned[0] ? String(assigned[0]) : ""} required>
                  {centers.filter((center) => assigned.includes(center.id)).map((center) => (
                    <option key={center.id} value={center.id}>
                      {center.code} · {center.name}
                    </option>
                  ))}
                </select>
              )}
              <span className="hint">
                {user.role === "admin"
                  ? "Elige un centro o deja «Todos los centros»."
                  : assigned.length > 1
                    ? "Elige uno de tus centros asignados."
                    : "El formulario se asigna a tu centro."}
              </span>
            </div>

            <div className="field full">
              <label htmlFor="description">Descripción</label>
              <textarea id="description" name="description" placeholder="Para qué sirve este formulario" />
            </div>
          </div>

          <div style={{ marginTop: 20 }}>
            <label style={{ display: "block", marginBottom: 8 }}>Campos del formulario *</label>
            <FieldBuilder initial={[]} />
          </div>

          <div className="form-actions" style={{ alignItems: "center" }}>
            <button className="btn" type="submit">
              Crear formulario
            </button>
            <Link className="btn btn-secondary" href="/formularios">
              Cancelar
            </Link>
            <label className="check" style={{ marginLeft: "auto" }}>
              <input type="checkbox" name="active" defaultChecked />
              Activo (los usuarios pueden rellenarlo)
            </label>
          </div>
        </form>
      </div>
    </>
  );
}
