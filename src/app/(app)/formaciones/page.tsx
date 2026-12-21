import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { centerScope, centerPlaceholders, requireUser } from "@/lib/auth";
import { TRAINING_SELECT, trainingStatus } from "@/lib/trainings";
import Flash from "@/components/Flash";
import type { OperatorTraining, TrainingType } from "@/lib/types";

export const dynamic = "force-dynamic";

const CATEGORY_ICON: Record<string, string> = { formacion: "🎓", carnet: "🪪", medica: "🩺" };

function dateShort(value: string | null | undefined): string {
  if (!value) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : value;
}

function monthsShort(months: number | null | undefined): string {
  if (months === null || months === undefined) return "Sin caducidad";
  return `${months} m`;
}

export default async function TrainingMatrixPage({
  searchParams
}: {
  searchParams: Promise<{ ok?: string; error?: string; operario?: string; centro?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/?error=" + encodeURIComponent("No tienes permiso para ver las formaciones."));

  const scope = centerScope(user);
  const centers = db.prepare("SELECT id, code, name FROM centers ORDER BY code").all() as { id: number; code: string; name: string }[];
  const allowedCenter = params.centro ? centers.find((c) => String(c.id) === params.centro && (scope === null || scope.includes(c.id))) : undefined;

  const where: string[] = [];
  const args: unknown[] = [];
  if (allowedCenter) {
    where.push("o.center_id = ?");
    args.push(allowedCenter.id);
  } else if (scope !== null) {
    if (scope.length === 0) where.push("1 = 0");
    else {
      where.push(`o.center_id IN (${centerPlaceholders(scope)})`);
      args.push(...scope);
    }
  }
  const operators = db
    .prepare(
      `SELECT o.id, o.name, o.job, o.active, o.center_id, c.code AS center_code, c.name AS center_name
         FROM operators o JOIN centers c ON c.id = o.center_id
        ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
        ORDER BY o.active DESC, o.name`
    )
    .all(...args) as { id: number; name: string; job: string; active: number; center_id: number; center_code: string; center_name: string }[];

  const selectedOperator = params.operario ? operators.find((op) => String(op.id) === params.operario) : undefined;
  const shownOperators = selectedOperator ? [selectedOperator] : operators;

  const types = db.prepare("SELECT * FROM training_types WHERE active = 1 ORDER BY category, name").all() as TrainingType[];
  const typeIds = new Set(types.map((t) => t.id));

  let trainingRows: OperatorTraining[] = [];
  const operatorIds = new Set(shownOperators.map((o) => o.id));
  if (shownOperators.length > 0) {
    // TRAINING_SELECT returns every record. Filter in JS to the visible operators.
    const all = db.prepare(TRAINING_SELECT).all() as OperatorTraining[];
    trainingRows = all.filter((row) => operatorIds.has(row.operator_id) && typeIds.has(row.training_type_id));
  }

  // One cell per operator and training type. If there are many records, show the newest date.
  const cells = new Map<string, OperatorTraining>();
  for (const row of trainingRows) {
    const key = `${row.operator_id}:${row.training_type_id}`;
    const prev = cells.get(key);
    if (!prev || (row.completed_date || "") > (prev.completed_date || "")) cells.set(key, row);
  }
  const cellRows = [...cells.values()];

  const expired = trainingRows.filter((row) => trainingStatus(row) === "caducada").length;
  const soon = trainingRows.filter((row) => trainingStatus(row) === "pronto").length;
  const noExpiry = cellRows.filter((row) => trainingStatus(row) === "sin_caducidad").length;

  const query = new URLSearchParams();
  if (allowedCenter) query.set("centro", String(allowedCenter.id));
  const exportHref = `/api/exportar?tipo=formaciones${allowedCenter ? `&centro=${allowedCenter.id}` : ""}`;
  const backFor = (operatorId: number) => {
    const s = new URLSearchParams();
    s.set("operario", String(operatorId));
    if (allowedCenter) s.set("centro", String(allowedCenter.id));
    return `/formaciones?${s.toString()}`;
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Formaciones</h1>
          <p>El catálogo fija los meses de validez · los avisos llegan 30 días antes · pulsa una casilla para registrar o corregir la fecha.</p>
        </div>
      </div>

      <nav className="cm-tabs" aria-label="Secciones de formaciones">
        <Link href="/formaciones" className="cm-tab active">🗓 Matriz por centro</Link>
        <Link href="/formaciones-catalogo" className="cm-tab">🎓 Catálogo y validez</Link>
        <Link href="/avisos-formaciones" className="cm-tab">🔔 Avisos de caducidad</Link>
      </nav>

      <Flash ok={params.ok} error={params.error} />

      <form method="get" className="inline" style={{ marginBottom: 16, flexWrap: "wrap" }}>
        <label htmlFor="mx-op" className="sr-only">Operario</label>
        <select id="mx-op" name="operario" defaultValue={selectedOperator ? String(selectedOperator.id) : ""} style={{ maxWidth: 360 }}>
          <option value="">Todos los operarios con centro</option>
          {operators.map((op) => (
            <option key={op.id} value={op.id}>{op.name} · {op.center_code}</option>
          ))}
        </select>
        {centers.length > 1 ? (
          <>
            <label htmlFor="mx-centro" className="sr-only">Centro</label>
            <select id="mx-centro" name="centro" defaultValue={allowedCenter ? String(allowedCenter.id) : ""} style={{ maxWidth: 260 }}>
              <option value="">Todos los centros</option>
              {centers.filter((c) => scope === null || scope.includes(c.id)).map((c) => (
                <option key={c.id} value={c.id}>{c.code} · {c.name}</option>
              ))}
            </select>
          </>
        ) : null}
        <button className="btn btn-secondary btn-sm" type="submit">Ver</button>
        <a className="btn btn-secondary btn-sm" href={exportHref} style={{ marginLeft: "auto" }}>⬇ Excel (CSV)</a>
      </form>

      <div className="hyg-stats">
        <div className="hyg-stat danger">
          <span>Vencidas</span>
          <b>{expired}</b>
          <small>hay que renovarlas</small>
        </div>
        <div className="hyg-stat">
          <span>Caducan en 30 días</span>
          <b>{soon}</b>
          <small>aviso al administrador</small>
        </div>
        <div className="hyg-stat">
          <span>Registradas</span>
          <b>{trainingRows.length}</b>
          <small>{shownOperators.length} operarios · {types.length} tipos</small>
        </div>
        <div className="hyg-stat">
          <span>Sin caducidad</span>
          <b>{noExpiry}</b>
          <small>no vencen nunca</small>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "16px 18px" }}>
          <h2>{selectedOperator ? `Formaciones de ${selectedOperator.name}` : "Formaciones de todos los operarios"}</h2>
        </div>
        <div className="table-wrap" style={{ border: 0, borderRadius: 0 }}>
          {shownOperators.length === 0 || types.length === 0 ? (
            <p className="empty">
              {shownOperators.length === 0
                ? "No hay operarios con estos filtros."
                : "No hay formaciones activas en el catálogo. Crea la primera en «Catálogo y validez»."}
            </p>
          ) : (
            <table className="mx-table">
              <thead>
                <tr>
                  <th>Operario</th>
                  {types.map((type) => (
                    <th key={type.id}>
                      {CATEGORY_ICON[type.category] ?? "🎓"} {type.name}
                      <small>{monthsShort(type.validity_months)}</small>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shownOperators.map((op) => (
                  <tr key={op.id}>
                    <td className="mx-name">
                      <strong>{op.name}</strong>
                      <div className="muted">{[op.job, op.center_code].filter(Boolean).join(" · ")}</div>
                    </td>
                    {types.map((type) => {
                      const row = cells.get(`${op.id}:${type.id}`);
                      if (!row) {
                        return (
                          <td key={type.id}>
                            <Link
                              className="mx-add"
                              href={`/operarios/${op.id}/formaciones/nueva?tipo=${type.id}&volver=${encodeURIComponent(backFor(op.id))}`}
                              title={`Añadir ${type.name} a ${op.name}`}
                              aria-label={`Añadir ${type.name} a ${op.name}`}
                            >
                              +
                            </Link>
                          </td>
                        );
                      }
                      const status = trainingStatus(row);
                      const chipClass =
                        status === "caducada" ? "bad" : status === "pronto" ? "warn" : status === "vigente" ? "ok" : "none";
                      const text =
                        status === "sin_fecha"
                          ? "Sin fecha"
                          : status === "sin_caducidad"
                            ? "Sin caducidad"
                            : dateShort(row.expires_at);
                      return (
                        <td key={type.id}>
                          <Link
                            className={`mx-chip ${chipClass}`}
                            href={`/operarios/${op.id}/formaciones/${row.id}/editar?volver=${encodeURIComponent(backFor(op.id))}`}
                            title={`${type.name} · ${row.completed_date ? `hecha el ${dateShort(row.completed_date)}` : "sin fecha"}${row.expires_at ? ` · caduca el ${dateShort(row.expires_at)}` : ""}`}
                          >
                            {text}
                          </Link>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <p className="muted" style={{ marginTop: 12 }}>
        Los colores indican el estado: verde vigente, amarillo caduca en 30 días, rojo vencida y gris sin caducidad.
      </p>
    </>
  );
}
