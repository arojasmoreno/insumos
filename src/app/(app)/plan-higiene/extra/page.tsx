import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, centerScope } from "@/lib/auth";
import { visibleCenters } from "@/lib/locations";
import Flash from "@/components/Flash";
import { HYGIENE_TASK_SELECT, isExtraTask } from "@/lib/hygiene";
import type { HygieneTask } from "@/lib/types";
import { HYGIENE_SHIFT_LABEL } from "@/lib/types";

export default async function HygieneExtraPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; centro?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/?error=" + encodeURIComponent("Los usuarios no gestionan el plan de higiene."));

  const centers = visibleCenters(user);
  const scope = centerScope(user);
  const requested = params.centro ? Number(params.centro) : null;
  const centerId = requested && (scope === null || scope.includes(requested)) ? requested : centers[0]?.id ?? null;

  const allTasks = centerId
    ? (db.prepare(HYGIENE_TASK_SELECT + " WHERE t.center_id = ? AND t.active = 1 ORDER BY f.sort_order, t.shift, t.title").all(centerId) as HygieneTask[])
    : [];
  const extra = allTasks.filter((t) => isExtraTask(t));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Tabla Extra</h1>
          <p>Tareas con frecuencia superior a mensual: bimestrales, trimestrales, cuatrimestrales, semestrales, cada 8 meses, anuales y bianuales.</p>
        </div>
        <Link className="btn btn-secondary" href="/plan-higiene">Ver todo el plan</Link>
      </div>

      <Flash ok={params.ok} error={params.error} />

      <div className="card" style={{ marginBottom: 16 }}>
        <form method="get" className="inline">
          <label htmlFor="centro">Centro</label>
          <select id="centro" name="centro" defaultValue={centerId ? String(centerId) : ""} style={{ maxWidth: 300 }}>
            <option value="">Todos los centros visibles</option>
            {centers.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
          </select>
          <button className="btn btn-secondary btn-sm" type="submit">Filtrar</button>
        </form>
        <p className="muted" style={{ marginTop: 8 }}>{extra.length} tareas en esta tabla.</p>
      </div>

      <div className="table-wrap">
        {extra.length === 0 ? (
          <p className="empty">No hay tareas superiores a mensual en este centro.</p>
        ) : (
          <table>
            <thead><tr><th>Tarea</th><th>Frecuencia</th><th>Turno</th><th>Cliente / centro</th><th>Zona / subzona</th><th>Elemento</th><th>Tiempo</th><th>Horas semana</th><th>Última fecha</th><th>Próxima fecha</th><th /></tr></thead>
            <tbody>
              {extra.map((t) => (
                <tr key={t.id}>
                  <td><strong>{t.title}</strong>{t.code ? <div className="muted">{t.code}</div> : null}</td>
                  <td><span className="badge warn">{t.frequency_code}</span> {t.frequency_name}</td>
                  <td>{HYGIENE_SHIFT_LABEL[t.shift]}</td>
                  <td>{t.center_code} · {t.center_name}</td>
                  <td>{[t.zone, t.subzone].filter(Boolean).join(" / ") || <span className="muted">—</span>}</td>
                  <td>{t.element || <span className="muted">—</span>}</td>
                  <td>{t.estimated_minutes ? `${t.estimated_minutes} min` : <span className="muted">—</span>}</td>
                  <td>{t.hours_week ? `${t.hours_week} h` : <span className="muted">—</span>}</td>
                  <td>{t.last_date || <span className="muted">—</span>}</td>
                  <td>{t.next_date || <span className="muted">—</span>}</td>
                  <td className="actions"><Link href={`/plan-higiene/${t.id}/editar`}>Editar</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
