import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, centerScope } from "@/lib/auth";
import { alertsForUser, emailConfigured, telegramConfigured, hygieneComparison } from "@/lib/alerts";
import Flash from "@/components/Flash";
import { sendAlertsAction } from "@/app/actions/system";

export const dynamic = "force-dynamic";

export default async function AlertsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/?error=" + encodeURIComponent("Los avisos son para administradores."));

  const groups = alertsForUser(user);
  const total = groups.reduce((sum, g) => sum + g.rows.length, 0);
  const hasEmail = emailConfigured();
  const hasTelegram = telegramConfigured();
  const configured = hasEmail || hasTelegram;
  const comparison = hygieneComparison(centerScope(user));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Avisos automáticos</h1>
          <p>Formaciones que caducan, stock bajo, pedidos pendientes, mantenimiento de máquinas y limpieza vencida.</p>
        </div>
      </div>

      <Flash ok={params.ok} error={params.error} />

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>Envío por correo</h2>
        <p className="muted" style={{ marginTop: 6 }}>
          {configured
            ? `Canales configurados: ${[hasEmail ? "correo" : null, hasTelegram ? "Telegram" : null].filter(Boolean).join(" y ")}. Puedes enviar el resumen ahora o programar el envío automático cada día.`
            : "Aún no hay canal configurado. Añade RESEND_API_KEY, ALERT_EMAIL_FROM y ALERT_EMAIL_TO (correo) o TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID (Telegram) en Settings → Project settings → Secrets."}
        </p>
        {user.role === "admin" ? (
          <form action={sendAlertsAction} style={{ marginTop: 12 }}>
            <button className="btn" type="submit" style={{ minHeight: 48 }}>✉ Enviar avisos por correo ahora ({total})</button>
          </form>
        ) : null}
        <p className="hint" style={{ marginTop: 12 }}>
          Envío automático diario: configura un cron (por ejemplo en cron-job.org) que abra esta dirección cada mañana con tu token:
          <br />
          <code>https://TU-DOMINIO/api/alertas?token=TU_TOKEN</code>
          <br />
          Añade también <code>ALERTS_TOKEN</code> en Secrets con el mismo valor.
        </p>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>📊 Comparativa de limpieza entre centros (mes actual)</h2>
        <p className="muted" style={{ marginTop: 4 }}>Porcentaje de días vencidos marcados como hechos. El % usa los días hasta hoy.</p>
        {comparison.length === 0 ? (
          <p className="empty">Sin datos de limpieza en tus centros.</p>
        ) : (
          <div className="table-wrap" style={{ marginTop: 10 }}>
            <table>
              <thead>
                <tr>
                  <th>Centro</th>
                  <th>Programados</th>
                  <th>Vencidos</th>
                  <th>Hechos</th>
                  <th>Pendientes</th>
                  <th>Cumplimiento</th>
                </tr>
              </thead>
              <tbody>
                {comparison.map((row) => (
                  <tr key={row.centerId}>
                    <td><strong>{row.centerCode} · {row.centerName}</strong></td>
                    <td>{row.programados}</td>
                    <td>{row.vencidos}</td>
                    <td>{row.hechos}</td>
                    <td>{row.pendientes}</td>
                    <td>
                      <span className={`lint-pct ${row.porcentaje === null ? "muted" : row.porcentaje >= 90 ? "ok" : row.porcentaje >= 70 ? "warn" : "danger"}`}>
                        {row.porcentaje === null ? "—" : `${row.porcentaje}%`}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {groups.map((group) => (
        <div className="card" key={group.key} style={{ marginBottom: 14 }}>
          <h2>{group.title} ({group.rows.length})</h2>
          <p className="muted" style={{ marginTop: 4 }}>{group.detail}</p>
          {group.rows.length === 0 ? (
            <p className="empty">Nada pendiente ahora.</p>
          ) : (
            <ul className="today-list" style={{ marginTop: 10 }}>
              {group.rows.slice(0, 80).map((row, index) => (
                <li key={index}>
                  <Link href={row.href}>{row.text}</Link>
                </li>
              ))}
              {group.rows.length > 80 ? <li className="muted">Y {group.rows.length - 80} más.</li> : null}
            </ul>
          )}
        </div>
      ))}
    </>
  );
}
