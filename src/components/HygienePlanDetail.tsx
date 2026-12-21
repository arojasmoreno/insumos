import Link from "next/link";
import HelpCard from "@/components/HelpCard";
import ConfirmButton from "@/components/ConfirmButton";
import HygieneImport from "@/components/HygieneImport";
import { HYGIENE_SHIFT_LABEL } from "@/lib/types";
import type { HygieneTask, Role } from "@/lib/types";
import { isExtraTask } from "@/lib/hygiene";
import { deleteHygieneTaskAction, generateHygieneMonthAction, savePlanAction } from "@/app/actions/hygiene";

const SHIFT_SHORT: Record<string, string> = { manana: "Día", tarde: "Tarde", noche: "Noche" };

function dash(value: string | number | null | undefined, suffix = "") {
  if (value === null || value === undefined || value === "") return <span className="muted">—</span>;
  return <>{value}{suffix}</>;
}

function TaskTable({
  rows,
  canManage,
  monthStats
}: {
  rows: HygieneTask[];
  canManage: boolean;
  monthStats: Map<number, { planned: number; done: number; lastMark: string }>;
}) {
  if (rows.length === 0) return <p className="empty">Sin tareas en el plan.</p>;
  return (
    <div className="table-wrap lint-plan-wrap">
      <table className="lint-plan-table">
        <thead>
          <tr>
            <th>Zona</th>
            <th>Subzona</th>
            <th>Tarea</th>
            <th>Elemento</th>
            <th>Tipo</th>
            <th>Tipo zona</th>
            <th>Frec. cálculo</th>
            <th>Frec. info</th>
            <th>Tiempo</th>
            <th>Factor</th>
            <th>Horas/sem</th>
            <th>Turno</th>
            <th>Auditable</th>
            <th>Inicio</th>
            <th>Última</th>
            <th>Próxima</th>
            <th>Días</th>
            <th>Hechas</th>
            <th>Última marca</th>
            {canManage ? <th /> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => {
            const stats = monthStats.get(t.id);
            return (
              <tr key={t.id}>
                <td className="hyg-nowrap"><strong>{t.zone || <span className="muted">—</span>}</strong></td>
                <td className="hyg-nowrap">{dash(t.subzone)}</td>
                <td className="hyg-task">
                  <strong>{t.title}</strong>
                  {t.code ? <div className="muted">{t.code}</div> : null}
                </td>
                <td>{dash(t.element)}</td>
                <td>
                  {dash(t.task_type)}
                  {t.zone_type ? null : null}
                </td>
                <td>{dash(t.zone_type)}</td>
                <td>{dash(t.frequency_days, " días")}</td>
                <td>{dash(t.frequency_info || t.frequency_code)}</td>
                <td>{t.estimated_minutes ? `${Math.round(t.estimated_minutes)} min` : <span className="muted">—</span>}</td>
                <td>{dash(t.factor)}</td>
                <td>{t.hours_week ? `${t.hours_week} h` : <span className="muted">—</span>}</td>
                <td className="hyg-nowrap">{SHIFT_SHORT[t.shift] ?? HYGIENE_SHIFT_LABEL[t.shift] ?? t.shift}</td>
                <td>{t.auditable === 1 ? <span className="badge warn">Sí</span> : <span className="muted">No</span>}</td>
                <td className="hyg-nowrap">{dash(t.start_date)}</td>
                <td className="hyg-nowrap">{dash(t.last_date)}</td>
                <td className="hyg-nowrap">{dash(t.next_date)}</td>
                <td>{stats?.planned ?? 0}</td>
                <td>{stats?.done ?? 0}</td>
                <td className="hyg-nowrap">{stats?.lastMark ? stats.lastMark : <span className="muted">—</span>}</td>
                {canManage ? (
                  <td className="actions">
                    <Link href={`/plan-higiene/${t.id}/editar`}>Editar</Link>
                    <form action={deleteHygieneTaskAction}>
                      <input type="hidden" name="id" value={t.id} />
                      <ConfirmButton message={`¿Borrar la tarea ${t.title}?`} />
                    </form>
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function HygienePlanDetail({
  tasks,
  plan,
  centerId,
  role,
  centerOptions,
  monthStats,
  monthLabelText,
  monthKeyValue,
  backFields
}: {
  tasks: HygieneTask[];
  plan?: { id: number; name: string; notes: string; active: number };
  centerId: number;
  role: Role;
  centerOptions: { id: number; code: string; name: string }[];
  monthStats: Map<number, { planned: number; done: number; lastMark: string }>;
  monthLabelText: string;
  monthKeyValue: string;
  backFields: { centro: string; mes: string; turno: string; vista: string };
}) {
  const canManage = role !== "user";
  const extraCount = tasks.filter((t) => isExtraTask(t)).length;
  const totalHours = tasks.reduce((sum, t) => sum + (t.hours_week ?? 0), 0);

  return (
    <>
      <HelpCard role={role} onlyIds={["hygiene"]} />

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>{plan?.name || "Plan de higiene"}</h2>
        <p className="muted" style={{ marginTop: 4 }}>
          {tasks.length} tareas activas · {extraCount} en la tabla Extra (mayor que mensual) · total {totalHours.toFixed(2)} h/semana ·{" "}
          {centerOptions.find((c) => c.id === centerId)?.name ?? "centro"}
        </p>
        {canManage ? (
          <form action={savePlanAction} style={{ marginTop: 12 }}>
            <input type="hidden" name="center_id" value={centerId} />
            <div className="form-grid">
              <div className="field">
                <label htmlFor="plan-name">Nombre del plan</label>
                <input id="plan-name" name="name" type="text" defaultValue={plan?.name ?? ""} placeholder="Plan de higiene 2026" />
              </div>
              <div className="field">
                <label htmlFor="plan-notes">Notas del plan</label>
                <input id="plan-notes" name="notes" type="text" defaultValue={plan?.notes ?? ""} />
              </div>
              <label className="check">
                <input type="checkbox" name="active" defaultChecked={plan ? plan.active === 1 : true} /> Plan activo
              </label>
            </div>
            <div className="form-actions">
              <button className="btn btn-secondary btn-sm" type="submit">Guardar nombre del plan</button>
            </div>
          </form>
        ) : null}
      </div>

      {canManage ? (
        <div className="card" style={{ marginBottom: 16 }}>
          <h2>Importar plan desde Excel</h2>
          <p className="muted" style={{ marginTop: 4 }}>
            Acepta el Excel del plan de higiene con las columnas <strong>CLIENTE, ELEMENTO, CENTRO, ZONA, TIPO, SUBZONA,
            FRECUENCIA_CALCULO, FRECUENCIA_INFO, TIEMPO, FACTOR, HORAS_SEM, TURNO, AUDITABLE, FECHA_INICIO,
            FECHA_ULTIMA_VALIDACION, PROXIMA_FECHA</strong>. Primero analiza el archivo: verás la vista previa, los errores y los avisos.
            La próxima fecha se calcula sola con la fecha última + FRECUENCIA_CALCULO días.
          </p>
          <div style={{ marginTop: 12 }}>
            <HygieneImport centers={centerOptions} centerId={centerId} />
          </div>
        </div>
      ) : null}

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="lint-plan-head">
          <div>
            <h2>Tareas del plan</h2>
            <p className="muted" style={{ marginTop: 4 }}>
              {tasks.length} tareas · días programados y hechos en {monthLabelText}.
            </p>
          </div>
          {canManage ? (
            <form action={generateHygieneMonthAction} className="inline" style={{ gap: 8 }}>
              <input type="hidden" name="center_id" value={centerId} />
              <input type="hidden" name="centro" value={backFields.centro} />
              <input type="hidden" name="mes" value={backFields.mes} />
              <input type="hidden" name="turno" value={backFields.turno} />
              <input type="hidden" name="vista" value={backFields.vista} />
              <button className="btn btn-secondary btn-sm" type="submit" title={`Borra los cambios manuales de ${monthLabelText} y vuelve a programar según la frecuencia del plan`}>
                🗓️ Generar {monthLabelText} desde el plan
              </button>
            </form>
          ) : (
            <span className="badge">Solo lectura</span>
          )}
        </div>
        <div style={{ marginTop: 12 }}>
          <TaskTable rows={tasks} canManage={canManage} monthStats={monthStats} />
        </div>
        <p className="muted" style={{ marginTop: 10 }}>
          <Link href="/plan-higiene/extra">Ver tabla Extra</Link>
          {backFields.centro ? " · " : ""}
          {canManage ? <Link href={`/plan-higiene/nueva?centro=${centerId}`}>Añadir faena</Link> : null}
        </p>
      </div>
    </>
  );
}
