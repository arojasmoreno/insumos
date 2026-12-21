import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import { updateMachineStateAction } from "@/app/actions/machines";
import type { MachineState } from "@/lib/types";

export default async function EditMachineStatePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/estados-maquina?error=" + encodeURIComponent("No tienes permiso para editar situaciones."));
  const item = db.prepare("SELECT * FROM machine_states WHERE id = ?").get(Number(id)) as MachineState | undefined;
  if (!item) redirect("/estados-maquina?error=" + encodeURIComponent("Situación no encontrada."));
  return (
    <>
      <div className="page-head"><div><h1>Editar situación</h1><p>{item.name}</p></div></div>
      <Flash error={query.error} />
      <div className="card"><form action={updateMachineStateAction}><input type="hidden" name="id" value={item.id} /><div className="form-grid">
        <div className="field"><label htmlFor="code">Código *</label><input id="code" name="code" type="text" defaultValue={item.code} required /></div>
        <div className="field"><label htmlFor="name">Nombre *</label><input id="name" name="name" type="text" defaultValue={item.name} required /></div>
        <div className="field full"><label htmlFor="description">Descripción</label><input id="description" name="description" type="text" defaultValue={item.description} /></div>
        <label className="check"><input type="checkbox" name="blocks_use" defaultChecked={item.blocks_use === 1} /> No permite el uso (bloquea coger la máquina)</label>
        <label className="check"><input type="checkbox" name="active" defaultChecked={item.active === 1} /> Situación activa</label>
      </div>
      <div className="form-actions"><button className="btn" type="submit">Guardar cambios</button><Link className="btn btn-secondary" href="/estados-maquina">Cancelar</Link></div>
      </form></div>
    </>
  );
}
