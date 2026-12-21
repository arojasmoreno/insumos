import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, canAccessCenter } from "@/lib/auth";
import Flash from "@/components/Flash";
import { updateHygieneTaskAction } from "@/app/actions/hygiene";
import { HYGIENE_TASK_SELECT, frequencyDaysFromCatalog } from "@/lib/hygiene";
import HygieneFrequencyFields from "@/components/HygieneFrequencyFields";
import type { HygieneFrequency, HygieneTask } from "@/lib/types";

export default async function EditHygieneTaskPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/plan-higiene?error=" + encodeURIComponent("No tienes permiso para editar tareas de higiene."));
  const item = db.prepare(HYGIENE_TASK_SELECT + " WHERE t.id = ?").get(Number(id)) as HygieneTask | undefined;
  if (!item) redirect("/plan-higiene?error=" + encodeURIComponent("Tarea no encontrada."));
  if (!canAccessCenter(user, item.center_id)) redirect("/plan-higiene?error=" + encodeURIComponent("Esta tarea no pertenece a tu centro."));
  const frequencies = db.prepare("SELECT * FROM hygiene_frequencies WHERE active = 1 OR id = ? ORDER BY sort_order, code").all(item.frequency_id) as HygieneFrequency[];
  const frequencyOptions = frequencies.map((f) => ({ id: f.id, code: f.code, name: f.name, days: frequencyDaysFromCatalog(f) }));
  return (
    <>
      <div className="page-head"><div><h1>Editar tarea de higiene</h1><p>{item.title} · {item.center_code} · {item.center_name}</p></div></div>
      <Flash error={query.error} />
      <div className="card">
        <form action={updateHygieneTaskAction}>
          <input type="hidden" name="id" value={item.id} />
          <div className="form-grid">
            <div className="field"><label htmlFor="shift">Turno *</label>
              <select id="shift" name="shift" defaultValue={item.shift}>
                <option value="manana">Turno de mañana</option>
                <option value="tarde">Turno de tarde</option>
                <option value="noche">Turno de noche</option>
              </select>
            </div>
            <div className="field"><label htmlFor="title">Tarea *</label><input id="title" name="title" type="text" defaultValue={item.title} required /></div>
            <div className="field"><label htmlFor="code">Código</label><input id="code" name="code" type="text" defaultValue={item.code} /></div>
            <div className="field"><label htmlFor="zone">Zona</label><input id="zone" name="zone" type="text" defaultValue={item.zone} /></div>
            <div className="field"><label htmlFor="subzone">Subzona</label><input id="subzone" name="subzone" type="text" defaultValue={item.subzone ?? ""} /></div>
            <div className="field"><label htmlFor="element">Elemento</label><input id="element" name="element" type="text" defaultValue={item.element ?? ""} /></div>
            <div className="field"><label htmlFor="task_type">Tipo</label><input id="task_type" name="task_type" type="text" defaultValue={item.task_type ?? ""} /></div>
            <div className="field"><label htmlFor="zone_type">Tipo de zona</label><input id="zone_type" name="zone_type" type="text" defaultValue={item.zone_type ?? ""} /></div>
            <HygieneFrequencyFields frequencies={frequencyOptions} defaultFrequencyId={item.frequency_id} />
            <div className="field"><label htmlFor="estimated_minutes">Tiempo (minutos)</label><input id="estimated_minutes" name="estimated_minutes" type="number" step={0.5} min={0} defaultValue={item.estimated_minutes ?? 0} /></div>
            <div className="field"><label htmlFor="factor">Factor</label><input id="factor" name="factor" type="number" step={0.1} min={0} defaultValue={item.factor ?? 1} /></div>
            <div className="field"><label htmlFor="start_date">Fecha de inicio</label><input id="start_date" name="start_date" type="date" defaultValue={item.start_date ?? ""} /></div>
            <div className="field"><label htmlFor="last_date">Fecha última</label><input id="last_date" name="last_date" type="date" defaultValue={item.last_date ?? ""} /></div>
            <label className="check"><input type="checkbox" name="auditable" defaultChecked={(item.auditable ?? 0) === 1} /> Auditable</label>
            <div className="field full"><label htmlFor="description">Descripción</label><input id="description" name="description" type="text" defaultValue={item.description} /></div>
            <div className="field full"><label htmlFor="notes">Notas</label><input id="notes" name="notes" type="text" defaultValue={item.notes} /></div>
            <div className="field"><label htmlFor="sort_order">Orden</label><input id="sort_order" name="sort_order" type="number" step={1} defaultValue={item.sort_order} /></div>
            <label className="check"><input type="checkbox" name="active" defaultChecked={item.active === 1} /> Tarea activa</label>
          </div>
          <div className="form-actions">
            <button className="btn" type="submit">Guardar cambios</button>
            <Link className="btn btn-secondary" href="/plan-higiene">Cancelar</Link>
          </div>
        </form>
      </div>
    </>
  );
}
