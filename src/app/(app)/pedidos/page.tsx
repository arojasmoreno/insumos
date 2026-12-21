import Link from "next/link";
import { db } from "@/lib/db";
import { centerScope, centerPlaceholders, requireUser } from "@/lib/auth";
import { ORDER_STATUS_LABEL, ORDER_DISPLAY_LABEL, orderDisplayStatus } from "@/lib/types";
import type { PurchaseOrder } from "@/lib/types";
import Flash from "@/components/Flash";
import { normalizeSearch } from "@/lib/catalog";

function statusBadge(status: string) {
  const label = ORDER_DISPLAY_LABEL[status] ?? status;
  if (status === "recibido") return <span className="badge on">{label}</span>;
  if (status === "cancelado") return <span className="badge off">{label}</span>;
  if (status === "confirmado") return <span className="badge role">{label}</span>;
  if (status === "parcial") return <span className="badge epi">{label}</span>;
  return <span className="badge warn">{label}</span>;
}

export default async function OrdersPage({
  searchParams
}: {
  searchParams: Promise<{ ok?: string; error?: string; centro?: string; estado?: string; proveedor?: string; q?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  const scope = centerScope(user);
  const filterCenter = params.centro ? Number(params.centro) : null;
  const filterProvider = params.proveedor ? Number(params.proveedor) : null;
  const filterStatus = params.estado && ["pendiente", "confirmado", "parcial", "recibido", "cancelado"].includes(params.estado) ? params.estado : null;
  const q = (params.q ?? "").trim();

  const query = `
    SELECT po.*, c.name AS center_name, c.code AS center_code, p.name AS provider_name,
           (SELECT COUNT(*) FROM order_lines ol WHERE ol.order_id = po.id) AS lines_count,
           (SELECT COUNT(*) FROM order_lines ol WHERE ol.order_id = po.id AND ol.quantity_received > 0) AS received_any,
           (SELECT ROUND(SUM(ol.quantity_ordered * COALESCE(ol.unit_price, m.price, 0)), 2) FROM order_lines ol JOIN materials m ON m.id = ol.material_id WHERE ol.order_id = po.id) AS total_cost
      FROM purchase_orders po
      JOIN centers c ON c.id = po.center_id
      JOIN providers p ON p.id = po.provider_id`;

  let orders: PurchaseOrder[];
  const conditions: string[] = [];
  const args: unknown[] = [];

  if (scope !== null) {
    if (scope.length > 1 || (scope.length === 1 && filterCenter && scope.includes(filterCenter))) {
      conditions.push(`po.center_id IN (${centerPlaceholders(scope)})`);
      args.push(...scope);
      if (filterCenter && scope.includes(filterCenter)) {
        conditions.push("po.center_id = ?");
        args.push(filterCenter);
      }
    } else if (scope.length === 1) {
      conditions.push("po.center_id = ?");
      args.push(scope[0]);
    } else {
      conditions.push("1 = 0");
    }
  } else if (filterCenter) {
    conditions.push("po.center_id = ?");
    args.push(filterCenter);
  }
  if (filterProvider) {
    conditions.push("po.provider_id = ?");
    args.push(filterProvider);
  }
  if (filterStatus) {
    if (filterStatus === "confirmado") {
      conditions.push("po.status = 'pendiente' AND po.confirmed_at <> '' AND NOT EXISTS (SELECT 1 FROM order_lines ol2 WHERE ol2.order_id = po.id AND ol2.quantity_received > 0)");
    } else if (filterStatus === "parcial") {
      conditions.push("po.status = 'pendiente' AND EXISTS (SELECT 1 FROM order_lines ol2 WHERE ol2.order_id = po.id AND ol2.quantity_received > 0)");
    } else {
      conditions.push("po.status = ?");
      args.push(filterStatus);
    }
  }

  const where = conditions.length ? " WHERE " + conditions.join(" AND ") : "";
  orders = db.prepare(query + where + " ORDER BY po.created_at DESC, po.id DESC").all(...args) as PurchaseOrder[];

  const needle = normalizeSearch(q);
  if (needle) {
    orders = orders.filter((order) =>
      normalizeSearch(`${order.code} ${order.provider_name ?? ""} ${order.center_code ?? ""} ${order.center_name ?? ""} ${order.albaran ?? ""}`).includes(needle)
    );
  }

  const centers = db.prepare("SELECT id, code, name FROM centers ORDER BY code").all() as {
    id: number; code: string; name: string;
  }[];
  const providers = db.prepare("SELECT id, name FROM providers ORDER BY name").all() as { id: number; name: string }[];
  const today = new Date().toISOString().slice(0, 10);

  const lowStockSql = `
    SELECT m.id, m.code, m.name, m.unit, m.stock_fabrica, m.stock_empresa, m.min_stock,
           m.provider_id, m.product_id, c.code AS center_code, c.id AS center_id, p.name AS provider_name
      FROM materials m JOIN centers c ON c.id = m.center_id
      LEFT JOIN providers p ON p.id = m.provider_id
     WHERE m.active = 1 AND m.min_stock > 0 AND (m.stock_fabrica + m.stock_empresa) <= m.min_stock`;
  const lowStock = user.role === "user"
    ? []
    : scope === null
      ? (db.prepare(lowStockSql + " ORDER BY c.code, m.name").all() as { id: number; code: string; name: string; unit: string; stock_fabrica: number; stock_empresa: number; min_stock: number; provider_id: number | null; product_id: number | null; center_code: string; center_id: number; provider_name: string | null }[])
      : scope.length
        ? (db.prepare(lowStockSql + ` AND m.center_id IN (${centerPlaceholders(scope)}) ORDER BY c.code, m.name`).all(...scope) as { id: number; code: string; name: string; unit: string; stock_fabrica: number; stock_empresa: number; min_stock: number; provider_id: number | null; product_id: number | null; center_code: string; center_id: number; provider_name: string | null }[])
        : [];

  const exportCenter = filterCenter && (scope === null || scope.includes(filterCenter)) ? `&centro=${filterCenter}` : "";

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Pedidos</h1>
          <p>
            {scope === null
              ? "Pedidos de todos los centros. Al recepcionar, el material entra en stock."
              : user.center_names.length
                ? `Pedidos de ${user.center_names.join(", ")}.`
                : "Pedidos de tus centros asignados."}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <a className="btn btn-secondary" href={`/api/exportar?tipo=pedidos${exportCenter}`}>
            ⬇ Exportar pedidos a Excel
          </a>
          {user.role !== "user" ? (
            <Link className="btn" href="/pedidos/nuevo">
              + Nuevo pedido
            </Link>
          ) : null}
        </div>
      </div>

      <Flash ok={params.ok} error={params.error} />

      {lowStock.length > 0 ? (
        <div className="card" style={{ marginBottom: 18 }}>
          <h2>Material bajo mínimo: pedido sugerido</h2>
          <p className="muted" style={{ marginTop: 4 }}>
            Estos materiales están en el mínimo o por debajo. La cantidad sugerida deja el doble del mínimo en el almacén.
          </p>
          <div className="table-wrap" style={{ border: 0, marginTop: 12 }}>
            <table>
              <thead>
                <tr>
                  <th>Material</th>
                  <th>Centro</th>
                  <th>Proveedor</th>
                  <th>Quedan</th>
                  <th>Mínimo</th>
                  <th>Sugerido</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {lowStock.map((row) => {
                  const total = row.stock_fabrica + row.stock_empresa;
                  const suggested = Math.max(1, row.min_stock * 2 - total);
                  return (
                    <tr key={row.id}>
                      <td><strong>{row.name}</strong><div className="muted">{row.code}</div></td>
                      <td>{row.center_code}</td>
                      <td>{row.provider_name || <span className="muted">Sin proveedor</span>}</td>
                      <td>{total} {row.unit}</td>
                      <td>{row.min_stock}</td>
                      <td><strong>{suggested} {row.unit}</strong></td>
                      <td className="actions">
                        {row.provider_id ? (
                          <Link href={`/pedidos/nuevo?centro=${row.center_id}&material=${row.id}&cantidad=${suggested}`}>Pedir</Link>
                        ) : (
                          <Link href={`/materiales/${row.id}/editar`}>Poner proveedor</Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <form method="get" className="inline" style={{ marginBottom: 16 }}>
        <label htmlFor="q">Buscar</label>
        <input id="q" name="q" type="search" defaultValue={q} placeholder="Código, proveedor, albarán…" style={{ maxWidth: 210 }} />
        {scope === null || (scope !== null && scope.length > 1) ? (
          <>
            <label htmlFor="centro">Centro</label>
            <select id="centro" name="centro" defaultValue={filterCenter ? String(filterCenter) : ""} style={{ maxWidth: 210 }}>
              <option value="">Todos mis centros</option>
              {centers.filter((center) => scope === null || scope.includes(center.id)).map((center) => (
                <option key={center.id} value={center.id}>
                  {center.code} · {center.name}
                </option>
              ))}
            </select>
          </>
        ) : scope !== null && scope.length === 1 ? (
          <input type="hidden" name="centro" value={scope[0]} />
        ) : null}

        <label htmlFor="proveedor">Proveedor</label>
        <select id="proveedor" name="proveedor" defaultValue={filterProvider ? String(filterProvider) : ""} style={{ maxWidth: 200 }}>
          <option value="">Todos</option>
          {providers.map((provider) => (
            <option key={provider.id} value={provider.id}>{provider.name}</option>
          ))}
        </select>

        <label htmlFor="estado">Estado</label>
        <select id="estado" name="estado" defaultValue={filterStatus ?? ""} style={{ maxWidth: 170 }}>
          <option value="">Todos</option>
          <option value="pendiente">Pendiente</option>
          <option value="confirmado">Confirmado</option>
          <option value="parcial">Recibido en parte</option>
          <option value="recibido">Recibido</option>
          <option value="cancelado">Cancelado</option>
        </select>

        <button className="btn btn-secondary btn-sm" type="submit">
          Filtrar
        </button>
        {q || filterProvider || filterStatus || filterCenter ? (
          <Link className="btn btn-ghost btn-sm" href="/pedidos">
            Limpiar
          </Link>
        ) : null}
      </form>

      <div className="table-wrap">
        {orders.length === 0 ? (
          <p className="empty">{q ? `Ningún pedido coincide con «${q}».` : "No hay pedidos con ese filtro."}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Pedido</th>
                <th>Centro</th>
                <th>Proveedor</th>
                <th>Líneas</th>
                <th>Fecha</th>
                <th>Entrega prevista</th>
                <th>Importe</th>
                <th>Estado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => {
                const display = orderDisplayStatus(order);
                const late = order.status === "pendiente" && order.expected_date && order.expected_date < today;
                return (
                  <tr key={order.id}>
                    <td>
                      <Link href={`/pedidos/${order.id}`}>
                        <strong>{order.code}</strong>
                      </Link>
                      {order.albaran ? <div className="muted">Albarán {order.albaran}</div> : null}
                    </td>
                    <td>
                      {order.center_code} · {order.center_name}
                    </td>
                    <td>{order.provider_name}</td>
                    <td>{order.lines_count ?? 0}</td>
                    <td>{order.created_at.slice(0, 10)}</td>
                    <td>
                      {order.expected_date ? (
                        <span className={late ? "order-late" : undefined}>
                          {order.expected_date}
                          {late ? " · vencida" : ""}
                        </span>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>{order.total_cost ? `${Number(order.total_cost).toFixed(2).replace(".", ",")} €` : <span className="muted">—</span>}</td>
                    <td>{statusBadge(display)}</td>
                    <td className="actions">
                      <Link href={`/pedidos/${order.id}`}>Ver detalle</Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <p className="hint" style={{ marginTop: 12 }}>
        {orders.length} pedidos visibles. {ORDER_STATUS_LABEL.pendiente}: aún no llegó todo. «Confirmado»: ya se habló con el proveedor. «Recibido en parte»: llegó una parte y falta el resto.
      </p>
    </>
  );
}
