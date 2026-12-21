import Link from "next/link";
import { db } from "@/lib/db";
import { assignedCenterIds, centerPlaceholders, requireUser } from "@/lib/auth";
import { parseAnswers, type ResponseRow } from "@/lib/types";
import Flash from "@/components/Flash";
import AnswerValue from "@/components/AnswerValue";

export default async function ResponsesPage({
  searchParams
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  const scope = assignedCenterIds(user);

  let responses: ResponseRow[];
  if (user.role === "user") {
    responses = db
      .prepare(
        `SELECT r.*, f.title AS form_title, u.name AS user_name, c.name AS center_name
           FROM responses r
           JOIN forms f ON f.id = r.form_id
           JOIN users u ON u.id = r.user_id
           LEFT JOIN centers c ON c.id = u.center_id
          WHERE r.user_id = ?
          ORDER BY r.created_at DESC`
      )
      .all(user.id) as ResponseRow[];
  } else if (user.role === "admin") {
    responses = db
      .prepare(
        `SELECT r.*, f.title AS form_title, u.name AS user_name, c.name AS center_name
           FROM responses r
           JOIN forms f ON f.id = r.form_id
           JOIN users u ON u.id = r.user_id
           LEFT JOIN centers c ON c.id = u.center_id
          ORDER BY r.created_at DESC`
      )
      .all() as ResponseRow[];
  } else {
    responses = db
      .prepare(
        `SELECT r.*, f.title AS form_title, u.name AS user_name, c.name AS center_name
           FROM responses r
           JOIN forms f ON f.id = r.form_id
           JOIN users u ON u.id = r.user_id
           LEFT JOIN centers c ON c.id = u.center_id
          WHERE u.center_id IN (${centerPlaceholders(scope)}) OR EXISTS (SELECT 1 FROM user_centers uc WHERE uc.user_id = u.id AND uc.center_id IN (${centerPlaceholders(scope)}))
          ORDER BY r.created_at DESC`
      )
      .all(...scope, ...scope) as ResponseRow[];
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{user.role === "user" ? "Mis respuestas" : "Respuestas"}</h1>
          <p>
            {user.role === "user"
              ? "Formularios que has rellenado."
              : user.role === "admin"
                ? "Respuestas de todos los centros."
                : user.center_names.length
                  ? `Respuestas de usuarios de ${user.center_names.join(", ")}.`
                  : "Respuestas de tus centros asignados."}
          </p>
        </div>
      </div>

      <Flash ok={params.ok} error={params.error} />

      {responses.length === 0 ? (
        <div className="table-wrap">
          <p className="empty">
            {user.role === "user" ? (
              <>
                Todavía no has rellenado ningún formulario. <Link href="/formularios">Ver formularios</Link>
              </>
            ) : (
              "Todavía no hay respuestas."
            )}
          </p>
        </div>
      ) : (
        <div className="stack">
          {responses.map((response) => {
            const answers = parseAnswers(response.data);
            return (
              <div className="card" key={response.id}>
                <div className="inline" style={{ justifyContent: "space-between" }}>
                  <div>
                    <Link href={`/formularios/${response.form_id}`}>
                      <strong>{response.form_title}</strong>
                    </Link>
                    {user.role !== "user" ? (
                      <span className="muted">
                        {" "}
                        · {response.user_name} · {response.center_name ?? "Sin centro"}
                      </span>
                    ) : null}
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
