import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import { createMachineStateAction } from "@/app/actions/machines";

export default async function NewMachineStatePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/estados-maquina?error=" + encodeURIComponent("No tienes permiso para crear situaciones."));
  return (
    <>
      <div className="page-head"><div><h1>Nueva situación</h1><p>Es común para todos los centros. El código y el nombre son obligatorios.</p></div></div>
      <Flash error={params.error} />
      <div className="card"><form action={createMachineStateAction}><div className="form-grid">
        <div className="field"><label htmlFor="code">Código *</label><input id="code" name="code" type="text" placeholder="ACTIVA" required /></div>
        <div className="field"><label htmlFor="name">Nombre *</label><input id="name" name="name" type="text" placeholder="Activa" required /></div>
        <div className="field full"><label htmlFor="description">Descripción</label><input id="description" name="description" type="text" /></div>
        <label className="check"><input type="checkbox" name="blocks_use" /> No permite el uso (bloquea coger la máquina)</label>
        <label className="check"><input type="checkbox" name="active" defaultChecked /> Situación activa</label>
      </div>
      <div className="form-actions"><button className="btn" type="submit">Crear situación</button><Link className="btn btn-secondary" href="/estados-maquina">Cancelar</Link></div>
      </form></div>
    </>
  );
}
