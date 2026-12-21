import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { visibleCenters } from "@/lib/locations";
import Flash from "@/components/Flash";
import { createMachineAction } from "@/app/actions/machines";

export default async function NewMachinePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/control-maquinaria?tab=maquinaria&error=" + encodeURIComponent("No tienes permiso para crear máquinas."));
  const centers = visibleCenters(user);
  const types = db.prepare("SELECT id, code, name FROM machine_types WHERE active = 1 ORDER BY name").all() as { id: number; code: string; name: string }[];
  const states = db.prepare("SELECT id, code, name FROM machine_states WHERE active = 1 AND code <> 'EN_USO' ORDER BY name").all() as { id: number; code: string; name: string }[];
  const subzones = db.prepare("SELECT id, center_id, zone_id, code, name FROM subzones WHERE active = 1 ORDER BY code").all() as { id: number; center_id: number; zone_id: number; code: string; name: string }[];
  const zones = db.prepare("SELECT id, code, name FROM zones").all() as { id: number; code: string; name: string }[];
  const zoneMap = new Map(zones.map((z) => [z.id, z]));

  return (
    <>
      <div className="page-head"><div><h1>Nueva máquina</h1><p>El código es obligatorio y único en el centro. Marca, modelo, número de serie, uso y foto son opcionales.</p></div></div>
      <Flash error={params.error} />
      <div className="card"><form action={createMachineAction} encType="multipart/form-data"><div className="form-grid">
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
        <div className="field"><label htmlFor="code">Código *</label><input id="code" name="code" type="text" placeholder="MAQ-001" required /></div>
        <div className="field"><label htmlFor="machine_type_id">Tipo de maquinaria *</label>
          <select id="machine_type_id" name="machine_type_id" required defaultValue="">
            <option value="">Elige un tipo</option>
            {types.map((t) => <option key={t.id} value={t.id}>{t.code} · {t.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="status_id">Situación *</label>
          <select id="status_id" name="status_id" required defaultValue="">
            <option value="">Elige una situación</option>
            {states.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
          </select><span className="hint">No puedes poner «En uso» al crear. Usa el botón Coger en la ficha.</span></div>
        <div className="field"><label htmlFor="subzone_id">Subzona</label>
          <select id="subzone_id" name="subzone_id" defaultValue="">
            <option value="">Sin subzona</option>
            {subzones.map((s) => { const z = zoneMap.get(s.zone_id); const c = centers.find((x) => x.id === s.center_id); return <option key={s.id} value={s.id}>{s.code} · {s.name}{z ? ` (${z.code} · ${z.name})` : ""}{c ? ` — ${c.code}` : ""}</option>; })}
          </select><span className="hint">La subzona debe ser del mismo centro que la máquina.</span></div>
        <div className="field"><label htmlFor="brand">Marca</label><input id="brand" name="brand" type="text" /></div>
        <div className="field"><label htmlFor="model">Modelo</label><input id="model" name="model" type="text" /></div>
        <div className="field"><label htmlFor="serial_number">Número de serie</label><input id="serial_number" name="serial_number" type="text" /></div>
        <div className="field"><label htmlFor="purchase_date">Fecha de compra</label><input id="purchase_date" name="purchase_date" type="date" /></div>
        <div className="field"><label htmlFor="next_maintenance_date">Próximo mantenimiento</label><input id="next_maintenance_date" name="next_maintenance_date" type="date" /></div>
        <div className="field"><label htmlFor="use_notes">Uso</label><input id="use_notes" name="use_notes" type="text" placeholder="Para qué se usa esta máquina" /></div>
        <div className="field"><label htmlFor="photo">Foto</label><input id="photo" name="photo" type="file" accept="image/*" /></div>
        <div className="field full"><label htmlFor="notes">Notas</label><textarea id="notes" name="notes" /></div>
        <label className="check"><input type="checkbox" name="active" defaultChecked /> Máquina activa</label>
      </div>
      <div className="form-actions"><button className="btn" type="submit">Crear máquina</button><Link className="btn btn-secondary" href="/control-maquinaria?tab=maquinaria">Cancelar</Link></div>
      </form></div>
    </>
  );
}
