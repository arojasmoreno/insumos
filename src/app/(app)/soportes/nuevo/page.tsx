import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import { createSupportAction } from "@/app/actions/locations";

export default async function NewSupportPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/soportes?error=" + encodeURIComponent("No tienes permiso para crear soportes."));
  return (
    <>
      <div className="page-head"><div><h1>Nuevo soporte</h1><p>Es común para todos los centros. El código y el nombre son obligatorios.</p></div></div>
      <Flash error={params.error} />
      <div className="card"><form action={createSupportAction}><div className="form-grid">
        <div className="field"><label htmlFor="code">Código *</label><input id="code" name="code" type="text" placeholder="SOP-PAPELERA" required /></div>
        <div className="field"><label htmlFor="name">Nombre *</label><input id="name" name="name" type="text" placeholder="Papelera" required /></div>
        <div className="field full"><label htmlFor="description">Descripción</label><input id="description" name="description" type="text" /></div>
        <label className="check"><input type="checkbox" name="active" defaultChecked /> Soporte activo</label>
      </div>
      <div className="form-actions"><button className="btn" type="submit">Crear soporte</button><Link className="btn btn-secondary" href="/soportes">Cancelar</Link></div>
      </form></div>
    </>
  );
}
