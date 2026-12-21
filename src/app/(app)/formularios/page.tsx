import Link from "next/link";
import { db } from "@/lib/db";
import { assignedCenterIds, canManageForms, canAccessCenter, centerPlaceholders, requireUser } from "@/lib/auth";
import { parseFields, type FormTemplate } from "@/lib/types";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import { deleteFormAction } from "@/app/actions/forms";
import HelpCard from "@/components/HelpCard";

export default async function FormsPage({
  searchParams
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  const assigned = assignedCenterIds(user);

  let forms: FormTemplate[];
  if (user.role === "admin") {
    forms = db
      .prepare(
        `SELECT f.*, c.name AS center_name FROM forms f
           LEFT JOIN centers c ON c.id = f.center_id
          ORDER BY f.active DESC, f.title`
      )
      .all() as FormTemplate[];
  } else if (user.role === "center_admin") {
    forms = assigned.length
      ? (db
          .prepare(
            `SELECT f.*, c.name AS center_name FROM forms f
               LEFT JOIN centers c ON c.id = f.center_id
              WHERE f.center_id IN (${centerPlaceholders(assigned)}) OR f.center_id IS NULL
              ORDER BY f.active DESC, f.title`
          )
          .all(...assigned) as FormTemplate[])
      : (db
          .prepare(
            `SELECT f.*, c.name AS center_name FROM forms f
               LEFT JOIN centers c ON c.id = f.center_id
              WHERE f.center_id IS NULL
              ORDER BY f.active DESC, f.title`
          )
          .all() as FormTemplate[]);
  } else {
    forms = assigned.length
      ? (db
          .prepare(
            `SELECT f.*, c.name AS center_name FROM forms f
               LEFT JOIN centers c ON c.id = f.center_id
              WHERE f.active = 1 AND (f.center_id IN (${centerPlaceholders(assigned)}) OR f.center_id IS NULL)
              ORDER BY f.title`
          )
          .all(...assigned) as FormTemplate[])
      : (db
          .prepare(
            `SELECT f.*, c.name AS center_name FROM forms f
               LEFT JOIN centers c ON c.id = f.center_id
              WHERE f.active = 1 AND f.center_id IS NULL
              ORDER BY f.title`
          )
          .all() as FormTemplate[]);
  }

  const counts = db
    .prepare("SELECT form_id, COUNT(*) AS total FROM responses GROUP BY form_id")
    .all() as { form_id: number; total: number }[];
  const countMap = new Map(counts.map((row) => [row.form_id, row.total]));

  const mine = new Set(
    (db.prepare("SELECT form_id FROM responses WHERE user_id = ?").all(user.id) as { form_id: number }[]).map(
      (row) => row.form_id
    )
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Formularios</h1>
          <p>
            {user.role === "user"
              ? "Rellena los formularios asignados a tus centros."
              : "Formularios para recoger datos de los centros."}
          </p>
        </div>
        {canManageForms(user) ? (
          <Link className="btn" href="/formularios/nuevo">
            + Nuevo formulario
          </Link>
        ) : null}
      </div>

      <Flash ok={params.ok} error={params.error} />
      <HelpCard role={user.role} onlyIds={["forms"]} />

      {forms.length === 0 ? (
        <div className="table-wrap">
          <p className="empty">No hay formularios disponibles.</p>
        </div>
      ) : (
        <div className="stack">
          {forms.map((form) => {
            const fields = parseFields(form.fields);
            const canEdit =
              user.role === "admin" || (user.role === "center_admin" && form.center_id !== null && canAccessCenter(user, form.center_id));
            return (
              <div className="card" key={form.id}>
                <div className="inline" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <h2>
                      <Link href={`/formularios/${form.id}`}>{form.title}</Link>
                    </h2>
                    <p className="muted" style={{ margin: "6px 0 0" }}>
                      {form.center_name ? `Centro: ${form.center_name}` : "Todos los centros"} · {fields.length}{" "}
                      {fields.length === 1 ? "campo" : "campos"} · {countMap.get(form.id) ?? 0} respuestas
                    </p>
                    {form.description ? (
                      <p className="muted" style={{ margin: "8px 0 0" }}>
                        {form.description}
                      </p>
                    ) : null}
                  </div>
                  <div className="inline">
                    {!form.active ? <span className="badge off">Cerrado</span> : null}
                    {user.role === "user" && mine.has(form.id) ? (
                      <span className="badge on">Respondido</span>
                    ) : null}
                  </div>
                </div>

                <div className="form-actions" style={{ marginTop: 16 }}>
                  <Link className="btn btn-secondary btn-sm" href={`/formularios/${form.id}`}>
                    {user.role === "user" ? (mine.has(form.id) ? "Ver o actualizar" : "Rellenar") : "Ver respuestas"}
                  </Link>

                  {canEdit ? (
                    <Link className="btn btn-secondary btn-sm" href={`/formularios/${form.id}/editar`}>
                      Editar
                    </Link>
                  ) : null}

                  {canEdit ? (
                    <form action={deleteFormAction}>
                      <input type="hidden" name="id" value={form.id} />
                      <ConfirmButton
                        className="btn btn-danger btn-sm"
                        label="Borrar"
                        message={`¿Borrar el formulario "${form.title}" y todas sus respuestas?`}
                      />
                    </form>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
