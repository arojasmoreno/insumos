import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import { updateSupportAction } from "@/app/actions/locations";
import type { Support } from "@/lib/types";

export default async function EditSupportPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/soportes?error=" + encodeURIComponent("No tienes permiso para editar soportes."));
  const support = db.prepare("SELECT * FROM supports WHERE id = ?").get(Number(id)) as Support | undefined;
  if (!support) redirect("/soportes?error=" + encodeURIComponent("Soporte no encontrado."));
  return (
    <>
      <div className="page-head"><div><h1>Editar soporte</h1><p>{support.name}</p></div></div>
      <Flash error={query.error} />
      <div className="card"><form action={updateSupportAction}><input type="hidden" name="id" value={support.id} /><div className="form-grid">
        <div className="field"><label htmlFor="code">Código *</label><input id="code" name="code" type="text" defaultValue={support.code} required /></div>
        <div className="field"><label htmlFor="name">Nombre *</label><input id="name" name="name" type="text" defaultValue={support.name} required /></div>
        <div className="field full"><label htmlFor="description">Descripción</label><input id="description" name="description" type="text" defaultValue={support.description} /></div>
        <label className="check"><input type="checkbox" name="active" defaultChecked={support.active === 1} /> Soporte activo</label>
      </div>
      <div className="form-actions"><button className="btn" type="submit">Guardar cambios</button><Link className="btn btn-secondary" href="/soportes">Cancelar</Link></div>
      </form></div>
    </>
  );
}
