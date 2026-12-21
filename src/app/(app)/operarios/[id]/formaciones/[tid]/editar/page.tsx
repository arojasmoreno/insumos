import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, canAccessCenter } from "@/lib/auth";
import Flash from "@/components/Flash";
import { updateOperatorTrainingAction } from "@/app/actions/trainings";
import { validityLabel } from "@/lib/trainings";
import type { Operator, TrainingType } from "@/lib/types";
import { TRAINING_CATEGORY_LABEL } from "@/lib/types";

export default async function EditOperatorTrainingPage({ params, searchParams }: { params: Promise<{ id: string; tid: string }>; searchParams: Promise<{ error?: string; volver?: string }> }) {
  const { id, tid } = await params;
  const query = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/?error=" + encodeURIComponent("No tienes permiso para editar formaciones."));
  const operator = db.prepare("SELECT * FROM operators WHERE id = ?").get(Number(id)) as Operator | undefined;
  if (!operator) notFound();
  if (!canAccessCenter(user, operator.center_id)) redirect("/operarios?error=" + encodeURIComponent("Este operario no pertenece a tu centro."));
  const row = db.prepare("SELECT * FROM operator_trainings WHERE id = ? AND operator_id = ?").get(Number(tid), operator.id) as
    | { id: number; training_type_id: number; completed_date: string; notes: string }
    | undefined;
  if (!row) notFound();
  const types = db.prepare("SELECT * FROM training_types WHERE active = 1 OR id = ? ORDER BY category, name").all(row.training_type_id) as TrainingType[];
  const back = query.volver && query.volver.startsWith("/") && !query.volver.startsWith("//") ? query.volver : `/operarios/${operator.id}`;
  return (
    <>
      <div className="page-head"><div><h1>Editar formación</h1><p>{operator.name}</p></div></div>
      <Flash error={query.error} />
      <div className="card">
        <form action={updateOperatorTrainingAction}>
          <input type="hidden" name="id" value={row.id} />
          <input type="hidden" name="back" value={back} />
          <div className="form-grid">
            <div className="field">
              <label htmlFor="training_type_id">Formación *</label>
              <select id="training_type_id" name="training_type_id" required defaultValue={String(row.training_type_id)}>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>{TRAINING_CATEGORY_LABEL[t.category]} · {t.name} ({validityLabel(t.validity_months)})</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="completed_date">Fecha de realización</label>
              <input id="completed_date" name="completed_date" type="date" defaultValue={row.completed_date} />
            </div>
            <div className="field full"><label htmlFor="notes">Notas</label><input id="notes" name="notes" type="text" defaultValue={row.notes} /></div>
          </div>
          <div className="form-actions">
            <button className="btn" type="submit">Guardar cambios</button>
            <Link className="btn btn-secondary" href={back}>Cancelar</Link>
          </div>
        </form>
      </div>
    </>
  );
}
