import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { assignedCenterIds, canAccessCenter, requireUser } from "@/lib/auth";
import { parseFields, type FormTemplate } from "@/lib/types";
import Flash from "@/components/Flash";
import FieldBuilder from "@/components/FieldBuilder";
import { updateFormAction } from "@/app/actions/forms";

export default async function EditFormPage({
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
    redirect("/formularios?error=" + encodeURIComponent("No tienes permiso para editar formularios."));
  }

  const form = db.prepare("SELECT * FROM forms WHERE id = ?").get(Number(id)) as FormTemplate | undefined;
  if (!form) notFound();
  if (user.role === "center_admin" && form.center_id !== null && !canAccessCenter(user, form.center_id)) {
    redirect("/formularios?error=" + encodeURIComponent("Este formulario no pertenece a tu centro."));
  }

  const centers = db.prepare("SELECT id, code, name FROM centers ORDER BY code").all() as {
    id: number;
    code: string;
    name: string;
  }[];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Editar formulario</h1>
          <p>{form.title}</p>
        </div>
      </div>

      <Flash error={query.error} />

      <div className="card">
        <form action={updateFormAction}>
          <input type="hidden" name="id" value={form.id} />

          <div className="form-grid">
            <div className="field">
              <label htmlFor="title">Título *</label>
              <input id="title" name="title" type="text" defaultValue={form.title} required />
            </div>

            <div className="field">
              <label htmlFor="center_id">Centro</label>
              {user.role === "admin" ? (
                <select
                  id="center_id"
                  name="center_id"
                  defaultValue={form.center_id ? String(form.center_id) : ""}
                >
                  <option value="">Todos los centros</option>
                  {centers.map((center) => (
                    <option key={center.id} value={center.id}>
                      {center.code} · {center.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input type="text" value={form.center_name ?? user.center_names.join(", ") ?? "Sin centro"} disabled />
              )}
            </div>

            <div className="field full">
              <label htmlFor="description">Descripción</label>
              <textarea id="description" name="description" defaultValue={form.description} />
            </div>
          </div>

          <div style={{ marginTop: 20 }}>
            <label style={{ display: "block", marginBottom: 8 }}>Campos del formulario *</label>
            <FieldBuilder initial={parseFields(form.fields)} />
          </div>

          <div className="form-actions" style={{ alignItems: "center" }}>
            <button className="btn" type="submit">
              Guardar cambios
            </button>
            <Link className="btn btn-secondary" href={`/formularios/${form.id}`}>
              Cancelar
            </Link>
            <label className="check" style={{ marginLeft: "auto" }}>
              <input type="checkbox" name="active" defaultChecked={Boolean(form.active)} />
              Activo
            </label>
          </div>
        </form>
      </div>
    </>
  );
}
