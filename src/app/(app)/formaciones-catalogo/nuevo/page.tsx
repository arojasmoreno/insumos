import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import { createTrainingTypeAction } from "@/app/actions/trainings";

export default async function NewTrainingTypePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/formaciones-catalogo?error=" + encodeURIComponent("No tienes permiso para crear formaciones."));
  return (
    <>
      <div className="page-head"><div><h1>Nueva formación, carnet o revisión</h1><p>Es común para todos los centros. El código y el nombre son obligatorios. Deja la validez en blanco si no caduca.</p></div></div>
      <Flash error={params.error} />
      <div className="card">
        <form action={createTrainingTypeAction}>
          <div className="form-grid">
            <div className="field"><label htmlFor="code">Código *</label><input id="code" name="code" type="text" placeholder="FOR-PREV" required /></div>
            <div className="field"><label htmlFor="name">Nombre *</label><input id="name" name="name" type="text" placeholder="Prevención de riesgos laborales" required /></div>
            <div className="field">
              <label htmlFor="category">Categoría</label>
              <select id="category" name="category" defaultValue="formacion">
                <option value="formacion">Formación</option>
                <option value="carnet">Carnet</option>
                <option value="medica">Revisión médica</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="validity_months">Validez (meses)</label>
              <input id="validity_months" name="validity_months" type="number" min={1} step={1} placeholder="12, 60... (en blanco = sin caducidad)" />
              <span className="hint">Ej.: 12 meses = 1 año. 60 meses = 5 años.</span>
            </div>
            <div className="field full"><label htmlFor="description">Descripción</label><input id="description" name="description" type="text" /></div>
            <label className="check"><input type="checkbox" name="active" defaultChecked /> Activo</label>
          </div>
          <div className="form-actions">
            <button className="btn" type="submit">Crear formación</button>
            <Link className="btn btn-secondary" href="/formaciones-catalogo">Cancelar</Link>
          </div>
        </form>
      </div>
    </>
  );
}
