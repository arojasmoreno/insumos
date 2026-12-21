import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser, centerScope } from "@/lib/auth";
import { visibleCenters } from "@/lib/locations";
import PrintButton from "@/components/PrintButton";
import { loadHygieneMonth, hygieneTrend, currentMonthRef } from "@/lib/hygieneStats";
import { parseMonthKey, monthKey, monthLabel, todayIso } from "@/lib/hygieneCalendar";

export const dynamic = "force-dynamic";

const SHIFT_LABEL: Record<string, string> = { manana: "Día", tarde: "Tarde", noche: "Noche" };

function pct(value: number | null): string {
  return value === null ? "—" : `${value}%`;
}

export default async function HygieneReportPage({
  searchParams
}: {
  searchParams: Promise<{ centro?: string; mes?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  const centers = visibleCenters(user);
  const scope = centerScope(user);
  const requested = params.centro ? Number(params.centro) : null;
  const centerId = requested && (scope === null || scope.includes(requested)) ? requested : centers[0]?.id ?? null;
  const center = centers.find((c) => c.id === centerId);
  const now = new Date();
  const monthRef = parseMonthKey(params.mes) ?? currentMonthRef(now);
  const currentKey = monthKey(monthRef.year, monthRef.month0);

  if (!centerId) {
    return (
      <>
        <div className="page-head"><div><h1>Informe de limpieza</h1></div></div>
        <p className="empty">No tienes centros asignados.</p>
      </>
    );
  }

  const data = loadHygieneMonth([centerId], monthRef, now);
  const trend = hygieneTrend([centerId], 6, now);
  const evidenceRows = db
    .prepare(
      `SELECT hc.completed_on, hc.photo, hc.signature, hc.zone_verified, hc.zone_code, ht.title, ht.zone, ht.auditable, u.name AS user_name
         FROM hygiene_completions hc
         JOIN hygiene_tasks ht ON ht.id = hc.task_id
         LEFT JOIN users u ON u.id = hc.user_id
        WHERE hc.center_id = ? AND hc.completed_on BETWEEN ? AND ?
        ORDER BY hc.completed_on DESC, hc.id DESC`
    )
    .all(centerId, data.firstDay, data.lastDay) as {
    completed_on: string;
    photo: string;
    signature: string;
    zone_verified: number;
    zone_code: string;
    title: string;
    zone: string;
    auditable: number;
    user_name: string | null;
  }[];
  const evidenceSummary = {
    total: evidenceRows.length,
    photos: evidenceRows.filter((r) => Boolean(r.photo)).length,
    signatures: evidenceRows.filter((r) => Boolean(r.signature)).length,
    qr: evidenceRows.filter((r) => r.zone_verified === 1).length,
    auditableDone: evidenceRows.filter((r) => r.auditable === 1).length
  };
  const tasksSorted = data.items
    .slice()
    .sort((a, b) =>
      `${a.task.zone} ${a.task.subzone} ${a.task.title}`.localeCompare(`${b.task.zone} ${b.task.subzone} ${b.task.title}`, "es")
    );

  return (
    <>
      <div className="page-head no-print">
        <div>
          <h1>Informe de auditoría de limpieza</h1>
          <p>Documento listo para imprimir o guardar como PDF, con evidencias y tendencia.</p>
        </div>
        <div className="inline">
          <Link className="btn btn-secondary" href={`/plan-higiene?centro=${centerId}&mes=${currentKey}&vista=cumplimiento`}>← Volver a Limpieza</Link>
        </div>
      </div>

      <div className="card no-print" style={{ marginBottom: 16 }}>
        <form method="get" className="inline" style={{ flexWrap: "wrap" }}>
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="report-centro">Centro</label>
            <select id="report-centro" name="centro" defaultValue={String(centerId)} style={{ maxWidth: 280 }}>
              {centers.map((c) => (
                <option key={c.id} value={c.id}>{c.code} · {c.name}</option>
              ))}
            </select>
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="report-mes">Mes</label>
            <input id="report-mes" name="mes" type="month" defaultValue={currentKey} />
          </div>
          <button className="btn" type="submit">Ver informe</button>
          <a className="btn btn-secondary" href={`/api/higiene/informe?centro=${centerId}&mes=${currentKey}`}>⬇ Bajar Excel</a>
          <PrintButton />
        </form>
      </div>

      <article className="lint-report">
        <header className="lint-report-head">
          <div>
            <span className="hyg-eyebrow" style={{ color: "#0f766e" }}>🧹 Limpieza · Informe de auditoría</span>
            <h1>{monthLabel(monthRef.year, monthRef.month0)}</h1>
            <p><strong>{center?.code} · {center?.name}</strong></p>
          </div>
          <div className="lint-report-meta">
            <span>Emitido el {todayIso(now)}</span>
            <span>Por: {user.name}</span>
          </div>
        </header>

        <section className="lint-report-section">
          <h2>1. Resultado del mes</h2>
          <div className="lint-report-kpis">
            <div><span>Programados</span><b>{data.totals.programados}</b></div>
            <div><span>Vencidos</span><b>{data.totals.vencidos}</b></div>
            <div><span>Hechos</span><b>{data.totals.hechos}</b></div>
            <div><span>Pendientes</span><b>{data.totals.pendientes}</b></div>
            <div><span>Cumplimiento</span><b>{pct(data.totals.porcentaje)}</b></div>
          </div>
          <p className="muted">
            Días programados del {data.firstDay} al {data.lastDay}. El cumplimiento se calcula con los días vencidos hasta {data.today}.
          </p>
        </section>

        <section className="lint-report-section">
          <h2>2. Cumplimiento por turno y por zona</h2>
          <div className="lint-report-two">
            <table>
              <thead><tr><th>Turno</th><th>Programados</th><th>Vencidos</th><th>Hechos</th><th>Pendientes</th><th>%</th></tr></thead>
              <tbody>
                {data.byShift.map((row) => (
                  <tr key={row.key}>
                    <td>{row.label}</td><td>{row.programados}</td><td>{row.vencidos}</td><td>{row.hechos}</td><td>{row.pendientes}</td><td>{pct(row.porcentaje)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table>
              <thead><tr><th>Zona / subzona</th><th>Programados</th><th>Vencidos</th><th>Hechos</th><th>Pendientes</th><th>%</th></tr></thead>
              <tbody>
                {data.byZone.slice(0, 25).map((row) => (
                  <tr key={row.key}>
                    <td>{row.key}</td><td>{row.programados}</td><td>{row.vencidos}</td><td>{row.hechos}</td><td>{row.pendientes}</td><td>{pct(row.porcentaje)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lint-report-section">
          <h2>3. Evidencias de ejecución</h2>
          <p>
            <strong>{evidenceSummary.total}</strong> marcas en el mes · <strong>{evidenceSummary.photos}</strong> con foto ·{" "}
            <strong>{evidenceSummary.signatures}</strong> con firma · <strong>{evidenceSummary.qr}</strong> con zona verificada por QR ·{" "}
            <strong>{evidenceSummary.auditableDone}</strong> de tareas auditables.
          </p>
          {evidenceRows.length > 0 ? (
            <table className="lint-report-table">
              <thead><tr><th>Día</th><th>Tarea</th><th>Zona</th><th>Quién</th><th>Foto</th><th>Firma</th><th>QR</th></tr></thead>
              <tbody>
                {evidenceRows.slice(0, 80).map((row, index) => (
                  <tr key={`${row.completed_on}-${index}`}>
                    <td>{row.completed_on}</td>
                    <td>{row.title}{row.auditable === 1 ? " (auditable)" : ""}</td>
                    <td>{row.zone || "—"}</td>
                    <td>{row.user_name ?? "—"}</td>
                    <td>{row.photo ? "Sí" : "No"}</td>
                    <td>{row.signature ? "Sí" : "No"}</td>
                    <td>{row.zone_verified === 1 ? `Sí (${row.zone_code})` : "No"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">No hay marcas registradas este mes.</p>
          )}
          {evidenceRows.length > 80 ? <p className="muted">Se muestran las últimas 80 marcas de {evidenceRows.length}. El Excel contiene todas.</p> : null}
        </section>

        <section className="lint-report-section">
          <h2>4. Tendencia de los últimos 6 meses</h2>
          <table className="lint-report-table">
            <thead><tr><th>Mes</th><th>Programados</th><th>Vencidos</th><th>Hechos</th><th>Pendientes</th><th>Cumplimiento</th></tr></thead>
            <tbody>
              {trend.map((row) => (
                <tr key={row.key}>
                  <td>{row.label}</td><td>{row.programados}</td><td>{row.vencidos}</td><td>{row.hechos}</td><td>{row.pendientes}</td><td>{pct(row.porcentaje)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="lint-report-section">
          <h2>5. Detalle por faena</h2>
          <table className="lint-report-table">
            <thead>
              <tr><th>Tarea</th><th>Zona / subzona</th><th>Turno</th><th>Frec.</th><th>Programados</th><th>Vencidos</th><th>Hechos</th><th>Pendientes</th><th>%</th></tr>
            </thead>
            <tbody>
              {tasksSorted.map((item) => (
                <tr key={item.task.id}>
                  <td>{item.task.title}</td>
                  <td>{[item.task.zone, item.task.subzone].filter(Boolean).join(" / ") || "—"}</td>
                  <td>{SHIFT_LABEL[item.task.shift] ?? item.task.shift}</td>
                  <td>{item.task.frequency_info || item.task.frequency_code || "—"}</td>
                  <td>{item.programados}</td>
                  <td>{item.vencidos}</td>
                  <td>{item.hechos}</td>
                  <td>{item.pendientes}</td>
                  <td>{pct(item.porcentaje)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="lint-report-signatures">
          <div><span>Responsable del centro</span><i /></div>
          <div><span>Auditor / cliente</span><i /></div>
        </section>
      </article>
    </>
  );
}
