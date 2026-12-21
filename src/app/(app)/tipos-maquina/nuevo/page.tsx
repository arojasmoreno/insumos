import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import { createMachineTypeAction } from "@/app/actions/machines";

export default async function NewMachineTypePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/tipos-maquina?error=" + encodeURIComponent("No tienes permiso para crear tipos de maquinaria."));
  return (
    <>
      <div className="page-head"><div><h1>Nuevo tipo de maquinaria</h1><p>Es común para todos los centros. El código y el nombre son obligatorios.</p></div></div>
      <Flash error={params.error} />
      <div className="card"><form action={createMachineTypeAction}><div className="form-grid">
        <div className="field"><label htmlFor="code">Código *</label><input id="code" name="code" type="text" placeholder="TM-ROTATIVA" required /></div>
        <div className="field"><label htmlFor="name">Nombre *</label><input id="name" name="name" type="text" placeholder="Rotativa" required /></div>
        <div className="field full"><label htmlFor="description">Descripción</label><input id="description" name="description" type="text" /></div>
        <label className="check"><input type="checkbox" name="active" defaultChecked /> Tipo activo</label>
      </div>
      <div className="form-actions"><button className="btn" type="submit">Crear tipo</button><Link className="btn btn-secondary" href="/tipos-maquina">Cancelar</Link></div>
      </form></div>
    </>
  );
}
