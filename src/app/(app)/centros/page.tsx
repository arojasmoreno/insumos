import Link from "next/link";
import { db } from "@/lib/db";
import { centerScope, centerPlaceholders, requireUser } from "@/lib/auth";
import { parsePhones, type Center } from "@/lib/types";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import { deleteCenterAction } from "@/app/actions/centers";

export default async function CentersPage({
  searchParams
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  const scope = centerScope(user);

  const centers = (
    scope === null
      ? db.prepare("SELECT * FROM centers ORDER BY code").all()
      : scope.length
        ? db.prepare(`SELECT * FROM centers WHERE id IN (${centerPlaceholders(scope)}) ORDER BY code`).all(...scope)
        : []
  ) as Center[];

  const counts = db
    .prepare("SELECT center_id, COUNT(*) AS total FROM operators GROUP BY center_id")
    .all() as { center_id: number; total: number }[];
  const countMap = new Map(counts.map((row) => [row.center_id, row.total]));

  const canCreate = user.role === "admin";

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{user.role === "user" ? "Mis centros" : "Centros de trabajo"}</h1>
          <p>Código, nombre, dirección, persona de contacto y teléfonos.</p>
        </div>
        {canCreate ? (
          <Link className="btn" href="/centros/nuevo">
            + Nuevo centro
          </Link>
        ) : null}
      </div>

      <Flash ok={params.ok} error={params.error} />

      <div className="table-wrap">
        {centers.length === 0 ? (
          <p className="empty">No hay centros para mostrar.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Código</th>
                <th>Nombre</th>
                <th>Dirección</th>
                <th>Contacto</th>
                <th>Teléfonos</th>
                <th>Operarios</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {centers.map((center) => {
                const canEdit = user.role === "admin" || (scope !== null && scope.includes(center.id));
                return (
                  <tr key={center.id}>
                    <td>
                      <strong>{center.code}</strong>
                    </td>
                    <td>{center.name}</td>
                    <td>{center.address || <span className="muted">—</span>}</td>
                    <td>{center.contact_name || <span className="muted">—</span>}</td>
                    <td>
                      {parsePhones(center.phones).length > 0 ? (
                        parsePhones(center.phones).join(" · ")
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>{countMap.get(center.id) ?? 0}</td>
                    <td className="actions">
                      {canEdit ? <Link href={`/centros/${center.id}/editar`}>Editar</Link> : null}
                      {user.role === "admin" ? (
                        <form action={deleteCenterAction}>
                          <input type="hidden" name="id" value={center.id} />
                          <ConfirmButton
                            message={`¿Borrar el centro ${center.code}? También se borrarán sus operarios y formularios.`}
                          />
                        </form>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {user.role !== "admin" ? (
        <p className="muted" style={{ marginTop: 14 }}>
          Solo un administrador puede crear o borrar centros.
        </p>
      ) : null}
    </>
  );
}
