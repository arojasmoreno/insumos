import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, assignedCenterIds } from "@/lib/auth";
import { visibleCenters } from "@/lib/locations";
import Flash from "@/components/Flash";
import { createPointAction } from "@/app/actions/locations";

export default async function NewPointPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/puntos?error=" + encodeURIComponent("No tienes permiso para crear puntos de consumo."));
  const centers = visibleCenters(user);
  const subzones = db.prepare("SELECT id, center_id, zone_id, code, name FROM subzones WHERE active = 1 ORDER BY code").all() as { id: number; center_id: number; zone_id: number; code: string; name: string }[];
  const visibleSubzones = user.role === "admin" ? subzones : subzones.filter((s) => assignedCenterIds(user).includes(s.center_id));
  const zones = db.prepare("SELECT id, code, name FROM zones").all() as { id: number; code: string; name: string }[];
  const zoneMap = new Map(zones.map((z) => [z.id, z]));
  const supports = db.prepare("SELECT id, code, name FROM supports WHERE active = 1 ORDER BY name").all() as { id: number; code: string; name: string }[];
  const consumables = db.prepare("SELECT id, code, name FROM consumable_types WHERE active = 1 ORDER BY name").all() as { id: number; code: string; name: string }[];
  const centerIds = user.role === "admin" ? null : assignedCenterIds(user);
  const materials = (db.prepare("SELECT m.id, m.center_id, m.code, m.name, m.unit, c.code AS center_code FROM materials m JOIN centers c ON c.id = m.center_id WHERE m.active = 1 ORDER BY c.code, m.name").all() as { id: number; center_id: number; code: string; name: string; unit: string; center_code: string }[])
    .filter((m) => centerIds === null || centerIds.includes(m.center_id));

  return (
    <>
      <div className="page-head"><div><h1>Nueva estación de consumo</h1><p>Elige centro, subzona, soporte, tipo de consumible y artículo en stock. El código es obligatorio.</p></div></div>
      <Flash error={params.error} />
      <div className="card"><form action={createPointAction}><div className="form-grid">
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
        <div className="field"><label htmlFor="subzone_id">Subzona *</label>
          <select id="subzone_id" name="subzone_id" required defaultValue=""><option value="">Elige una subzona</option>
          {visibleSubzones.map((s) => { const z = zoneMap.get(s.zone_id); const c = centers.find((x) => x.id === s.center_id); return <option key={s.id} value={s.id}>{s.code} · {s.name}{z ? ` (${z.code} · ${z.name})` : ""}{c ? ` — ${c.code}` : ""}</option>; })}
          </select><span className="hint">La subzona debe ser del centro elegido.</span></div>
        <div className="field"><label htmlFor="support_id">Soporte *</label>
          <select id="support_id" name="support_id" required defaultValue=""><option value="">Elige un soporte</option>
          {supports.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="consumable_type_id">Tipo de consumible *</label>
          <select id="consumable_type_id" name="consumable_type_id" required defaultValue=""><option value="">Elige un tipo</option>
          {consumables.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="material_id">Artículo en stock</label>
          <select id="material_id" name="material_id" defaultValue=""><option value="">Sin artículo (no descuenta stock)</option>
          {materials.map((m) => <option key={m.id} value={m.id}>{m.center_code} · {m.code} · {m.name} ({m.unit})</option>)}
          </select><span className="hint">Es el producto de materiales que se descuenta al consumir.</span></div>
        <div className="field"><label htmlFor="code">Código del punto *</label><input id="code" name="code" type="text" placeholder="PC-001" required /></div>
        <div className="field"><label htmlFor="name">Nombre</label><input id="name" name="name" type="text" placeholder="Portarrollos WC del aseo…" /></div>
        <div className="field full"><label htmlFor="notes">Notas</label><input id="notes" name="notes" type="text" /></div>
        <label className="check"><input type="checkbox" name="active" defaultChecked /> Punto activo</label>
      </div>
      <div className="form-actions"><button className="btn" type="submit">Crear estación</button><Link className="btn btn-secondary" href="/puntos">Cancelar</Link></div>
      </form></div>
    </>
  );
}
