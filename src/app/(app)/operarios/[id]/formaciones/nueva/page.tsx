import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, canAccessCenter } from "@/lib/auth";
import Flash from "@/components/Flash";
import { createOperatorTrainingAction } from "@/app/actions/trainings";
import { validityLabel } from "@/lib/trainings";
import type { Operator, TrainingType } from "@/lib/types";
import { TRAINING_CATEGORY_LABEL } from "@/lib/types";

export default async function NewOperatorTrainingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; tipo?: string; volver?: string }> }) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/?error=" + encodeURIComponent("No tienes permiso para añadir formaciones."));
  const operator = db.prepare("SELECT * FROM operators WHERE id = ?").get(Number(id)) as Operator | undefined;
  if (!operator) notFound();
  if (!canAccessCenter(user, operator.center_id)) redirect("/operarios?error=" + encodeURIComponent("Este operario no pertenece a tu centro."));
  const types = db.prepare("SELECT * FROM training_types WHERE active = 1 ORDER BY category, name").all() as TrainingType[];
  const presetType = query.tipo ? types.find((t) => String(t.id) === query.tipo) : undefined;
  const back = query.volver && query.volver.startsWith("/") && !query.volver.startsWith("//") ? query.volver : `/operarios/${operator.id}`;
  return (
    <>
      <div className="page-head"><div><h1>Añadir formación a {operator.name}</h1><p>Elige una formación del catálogo y pon la fecha en que la hizo el operario.</p></div></div>
      <Flash error={query.error} />
      <div className="card">
        <form action={createOperatorTrainingAction}>
          <input type="hidden" name="operator_id" value={operator.id} />
          <input type="hidden" name="back" value={back} />
          <div className="form-grid">
            <div className="field">
              <label htmlFor="training_type_id">Formación *</label>
              <select id="training_type_id" name="training_type_id" required defaultValue={presetType ? String(presetType.id) : ""}>
                <option value="" disabled>Selecciona una formación</option>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>{TRAINING_CATEGORY_LABEL[t.category]} · {t.name} ({validityLabel(t.validity_months)})</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="completed_date">Fecha de realización</label>
              <input id="completed_date" name="completed_date" type="date" />
              <span className="hint">Si queda en blanco, aparecerá como «Sin fecha».</span>
            </div>
            <div className="field full"><label htmlFor="notes">Notas</label><input id="notes" name="notes" type="text" placeholder="Centro de formación, número de carnet..." /></div>
          </div>
          <div className="form-actions">
            <button className="btn" type="submit">Añadir formación</button>
            <Link className="btn btn-secondary" href={back}>Cancelar</Link>
          </div>
        </form>
      </div>
    </>
  );
}
