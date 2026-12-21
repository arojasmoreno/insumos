import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import { deleteTrainingTypeAction } from "@/app/actions/trainings";
import { validityLabel } from "@/lib/trainings";
import { TRAINING_CATEGORY_LABEL } from "@/lib/types";
import type { TrainingType } from "@/lib/types";

export default async function TrainingCatalogPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/?error=" + encodeURIComponent("Los usuarios no gestionan el catálogo de formaciones."));
  const types = db.prepare("SELECT * FROM training_types ORDER BY active DESC, category, name").all() as TrainingType[];
  const counts = db.prepare("SELECT training_type_id, COUNT(*) AS total FROM operator_trainings GROUP BY training_type_id").all() as { training_type_id: number; total: number }[];
  const countMap = new Map(counts.map((r) => [r.training_type_id, r.total]));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Formaciones, carnets y revisiones</h1>
          <p>Catálogo común para todos los centros. Fija el tiempo de validez de cada ítem.</p>
        </div>
        <Link className="btn" href="/formaciones-catalogo/nuevo">+ Nueva formación</Link>
      </div>
      <Flash ok={params.ok} error={params.error} />
      <div className="table-wrap">
        {types.length === 0 ? (
          <p className="empty">No hay formaciones. Crea la primera con «+ Nueva formación».</p>
        ) : (
          <table>
            <thead><tr><th>Formación</th><th>Categoría</th><th>Validez</th><th>Descripción</th><th>Operarios</th><th>Estado</th><th /></tr></thead>
            <tbody>
              {types.map((t) => (
                <tr key={t.id}>
                  <td><strong>{t.name}</strong><div className="muted">{t.code}</div></td>
                  <td>{TRAINING_CATEGORY_LABEL[t.category]}</td>
                  <td>{validityLabel(t.validity_months)}</td>
                  <td>{t.description || <span className="muted">—</span>}</td>
                  <td>{countMap.get(t.id) ?? 0}</td>
                  <td><span className={t.active ? "badge on" : "badge off"}>{t.active ? "Activo" : "Inactivo"}</span></td>
                  <td className="actions">
                    <Link href={`/formaciones-catalogo/${t.id}/editar`}>Editar</Link>
                    {user.role === "admin" && !(countMap.get(t.id) ?? 0) ? (
                      <form action={deleteTrainingTypeAction}>
                        <input type="hidden" name="id" value={t.id} />
                        <ConfirmButton message={`¿Borrar la formación ${t.name}?`} />
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
