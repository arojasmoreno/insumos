import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { canAccessCenter, requireUser } from "@/lib/auth";
import { ORDER_STATUS_LABEL, ORDER_DISPLAY_LABEL, DESTINATION_LABEL, orderDisplayStatus } from "@/lib/types";
import type { OrderLine, PurchaseOrder } from "@/lib/types";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import OrderPdfButton from "@/components/OrderPdfButton";
import { receiveOrderAction, cancelOrderAction, deleteOrderAction, repeatOrderAction, confirmOrderAction } from "@/app/actions/orders";
import { getCompanySettings } from "@/lib/equipment";
import HelpCard from "@/components/HelpCard";

function statusBadge(status: string) {
  const label = ORDER_DISPLAY_LABEL[status] ?? status;
  if (status === "recibido") return <span className="badge on">{label}</span>;
  if (status === "cancelado") return <span className="badge off">{label}</span>;
  if (status === "confirmado") return <span className="badge role">{label}</span>;
  if (status === "parcial") return <span className="badge epi">{label}</span>;
  return <span className="badge warn">{label}</span>;
}

export default async function OrderDetailPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();

  const order = db
    .prepare(
      `SELECT po.*, c.name AS center_name, c.code AS center_code, p.name AS provider_name,
              (SELECT COUNT(*) FROM order_lines ol WHERE ol.order_id = po.id AND ol.quantity_received > 0) AS received_any
         FROM purchase_orders po
         JOIN centers c ON c.id = po.center_id
         JOIN providers p ON p.id = po.provider_id
        WHERE po.id = ?`
    )
    .get(Number(id)) as PurchaseOrder | undefined;

  if (!order) redirect("/pedidos?error=" + encodeURIComponent("Pedido no encontrado."));
  if (user.role !== "admin" && !canAccessCenter(user, order.center_id)) {
    redirect("/pedidos?error=" + encodeURIComponent("Este pedido no pertenece a tu centro."));
  }

  const lines = db
    .prepare(
      `SELECT ol.*, m.code AS material_code, m.name AS material_name, m.unit, m.price, m.product_id
         FROM order_lines ol JOIN materials m ON m.id = ol.material_id
        WHERE ol.order_id = ? ORDER BY ol.id`
    )
    .all(order.id) as OrderLine[];

  const linePrice = (line: OrderLine) => (line.unit_price !== null && line.unit_price !== undefined ? line.unit_price : line.price ?? null);
  const anyPrice = lines.some((line) => linePrice(line) !== null);
  const totalCost = lines.reduce((sum, line) => {
    const p = linePrice(line);
    return sum + (p !== null ? line.quantity_ordered * p : 0);
  }, 0);
  const company = getCompanySettings();

  const receivedBy = order.received_by
    ? (db.prepare("SELECT name FROM users WHERE id = ?").get(order.received_by) as { name: string } | undefined)
    : undefined;
  const confirmedBy = order.confirmed_by
    ? (db.prepare("SELECT name FROM users WHERE id = ?").get(order.confirmed_by) as { name: string } | undefined)
    : undefined;
  const today = new Date().toISOString().slice(0, 10);
  const late = order.status === "pendiente" && order.expected_date && order.expected_date < today;

  const canEdit = user.role !== "user" && order.status === "pendiente" && !order.confirmed_at && !order.received_any;
  const canReceive = order.status === "pendiente";
  const display = orderDisplayStatus(order);
  const money = (value: number) => `${value.toFixed(2).replace(".", ",")} €`;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Pedido {order.code}</h1>
          <p>
            {order.center_code} · {order.center_name} · {order.provider_name}
          </p>
        </div>
        <div className="inline">
          {statusBadge(display)}
          <OrderPdfButton
            companyName={company.name || "Insumos"}
            order={{
              code: order.code,
              center: `${order.center_code} · ${order.center_name}`,
              provider: order.provider_name ?? "",
              status: ORDER_DISPLAY_LABEL[display] ?? ORDER_STATUS_LABEL[order.status],
              createdAt: order.created_at,
              notes: order.notes,
              lines: lines.map((line) => ({
                code: line.material_code ?? "",
                name: line.material_name ?? "",
                unit: line.unit ?? "",
                quantity: line.quantity_ordered,
                received: line.quantity_received,
                destination: line.destination,
                price: linePrice(line)
              }))
            }}
          />
          {user.role !== "user" ? (
            <form action={repeatOrderAction} style={{ display: "inline" }}>
              <input type="hidden" name="id" value={order.id} />
              <ConfirmButton message="¿Crear un pedido nuevo con las mismas líneas?" label="🔁 Repetir pedido" className="btn btn-secondary btn-sm" />
            </form>
          ) : null}
          {canEdit ? (
            <Link className="btn btn-secondary btn-sm" href={`/pedidos/${order.id}/editar`}>
              Editar pedido
            </Link>
          ) : null}
        </div>
      </div>

      <Flash ok={query.ok} error={query.error} />
      <HelpCard role={user.role} onlyIds={["orders"]} />

      <div className="card">
        <h2>Detalle</h2>
        <dl style={{ marginTop: 12 }}>
          <div className="answer">
            <dt>Estado</dt>
            <dd>
              {statusBadge(display)} <span className="muted">{ORDER_DISPLAY_LABEL[display]}</span>
            </dd>
          </div>
          <div className="answer">
            <dt>Proveedor</dt>
            <dd>{order.provider_name}</dd>
          </div>
          <div className="answer">
            <dt>Centro</dt>
            <dd>
              {order.center_code} · {order.center_name}
            </dd>
          </div>
          <div className="answer">
            <dt>Fecha del pedido</dt>
            <dd>{order.created_at.slice(0, 16)}</dd>
          </div>
          <div className="answer">
            <dt>Entrega prevista</dt>
            <dd>
              {order.expected_date ? (
                <span className={late ? "order-late" : undefined}>
                  {order.expected_date}
                  {late ? " · retrasada" : ""}
                </span>
              ) : (
                <span className="muted">Sin fecha</span>
              )}
            </dd>
          </div>
          {order.confirmed_at ? (
            <div className="answer">
              <dt>Confirmado</dt>
              <dd>
                {order.confirmed_at.slice(0, 16)}
                {confirmedBy ? ` · por ${confirmedBy.name}` : ""}
              </dd>
            </div>
          ) : null}
          <div className="answer">
            <dt>Notas</dt>
            <dd>{order.notes || <span className="muted">—</span>}</dd>
          </div>
          {order.received_at ? (
            <div className="answer">
              <dt>Recepción completa</dt>
              <dd>
                {order.received_at.slice(0, 16)}
                {receivedBy ? ` · por ${receivedBy.name}` : ""}
              </dd>
            </div>
          ) : order.received_by && order.received_any ? (
            <div className="answer">
              <dt>Última recepción</dt>
              <dd>por {receivedBy?.name ?? "—"} (parcial)</dd>
            </div>
          ) : null}
          {order.albaran || order.receive_note ? (
            <div className="answer">
              <dt>Albarán / nota</dt>
              <dd>
                {order.albaran ? <strong>Nº {order.albaran}</strong> : null}
                {order.albaran && order.receive_note ? " · " : ""}
                {order.receive_note || null}
                {!order.albaran && !order.receive_note ? <span className="muted">—</span> : null}
              </dd>
            </div>
          ) : null}
        </dl>
        {order.albaran_photo ? (
          <div style={{ marginTop: 12 }}>
            <h3 style={{ marginBottom: 8 }}>Foto del albarán</h3>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={order.albaran_photo} alt={`Albarán del pedido ${order.code}`} className="albaran-photo" />
          </div>
        ) : null}
      </div>

      <div className="card">
        <h2>Líneas del pedido</h2>
        <div className="table-wrap" style={{ border: 0, marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                <th>Material</th>
                <th>Pedido</th>
                <th>Recibido</th>
                <th>Pendiente</th>
                <th>Destino</th>
                <th>Precio</th>
                <th>Importe</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => {
                const pending = line.quantity_ordered - line.quantity_received;
                const price = linePrice(line);
                return (
                  <tr key={line.id}>
                    <td>
                      <strong>{line.material_name}</strong>
                      <div className="muted">{[line.material_code, line.unit].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td>{line.quantity_ordered}</td>
                    <td>{line.quantity_received}</td>
                    <td>{pending > 0 ? pending : <span className="badge on">Completo</span>}</td>
                    <td>
                      <span className={`badge ${line.destination}`}>{DESTINATION_LABEL[line.destination]}</span>
                    </td>
                    <td>{price !== null ? money(price) : <span className="muted">—</span>}</td>
                    <td>{price !== null ? money(line.quantity_ordered * price) : <span className="muted">—</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {anyPrice ? (
          <p style={{ marginTop: 12, textAlign: "right", fontSize: 16 }}>
            <strong>Total estimado del pedido: {money(totalCost)}</strong>
          </p>
        ) : (
          <p className="hint" style={{ marginTop: 10 }}>Los materiales de este pedido no tienen precio. Puedes ponérselo en el catálogo o al recibir el pedido.</p>
        )}
      </div>

      {order.status === "pendiente" && !order.confirmed_at && user.role !== "user" ? (
        <div className="card">
          <h2>Confirmar el pedido con el proveedor</h2>
          <p className="muted" style={{ marginTop: 6 }}>Marca el pedido como confirmado cuando el proveedor acepte el pedido. Después ya no se puede editar. La recepción sigue disponible.</p>
          <form action={confirmOrderAction} style={{ marginTop: 12 }} className="inline">
            <input type="hidden" name="id" value={order.id} />
            <label htmlFor="confirm_expected">Entrega prevista (opcional)</label>
            <input id="confirm_expected" name="expected_date" type="date" defaultValue={order.expected_date || ""} />
            <button className="btn btn-secondary" type="submit">Confirmar pedido</button>
          </form>
        </div>
      ) : null}

      {canReceive ? (
        <div className="card">
          <h2>Comprobar la llegada y sumar al almacén</h2>
          <p className="muted" style={{ marginTop: 6 }}>
            Escribe cuántas unidades han llegado bien en cada línea. Esa cantidad se suma al stock del destino indicado
            (fábrica o empresa). Si llega solo parte, el pedido sigue pendiente con lo que falta. Si escribes el precio de una línea, se guarda como último precio del proveedor.
          </p>

          <form action={receiveOrderAction} style={{ marginTop: 16 }} encType="multipart/form-data">
            <input type="hidden" name="id" value={order.id} />
            <div className="receive-grid">
              {lines.map((line) => {
                const pending = line.quantity_ordered - line.quantity_received;
                return (
                  <div className="receive-row" key={line.id} style={{ gridTemplateColumns: "1.6fr 140px 130px 130px" }}>
                    <div className="field">
                      <label>
                        {line.material_name} ({line.material_code})
                      </label>
                      <span className="hint">
                        Pedido: {line.quantity_ordered} · Ya recibido: {line.quantity_received} · Queda: {pending}
                      </span>
                    </div>
                    <div className="field">
                      <label htmlFor={`received_${line.id}`}>Llegó bien ahora</label>
                      <input
                        id={`received_${line.id}`}
                        name={`received_${line.id}`}
                        type="number"
                        min="0"
                        max={pending}
                        step="1"
                        defaultValue={pending > 0 ? "0" : "0"}
                        disabled={pending <= 0}
                        required={pending > 0}
                      />
                      {pending <= 0 ? <input type="hidden" name={`received_${line.id}`} value="0" /> : null}
                    </div>
                    <div className="field">
                      <label htmlFor={`price_${line.id}`}>Precio unitario (€)</label>
                      <input
                        id={`price_${line.id}`}
                        name={`price_${line.id}`}
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder={linePrice(line) !== null ? String(linePrice(line)) : "Opcional"}
                      />
                    </div>
                    <div className="field">
                      <label>Destino</label>
                      <span className={`badge ${line.destination}`}>{DESTINATION_LABEL[line.destination]}</span>
                      <span className="hint">Se suma al stock {line.destination === "fabrica" ? "fábrica" : "empresa"}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="form-grid" style={{ marginTop: 16 }}>
              <div className="field">
                <label htmlFor="albaran">Número de albarán</label>
                <input id="albaran" name="albaran" type="text" defaultValue={order.albaran ?? ""} placeholder="Ejemplo: 2026-0451" />
              </div>
              <div className="field">
                <label htmlFor="albaran_photo">Foto del albarán (opcional)</label>
                <input id="albaran_photo" name="albaran_photo" type="file" accept="image/*" capture="environment" />
                <span className="hint">Máximo 1,5 MB. Se guarda junto al pedido.</span>
              </div>
              <div className="field full">
                <label htmlFor="receive_note">Nota de recepción (opcional)</label>
                <input id="receive_note" name="receive_note" type="text" placeholder="Llega completo, falta una caja…" />
              </div>
            </div>

            <div className="form-actions">
              <button className="btn" type="submit">
                Guardar recepción y sumar stock
              </button>
              {canEdit ? (
                <form action={cancelOrderAction} style={{ display: "inline" }}>
                  <input type="hidden" name="id" value={order.id} />
                  <ConfirmButton message="¿Cancelar este pedido? No sumará stock." label="Cancelar pedido" className="btn btn-danger" />
                </form>
              ) : null}
            </div>
          </form>
        </div>
      ) : order.status === "recibido" ? (
        <div className="card">
          <p className="muted">Pedido recibido por completo. El stock ya se ha sumado en el destino de cada línea.</p>
        </div>
      ) : (
        <div className="card">
          <p className="muted">Pedido cancelado. No ha sumado stock.</p>
        </div>
      )}

      {user.role === "admin" ? (
        <div className="card">
          <form action={deleteOrderAction}>
            <input type="hidden" name="id" value={order.id} />
            <ConfirmButton message="¿Borrar este pedido? El stock ya sumado no se revierte solo." label="Borrar pedido" className="btn btn-danger" />
          </form>
        </div>
      ) : null}
    </>
  );
}
