import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, canAccessCenter } from "@/lib/auth";
import Flash from "@/components/Flash";
import { updateSubzoneAction } from "@/app/actions/locations";
import type { Subzone } from "@/lib/types";

export default async function EditSubzonePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/subzonas?error=" + encodeURIComponent("No tienes permiso para editar subzonas."));
  const subzone = db.prepare("SELECT * FROM subzones WHERE id = ?").get(Number(id)) as Subzone | undefined;
  if (!subzone) redirect("/subzonas?error=" + encodeURIComponent("Subzona no encontrada."));
  if (!canAccessCenter(user, subzone.center_id)) redirect("/subzonas?error=" + encodeURIComponent("Esta subzona no pertenece a tu centro."));
  const zones = db.prepare("SELECT id, code, name FROM zones WHERE center_id = ? AND active = 1 ORDER BY code").all(subzone.center_id) as { id: number; code: string; name: string }[];
  return (
    <>
      <div className="page-head"><div><h1>Editar subzona</h1><p>{subzone.name}</p></div></div>
      <Flash error={query.error} />
      <div className="card"><form action={updateSubzoneAction}><input type="hidden" name="id" value={subzone.id} /><div className="form-grid">
        <div className="field"><label htmlFor="zone_id">Zona *</label>
          <select id="zone_id" name="zone_id" defaultValue={subzone.zone_id} required>
            {zones.map((z) => <option key={z.id} value={z.id}>{z.code} · {z.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="code">Código *</label><input id="code" name="code" type="text" defaultValue={subzone.code} required /></div>
        <div className="field"><label htmlFor="name">Nombre *</label><input id="name" name="name" type="text" defaultValue={subzone.name} required /></div>
        <div className="field full"><label htmlFor="description">Descripción</label><input id="description" name="description" type="text" defaultValue={subzone.description} /></div>
        <label className="check"><input type="checkbox" name="active" defaultChecked={subzone.active === 1} /> Subzona activa</label>
      </div>
      <div className="form-actions"><button className="btn" type="submit">Guardar cambios</button><Link className="btn btn-secondary" href="/subzonas">Cancelar</Link></div>
      </form></div>
    </>
  );
}
