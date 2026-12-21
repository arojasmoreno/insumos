import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, assignedCenterIds } from "@/lib/auth";
import { visibleCenters } from "@/lib/locations";
import Flash from "@/components/Flash";
import { createSubzoneAction } from "@/app/actions/locations";

export default async function NewSubzonePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/subzonas?error=" + encodeURIComponent("No tienes permiso para crear subzonas."));
  const centers = visibleCenters(user);
  const zones = db.prepare("SELECT id, center_id, code, name FROM zones WHERE active = 1 ORDER BY code").all() as { id: number; center_id: number; code: string; name: string }[];
  const visibleZones = user.role === "admin" ? zones : zones.filter((z) => assignedCenterIds(user).includes(z.center_id));
  return (
    <>
      <div className="page-head"><div><h1>Nueva subzona</h1><p>Elige el centro y la zona. El código y el nombre son obligatorios.</p></div></div>
      <Flash error={params.error} />
      <div className="card"><form action={createSubzoneAction}><div className="form-grid">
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
        <div className="field"><label htmlFor="zone_id">Zona *</label>
          <select id="zone_id" name="zone_id" required defaultValue=""><option value="">Elige una zona</option>
          {visibleZones.map((z) => { const c = centers.find((x) => x.id === z.center_id); return <option key={z.id} value={z.id}>{z.code} · {z.name}{c ? ` (${c.code})` : ""}</option>; })}
          </select><span className="hint">La zona debe ser del centro elegido.</span></div>
        <div className="field"><label htmlFor="code">Código *</label><input id="code" name="code" type="text" placeholder="ASEO-1" required /></div>
        <div className="field"><label htmlFor="name">Nombre *</label><input id="name" name="name" type="text" placeholder="Aseo planta baja" required /></div>
        <div className="field full"><label htmlFor="description">Descripción</label><input id="description" name="description" type="text" /></div>
        <label className="check"><input type="checkbox" name="active" defaultChecked /> Subzona activa</label>
      </div>
      <div className="form-actions"><button className="btn" type="submit">Crear subzona</button><Link className="btn btn-secondary" href="/subzonas">Cancelar</Link></div>
      </form></div>
    </>
  );
}
