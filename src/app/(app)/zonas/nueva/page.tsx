import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { visibleCenters } from "@/lib/locations";
import Flash from "@/components/Flash";
import { createZoneAction } from "@/app/actions/locations";

export default async function NewZonePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/zonas?error=" + encodeURIComponent("No tienes permiso para crear zonas."));
  const centers = visibleCenters(user);
  return (
    <>
      <div className="page-head"><div><h1>Nueva zona</h1><p>Elige el centro. El código y el nombre son obligatorios.</p></div></div>
      <Flash error={params.error} />
      <div className="card"><form action={createZoneAction}><div className="form-grid">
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
        <div className="field"><label htmlFor="code">Código *</label><input id="code" name="code" type="text" placeholder="Z-OFI" required /></div>
        <div className="field"><label htmlFor="name">Nombre *</label><input id="name" name="name" type="text" placeholder="Oficinas" required /></div>
        <div className="field full"><label htmlFor="description">Descripción</label><input id="description" name="description" type="text" /></div>
        <label className="check"><input type="checkbox" name="active" defaultChecked /> Zona activa</label>
      </div>
      <div className="form-actions"><button className="btn" type="submit">Crear zona</button><Link className="btn btn-secondary" href="/zonas">Cancelar</Link></div>
      </form></div>
    </>
  );
}
