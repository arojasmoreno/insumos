import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { canAccessCenter, requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import OrderLinesEditor from "@/components/OrderLinesEditor";
import { updateOrderAction } from "@/app/actions/orders";

export default async function EditOrderPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/pedidos?error=" + encodeURIComponent("No tienes permiso para editar pedidos."));

  const order = db.prepare("SELECT * FROM purchase_orders WHERE id = ?").get(Number(id)) as
    | { id: number; center_id: number; provider_id: number; code: string; status: string; notes: string; expected_date: string; confirmed_at: string }
    | undefined;
  if (!order) redirect("/pedidos?error=" + encodeURIComponent("Pedido no encontrado."));
  if (user.role !== "admin" && !canAccessCenter(user, order.center_id)) {
    redirect("/pedidos?error=" + encodeURIComponent("Este pedido no pertenece a tu centro."));
  }
  if (order.status !== "pendiente") {
    redirect(`/pedidos/${order.id}?error=` + encodeURIComponent("Solo se puede editar un pedido pendiente."));
  }
  if (order.confirmed_at) {
    redirect(`/pedidos/${order.id}?error=` + encodeURIComponent("El pedido ya está confirmado. No se puede editar."));
  }

  const provider = db.prepare("SELECT name FROM providers WHERE id = ?").get(order.provider_id) as { name: string } | undefined;
  const lines = db.prepare("SELECT material_id, quantity_ordered, destination FROM order_lines WHERE order_id = ? ORDER BY id").all(order.id) as {
    material_id: number; quantity_ordered: number; destination: string;
  }[];

  // Only the products already in the order are sent to the page. New ones are searched on the server.
  const lineIds = [...new Set(lines.map((line) => line.material_id))];
  const materials = lineIds.length
    ? (db
        .prepare(
          `SELECT m.id, m.code, m.name, m.unit, m.provider_id, m.product_id, m.stock_fabrica, m.stock_empresa, m.min_stock, p.name AS provider_name
             FROM materials m LEFT JOIN providers p ON p.id = m.provider_id
            WHERE m.center_id = ? AND m.id IN (${lineIds.map(() => "?").join(",")})`
        )
        .all(order.center_id, ...lineIds) as {
        id: number; code: string; name: string; unit: string; provider_id: number | null; product_id: number | null;
        stock_fabrica: number; stock_empresa: number; min_stock: number; provider_name: string | null;
      }[])
    : [];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Editar pedido {order.code}</h1>
          <p>Pedido pendiente a {provider?.name ?? "un proveedor"}. Puedes cambiar cantidades, productos y destino de cada línea. Para cambiar de proveedor, crea un pedido nuevo o repite este.</p>
        </div>
      </div>

      <Flash error={query.error} />

      <div className="card">
        <form action={updateOrderAction}>
          <input type="hidden" name="id" value={order.id} />
          <input type="hidden" name="provider_id" value={order.provider_id} />
          <div className="form-grid">
            <div className="field">
              <label htmlFor="code">Código del pedido</label>
              <input id="code" name="code" type="text" defaultValue={order.code} />
            </div>

            <div className="field">
              <label>Proveedor</label>
              <span className="order-line-fixed">{provider?.name ?? "—"}</span>
            </div>

            <div className="field">
              <label htmlFor="expected_date">Fecha de entrega prevista</label>
              <input id="expected_date" name="expected_date" type="date" defaultValue={order.expected_date || ""} />
            </div>

            <div className="field full">
              <label htmlFor="notes">Notas del pedido</label>
              <textarea id="notes" name="notes" defaultValue={order.notes} />
            </div>
          </div>

          <h2 style={{ margin: "22px 0 12px" }}>Líneas del pedido</h2>
          <OrderLinesEditor
            materials={materials}
            remoteUrl={`/api/catalogo/opciones?tipo=pedido&centro=${order.center_id}&proveedor=${order.provider_id}`}
            fixedProviderId={order.provider_id}
            fixedProviderName={provider?.name ?? "Proveedor"}
            initialLines={lines.map((line) => ({
              material_id: String(line.material_id),
              quantity: String(line.quantity_ordered),
              destination: line.destination
            }))}
          />

          <div className="form-actions">
            <button className="btn" type="submit">
              Guardar cambios
            </button>
            <Link className="btn btn-secondary" href={`/pedidos/${order.id}`}>
              Cancelar
            </Link>
          </div>
        </form>
      </div>
    </>
  );
}
