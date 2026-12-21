import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, canAccessCenter } from "@/lib/auth";
import Flash from "@/components/Flash";
import { updatePointAction } from "@/app/actions/locations";
import type { ConsumptionPoint } from "@/lib/types";

export default async function EditPointPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/puntos?error=" + encodeURIComponent("No tienes permiso para editar puntos de consumo."));
  const point = db.prepare("SELECT * FROM consumption_points WHERE id = ?").get(Number(id)) as ConsumptionPoint | undefined;
  if (!point) redirect("/puntos?error=" + encodeURIComponent("Punto de consumo no encontrado."));
  if (!canAccessCenter(user, point.center_id)) redirect("/puntos?error=" + encodeURIComponent("Este punto no pertenece a tu centro."));
  const subzones = db.prepare("SELECT id, zone_id, code, name FROM subzones WHERE center_id = ? AND active = 1 ORDER BY code").all(point.center_id) as { id: number; zone_id: number; code: string; name: string }[];
  const zones = db.prepare("SELECT id, code, name FROM zones").all() as { id: number; code: string; name: string }[];
  const zoneMap = new Map(zones.map((z) => [z.id, z]));
  const supports = db.prepare("SELECT id, code, name FROM supports WHERE active = 1 ORDER BY name").all() as { id: number; code: string; name: string }[];
  const consumables = db.prepare("SELECT id, code, name FROM consumable_types WHERE active = 1 ORDER BY name").all() as { id: number; code: string; name: string }[];
  const materials = db.prepare("SELECT id, code, name, unit FROM materials WHERE center_id = ? AND active = 1 ORDER BY name").all(point.center_id) as { id: number; code: string; name: string; unit: string }[];
  return (
    <>
      <div className="page-head"><div><h1>Editar estación de consumo</h1><p>{point.name || point.code}</p></div></div>
      <Flash error={query.error} />
      <div className="card"><form action={updatePointAction}><input type="hidden" name="id" value={point.id} /><div className="form-grid">
        <div className="field"><label htmlFor="subzone_id">Subzona *</label>
          <select id="subzone_id" name="subzone_id" defaultValue={point.subzone_id} required>
            {subzones.map((s) => { const z = zoneMap.get(s.zone_id); return <option key={s.id} value={s.id}>{s.code} · {s.name}{z ? ` (${z.code} · ${z.name})` : ""}</option>; })}
          </select></div>
        <div className="field"><label htmlFor="support_id">Soporte *</label>
          <select id="support_id" name="support_id" defaultValue={point.support_id} required>
            {supports.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="consumable_type_id">Tipo de consumible *</label>
          <select id="consumable_type_id" name="consumable_type_id" defaultValue={point.consumable_type_id} required>
            {consumables.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="material_id">Artículo en stock</label>
          <select id="material_id" name="material_id" defaultValue={point.material_id ? String(point.material_id) : ""}><option value="">Sin artículo (no descuenta stock)</option>
          {materials.map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name} ({m.unit})</option>)}
          </select><span className="hint">Es el producto de materiales que se descuenta al consumir.</span></div>
        <div className="field"><label htmlFor="code">Código del punto *</label><input id="code" name="code" type="text" defaultValue={point.code} required /></div>
        <div className="field"><label htmlFor="name">Nombre</label><input id="name" name="name" type="text" defaultValue={point.name} /></div>
        <div className="field full"><label htmlFor="notes">Notas</label><input id="notes" name="notes" type="text" defaultValue={point.notes} /></div>
        <label className="check"><input type="checkbox" name="active" defaultChecked={point.active === 1} /> Punto activo</label>
      </div>
      <div className="form-actions"><button className="btn" type="submit">Guardar cambios</button><Link className="btn btn-secondary" href="/puntos">Cancelar</Link></div>
      </form></div>
    </>
  );
}
