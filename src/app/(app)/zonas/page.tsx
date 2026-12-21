import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, assignedCenterIds } from "@/lib/auth";
import { scopedRows, visibleCenters } from "@/lib/locations";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import { deleteZoneAction } from "@/app/actions/locations";
import type { Zone } from "@/lib/types";

export default async function ZonesPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; centro?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/?error=" + encodeURIComponent("No tienes permiso para ver las zonas."));
  const filter = params.centro ? Number(params.centro) : null;
  const scope = user.role === "admin" ? null : assignedCenterIds(user);
  const useFilter = filter && (scope === null || scope.includes(filter)) ? filter : null;
  const zones = scopedRows<Zone>(user, "SELECT * FROM zones", useFilter).sort((a, b) => a.code.localeCompare(b.code));
  const centers = visibleCenters(user);
  const centerMap = new Map(centers.map((c) => [c.id, c]));
  const subCounts = db.prepare("SELECT zone_id, COUNT(*) AS total FROM subzones GROUP BY zone_id").all() as { zone_id: number; total: number }[];
  const subMap = new Map(subCounts.map((r) => [r.zone_id, r.total]));
  const pointCounts = db.prepare("SELECT s.zone_id AS zone_id, COUNT(*) AS total FROM consumption_points p JOIN subzones s ON s.id = p.subzone_id GROUP BY s.zone_id").all() as { zone_id: number; total: number }[];
  const pointMap = new Map(pointCounts.map((r) => [r.zone_id, r.total]));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Zonas</h1>
          <p>Cada centro se divide en zonas. Cada zona tiene subzonas. Los administradores de centro solo ven sus centros.</p>
        </div>
        <Link className="btn" href="/zonas/nueva">+ Nueva zona</Link>
      </div>
      <Flash ok={params.ok} error={params.error} />
      {centers.length > 1 ? (
        <form method="get" className="inline" style={{ marginBottom: 16 }}>
          <label htmlFor="centro">Filtrar por centro</label>
          <select id="centro" name="centro" defaultValue={useFilter ? String(useFilter) : ""} style={{ maxWidth: 260 }}>
            <option value="">Todos los centros</option>
            {centers.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
          </select>
          <button className="btn btn-secondary btn-sm" type="submit">Filtrar</button>
        </form>
      ) : null}
      <div className="table-wrap">
        {zones.length === 0 ? <p className="empty">No hay zonas. Crea la primera con «+ Nueva zona».</p> : (
          <table>
            <thead><tr><th>Zona</th><th>Centro</th><th>Subzonas</th><th>Puntos</th><th>Estado</th><th /></tr></thead>
            <tbody>
              {zones.map((zone) => {
                const center = centerMap.get(zone.center_id);
                return (
                  <tr key={zone.id}>
                    <td><strong>{zone.name}</strong><div className="muted">{zone.code}{zone.description ? ` · ${zone.description}` : ""}</div></td>
                    <td>{center ? `${center.code} · ${center.name}` : "—"}</td>
                    <td>{subMap.get(zone.id) ?? 0}</td>
                    <td>{pointMap.get(zone.id) ?? 0}</td>
                    <td><span className={zone.active ? "badge on" : "badge off"}>{zone.active ? "Activo" : "Inactivo"}</span></td>
                    <td className="actions">
                      <Link href={`/zonas/${zone.id}/editar`}>Editar</Link>
                      <form action={deleteZoneAction}><input type="hidden" name="id" value={zone.id} /><ConfirmButton message={`¿Borrar la zona ${zone.name}? Se borrarán también sus subzonas y puntos.`} /></form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
