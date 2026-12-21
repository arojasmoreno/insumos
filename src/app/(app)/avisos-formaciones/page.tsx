import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, centerScope, centerPlaceholders } from "@/lib/auth";
import Flash from "@/components/Flash";
import TrainingBadge from "@/components/TrainingBadge";
import { TRAINING_SELECT, validityLabel } from "@/lib/trainings";
import { renewTrainingAction } from "@/app/actions/trainings";
import type { OperatorTraining } from "@/lib/types";

export default async function TrainingWarningsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/?error=" + encodeURIComponent("Los usuarios no ven los avisos de caducidad."));

  const scope = centerScope(user);
  const centerFilter = params.ok ? null : null;
  void centerFilter;

  let rows: OperatorTraining[] = [];
  if (scope === null) {
    rows = db.prepare(TRAINING_SELECT + " WHERE o.active = 1 ORDER BY days_until_expiry ASC").all() as OperatorTraining[];
  } else if (scope.length) {
    rows = db.prepare(TRAINING_SELECT + ` WHERE o.active = 1 AND o.center_id IN (${centerPlaceholders(scope)}) ORDER BY days_until_expiry ASC`).all(...scope) as OperatorTraining[];
  }

  const expired = rows.filter((r) => r.days_until_expiry !== null && r.days_until_expiry !== undefined && r.days_until_expiry < 0);
  const soon = rows.filter((r) => r.days_until_expiry !== null && r.days_until_expiry !== undefined && r.days_until_expiry >= 0 && r.days_until_expiry <= 30);
  const noDate = rows.filter((r) => !r.completed_date);
  const okRows = rows.filter((r) => r.days_until_expiry !== null && r.days_until_expiry !== undefined && r.days_until_expiry > 30);

  const sections: { title: string; hint: string; rows: OperatorTraining[]; showRenew: boolean }[] = [
    { title: "Caducadas", hint: "Ya han vencido. Renueva la fecha cuanto antes.", rows: expired, showRenew: true },
    { title: "Caduca en los próximos 30 días", hint: "Avisa con un mes de antelación para renovar.", rows: soon, showRenew: true },
    { title: "Sin fecha de realización", hint: "Falta la fecha. Añadídala desde la ficha del operario.", rows: noDate, showRenew: false },
    { title: "Vigentes", hint: "Quedan más de 30 días.", rows: okRows, showRenew: false }
  ];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Avisos de caducidad</h1>
          <p>Formaciones, carnets y revisiones médicas que caducan pronto o ya han caducado.</p>
        </div>
      </div>
      <Flash ok={params.ok} error={params.error} />

      {sections.map((section) => (
        <div className="card" key={section.title} style={{ marginBottom: 16 }}>
          <h2>{section.title} ({section.rows.length})</h2>
          <p className="muted" style={{ marginTop: 4 }}>{section.hint}</p>
          {section.rows.length === 0 ? (
            <p className="empty">Nada aquí.</p>
          ) : (
            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table>
                <thead><tr><th>Operario</th><th>Centro</th><th>Formación</th><th>Fecha</th><th>Validez</th><th>Caducidad</th><th /></tr></thead>
                <tbody>
                  {section.rows.map((r) => (
                    <tr key={r.id}>
                      <td><Link href={`/operarios/${r.operator_id}`}><strong>{r.operator_name}</strong></Link></td>
                      <td>{r.center_code} · {r.center_name}</td>
                      <td>{r.training_name}<div className="muted">{r.training_code}</div></td>
                      <td>{r.completed_date || <span className="muted">Sin fecha</span>}</td>
                      <td>{validityLabel(r.validity_months)}</td>
                      <td><TrainingBadge row={r} /></td>
                      <td className="actions">
                        <Link href={`/operarios/${r.operator_id}/formaciones/${r.id}/editar`}>Editar</Link>
                        {section.showRenew ? (
                          <form action={renewTrainingAction} style={{ display: "inline-flex", gap: 6, alignItems: "end", marginLeft: 8 }}>
                            <input type="hidden" name="id" value={r.id} />
                            <input type="date" name="completed_date" aria-label={`Renovar ${r.training_name}`} style={{ width: 150 }} required />
                            <button className="btn btn-secondary btn-sm" type="submit">Renovar</button>
                          </form>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
    </>
  );
}
