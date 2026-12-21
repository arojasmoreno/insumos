import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import { updateFrequencyAction } from "@/app/actions/hygiene";
import type { HygieneFrequency } from "@/lib/types";

export default async function EditFrequencyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/frecuencias-higiene?error=" + encodeURIComponent("No tienes permiso para editar frecuencias."));
  const item = db.prepare("SELECT * FROM hygiene_frequencies WHERE id = ?").get(Number(id)) as HygieneFrequency | undefined;
  if (!item) redirect("/frecuencias-higiene?error=" + encodeURIComponent("Frecuencia no encontrada."));
  return (
    <>
      <div className="page-head"><div><h1>Editar frecuencia</h1><p>{item.code} · {item.name}</p></div></div>
      <Flash error={query.error} />
      <div className="card">
        <form action={updateFrequencyAction}>
          <input type="hidden" name="id" value={item.id} />
          <div className="form-grid">
            <div className="field"><label htmlFor="code">Código *</label><input id="code" name="code" type="text" defaultValue={item.code} required /></div>
            <div className="field"><label htmlFor="name">Nombre *</label><input id="name" name="name" type="text" defaultValue={item.name} required /></div>
            <div className="field"><label htmlFor="quantity">Cantidad *</label><input id="quantity" name="quantity" type="number" min={1} step={1} defaultValue={item.quantity} required /></div>
            <div className="field"><label htmlFor="unit">Unidad</label>
              <select id="unit" name="unit" defaultValue={item.unit}>
                <option value="dias">días</option>
                <option value="semanas">semanas</option>
                <option value="meses">meses</option>
                <option value="anos">años</option>
              </select>
            </div>
            <div className="field"><label htmlFor="sort_order">Orden</label><input id="sort_order" name="sort_order" type="number" step={1} defaultValue={item.sort_order} /></div>
            <label className="check"><input type="checkbox" name="active" defaultChecked={item.active === 1} /> Activa</label>
          </div>
          <div className="form-actions">
            <button className="btn" type="submit">Guardar cambios</button>
            <Link className="btn btn-secondary" href="/frecuencias-higiene">Cancelar</Link>
          </div>
        </form>
      </div>
    </>
  );
}
