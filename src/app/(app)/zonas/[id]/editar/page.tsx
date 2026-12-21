import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, canAccessCenter } from "@/lib/auth";
import { visibleCenters } from "@/lib/locations";
import Flash from "@/components/Flash";
import { updateZoneAction } from "@/app/actions/locations";
import type { Zone } from "@/lib/types";

export default async function EditZonePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/zonas?error=" + encodeURIComponent("No tienes permiso para editar zonas."));
  const zone = db.prepare("SELECT * FROM zones WHERE id = ?").get(Number(id)) as Zone | undefined;
  if (!zone) redirect("/zonas?error=" + encodeURIComponent("Zona no encontrada."));
  if (!canAccessCenter(user, zone.center_id)) redirect("/zonas?error=" + encodeURIComponent("Esta zona no pertenece a tu centro."));
  const centers = visibleCenters(user);
  return (
    <>
      <div className="page-head"><div><h1>Editar zona</h1><p>{zone.name}</p></div></div>
      <Flash error={query.error} />
      <div className="card"><form action={updateZoneAction}><input type="hidden" name="id" value={zone.id} /><div className="form-grid">
        {user.role === "admin" ? (
          <div className="field"><label htmlFor="center_id">Centro *</label>
            <select id="center_id" name="center_id" defaultValue={zone.center_id} required>
              {centers.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
            </select><span className="hint">Si la zona ya tiene subzonas, no podrás moverla a otro centro.</span></div>
        ) : null}
        <div className="field"><label htmlFor="code">Código *</label><input id="code" name="code" type="text" defaultValue={zone.code} required /></div>
        <div className="field"><label htmlFor="name">Nombre *</label><input id="name" name="name" type="text" defaultValue={zone.name} required /></div>
        <div className="field full"><label htmlFor="description">Descripción</label><input id="description" name="description" type="text" defaultValue={zone.description} /></div>
        <label className="check"><input type="checkbox" name="active" defaultChecked={zone.active === 1} /> Zona activa</label>
      </div>
      <div className="form-actions"><button className="btn" type="submit">Guardar cambios</button><Link className="btn btn-secondary" href="/zonas">Cancelar</Link></div>
      </form></div>
    </>
  );
}
