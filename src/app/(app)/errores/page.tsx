import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import type { ErrorLog } from "@/lib/types";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import { clearErrorsAction } from "@/app/actions/system";

export const dynamic = "force-dynamic";

export default async function ErrorsPage({ searchParams }: { searchParams: Promise<{ q?: string; ok?: string; error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role !== "admin") redirect("/?error=" + encodeURIComponent("El registro de errores es solo para administradores."));

  const q = (params.q ?? "").trim();
  const args: unknown[] = [];
  let where = "";
  if (q) {
    where = " WHERE message LIKE ? OR path LIKE ? OR user_name LIKE ? OR context LIKE ?";
    const like = `%${q}%`;
    args.push(like, like, like, like);
  }
  const rows = db.prepare("SELECT * FROM error_log" + where + " ORDER BY id DESC LIMIT 300").all(...args) as ErrorLog[];
  const total = (db.prepare("SELECT COUNT(*) AS total FROM error_log").get() as { total: number }).total;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Registro de errores</h1>
          <p>Fallos y acciones rechazadas de la app. Así ves qué va mal sin que nadie te lo cuente. {total} en total.</p>
        </div>
      </div>

      <Flash ok={params.ok} error={params.error} />

      <div className="inline" style={{ marginBottom: 16, flexWrap: "wrap" }}>
        <form method="get" className="inline">
          <label htmlFor="q">Buscar</label>
          <input id="q" name="q" type="search" defaultValue={q} placeholder="Mensaje, pantalla, persona…" style={{ maxWidth: 260 }} />
          <button className="btn btn-secondary btn-sm" type="submit">Filtrar</button>
        </form>
        {total > 0 ? (
          <form action={clearErrorsAction} style={{ display: "inline" }}>
            <ConfirmButton message="¿Vaciar todo el registro de errores?" label="Vaciar registro" className="btn btn-danger btn-sm" />
          </form>
        ) : null}
      </div>

      <div className="table-wrap">
        {rows.length === 0 ? (
          <p className="empty">No hay errores guardados. Buena señal.</p>
        ) : (
          <table>
            <thead>
              <tr><th>Fecha</th><th>Quién</th><th>Pantalla</th><th>Error</th><th>Detalle</th></tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{row.created_at}</td>
                  <td>{row.user_name || <span className="muted">—</span>}</td>
                  <td><code>{row.path || "—"}</code></td>
                  <td>{row.message}</td>
                  <td className="muted">{row.context || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
