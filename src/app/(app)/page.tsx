import Link from "next/link";
import { db } from "@/lib/db";
import { centerScope, centerPlaceholders, requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import {
  expiryText,
  formatDate,
  getTodayLists,
  hygieneTodayByShift,
  myOpenLoansCount,
  pendingOrdersCount,
  todayLabel,
} from "@/lib/today";
import type { HygieneShift } from "@/lib/types";
import { HYGIENE_SHIFT_LABEL } from "@/lib/types";
import { completeHygieneTaskAction, undoHygieneTaskAction } from "@/app/actions/hygiene";

export const dynamic = "force-dynamic";

function count(sql: string, params: unknown[] = []): number {
  const row = db.prepare(sql).get(...params) as { total: number } | undefined;
  return row?.total ?? 0;
}

function friendlyAction(href: string, icon: string, title: string, description: string) {
  return (
    <Link href={href} className="quick-link">
      <span className="quick-icon" aria-hidden="true">{icon}</span>
      <span>
        <strong>{title}</strong>
        <span className="muted">{description}</span>
      </span>
      <span aria-hidden="true">→</span>
    </Link>
  );
}

const SHIFT_ORDER: HygieneShift[] = ["manana", "tarde", "noche"];

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  const scope = centerScope(user);

  const placeholders = scope ? centerPlaceholders(scope) : "";
  const centers =
    scope === null ? count("SELECT COUNT(*) AS total FROM centers") : scope.length;

  const operators =
    scope === null
      ? count("SELECT COUNT(*) AS total FROM operators WHERE active = 1")
      : scope.length
        ? count(`SELECT COUNT(*) AS total FROM operators WHERE active = 1 AND center_id IN (${placeholders})`, scope)
        : 0;

  const forms =
    scope === null
      ? count("SELECT COUNT(*) AS total FROM forms WHERE active = 1")
      : scope.length
        ? count(`SELECT COUNT(*) AS total FROM forms WHERE active = 1 AND (center_id IS NULL OR center_id IN (${placeholders}))`, scope)
        : count("SELECT COUNT(*) AS total FROM forms WHERE active = 1 AND center_id IS NULL");

  const responses =
    user.role === "user"
      ? count("SELECT COUNT(*) AS total FROM responses WHERE user_id = ?", [user.id])
      : scope === null
        ? count("SELECT COUNT(*) AS total FROM responses")
        : scope.length
          ? count(
              `SELECT COUNT(*) AS total FROM responses r
                 JOIN forms f ON f.id = r.form_id
                WHERE f.center_id IN (${placeholders}) OR r.user_id IN (SELECT user_id FROM user_centers WHERE center_id IN (${placeholders}))`,
              [...scope, ...scope]
            )
          : 0;

  const myMachines =
    scope === null
      ? count("SELECT COUNT(*) AS total FROM machines WHERE active = 1")
      : scope.length
        ? count(`SELECT COUNT(*) AS total FROM machines WHERE active = 1 AND center_id IN (${placeholders})`, scope)
        : 0;
  const openLoans = myOpenLoansCount(user);
  const pending = pendingOrdersCount(user);

  const todayLists = getTodayLists(user);
  const trainingAlerts = todayLists.training;
  const hygieneByShift = hygieneTodayByShift(todayLists.hygieneToday);
  const hygieneTotal = todayLists.hygieneToday.length;
  const lowStock = todayLists.lowStock;
  const mentionMachines = todayLists.machines;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Hola, {user.name.split(" ")[0]}</h1>
          <p style={{ textTransform: "capitalize" }}>{todayLabel()[0].toUpperCase() + todayLabel().slice(1)}.</p>
          <p>
            {user.role === "admin"
              ? "Ves todos los centros. Toca un botón grande para empezar."
              : user.center_names.length
                ? `Tu centro: ${user.center_names.join(", ")}. Toca un botón grande para empezar.`
                : "Tu cuenta no tiene un centro asignado. Habla con tu administrador."}
          </p>
        </div>
      </div>

      <Flash ok={params.ok} error={params.error} />

      <section aria-label="Qué quieres hacer ahora" style={{ marginBottom: 22 }}>
        <h2 style={{ marginBottom: 10 }}>¿Qué quieres hacer?</h2>
        <div className="quick-grid">
          {friendlyAction("/maquinas", "🔧", "Coger una máquina", openLoans > 0 ? `Tienes ${openLoans} ${openLoans === 1 ? "máquina prestada" : "máquinas prestadas"}. Devuélvela o coge otra.` : "Ve a Máquinas y toca Coger.")}
          {friendlyAction("/formularios", "📝", "Rellenar un formulario", forms ? `${forms} ${forms === 1 ? "formulario disponible" : "formularios disponibles"}.` : "No hay formularios activos ahora.")}
          {friendlyAction("/pedidos", "📦", "Ver pedidos", pending ? `${pending} ${pending === 1 ? "pedido pendiente" : "pedidos pendientes"} de recibir.` : "No tienes pedidos pendientes.")}
          {friendlyAction("/stock", "🏭", "Ver el almacén", lowStock.length ? `${lowStock.length} ${lowStock.length === 1 ? "material bajo" : "materiales bajo"} el mínimo. Hay que pedir.` : "Revisa cuánto material queda.")}
          {friendlyAction("/plan-higiene", "🧹", "Ver el plan de hoy", hygieneTotal ? `${hygieneTotal} tareas de limpieza tocan hoy.` : "Tareas de limpieza por turno.")}
          {user.role !== "user" ? friendlyAction("/operarios", "👥", "Ver operarios", `${operators} personas activas.`) : null}
          {user.role !== "user" ? friendlyAction("/equipacion", "🦺", "Entregar equipación", "EPIs y ropa de trabajo a los operarios.") : null}
          {user.role !== "user" ? friendlyAction("/avisos-formaciones", "⚠️", "Ver avisos", trainingAlerts.length ? `${trainingAlerts.length} ${trainingAlerts.length === 1 ? "formación" : "formaciones"} caduca${trainingAlerts.length === 1 ? "" : "n"} pronto. Tócala${trainingAlerts.length === 1 ? "" : "s"} para renovar.` : "Mira qué caduca pronto.") : null}
          {friendlyAction("/centros", "🏢", "Ver mi centro", user.role === "admin" ? `${centers} centros en total.` : `${centers} ${centers === 1 ? "centro asignado" : "centros asignados"}.`)}
        </div>
      </section>

      <section aria-label="Hoy tienes que hacer" className="card">
        <h2>Hoy tienes que hacer</h2>
        <p className="muted" style={{ marginTop: 4 }}>Esto es lo importante de hoy. Toca el enlace para resolverlo.</p>

        {trainingAlerts.length ? (
          <div style={{ marginTop: 14 }}>
            <h3>🎓 Formaciones que caducan</h3>
            <ul className="today-list">
              {trainingAlerts.slice(0, 10).map((r) => (
                <li key={r.id}>
                  <Link href={`/operarios/${r.operator_id}`}>{r.operator_name}</Link>
                  {" · "}{r.training_name}
                  {" — "}<span className="muted">{expiryText(r.days_until_expiry, r.expires_at)}</span>
                </li>
              ))}
            </ul>
            <p style={{ marginTop: 6 }}><Link href="/avisos-formaciones">Ver todos los avisos →</Link></p>
          </div>
        ) : null}

        {lowStock.length ? (
          <div style={{ marginTop: 14 }}>
            <h3>📦 Material bajo</h3>
            <ul className="today-list">
              {lowStock.slice(0, 10).map((m) => (
                <li key={m.id}>
                  <Link href="/stock">{m.code} · {m.name}</Link>
                  {" — "}<span className="muted">
                    quedan {m.stock_fabrica + m.stock_empresa} {m.unit} (mínimo {m.min_stock}) en {m.center_code}. Hay que pedir más.
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {todayLists.orders.length ? (
          <div style={{ marginTop: 14 }}>
            <h3>🚚 Pedidos por recibir</h3>
            <ul className="today-list">
              {todayLists.orders.slice(0, 10).map((o) => (
                <li key={o.id}>
                  <Link href={`/pedidos/${o.id}`}>{o.code}</Link>
                  {" — "}<span className="muted">{o.center_code} · {o.provider_name}. Comprueba que llegó todo y súmalo al almacén.</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {mentionMachines.length ? (
          <div style={{ marginTop: 14 }}>
            <h3>🔧 Máquinas con mantenimiento vencido</h3>
            <ul className="today-list">
              {mentionMachines.slice(0, 10).map((m) => (
                <li key={m.id}>
                  <Link href={`/maquinas/${m.id}`}>{m.code}</Link>
                  {" — "}<span className="muted">mantenimiento vencido el {formatDate(m.next_maintenance_date)}. Revísala antes de usarla.</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {user.role === "user" ? (
          <div style={{ marginTop: 14 }}>
            <h3>📝 Formularios que te tocan</h3>
            <p className="muted" style={{ marginTop: 4 }}>
              {forms > 0 ? (
                <>Hay {forms} {forms === 1 ? "formulario activo" : "formularios activos"} para tu centro. <Link href="/formularios">Rellénalos aquí →</Link></>
              ) : (
                <>No hay formularios activos ahora. <Link href="/formularios">Ver formularios →</Link></>
              )}
            </p>
            <p className="muted" style={{ marginTop: 4 }}>Mis respuestas guardadas: {responses}. <Link href="/respuestas">Ver mis respuestas →</Link></p>
          </div>
        ) : null}

        {!trainingAlerts.length && !lowStock.length && !todayLists.orders.length && !mentionMachines.length && user.role !== "user" ? (
          <p className="muted" style={{ marginTop: 10 }}>Nada urgente hoy. 🎉</p>
        ) : null}
      </section>

      {user.role !== "user" ? (
        <section aria-label="Plan de hoy" className="card" style={{ marginTop: 20 }}>
          <h2>Plan de hoy — limpieza</h2>
          <p className="muted" style={{ marginTop: 4 }}>
            {hygieneTotal
              ? `Hoy tocan ${hygieneTotal} tareas. Están por turno.`
              : "Hoy no toca ninguna tarea de limpieza según las frecuencias."}{" "}
            <Link href="/plan-higiene">Ver el plan completo →</Link>
          </p>
          {SHIFT_ORDER.map((shift) => {
            const rows = hygieneByShift[shift];
            return (
              <div key={shift} style={{ marginTop: 14 }}>
                <h3>{HYGIENE_SHIFT_LABEL[shift]}</h3>
                {rows.length === 0 ? (
                  <p className="muted" style={{ marginTop: 4 }}>Sin tareas hoy en este turno.</p>
                ) : (
                  <ul className="today-list">
                    {rows.map((t) => (
                      <li key={t.id} style={{ marginBottom: 8 }}>
                        <strong>{t.title}</strong>
                        {t.zone ? <span className="muted"> · {t.zone}</span> : null}
                        <span className="muted"> · {t.frequency_name ?? t.frequency_code}</span>
                        {t.done_today ? (
                          <span> <span className="badge on">Hecha hoy por {t.done_by}</span>{" "}
                            <form action={undoHygieneTaskAction} style={{ display: "inline" }}>
                              <input type="hidden" name="task_id" value={t.id} />
                              <input type="hidden" name="error_path" value="/" />
                              <button className="btn btn-ghost btn-sm" type="submit">Quitar</button>
                            </form>
                          </span>
                        ) : (
                          <form action={completeHygieneTaskAction} style={{ display: "inline", marginLeft: 8 }}>
                            <input type="hidden" name="task_id" value={t.id} />
                            <input type="hidden" name="error_path" value="/" />
                            <button className="btn btn-sm" type="submit" style={{ minHeight: 44 }}>✓ Hecha</button>
                          </form>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </section>
      ) : null}

      <section aria-label="Resumen" style={{ marginTop: 22 }}>
        <h2 style={{ marginBottom: 10 }}>Resumen</h2>
        <div className="grid">
          <div className="stat">
            <div className="value">{centers}</div>
            <div className="label">{user.role === "admin" ? "Centros de trabajo" : "Centros asignados"}</div>
            <Link href="/centros">Ver centros →</Link>
          </div>

          <div className="stat">
            <div className="value">{operators}</div>
            <div className="label">Operarios activos</div>
            {user.role !== "user" ? <Link href="/operarios">Ver operarios →</Link> : null}
          </div>

          <div className="stat">
            <div className="value">{myMachines}</div>
            <div className="label">Máquinas activas{openLoans ? ` · ${openLoans} prestada${openLoans === 1 ? "" : "s"} por ti` : ""}</div>
            <Link href="/maquinas">Ver máquinas →</Link>
          </div>

          <div className="stat">
            <div className="value">{forms}</div>
            <div className="label">Formularios disponibles</div>
            <Link href="/formularios">Ver formularios →</Link>
          </div>

          <div className="stat">
            <div className="value">{pending}</div>
            <div className="label">Pedidos pendientes de recibir</div>
            <Link href="/pedidos">Ver pedidos →</Link>
          </div>

          <div className="stat">
            <div className="value">{lowStock.length}</div>
            <div className="label">Materiales bajo mínimo</div>
            <Link href="/stock">Ver stock →</Link>
          </div>

          <div className="stat">
            <div className="value">{trainingAlerts.length}</div>
            <div className="label">Formaciones que caducan pronto o ya caducaron</div>
            {user.role !== "user" ? <Link href="/avisos-formaciones">Ver avisos →</Link> : null}
          </div>

          <div className="stat">
            <div className="value">{responses}</div>
            <div className="label">{user.role === "user" ? "Mis respuestas" : "Respuestas recibidas"}</div>
            <Link href="/respuestas">Ver respuestas →</Link>
          </div>

          <div className="stat">
            <div className="value">{hygieneTotal}</div>
            <div className="label">Tareas de limpieza que tocan hoy</div>
            {user.role !== "user" ? <Link href="/plan-higiene">Ver plan →</Link> : null}
          </div>
        </div>
      </section>
    </>
  );
}
