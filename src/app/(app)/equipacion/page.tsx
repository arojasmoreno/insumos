import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, centerScope, centerPlaceholders } from "@/lib/auth";
import {
  DELIVERY_SELECT,
  EQUIPMENT_KIND_LABEL,
  equipmentMaterials,
  getCompanySettings,
  latestSizes
} from "@/lib/equipment";
import type { EquipmentDelivery } from "@/lib/types";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import DeliveryReceipt from "@/components/DeliveryReceipt";
import { createDeliveryAction, deleteDeliveryAction } from "@/app/actions/equipment";

export const dynamic = "force-dynamic";

type Params = {
  ok?: string;
  error?: string;
  centro?: string;
  tipo?: string;
  operario?: string;
  vista?: string;
};

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export default async function EquipmentPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") {
    redirect("/?error=" + encodeURIComponent("Solo los administradores pueden ver la equipación."));
  }

  const scope = centerScope(user);
  const centers = db.prepare("SELECT id, code, name FROM centers ORDER BY code").all() as { id: number; code: string; name: string }[];
  const visibleCenters = centers.filter((center) => scope === null || scope.includes(center.id));
  const requestedCenter = params.centro ? Number(params.centro) : null;
  const centerId = requestedCenter && visibleCenters.some((center) => center.id === requestedCenter) ? requestedCenter : null;
  const tipo = params.tipo === "epi" || params.tipo === "ropa" ? params.tipo : null;
  const requestedOperator = params.operario ? Number(params.operario) : null;
  const vista = params.vista === "tallas" ? "tallas" : "entregas";

  const operatorRows = db
    .prepare(
      `SELECT o.id, o.name, o.job, o.center_id, c.code AS center_code, c.name AS center_name
         FROM operators o JOIN centers c ON c.id = o.center_id
        WHERE o.active = 1 ${scope === null ? "" : scope.length ? `AND o.center_id IN (${centerPlaceholders(scope)})` : "AND 1 = 0"}
        ORDER BY o.name`
    )
    .all(...(scope ?? [])) as { id: number; name: string; job: string; center_id: number; center_code: string; center_name: string }[];
  const operatorId = requestedOperator && operatorRows.some((row) => row.id === requestedOperator) ? requestedOperator : null;

  const where: string[] = [];
  const args: unknown[] = [];
  if (scope !== null) {
    if (scope.length === 0) where.push("1 = 0");
    else {
      where.push(`ed.center_id IN (${centerPlaceholders(scope)})`);
      args.push(...scope);
    }
  }
  if (centerId) {
    where.push("ed.center_id = ?");
    args.push(centerId);
  }
  if (tipo) {
    where.push("ed.kind = ?");
    args.push(tipo);
  }
  if (operatorId) {
    where.push("ed.operator_id = ?");
    args.push(operatorId);
  }
  const deliveries = db
    .prepare(DELIVERY_SELECT + (where.length ? ` WHERE ${where.join(" AND ")}` : "") + " ORDER BY ed.delivered_on DESC, ed.id DESC")
    .all(...args) as EquipmentDelivery[];

  const materialCenterIds = centerId ? [centerId] : visibleCenters.map((center) => center.id);
  const materials = equipmentMaterials(materialCenterIds);
  const epiMaterials = materials.filter((m) => m.kind === "epi");
  const ropaMaterials = materials.filter((m) => m.kind === "ropa");
  const multiCenter = visibleCenters.length > 1;
  const sizes = latestSizes(deliveries);
  const company = getCompanySettings();

  const backParams = new URLSearchParams();
  if (centerId) backParams.set("centro", String(centerId));
  if (tipo) backParams.set("tipo", tipo);
  if (operatorId) backParams.set("operario", String(operatorId));
  if (vista !== "entregas") backParams.set("vista", vista);
  const back = "/equipacion" + (backParams.toString() ? `?${backParams.toString()}` : "");

  const href = (over: Partial<{ centro: number | null; tipo: string | null; operario: number | null; vista: string }>) => {
    const search = new URLSearchParams();
    const c = over.centro !== undefined ? over.centro : centerId;
    const t = over.tipo !== undefined ? over.tipo : tipo;
    const o = over.operario !== undefined ? over.operario : operatorId;
    const v = over.vista ?? vista;
    if (c) search.set("centro", String(c));
    if (t) search.set("tipo", t);
    if (o) search.set("operario", String(o));
    if (v !== "entregas") search.set("vista", v);
    const qs = search.toString();
    return "/equipacion" + (qs ? `?${qs}` : "");
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Equipación</h1>
          <p>Entregas de EPIs y ropa de trabajo a los operarios. Los pedidos se hacen en Pedidos, desde el proveedor de cada material.</p>
        </div>
        <div className="inline">
          <Link className="btn btn-secondary" href="/pedidos/nuevo">📦 Pedir equipación</Link>
          <Link className="btn btn-secondary" href="/materiales/nuevo">+ Nuevo material EPI o ropa</Link>
        </div>
      </div>

      <Flash ok={params.ok} error={params.error} />

      <div className="cm-tabs" role="tablist" aria-label="Vistas de equipación">
        <Link href={href({ vista: "entregas" })} className={vista === "entregas" ? "active" : undefined}>🧾 Entregas ({deliveries.length})</Link>
        <Link href={href({ vista: "tallas" })} className={vista === "tallas" ? "active" : undefined}>📏 Tallas ({sizes.length})</Link>
      </div>

      <form method="get" className="inline" style={{ marginBottom: 16 }}>
        <input type="hidden" name="vista" value={vista} />
        {visibleCenters.length > 1 ? (
          <>
            <label htmlFor="eq-centro">Centro</label>
            <select id="eq-centro" name="centro" defaultValue={centerId ? String(centerId) : ""} style={{ maxWidth: 240 }}>
              <option value="">Todos los centros</option>
              {visibleCenters.map((center) => (
                <option key={center.id} value={center.id}>{center.code} · {center.name}</option>
              ))}
            </select>
          </>
        ) : null}
        <label htmlFor="eq-tipo">Tipo</label>
        <select id="eq-tipo" name="tipo" defaultValue={tipo ?? ""} style={{ maxWidth: 160 }}>
          <option value="">Todo</option>
          <option value="epi">EPIs</option>
          <option value="ropa">Ropa</option>
        </select>
        <label htmlFor="eq-operario">Operario</label>
        <select id="eq-operario" name="operario" defaultValue={operatorId ? String(operatorId) : ""} style={{ maxWidth: 240 }}>
          <option value="">Todos</option>
          {operatorRows.map((row) => (
            <option key={row.id} value={row.id}>{row.name} · {row.center_code}</option>
          ))}
        </select>
        <button className="btn btn-secondary btn-sm" type="submit">Filtrar</button>
        <span className="muted">{deliveries.length} entregas</span>
      </form>

      {vista === "entregas" ? (
        <>
          <div className="card" style={{ marginBottom: 18 }}>
            <h2>Entregar EPI o ropa</h2>
            <p className="muted" style={{ marginTop: 4 }}>
              Elige el operario y el material. Si hay stock en el centro, se descuenta solo. Si no hay stock, la entrega se guarda igual.
            </p>
            {materials.length === 0 ? (
              <p className="empty">
                No hay materiales de tipo EPI o Ropa en {centerId ? "este centro" : "tus centros"}.{" "}
                <Link href="/materiales/nuevo">Crea un material</Link> y marca su tipo como EPI o Ropa. Después pídelo a su proveedor.
              </p>
            ) : (
              <form action={createDeliveryAction} style={{ marginTop: 12 }}>
                <input type="hidden" name="back" value={back} />
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="operator_id">Operario *</label>
                    <select id="operator_id" name="operator_id" required defaultValue={operatorId ? String(operatorId) : ""}>
                      <option value="">Elige un operario</option>
                      {operatorRows.map((row) => (
                        <option key={row.id} value={row.id}>{row.name} · {row.center_code}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="material_id">Material *</label>
                    <select id="material_id" name="material_id" required defaultValue="">
                      <option value="">Elige un material</option>
                      {epiMaterials.length ? (
                        <optgroup label="EPIs">
                          {epiMaterials.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.code} · {m.name} ({m.stock_fabrica + m.stock_empresa} {m.unit}){multiCenter ? ` · ${m.center_code}` : ""}
                            </option>
                          ))}
                        </optgroup>
                      ) : null}
                      {ropaMaterials.length ? (
                        <optgroup label="Ropa de trabajo">
                          {ropaMaterials.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.code} · {m.name} ({m.stock_fabrica + m.stock_empresa} {m.unit}){multiCenter ? ` · ${m.center_code}` : ""}
                            </option>
                          ))}
                        </optgroup>
                      ) : null}
                    </select>
                    <span className="hint">El material y el operario deben ser del mismo centro.</span>
                  </div>
                  <div className="field">
                    <label htmlFor="size">Talla</label>
                    <input id="size" name="size" type="text" placeholder="S, M, L, XL, 42…" />
                  </div>
                  <div className="field">
                    <label htmlFor="quantity">Cantidad *</label>
                    <input id="quantity" name="quantity" type="number" min="1" step="1" defaultValue="1" required />
                  </div>
                  <div className="field">
                    <label htmlFor="delivered_on">Fecha</label>
                    <input id="delivered_on" name="delivered_on" type="date" defaultValue={todayIso()} />
                  </div>
                  <div className="field">
                    <label htmlFor="notes">Notas</label>
                    <input id="notes" name="notes" type="text" placeholder="Renovación, primera entrega…" />
                  </div>
                </div>
                <div className="form-actions">
                  <button className="btn" type="submit">Guardar entrega</button>
                </div>
              </form>
            )}
          </div>

          <div className="card">
            <h2>Entregas de equipación</h2>
            {deliveries.length === 0 ? (
              <p className="empty">Aún no hay entregas con estos filtros.</p>
            ) : (
              <div className="table-wrap" style={{ border: 0, marginTop: 12 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Operario</th>
                      <th>Material</th>
                      <th>Tipo</th>
                      <th>Talla</th>
                      <th>Cantidad</th>
                      <th>Notas</th>
                      <th>Quién</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {deliveries.map((delivery) => (
                      <tr key={delivery.id}>
                        <td>{delivery.delivered_on}</td>
                        <td>
                          <Link href={`/operarios?id=${delivery.operator_id}&vista=${delivery.kind === "epi" ? "epis" : "ropa"}`}>
                            <strong>{delivery.operator_name}</strong>
                          </Link>
                          <div className="muted">{delivery.center_code}</div>
                        </td>
                        <td>
                          <strong>{delivery.material_name}</strong>
                          <div className="muted">{delivery.material_code}</div>
                        </td>
                        <td><span className={`badge ${delivery.kind}`}>{EQUIPMENT_KIND_LABEL[delivery.kind]}</span></td>
                        <td>{delivery.size || <span className="muted">—</span>}</td>
                        <td>{delivery.quantity} {delivery.material_unit}</td>
                        <td>{delivery.notes || <span className="muted">—</span>}</td>
                        <td>{delivery.user_name || <span className="muted">—</span>}</td>
                        <td className="actions">
                          <DeliveryReceipt
                            delivery={{
                              delivered_on: delivery.delivered_on,
                              operator_name: delivery.operator_name ?? "",
                              center_name: `${delivery.center_code ?? ""} · ${delivery.center_name ?? ""}`,
                              material_code: delivery.material_code ?? "",
                              material_name: delivery.material_name ?? "",
                              kind: delivery.kind,
                              size: delivery.size,
                              quantity: delivery.quantity,
                              unit: delivery.material_unit ?? "",
                              notes: delivery.notes,
                              user_name: delivery.user_name
                            }}
                            companyName={company.name || "Insumos"}
                          />
                          <form action={deleteDeliveryAction}>
                            <input type="hidden" name="id" value={delivery.id} />
                            <input type="hidden" name="back" value={back} />
                            <ConfirmButton message={`¿Borrar la entrega de ${delivery.material_name} a ${delivery.operator_name}? El stock descontado se devuelve.`} label="Quitar" className="btn btn-ghost btn-sm" />
                          </form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="card">
          <h2>Tallas por operario</h2>
          <p className="muted" style={{ marginTop: 4 }}>Última talla entregada de cada material a cada operario.</p>
          {sizes.length === 0 ? (
            <p className="empty">Todavía no hay tallas. Se guardan solas al entregar EPIs o ropa con la talla puesta.</p>
          ) : (
            <div className="table-wrap" style={{ border: 0, marginTop: 12 }}>
              <table>
                <thead><tr><th>Operario</th><th>Centro</th><th>Material</th><th>Tipo</th><th>Talla</th><th>Última entrega</th></tr></thead>
                <tbody>
                  {sizes.map((row, index) => (
                    <tr key={`${row.operator_id}-${row.material_name}-${index}`}>
                      <td><Link href={`/operarios?id=${row.operator_id}`}><strong>{row.operator_name}</strong></Link></td>
                      <td>{row.center_name}</td>
                      <td>{row.material_name}</td>
                      <td><span className={`badge ${row.kind}`}>{EQUIPMENT_KIND_LABEL[row.kind]}</span></td>
                      <td><strong>{row.size}</strong></td>
                      <td>{row.delivered_on}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </>
  );
}
