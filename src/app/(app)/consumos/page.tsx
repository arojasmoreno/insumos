import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, centerScope, centerPlaceholders } from "@/lib/auth";
import Flash from "@/components/Flash";
import type { ConsumptionLog } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ConsumptionsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; centro?: string; punto?: string }> }) {
  const params = await searchParams;
  const pointId = params.punto ? Number(params.punto) : null;
  const user = await requireUser();
  if (user.role === "user") redirect("/?error=" + encodeURIComponent("No tienes permiso para ver los consumos."));

  const scope = centerScope(user);
  const requested = params.centro ? Number(params.centro) : null;
  const where: string[] = [];
  const args: unknown[] = [];
  if (pointId) {
    where.push("cl.point_id = ?");
    args.push(pointId);
  }
  if (requested && (scope === null || scope.includes(requested))) {
    where.push("cl.center_id = ?");
    args.push(requested);
  } else if (scope !== null) {
    if (scope.length === 0) where.push("1 = 0");
    else {
      where.push(`cl.center_id IN (${centerPlaceholders(scope)})`);
      args.push(...scope);
    }
  }
  const rows = db
    .prepare(
      `SELECT cl.*, p.code AS point_code, p.name AS point_name,
              c.code AS center_code, c.name AS center_name,
              m.code AS material_code, m.name AS material_name, m.unit AS material_unit, m.price AS material_price,
              u.name AS user_name
         FROM consumption_log cl
         JOIN consumption_points p ON p.id = cl.point_id
         JOIN centers c ON c.id = cl.center_id
         LEFT JOIN materials m ON m.id = cl.material_id
         LEFT JOIN users u ON u.id = cl.user_id
        ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
        ORDER BY cl.created_at DESC, cl.id DESC LIMIT 300`
    )
    .all(...args) as ConsumptionLog[];
  const totalCost = rows.reduce(
    (sum, row) => sum + (row.material_price != null ? row.quantity * row.material_price : 0),
    0
  );
  const anyPrice = rows.some((row) => row.material_price != null);
  const station = pointId
    ? (db.prepare("SELECT id, code, name FROM consumption_points WHERE id = ?").get(pointId) as { id: number; code: string; name: string } | undefined)
    : undefined;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Consumos</h1>
          <p>
            Historial de los consumos hechos en las estaciones de consumo. Cada consumo resta 1 unidad del stock del artículo.
            {station ? <> Mostrando solo la estación <strong>{station.code} · {station.name || "Sin nombre"}</strong>.</> : null}
          </p>
        </div>
        <div className="inline">
          {pointId ? <Link className="btn btn-secondary" href="/consumos">Ver todos los consumos</Link> : null}
          <Link className="btn btn-secondary" href="/puntos">🖥 Estaciones de consumo</Link>
        </div>
      </div>
      <Flash ok={params.ok} error={params.error} />

      <div className="table-wrap">
        {rows.length === 0 ? (
          <p className="empty">{pointId ? "Esta estación todavía no tiene consumos registrados." : "Todavía no hay consumos registrados."}</p>
        ) : (
          <table>
            <thead>
              <tr><th>Fecha</th><th>Estación</th><th>Centro</th><th>Artículo</th><th>Cantidad</th><th>Coste</th><th>Quién</th></tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.created_at.slice(0, 16)}</td>
                  <td>
                    <strong>{row.point_name || row.point_code}</strong>
                    <div className="muted">{row.point_code}</div>
                  </td>
                  <td>{row.center_name}</td>
                  <td>
                    {row.material_name ? (
                      <>
                        <strong>{row.material_name}</strong>
                        <div className="muted">{row.material_code}</div>
                      </>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td><strong>-{row.quantity}</strong> {row.material_unit ?? ""}</td>
                  <td>
                    {row.material_price != null ? (
                      <strong>{(row.quantity * row.material_price).toFixed(2).replace(".", ",")} €</strong>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td>{row.user_name || <span className="muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="muted" style={{ marginTop: 12 }}>
        Se muestran los 300 consumos más recientes.{pointId ? " Filtro: una estación." : ""}{" "}
        {anyPrice
          ? `Coste de los consumos mostrados, según el precio de cada artículo: ${totalCost.toFixed(2).replace(".", ",")} €.`
          : "Añade el precio de los artículos en Materiales para ver el coste."}
      </p>
    </>
  );
}
