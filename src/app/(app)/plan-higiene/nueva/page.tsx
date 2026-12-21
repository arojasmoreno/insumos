import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { visibleCenters } from "@/lib/locations";
import Flash from "@/components/Flash";
import { createHygieneTaskAction } from "@/app/actions/hygiene";
import { frequencyDaysFromCatalog } from "@/lib/hygiene";
import HygieneFrequencyFields from "@/components/HygieneFrequencyFields";
import type { HygieneFrequency } from "@/lib/types";

export default async function NewHygieneTaskPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/plan-higiene?error=" + encodeURIComponent("No tienes permiso para crear tareas de higiene."));
  const centers = visibleCenters(user);
  const frequencies = db.prepare("SELECT * FROM hygiene_frequencies WHERE active = 1 ORDER BY sort_order, code").all() as HygieneFrequency[];
  const frequencyOptions = frequencies.map((f) => ({ id: f.id, code: f.code, name: f.name, days: frequencyDaysFromCatalog(f) }));
  return (
    <>
      <div className="page-head"><div><h1>Nueva tarea de higiene</h1><p>Elige centro, turno y frecuencia. El título es obligatorio.</p></div></div>
      <Flash error={params.error} />
      <div className="card">
        <form action={createHygieneTaskAction}>
          <div className="form-grid">
            {centers.length === 1 ? (
              <>
                <input type="hidden" name="center_id" value={centers[0].id} />
                <div className="field"><label>Centro *</label><input type="text" value={`${centers[0].code} · ${centers[0].name}`} readOnly disabled /></div>
              </>
            ) : (
              <div className="field"><label htmlFor="center_id">Centro *</label>
                <select id="center_id" name="center_id" required defaultValue="">
                  <option value="">Elige un centro</option>
                  {centers.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
                </select>
              </div>
            )}
            <div className="field"><label htmlFor="shift">Turno *</label>
              <select id="shift" name="shift" defaultValue="manana">
                <option value="manana">Turno de mañana</option>
                <option value="tarde">Turno de tarde</option>
                <option value="noche">Turno de noche</option>
              </select>
            </div>
            <div className="field"><label htmlFor="title">Tarea *</label><input id="title" name="title" type="text" required /></div>
            <div className="field"><label htmlFor="code">Código</label><input id="code" name="code" type="text" placeholder="TAR-001" /></div>
            <div className="field"><label htmlFor="zone">Zona</label><input id="zone" name="zone" type="text" /></div>
            <div className="field"><label htmlFor="subzone">Subzona</label><input id="subzone" name="subzone" type="text" /></div>
            <div className="field"><label htmlFor="element">Elemento</label><input id="element" name="element" type="text" /></div>
            <div className="field"><label htmlFor="task_type">Tipo</label><input id="task_type" name="task_type" type="text" /></div>
            <div className="field"><label htmlFor="zone_type">Tipo de zona</label><input id="zone_type" name="zone_type" type="text" /></div>
            <HygieneFrequencyFields frequencies={frequencyOptions} />
            <div className="field"><label htmlFor="estimated_minutes">Tiempo (minutos)</label><input id="estimated_minutes" name="estimated_minutes" type="number" step={1} min={0} defaultValue={0} /></div>
            <div className="field"><label htmlFor="factor">Factor</label><input id="factor" name="factor" type="number" step={0.1} min={0} defaultValue={1} /></div>
            <div className="field"><label htmlFor="start_date">Fecha de inicio</label><input id="start_date" name="start_date" type="date" /></div>
            <div className="field"><label htmlFor="last_date">Fecha última</label><input id="last_date" name="last_date" type="date" /></div>
            <label className="check"><input type="checkbox" name="auditable" /> Auditable</label>
            <div className="field full"><label htmlFor="description">Descripción</label><input id="description" name="description" type="text" /></div>
            <div className="field full"><label htmlFor="notes">Notas</label><input id="notes" name="notes" type="text" /></div>
            <div className="field"><label htmlFor="sort_order">Orden</label><input id="sort_order" name="sort_order" type="number" step={1} defaultValue={0} /></div>
            <label className="check"><input type="checkbox" name="active" defaultChecked /> Tarea activa</label>
          </div>
          <div className="form-actions">
            <button className="btn" type="submit">Crear tarea</button>
            <Link className="btn btn-secondary" href="/plan-higiene">Cancelar</Link>
          </div>
        </form>
      </div>
    </>
  );
}
