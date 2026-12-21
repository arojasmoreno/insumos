import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import { deleteSupportAction } from "@/app/actions/locations";
import type { Support } from "@/lib/types";

export default async function SupportsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/?error=" + encodeURIComponent("No tienes permiso para ver los soportes."));
  const supports = db.prepare("SELECT * FROM supports ORDER BY active DESC, name").all() as Support[];
  const counts = db.prepare("SELECT support_id, COUNT(*) AS total FROM consumption_points GROUP BY support_id").all() as { support_id: number; total: number }[];
  const countMap = new Map(counts.map((r) => [r.support_id, r.total]));
  return (
    <>
      <div className="page-head"><div><h1>Soportes</h1><p>Lista común para todos los centros. Ejemplos: papelera, jabonera, portarrollos WC.</p></div><Link className="btn" href="/soportes/nuevo">+ Nuevo soporte</Link></div>
      <Flash ok={params.ok} error={params.error} />
      <div className="table-wrap">
        {supports.length === 0 ? <p className="empty">No hay soportes. Crea el primero con «+ Nuevo soporte».</p> : (
          <table><thead><tr><th>Soporte</th><th>Descripción</th><th>Puntos</th><th>Estado</th><th /></tr></thead><tbody>
            {supports.map((s) => (
              <tr key={s.id}>
                <td><strong>{s.name}</strong><div className="muted">{s.code}</div></td>
                <td>{s.description || <span className="muted">—</span>}</td>
                <td>{countMap.get(s.id) ?? 0}</td>
                <td><span className={s.active ? "badge on" : "badge off"}>{s.active ? "Activo" : "Inactivo"}</span></td>
                <td className="actions"><Link href={`/soportes/${s.id}/editar`}>Editar</Link>
                  {user.role === "admin" && !(countMap.get(s.id) ?? 0) ? (<form action={deleteSupportAction}><input type="hidden" name="id" value={s.id} /><ConfirmButton message={`¿Borrar el soporte ${s.name}?`} /></form>) : null}
                </td>
              </tr>
            ))}
          </tbody></table>
        )}
      </div>
    </>
  );
}
