import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, canAccessCenter } from "@/lib/auth";
import { visibleCenters } from "@/lib/locations";
import { getMachine, canSeeCenter } from "@/lib/machines";
import Flash from "@/components/Flash";
import { updateMachineAction, removeMachinePhotoAction } from "@/app/actions/machines";

export default async function EditMachinePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/control-maquinaria?tab=maquinaria&error=" + encodeURIComponent("No tienes permiso para editar máquinas."));
  const machine = getMachine(Number(id));
  if (!machine) redirect("/control-maquinaria?tab=maquinaria&error=" + encodeURIComponent("Máquina no encontrada."));
  if (!canSeeCenter(user, machine.center_id)) redirect("/control-maquinaria?tab=maquinaria&error=" + encodeURIComponent("Esta máquina no pertenece a tu centro."));
  canAccessCenter(user, machine.center_id);

  const centers = visibleCenters(user);
  const types = db.prepare("SELECT id, code, name FROM machine_types WHERE active = 1 ORDER BY name").all() as { id: number; code: string; name: string }[];
  const states = db.prepare("SELECT id, code, name FROM machine_states WHERE active = 1 ORDER BY name").all() as { id: number; code: string; name: string }[];
  const subzones = db.prepare("SELECT id, zone_id, code, name FROM subzones WHERE center_id = ? AND active = 1 ORDER BY code").all(machine.center_id) as { id: number; zone_id: number; code: string; name: string }[];
  const zones = db.prepare("SELECT id, code, name FROM zones").all() as { id: number; code: string; name: string }[];
  const zoneMap = new Map(zones.map((z) => [z.id, z]));

  return (
    <>
      <div className="page-head"><div><h1>Editar máquina</h1><p>{machine.code} · {machine.type_name}</p></div></div>
      <Flash error={query.error} />
      {machine.photo_path ? (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="field-label">Foto actual</div>
          <img src={`/api/machine-photo/${machine.id}`} alt={`Foto de ${machine.code}`} style={{ maxWidth: 320, width: "100%", borderRadius: 10, marginTop: 8 }} />
          <form action={removeMachinePhotoAction} style={{ marginTop: 8 }}>
            <input type="hidden" name="id" value={machine.id} />
            <button className="btn btn-danger btn-sm" type="submit">Borrar foto</button>
          </form>
        </div>
      ) : null}
      <div className="card"><form action={updateMachineAction} encType="multipart/form-data"><input type="hidden" name="id" value={machine.id} /><div className="form-grid">
        {user.role === "admin" ? (
          <div className="field"><label htmlFor="center_id">Centro *</label>
            <select id="center_id" name="center_id" defaultValue={machine.center_id} required>
              {centers.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
            </select><span className="hint">No puedes mover la máquina a otro centro mientras está prestada.</span></div>
        ) : null}
        <div className="field"><label htmlFor="code">Código *</label><input id="code" name="code" type="text" defaultValue={machine.code} required /></div>
        <div className="field"><label htmlFor="machine_type_id">Tipo de maquinaria *</label>
          <select id="machine_type_id" name="machine_type_id" defaultValue={machine.machine_type_id} required>
            {types.map((t) => <option key={t.id} value={t.id}>{t.code} · {t.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="status_id">Situación *</label>
          <select id="status_id" name="status_id" defaultValue={machine.status_id} required>
            {states.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
          </select><span className="hint">Solo cambia la situación si es necesario. Coger y devolver ponen la situación bien.</span></div>
        <div className="field"><label htmlFor="subzone_id">Subzona</label>
          <select id="subzone_id" name="subzone_id" defaultValue={machine.subzone_id ?? ""}>
            <option value="">Sin subzona</option>
            {subzones.map((s) => { const z = zoneMap.get(s.zone_id); return <option key={s.id} value={s.id}>{s.code} · {s.name}{z ? ` (${z.code} · ${z.name})` : ""}</option>; })}
          </select></div>
        <div className="field"><label htmlFor="brand">Marca</label><input id="brand" name="brand" type="text" defaultValue={machine.brand} /></div>
        <div className="field"><label htmlFor="model">Modelo</label><input id="model" name="model" type="text" defaultValue={machine.model} /></div>
        <div className="field"><label htmlFor="serial_number">Número de serie</label><input id="serial_number" name="serial_number" type="text" defaultValue={machine.serial_number} /></div>
        <div className="field"><label htmlFor="purchase_date">Fecha de compra</label><input id="purchase_date" name="purchase_date" type="date" defaultValue={machine.purchase_date} /></div>
        <div className="field"><label htmlFor="next_maintenance_date">Próximo mantenimiento</label><input id="next_maintenance_date" name="next_maintenance_date" type="date" defaultValue={machine.next_maintenance_date} /></div>
        <div className="field"><label htmlFor="use_notes">Uso</label><input id="use_notes" name="use_notes" type="text" defaultValue={machine.use_notes} /></div>
        <div className="field"><label htmlFor="photo">Nueva foto</label><input id="photo" name="photo" type="file" accept="image/*" /><span className="hint">Si subes una foto nueva, se borra la anterior.</span></div>
        <div className="field full"><label htmlFor="notes">Notas</label><textarea id="notes" name="notes" defaultValue={machine.notes} /></div>
        <label className="check"><input type="checkbox" name="active" defaultChecked={machine.active === 1} /> Máquina activa</label>
      </div>
      <div className="form-actions"><button className="btn" type="submit">Guardar cambios</button><Link className="btn btn-secondary" href={`/maquinas/${machine.id}`}>Cancelar</Link></div>
      </form></div>
    </>
  );
}
