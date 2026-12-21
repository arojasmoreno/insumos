import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import { updateTrainingTypeAction } from "@/app/actions/trainings";
import type { TrainingType } from "@/lib/types";

export default async function EditTrainingTypePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/formaciones-catalogo?error=" + encodeURIComponent("No tienes permiso para editar formaciones."));
  const item = db.prepare("SELECT * FROM training_types WHERE id = ?").get(Number(id)) as TrainingType | undefined;
  if (!item) redirect("/formaciones-catalogo?error=" + encodeURIComponent("Formación no encontrada."));
  return (
    <>
      <div className="page-head"><div><h1>Editar formación</h1><p>{item.name}. Si cambias la validez, se recalcula la caducidad de todos los operarios.</p></div></div>
      <Flash error={query.error} />
      <div className="card">
        <form action={updateTrainingTypeAction}>
          <input type="hidden" name="id" value={item.id} />
          <div className="form-grid">
            <div className="field"><label htmlFor="code">Código *</label><input id="code" name="code" type="text" defaultValue={item.code} required /></div>
            <div className="field"><label htmlFor="name">Nombre *</label><input id="name" name="name" type="text" defaultValue={item.name} required /></div>
            <div className="field">
              <label htmlFor="category">Categoría</label>
              <select id="category" name="category" defaultValue={item.category}>
                <option value="formacion">Formación</option>
                <option value="carnet">Carnet</option>
                <option value="medica">Revisión médica</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="validity_months">Validez (meses)</label>
              <input id="validity_months" name="validity_months" type="number" min={1} step={1} defaultValue={item.validity_months ?? ""} placeholder="En blanco = sin caducidad" />
              <span className="hint">Ej.: 12 meses = 1 año. 60 meses = 5 años.</span>
            </div>
            <div className="field full"><label htmlFor="description">Descripción</label><input id="description" name="description" type="text" defaultValue={item.description} /></div>
            <label className="check"><input type="checkbox" name="active" defaultChecked={item.active === 1} /> Activo</label>
          </div>
          <div className="form-actions">
            <button className="btn" type="submit">Guardar cambios</button>
            <Link className="btn btn-secondary" href="/formaciones-catalogo">Cancelar</Link>
          </div>
        </form>
      </div>
    </>
  );
}
