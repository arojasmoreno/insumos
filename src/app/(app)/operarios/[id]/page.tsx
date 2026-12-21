import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, canAccessCenter } from "@/lib/auth";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import TrainingBadge from "@/components/TrainingBadge";
import { TRAINING_SELECT, validityLabel } from "@/lib/trainings";
import { deleteOperatorTrainingAction, renewTrainingAction } from "@/app/actions/trainings";
import { deleteOperatorAction } from "@/app/actions/operators";
import type { Operator, OperatorTraining } from "@/lib/types";

export default async function OperatorDetailPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/?error=" + encodeURIComponent("No tienes permiso para ver operarios."));

  const operator = db.prepare("SELECT * FROM operators WHERE id = ?").get(Number(id)) as Operator | undefined;
  if (!operator) notFound();
  if (!canAccessCenter(user, operator.center_id)) redirect("/operarios?error=" + encodeURIComponent("Este operario no pertenece a tu centro."));

  const center = db.prepare("SELECT code, name FROM centers WHERE id = ?").get(operator.center_id) as { code: string; name: string } | undefined;
  const trainings = db.prepare(TRAINING_SELECT + " WHERE ot.operator_id = ? ORDER BY tt.category, tt.name").all(operator.id) as OperatorTraining[];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{operator.name}</h1>
          <p>
            {center ? `${center.code} · ${center.name}` : "Sin centro"}
            {operator.job ? ` · ${operator.job}` : ""}
            {" · "}
            <span className={operator.active ? "badge on" : "badge off"}>{operator.active ? "Activo" : "Inactivo"}</span>
          </p>
          <p className="muted" style={{ marginTop: 6 }}>
            {operator.document ? `Documento: ${operator.document} · ` : ""}
            {operator.email ? `${operator.email} · ` : ""}
            {operator.phone || ""}
          </p>
        </div>
        <div className="inline" style={{ gap: 8 }}>
          <Link className="btn btn-secondary" href={`/operarios/${operator.id}/editar`}>Editar operario</Link>
          <Link className="btn" href={`/operarios/${operator.id}/formaciones/nueva`}>+ Añadir formación</Link>
          <form action={deleteOperatorAction}>
            <input type="hidden" name="id" value={operator.id} />
            <ConfirmButton message={`¿Borrar el operario ${operator.name}?`} />
          </form>
        </div>
      </div>

      <Flash ok={query.ok} error={query.error} />

      <div className="card">
        <h2>Formaciones, carnets y revisiones médicas</h2>
        <p className="muted" style={{ marginTop: 4 }}>Cada fila es una formación asignada. La caducidad se calcula con la fecha de realización más la validez del catálogo.</p>
        {trainings.length === 0 ? (
          <p className="empty">Este operario aún no tiene formaciones. Pulsa «+ Añadir formación».</p>
        ) : (
          <div className="table-wrap" style={{ marginTop: 14 }}>
            <table>
              <thead><tr><th>Formación</th><th>Fecha de realización</th><th>Validez</th><th>Caducidad</th><th>Notas</th><th /></tr></thead>
              <tbody>
                {trainings.map((t) => (
                  <tr key={t.id}>
                    <td><strong>{t.training_name}</strong><div className="muted">{t.training_code}</div></td>
                    <td>{t.completed_date || <span className="muted">Sin fecha</span>}</td>
                    <td>{validityLabel(t.validity_months)}</td>
                    <td><TrainingBadge row={t} /></td>
                    <td>{t.notes || <span className="muted">—</span>}</td>
                    <td className="actions">
                      <Link href={`/operarios/${operator.id}/formaciones/${t.id}/editar`}>Editar</Link>
                      <form action={deleteOperatorTrainingAction} style={{ display: "inline" }}>
                        <input type="hidden" name="id" value={t.id} />
                        <ConfirmButton message={`¿Borrar ${t.training_name} de ${operator.name}?`} />
                      </form>
                      <form action={renewTrainingAction} style={{ display: "inline-flex", gap: 6, alignItems: "end", marginLeft: 8 }}>
                        <input type="hidden" name="id" value={t.id} />
                        <input type="date" name="completed_date" aria-label={`Renovar ${t.training_name}`} style={{ width: 150 }} required />
                        <button className="btn btn-secondary btn-sm" type="submit">Renovar</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p style={{ marginTop: 16 }}><Link href="/operarios">← Volver a operarios</Link> · <Link href="/avisos-formaciones">Ver avisos de caducidad</Link></p>
    </>
  );
}
