import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { assignedCenterIds, canAccessCenter, centerPlaceholders, requireUser } from "@/lib/auth";
import { parseAnswers, parseFields, type FormTemplate, type ResponseRow } from "@/lib/types";
import Flash from "@/components/Flash";
import AnswerValue from "@/components/AnswerValue";
import MediaInput from "@/components/MediaInput";
import { submitResponseAction } from "@/app/actions/forms";

export default async function FormDetailPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  const formId = Number(id);

  const form = db
    .prepare(
      `SELECT f.*, c.name AS center_name FROM forms f
         LEFT JOIN centers c ON c.id = f.center_id
        WHERE f.id = ?`
    )
    .get(formId) as FormTemplate | undefined;

  if (!form) notFound();

  const belongsToUser = form.center_id === null || canAccessCenter(user, form.center_id);
  const fields = parseFields(form.fields);

  if (user.role === "user") {
    if (!belongsToUser) {
      redirect("/formularios?error=" + encodeURIComponent("Este formulario no está asignado a tu centro."));
    }
    if (!form.active) {
      redirect("/formularios?error=" + encodeURIComponent("Este formulario está cerrado."));
    }

    const existing = db
      .prepare("SELECT * FROM responses WHERE form_id = ? AND user_id = ?")
      .get(formId, user.id) as ResponseRow | undefined;
    const previous = existing ? parseAnswers(existing.data) : [];
    const values = new Map(previous.map((answer) => [answer.label, answer.value]));

    return (
      <>
        <div className="page-head">
          <div>
            <h1>{form.title}</h1>
            <p>
              {form.description || "Rellena los campos y guarda tu respuesta."}
              {form.center_name ? ` · Centro: ${form.center_name}` : " · Todos los centros"}
            </p>
          </div>
          <Link className="btn btn-secondary" href="/formularios">
            Volver
          </Link>
        </div>

        <Flash ok={query.ok} error={query.error} />

        {existing ? (
          <div className="card" style={{ marginBottom: 20 }}>
            <h2>Tus datos guardados</h2>
            <p className="muted" style={{ marginTop: 4 }}>
              Última actualización: {existing.created_at}
            </p>
            <dl style={{ margin: "14px 0 0" }}>
              {previous.map((answer, index) => (
                <div className="answer" key={index}>
                  <dt>{answer.label}</dt>
                  <dd><AnswerValue value={answer.value} /></dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}

        <div className="card">
          <form action={submitResponseAction}>
            <input type="hidden" name="form_id" value={form.id} />

            <div className="form-grid">
              {fields.map((field, index) => (
                <div className={field.type === "textarea" || field.type === "foto" || field.type === "firma" ? "field full" : "field"} key={index}>
                  <label htmlFor={`field_${index}`}>
                    {field.label}
                    {field.required ? " *" : ""}
                  </label>

                  {field.type === "textarea" ? (
                    <textarea
                      id={`field_${index}`}
                      name={`field_${index}`}
                      defaultValue={values.get(field.label) ?? ""}
                      required={field.required}
                    />
                  ) : field.type === "foto" || field.type === "firma" ? (
                    <MediaInput name={`field_${index}`} kind={field.type} initial={values.get(field.label)} />
                  ) : field.type === "checkbox" ? (
                    <label className="check">
                      <input
                        id={`field_${index}`}
                        name={`field_${index}`}
                        type="checkbox"
                        defaultChecked={values.get(field.label) === "Sí"}
                      />
                      Sí
                    </label>
                  ) : (
                    <input
                      id={`field_${index}`}
                      name={`field_${index}`}
                      type={field.type}
                      defaultValue={values.get(field.label) ?? ""}
                      required={field.required}
                    />
                  )}
                </div>
              ))}
            </div>

            <div className="form-actions">
              <button className="btn" type="submit">
                {existing ? "Actualizar respuesta" : "Enviar respuesta"}
              </button>
              <Link className="btn btn-secondary" href="/formularios">
                Cancelar
              </Link>
            </div>
          </form>
        </div>
      </>
    );
  }

  if (user.role === "center_admin" && form.center_id !== null && !canAccessCenter(user, form.center_id)) {
    redirect("/formularios?error=" + encodeURIComponent("Este formulario no pertenece a tu centro."));
  }

  const assigned = assignedCenterIds(user);
  const responses = (user.role === "admin"
    ? db
        .prepare(
          `SELECT r.*, f.title AS form_title, u.name AS user_name, c.name AS center_name
             FROM responses r
             JOIN forms f ON f.id = r.form_id
             JOIN users u ON u.id = r.user_id
             LEFT JOIN centers c ON c.id = u.center_id
            WHERE r.form_id = ?
            ORDER BY r.created_at DESC`
        )
        .all(formId)
    : db
        .prepare(
          `SELECT r.*, f.title AS form_title, u.name AS user_name, c.name AS center_name
             FROM responses r
             JOIN forms f ON f.id = r.form_id
             JOIN users u ON u.id = r.user_id
             LEFT JOIN centers c ON c.id = u.center_id
            WHERE r.form_id = ? AND (u.center_id IN (${centerPlaceholders(assigned)}) OR EXISTS (SELECT 1 FROM user_centers uc WHERE uc.user_id = u.id AND uc.center_id IN (${centerPlaceholders(assigned)})))
            ORDER BY r.created_at DESC`
        )
        .all(formId, ...assigned, ...assigned)) as ResponseRow[];

  const canEdit =
    user.role === "admin" || (user.role === "center_admin" && form.center_id !== null && canAccessCenter(user, form.center_id));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{form.title}</h1>
          <p>
            {form.center_name ? `Centro: ${form.center_name}` : "Todos los centros"} · {responses.length}{" "}
            respuestas
          </p>
        </div>
        <div className="inline">
          {canEdit ? (
            <Link className="btn btn-secondary" href={`/formularios/${form.id}/editar`}>
              Editar formulario
            </Link>
          ) : null}
          <Link className="btn btn-secondary" href="/formularios">
            Volver
          </Link>
        </div>
      </div>

      <Flash ok={query.ok} error={query.error} />

      <div className="card">
        <h2>Campos</h2>
        <p className="muted" style={{ marginTop: 6 }}>
          {fields.map((field) => `${field.label}${field.required ? " *" : ""}`).join(" · ")}
        </p>
      </div>

      {responses.length === 0 ? (
        <div className="table-wrap" style={{ marginTop: 20 }}>
          <p className="empty">Todavía no hay respuestas.</p>
        </div>
      ) : (
        <div className="stack" style={{ marginTop: 20 }}>
          {responses.map((response) => {
            const answers = parseAnswers(response.data);
            return (
              <div className="card" key={response.id}>
                <div className="inline" style={{ justifyContent: "space-between" }}>
                  <div>
                    <strong>{response.user_name}</strong>{" "}
                    <span className="muted">· {response.center_name ?? "Sin centro"}</span>
                  </div>
                  <span className="muted">{response.created_at}</span>
                </div>
                <dl style={{ margin: "12px 0 0" }}>
                  {answers.map((answer, index) => (
                    <div className="answer" key={index}>
                      <dt>{answer.label}</dt>
                      <dd><AnswerValue value={answer.value} /></dd>
                    </div>
                  ))}
                </dl>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
