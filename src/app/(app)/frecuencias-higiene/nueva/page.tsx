import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import { createFrequencyAction } from "@/app/actions/hygiene";

export default async function NewFrequencyPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/frecuencias-higiene?error=" + encodeURIComponent("No tienes permiso para crear frecuencias."));
  return (
    <>
      <div className="page-head"><div><h1>Nueva frecuencia</h1><p>Ejemplos: d, 2d, 3d, s, 2s, m, 2m, 3m, 4m, 6m, 8m, a, 2a.</p></div></div>
      <Flash error={params.error} />
      <div className="card">
        <form action={createFrequencyAction}>
          <div className="form-grid">
            <div className="field"><label htmlFor="code">Código *</label><input id="code" name="code" type="text" placeholder="2d" required /></div>
            <div className="field"><label htmlFor="name">Nombre *</label><input id="name" name="name" type="text" placeholder="Cada 2 días" required /></div>
            <div className="field"><label htmlFor="quantity">Cantidad *</label><input id="quantity" name="quantity" type="number" min={1} step={1} defaultValue={1} required /></div>
            <div className="field"><label htmlFor="unit">Unidad</label>
              <select id="unit" name="unit" defaultValue="dias">
                <option value="dias">días</option>
                <option value="semanas">semanas</option>
                <option value="meses">meses</option>
                <option value="anos">años</option>
              </select>
            </div>
            <div className="field"><label htmlFor="sort_order">Orden</label><input id="sort_order" name="sort_order" type="number" step={1} defaultValue={999} /></div>
            <label className="check"><input type="checkbox" name="active" defaultChecked /> Activa</label>
          </div>
          <div className="form-actions">
            <button className="btn" type="submit">Crear frecuencia</button>
            <Link className="btn btn-secondary" href="/frecuencias-higiene">Cancelar</Link>
          </div>
        </form>
      </div>
    </>
  );
}
