import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { centerScope, centerPlaceholders, requireUser } from "@/lib/auth";
import { TRAINING_SELECT, trainingStatus } from "@/lib/trainings";
import { formatDate } from "@/lib/today";
import { EQUIPMENT_KIND_LABEL, equipmentMaterials, latestSizes, operatorDeliveries } from "@/lib/equipment";
import Flash from "@/components/Flash";
import TrainingBadge from "@/components/TrainingBadge";
import ConfirmButton from "@/components/ConfirmButton";
import { createDeliveryAction, deleteDeliveryAction } from "@/app/actions/equipment";
import type { EquipmentDelivery, Operator, OperatorTraining } from "@/lib/types";

export const dynamic = "force-dynamic";

const TABS = [
  { key: "datos", label: "Datos personales", icon: "👤" },
  { key: "epis", label: "EPIs entregados", icon: "🦺" },
  { key: "ropa", label: "Ropa entregada", icon: "👕" },
  { key: "formaciones", label: "Formaciones", icon: "🎓" },
  { key: "movimientos", label: "Movimientos", icon: "📋" }
] as const;

type TabKey = (typeof TABS)[number]["key"];

type Params = {
  ok?: string;
  error?: string;
  q?: string;
  centro?: string;
  id?: string;
  vista?: string;
};

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export default async function OperatorsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") {
    redirect("/?error=" + encodeURIComponent("No tienes permiso para ver los operarios."));
  }

  const scope = centerScope(user);
  const centers = db
    .prepare("SELECT id, code, name FROM centers ORDER BY code")
    .all() as { id: number; code: string; name: string }[];
  const visibleCenters = centers.filter((center) => scope === null || scope.includes(center.id));
  const requestedCenter = params.centro ? Number(params.centro) : null;
  const useCenter =
    requestedCenter && visibleCenters.some((center) => center.id === requestedCenter) ? requestedCenter : null;
  const query = (params.q ?? "").trim().toLowerCase();

  const operatorSql = `SELECT o.*, c.code AS center_code, c.name AS center_name
     FROM operators o JOIN centers c ON c.id = o.center_id`;
  const where: string[] = [];
  const args: unknown[] = [];
  if (scope !== null) {
    if (scope.length === 0) where.push("1 = 0");
    else {
      where.push(`o.center_id IN (${centerPlaceholders(scope)})`);
      args.push(...scope);
    }
  }
  if (useCenter) {
    where.push("o.center_id = ?");
    args.push(useCenter);
  }
  const allOperators = db
    .prepare(operatorSql + (where.length ? ` WHERE ${where.join(" AND ")}` : "") + " ORDER BY o.active DESC, o.name")
    .all(...args) as Operator[];

  const operators = query
    ? allOperators.filter((operator) =>
        [operator.name, operator.document, operator.email, operator.phone, operator.job, operator.center_name, operator.center_code]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(query)
      )
    : allOperators;

  const requestedId = params.id ? Number(params.id) : null;
  const selected = operators.find((operator) => operator.id === requestedId) ?? operators[0];
  const vista = (TABS.find((tab) => tab.key === params.vista)?.key ?? "datos") as TabKey;

  const href = (over: { id?: number; vista?: TabKey } = {}) => {
    const search = new URLSearchParams();
    if (params.q) search.set("q", params.q);
    if (useCenter) search.set("centro", String(useCenter));
    const id = over.id ?? selected?.id;
    if (id) search.set("id", String(id));
    search.set("vista", over.vista ?? vista);
    return `/operarios?${search.toString()}`;
  };

  const trainings = selected
    ? (db.prepare(TRAINING_SELECT + " WHERE ot.operator_id = ? ORDER BY tt.category, tt.name").all(selected.id) as OperatorTraining[])
    : [];
  const expired = trainings.filter((training) => trainingStatus(training) === "caducada").length;
  const soon = trainings.filter((training) => trainingStatus(training) === "pronto").length;

  const deliveries = selected ? operatorDeliveries(selected.id) : [];
  const epiDeliveries = deliveries.filter((delivery) => delivery.kind === "epi");
  const ropaDeliveries = deliveries.filter((delivery) => delivery.kind === "ropa");
  const sizes = latestSizes(deliveries);
  const allEquip = selected ? equipmentMaterials([selected.center_id]) : [];
  const epiMaterials = allEquip.filter((m) => m.kind === "epi");
  const ropaMaterials = allEquip.filter((m) => m.kind === "ropa");

  const counts: Record<TabKey, number> = {
    datos: 0,
    epis: epiDeliveries.length,
    ropa: ropaDeliveries.length,
    formaciones: trainings.length,
    movimientos: deliveries.length
  };

  const deliveryTable = (rows: EquipmentDelivery[], tab: "epis" | "ropa" | "movimientos") => {
    if (rows.length === 0) {
      return (
        <p className="op-empty-text">
          {tab === "epis"
            ? "Este operario aún no tiene EPIs entregados."
            : tab === "ropa"
              ? "Este operario aún no tiene ropa entregada."
              : "Todavía no hay movimientos de equipación de este operario."}
        </p>
      );
    }
    const back = href({ vista: tab });
    return (
      <div className="table-wrap" style={{ border: 0, marginTop: 12 }}>
        <table>
          <thead>
            <tr>
              <th>Material</th>
              {tab === "movimientos" ? <th>Tipo</th> : null}
              <th>Talla</th>
              <th>Cantidad</th>
              <th>Fecha</th>
              <th>Notas</th>
              <th>Quién</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((delivery) => (
              <tr key={delivery.id}>
                <td>
                  <strong>{delivery.material_name}</strong>
                  <div className="muted">{delivery.material_code}</div>
                </td>
                {tab === "movimientos" ? (
                  <td><span className={`badge ${delivery.kind}`}>{EQUIPMENT_KIND_LABEL[delivery.kind]}</span></td>
                ) : null}
                <td>{delivery.size || <span className="muted">—</span>}</td>
                <td>{delivery.quantity} {delivery.material_unit}</td>
                <td>{formatDate(delivery.delivered_on)}</td>
                <td>{delivery.notes || <span className="muted">—</span>}</td>
                <td>{delivery.user_name || <span className="muted">—</span>}</td>
                <td className="actions">
                  <form action={deleteDeliveryAction}>
                    <input type="hidden" name="id" value={delivery.id} />
                    <input type="hidden" name="back" value={back} />
                    <ConfirmButton message={`¿Borrar la entrega de ${delivery.material_name}? El stock descontado se devuelve.`} label="Quitar" className="btn btn-ghost btn-sm" />
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const deliveryForm = (kind: "epi" | "ropa", materials: typeof allEquip) => {
    if (!selected) return null;
    const tab = kind === "epi" ? "epis" : "ropa";
    if (materials.length === 0) {
      return (
        <p className="op-empty-text">
          No hay materiales de tipo {kind === "epi" ? "EPI" : "Ropa"} en este centro.{" "}
          <Link href="/materiales/nuevo">Crea un material</Link>, marca su tipo y pídelo a su proveedor en Pedidos.
        </p>
      );
    }
    return (
      <form action={createDeliveryAction} className="sub-form">
        <input type="hidden" name="back" value={href({ vista: tab })} />
        <input type="hidden" name="operator_id" value={selected.id} />
        <div className="form-grid">
          <div className="field">
            <label htmlFor={`mat-${kind}`}>{kind === "epi" ? "EPI *" : "Prenda *"}</label>
            <select id={`mat-${kind}`} name="material_id" required defaultValue="">
              <option value="">Elige un material</option>
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} · {m.name} ({m.stock_fabrica + m.stock_empresa} {m.unit})
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`size-${kind}`}>Talla</label>
            <input id={`size-${kind}`} name="size" type="text" placeholder="S, M, L, XL, 42…" />
          </div>
          <div className="field">
            <label htmlFor={`qty-${kind}`}>Cantidad *</label>
            <input id={`qty-${kind}`} name="quantity" type="number" min="1" step="1" defaultValue="1" required />
          </div>
          <div className="field">
            <label htmlFor={`date-${kind}`}>Fecha</label>
            <input id={`date-${kind}`} name="delivered_on" type="date" defaultValue={todayIso()} />
          </div>
          <div className="field full">
            <label htmlFor={`notes-${kind}`}>Notas</label>
            <input id={`notes-${kind}`} name="notes" type="text" placeholder="Renovación, primera entrega…" />
          </div>
        </div>
        <div className="form-actions">
          <button className="btn btn-sm" type="submit">{kind === "epi" ? "Entregar EPI" : "Entregar ropa"}</button>
        </div>
      </form>
    );
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Operarios</h1>
          <p>Todo lo relacionado con el personal de planta: datos, equipación y formaciones.</p>
        </div>
        <div className="inline">
          <Link className="btn btn-secondary" href="/equipacion">🦺 Equipación</Link>
          <Link className="btn" href="/operarios/nuevo">+ Nuevo operario</Link>
        </div>
      </div>

      <Flash ok={params.ok} error={params.error} />

      <form method="get" className="inline op-filters" style={{ marginBottom: 16 }}>
        {selected ? <input type="hidden" name="id" value={selected.id} /> : null}
        <label htmlFor="op-q" className="sr-only">Buscar operario</label>
        <input
          id="op-q"
          type="search"
          name="q"
          defaultValue={params.q ?? ""}
          placeholder="Buscar por nombre, usuario, email o puesto…"
          style={{ maxWidth: 320 }}
        />
        {visibleCenters.length > 1 ? (
          <>
            <label htmlFor="op-centro">Centro</label>
            <select id="op-centro" name="centro" defaultValue={useCenter ? String(useCenter) : ""} style={{ maxWidth: 260 }}>
              <option value="">Todos los centros</option>
              {visibleCenters.map((center) => (
                <option key={center.id} value={center.id}>{center.code} · {center.name}</option>
              ))}
            </select>
          </>
        ) : null}
        <button className="btn btn-secondary btn-sm" type="submit">Filtrar</button>
        <span className="muted">{operators.length} operarios</span>
      </form>

      {operators.length === 0 ? (
        <div className="card">
          <p className="empty">No hay operarios con estos filtros. Crea uno con «+ Nuevo operario».</p>
        </div>
      ) : selected ? (
        <div className="op-layout">
          <aside className="op-list" aria-label="Lista de operarios">
            <div className="op-list-head">
              <strong>Operarios</strong>
              <span>{operators.length}</span>
            </div>
            <ul>
              {operators.map((operator) => {
                const active = operator.id === selected.id;
                return (
                  <li key={operator.id}>
                    <Link className={active ? "op-item active" : "op-item"} href={href({ id: operator.id })}>
                      <span className={`op-avatar c${operator.id % 5}`} aria-hidden="true">
                        {operator.name.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="op-item-text">
                        <strong>{operator.name}</strong>
                        <span>{operator.job || "Sin puesto"}</span>
                        <small>{operator.center_name}</small>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </aside>

          <section className="op-detail">
            <header className="op-head">
              <span className={`op-avatar big c${selected.id % 5}`} aria-hidden="true">
                {selected.name.slice(0, 1).toUpperCase()}
              </span>
              <div className="op-head-text">
                <h2>{selected.name}</h2>
                <p className="op-handle">
                  {selected.document ? `DNI ${selected.document} · ` : ""}
                  {selected.email || "Sin correo"}
                </p>
                <div className="op-badges">
                  <span className="badge role">Operario</span>
                  <span className={selected.active ? "badge on" : "badge off"}>{selected.active ? "Activo" : "Inactivo"}</span>
                </div>
              </div>
              <div className="op-head-actions">
                <Link className="btn btn-secondary btn-sm" href={`/operarios/${selected.id}/editar`}>✏️ Editar datos</Link>
              </div>
            </header>

            <div className="op-stats">
              <div><span>Centros</span><b>1</b></div>
              <div><span>EPIs</span><b>{counts.epis}</b></div>
              <div><span>Ropa</span><b>{counts.ropa}</b></div>
              <div><span>Formaciones</span><b>{trainings.length}</b></div>
              <div><span>Vencidas</span><b className={expired ? "danger" : undefined}>{expired}</b></div>
              <div><span>Caducan 30 d</span><b className={soon ? "warn" : undefined}>{soon}</b></div>
            </div>

            <nav className="op-tabs" aria-label="Ficha del operario">
              {TABS.map((tab) => (
                <Link
                  key={tab.key}
                  href={href({ vista: tab.key })}
                  className={vista === tab.key ? "op-tab active" : "op-tab"}
                >
                  <span aria-hidden="true">{tab.icon}</span> {tab.label}
                  {tab.key !== "datos" ? <em> ({counts[tab.key]})</em> : null}
                </Link>
              ))}
            </nav>

            {vista === "datos" ? (
              <div className="op-panel">
                <div className="op-fields">
                  <div><span>Usuario</span><strong>{selected.name}</strong></div>
                  <div><span>Puesto</span><strong>{selected.job || "—"}</strong></div>
                  <div><span>Email</span><strong>{selected.email || "—"}</strong></div>
                  <div><span>Teléfono</span><strong>{selected.phone || "—"}</strong></div>
                  <div><span>Alta en la aplicación</span><strong>{formatDate(selected.created_at.slice(0, 10))}</strong></div>
                  <div><span>Centros</span><strong>{selected.center_code} · {selected.center_name}</strong></div>
                </div>

                <h3 className="op-subtitle">Tallas de equipación</h3>
                {sizes.length === 0 ? (
                  <p className="op-empty-text">Sin tallas registradas. Se añaden al entregar ropa o EPIs en las pestañas de arriba.</p>
                ) : (
                  <div className="size-chips">
                    {sizes.map((row, index) => (
                      <span className="size-chip" key={`${row.material_name}-${index}`}>
                        {row.kind === "epi" ? "🦺" : "👕"} {row.material_name}: <strong>{row.size}</strong>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            {vista === "epis" ? (
              <div className="op-panel">
                <div className="op-panel-head">
                  <h3 className="op-subtitle">EPIs entregados</h3>
                  <Link className="btn btn-secondary btn-sm" href={`/equipacion?operario=${selected.id}&tipo=epi`}>Ver en Equipación</Link>
                </div>
                <p className="op-empty-text">Equipos de protección entregados al operario, con talla y fecha.</p>
                {deliveryForm("epi", epiMaterials)}
                {deliveryTable(epiDeliveries, "epis")}
              </div>
            ) : null}

            {vista === "ropa" ? (
              <div className="op-panel">
                <div className="op-panel-head">
                  <h3 className="op-subtitle">Ropa entregada</h3>
                  <Link className="btn btn-secondary btn-sm" href={`/equipacion?operario=${selected.id}&tipo=ropa`}>Ver en Equipación</Link>
                </div>
                <p className="op-empty-text">Ropa de trabajo entregada al operario, con talla y fecha.</p>
                {deliveryForm("ropa", ropaMaterials)}
                {sizes.filter((row) => row.kind === "ropa").length ? (
                  <>
                    <h4 className="op-subtitle" style={{ fontSize: 14 }}>Tallas de ropa</h4>
                    <div className="size-chips">
                      {sizes.filter((row) => row.kind === "ropa").map((row, index) => (
                        <span className="size-chip" key={`${row.material_name}-${index}`}>👕 {row.material_name}: <strong>{row.size}</strong></span>
                      ))}
                    </div>
                  </>
                ) : null}
                {deliveryTable(ropaDeliveries, "ropa")}
              </div>
            ) : null}

            {vista === "formaciones" ? (
              <div className="op-panel">
                <div className="op-panel-head">
                  <h3 className="op-subtitle">Formaciones, carnets y revisiones</h3>
                  <div className="inline">
                    <Link className="btn btn-secondary btn-sm" href={`/operarios/${selected.id}/formaciones/nueva`}>+ Añadir formación</Link>
                    <Link className="btn btn-secondary btn-sm" href={`/operarios/${selected.id}`}>Gestionar</Link>
                  </div>
                </div>
                {trainings.length === 0 ? (
                  <p className="op-empty-text">Este operario aún no tiene formaciones registradas.</p>
                ) : (
                  <div className="table-wrap" style={{ border: 0, marginTop: 12 }}>
                    <table>
                      <thead><tr><th>Formación</th><th>Fecha</th><th>Caducidad</th><th>Notas</th><th /></tr></thead>
                      <tbody>
                        {trainings.map((training) => (
                          <tr key={training.id}>
                            <td><strong>{training.training_name}</strong><div className="muted">{training.training_code}</div></td>
                            <td>{training.completed_date || <span className="muted">Sin fecha</span>}</td>
                            <td><TrainingBadge row={training} /></td>
                            <td>{training.notes || <span className="muted">—</span>}</td>
                            <td className="actions">
                              <Link href={`/operarios/${selected.id}/formaciones/${training.id}/editar`}>Editar</Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <p className="muted" style={{ marginTop: 12 }}>
                  <Link href="/avisos-formaciones">Ver avisos de caducidad de todos los centros</Link>
                </p>
              </div>
            ) : null}

            {vista === "movimientos" ? (
              <div className="op-panel">
                <h3 className="op-subtitle">Movimientos de equipación</h3>
                <p className="op-empty-text">Todas las entregas de EPIs y ropa del operario, de la más reciente a la más antigua.</p>
                {deliveryTable(deliveries, "movimientos")}
              </div>
            ) : null}
          </section>
        </div>
      ) : null}

      <p className="muted" style={{ marginTop: 16 }}>
        Los administradores ven las fichas de los operarios de sus centros. <Link href="/operarios">Actualizar</Link>
      </p>
    </>
  );
}
