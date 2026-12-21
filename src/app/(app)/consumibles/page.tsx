import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import { deleteConsumableAction } from "@/app/actions/locations";
import type { ConsumableType } from "@/lib/types";

export default async function ConsumablesPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/?error=" + encodeURIComponent("No tienes permiso para ver los consumibles."));
  const items = db.prepare("SELECT * FROM consumable_types ORDER BY active DESC, name").all() as ConsumableType[];
  const counts = db.prepare("SELECT consumable_type_id, COUNT(*) AS total FROM consumption_points GROUP BY consumable_type_id").all() as { consumable_type_id: number; total: number }[];
  const countMap = new Map(counts.map((r) => [r.consumable_type_id, r.total]));
  return (
    <>
      <div className="page-head"><div><h1>Tipos de consumible</h1><p>Lista común para todos los centros. Ejemplos: papel WC, papel secamanos, bolsa de basura.</p></div><Link className="btn" href="/consumibles/nuevo">+ Nuevo tipo</Link></div>
      <Flash ok={params.ok} error={params.error} />
      <div className="table-wrap">
        {items.length === 0 ? <p className="empty">No hay tipos de consumible. Crea el primero con «+ Nuevo tipo».</p> : (
          <table><thead><tr><th>Tipo de consumible</th><th>Descripción</th><th>Unidad</th><th>Puntos</th><th>Estado</th><th /></tr></thead><tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td><strong>{item.name}</strong><div className="muted">{item.code}</div></td>
                <td>{item.description || <span className="muted">—</span>}</td>
                <td>{item.unit}</td>
                <td>{countMap.get(item.id) ?? 0}</td>
                <td><span className={item.active ? "badge on" : "badge off"}>{item.active ? "Activo" : "Inactivo"}</span></td>
                <td className="actions"><Link href={`/consumibles/${item.id}/editar`}>Editar</Link>
                  {user.role === "admin" && !(countMap.get(item.id) ?? 0) ? (<form action={deleteConsumableAction}><input type="hidden" name="id" value={item.id} /><ConfirmButton message={`¿Borrar el tipo de consumible ${item.name}?`} /></form>) : null}
                </td>
              </tr>
            ))}
          </tbody></table>
        )}
      </div>
    </>
  );
}
