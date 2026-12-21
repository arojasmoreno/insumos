import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, assignedCenterIds } from "@/lib/auth";
import { scopedRows, visibleCenters } from "@/lib/locations";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import { deleteSubzoneAction } from "@/app/actions/locations";
import type { Subzone } from "@/lib/types";

export default async function SubzonesPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; centro?: string; zona?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/?error=" + encodeURIComponent("No tienes permiso para ver las subzonas."));
  const filterCenter = params.centro ? Number(params.centro) : null;
  const filterZone = params.zona ? Number(params.zona) : null;
  const scope = user.role === "admin" ? null : assignedCenterIds(user);
  const useCenter = filterCenter && (scope === null || scope.includes(filterCenter)) ? filterCenter : null;
  let subzones = scopedRows<Subzone>(user, "SELECT * FROM subzones", useCenter);
  if (filterZone) subzones = subzones.filter((s) => s.zone_id === filterZone);
  const centers = visibleCenters(user);
  const zones = scopedRows<{ id: number; center_id: number; code: string; name: string }>(user, "SELECT id, center_id, code, name FROM zones", useCenter);
  const zoneMap = new Map(zones.map((z) => [z.id, z]));
  const sortedZones = [...zones].sort((a, b) => a.code.localeCompare(b.code));
  subzones.sort((a, b) => {
    const za = zoneMap.get(a.zone_id)?.code ?? "";
    const zb = zoneMap.get(b.zone_id)?.code ?? "";
    return `${za}${a.code}`.localeCompare(`${zb}${b.code}`);
  });
  const pointCounts = db.prepare("SELECT subzone_id, COUNT(*) AS total FROM consumption_points GROUP BY subzone_id").all() as { subzone_id: number; total: number }[];
  const pointMap = new Map(pointCounts.map((r) => [r.subzone_id, r.total]));

  return (
    <>
      <div className="page-head"><div><h1>Subzonas</h1><p>Una subzona está dentro de una zona. En cada subzona hay puntos de consumo.</p></div><Link className="btn" href="/subzonas/nueva">+ Nueva subzona</Link></div>
      <Flash ok={params.ok} error={params.error} />
      {centers.length > 1 || zones.length > 1 ? (
        <form method="get" className="inline" style={{ marginBottom: 16 }}>
          {centers.length > 1 ? (<><label htmlFor="centro">Centro</label><select id="centro" name="centro" defaultValue={useCenter ? String(useCenter) : ""} style={{ maxWidth: 220 }}><option value="">Todos</option>{centers.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></>) : null}
          <label htmlFor="zona">Zona</label>
          <select id="zona" name="zona" defaultValue={filterZone ? String(filterZone) : ""} style={{ maxWidth: 220 }}>
            <option value="">Todas</option>
            {sortedZones.map((z) => <option key={z.id} value={z.id}>{z.code} · {z.name}</option>)}
          </select>
          <button className="btn btn-secondary btn-sm" type="submit">Filtrar</button>
        </form>
      ) : null}
      <div className="table-wrap">
        {subzones.length === 0 ? <p className="empty">No hay subzonas. Crea la primera con «+ Nueva subzona».</p> : (
          <table><thead><tr><th>Subzona</th><th>Zona</th><th>Centro</th><th>Puntos</th><th>Estado</th><th /></tr></thead><tbody>
            {subzones.map((s) => {
              const center = centers.find((c) => c.id === s.center_id);
              const zone = zoneMap.get(s.zone_id);
              return (<tr key={s.id}>
                <td><strong>{s.name}</strong><div className="muted">{s.code}{s.description ? ` · ${s.description}` : ""}</div></td>
                <td>{zone ? `${zone.code} · ${zone.name}` : "—"}</td>
                <td>{center ? `${center.code} · ${center.name}` : "—"}</td>
                <td>{pointMap.get(s.id) ?? 0}</td>
                <td><span className={s.active ? "badge on" : "badge off"}>{s.active ? "Activo" : "Inactivo"}</span></td>
                <td className="actions"><Link href={`/subzonas/${s.id}/editar`}>Editar</Link><form action={deleteSubzoneAction}><input type="hidden" name="id" value={s.id} /><ConfirmButton message={`¿Borrar la subzona ${s.name}? Se borrarán también sus puntos.`} /></form></td>
              </tr>);
            })}
          </tbody></table>
        )}
      </div>
    </>
  );
}
