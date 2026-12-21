import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import { updateMachineTypeAction } from "@/app/actions/machines";
import type { MachineType } from "@/lib/types";

export default async function EditMachineTypePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/tipos-maquina?error=" + encodeURIComponent("No tienes permiso para editar tipos de maquinaria."));
  const item = db.prepare("SELECT * FROM machine_types WHERE id = ?").get(Number(id)) as MachineType | undefined;
  if (!item) redirect("/tipos-maquina?error=" + encodeURIComponent("Tipo de maquinaria no encontrado."));
  return (
    <>
      <div className="page-head"><div><h1>Editar tipo de maquinaria</h1><p>{item.name}</p></div></div>
      <Flash error={query.error} />
      <div className="card"><form action={updateMachineTypeAction}><input type="hidden" name="id" value={item.id} /><div className="form-grid">
        <div className="field"><label htmlFor="code">Código *</label><input id="code" name="code" type="text" defaultValue={item.code} required /></div>
        <div className="field"><label htmlFor="name">Nombre *</label><input id="name" name="name" type="text" defaultValue={item.name} required /></div>
        <div className="field full"><label htmlFor="description">Descripción</label><input id="description" name="description" type="text" defaultValue={item.description} /></div>
        <label className="check"><input type="checkbox" name="active" defaultChecked={item.active === 1} /> Tipo activo</label>
      </div>
      <div className="form-actions"><button className="btn" type="submit">Guardar cambios</button><Link className="btn btn-secondary" href="/tipos-maquina">Cancelar</Link></div>
      </form></div>
    </>
  );
}
