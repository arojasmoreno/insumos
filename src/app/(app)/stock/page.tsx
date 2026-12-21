import Link from "next/link";
import { db } from "@/lib/db";
import { assignedCenterIds, centerPlaceholders, requireUser } from "@/lib/auth";
import { DESTINATION_LABEL } from "@/lib/types";
import type { Material, StockCount, StockLot, StockMovement } from "@/lib/types";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import SearchSelect from "@/components/SearchSelect";
import { adjustStockAction, countStockBulkAction, transferStockAction, addStockLotAction, deleteStockLotAction } from "@/app/actions/stock";
import { normalizeSearch, MATERIAL_STOCK_OR_ORDERED_SQL } from "@/lib/catalog";

function destinationBadge(destination: string) {
  return destination === "empresa" ? <span className="badge empresa">Empresa</span> : <span className="badge fabrica">Fábrica</span>;
}

export default async function StockPage({
  searchParams
}: {
  searchParams: Promise<{ ok?: string; error?: string; centro?: string; destino?: string; q?: string; bajo?: string; pagina?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  const scope = assignedCenterIds(user);
  const filter = params.centro ? Number(params.centro) : null;
  const destino = params.destino === "empresa" ? "empresa" : params.destino === "fabrica" ? "fabrica" : null;
  const q = (params.q ?? "").trim();
  const onlyLow = params.bajo === "1";

  const centers = db.prepare("SELECT id, code, name FROM centers ORDER BY code").all() as {
    id: number; code: string; name: string;
  }[];

  const isAdmin = user.role === "admin";
  const allowedCenters = isAdmin ? null : scope;
  const visibleFilter = filter && (!allowedCenters || allowedCenters.includes(filter)) ? filter : null;
  // An admin with no center chosen sees the stock of every center.
  const effectiveCenters = visibleFilter
    ? [visibleFilter]
    : isAdmin
      ? centers.map((center) => center.id)
      : scope;
  const showCenterColumn = effectiveCenters.length > 1;
  const allMaterials = effectiveCenters.length
    ? (db
        .prepare(
          `SELECT m.*, c.name AS center_name, c.code AS center_code
             FROM materials m JOIN centers c ON c.id = m.center_id
            WHERE m.center_id IN (${centerPlaceholders(effectiveCenters)}) AND ${MATERIAL_STOCK_OR_ORDERED_SQL} ORDER BY c.code, m.name`
        )
        .all(...effectiveCenters) as Material[])
    : [];

  const needle = normalizeSearch(q);
  const materials = allMaterials.filter((m) => {
    if (needle && !normalizeSearch(`${m.code} ${m.name} ${m.category} ${m.center_code ?? ""} ${m.center_name ?? ""}`).includes(needle)) return false;
    if (onlyLow && !(m.min_stock > 0 && m.stock_fabrica + m.stock_empresa <= m.min_stock)) return false;
    if (destino === "fabrica" && m.stock_fabrica <= 0) return false;
    if (destino === "empresa" && m.stock_empresa <= 0) return false;
    return true;
  });

  const movements = db
    .prepare(
      `SELECT sm.*, m.code AS material_code, m.name AS material_name, c.code AS center_code, u.name AS user_name
         FROM stock_movements sm
         JOIN materials m ON m.id = sm.material_id
         JOIN centers c ON c.id = sm.center_id
         LEFT JOIN users u ON u.id = sm.user_id
        ${isAdmin && !visibleFilter ? "" : effectiveCenters.length ? `WHERE sm.center_id IN (${centerPlaceholders(effectiveCenters)})` : "WHERE 1 = 0"}
        ORDER BY sm.created_at DESC, sm.id DESC LIMIT 60`
    )
    .all(...(isAdmin && !visibleFilter ? [] : effectiveCenters)) as StockMovement[];

  const counts = db
    .prepare(
      `SELECT sc.*, m.code AS material_code, m.name AS material_name, c.code AS center_code, u.name AS user_name
         FROM stock_counts sc
         JOIN materials m ON m.id = sc.material_id
         JOIN centers c ON c.id = sc.center_id
         LEFT JOIN users u ON u.id = sc.user_id
        ${isAdmin && !visibleFilter ? "" : effectiveCenters.length ? `WHERE sc.center_id IN (${centerPlaceholders(effectiveCenters)})` : "WHERE 1 = 0"}
        ORDER BY sc.created_at DESC, sc.id DESC LIMIT 20`
    )
    .all(...(isAdmin && !visibleFilter ? [] : effectiveCenters)) as StockCount[];

  const lots = db
    .prepare(
      `SELECT sl.*, m.code AS material_code, m.name AS material_name, m.unit AS material_unit, c.code AS center_code
         FROM stock_lots sl
         JOIN materials m ON m.id = sl.material_id
         JOIN centers c ON c.id = sl.center_id
        ${isAdmin && !visibleFilter ? "" : effectiveCenters.length ? `WHERE sl.center_id IN (${centerPlaceholders(effectiveCenters)})` : "WHERE 1 = 0"}
        ORDER BY sl.expires_on ASC, sl.id DESC LIMIT 100`
    )
    .all(...(isAdmin && !visibleFilter ? [] : effectiveCenters)) as StockLot[];

  const today = new Date().toISOString().slice(0, 10);
  const soonLimit = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const expiredLots = lots.filter((lot) => lot.expires_on && lot.expires_on < today);
  const soonLots = lots.filter((lot) => lot.expires_on && lot.expires_on >= today && lot.expires_on <= soonLimit);

  const canMove = user.role !== "user";
  const totalValue = allMaterials.reduce((sum, m) => sum + (m.price ?? 0) * (m.stock_fabrica + m.stock_empresa), 0);
  const hasPrices = allMaterials.some((m) => m.price !== null && m.price !== undefined);
  const money = (value: number) => `${value.toFixed(2).replace(",", ",")} €`;
  const lowMaterials = allMaterials.filter((m) => m.min_stock > 0 && m.stock_fabrica + m.stock_empresa <= m.min_stock);
  const outOfStock = allMaterials.filter((m) => m.stock_fabrica + m.stock_empresa <= 0);
  const noMovementCount = db
    .prepare(
      `SELECT COUNT(*) AS total FROM materials m
        WHERE m.active = 1 ${isAdmin && !visibleFilter ? "" : effectiveCenters.length ? `AND m.center_id IN (${centerPlaceholders(effectiveCenters)})` : "AND 1 = 0"}
          AND ${MATERIAL_STOCK_OR_ORDERED_SQL}
          AND NOT EXISTS (SELECT 1 FROM stock_movements sm WHERE sm.material_id = m.id AND sm.created_at >= datetime('now', '-90 days'))`
    )
    .get(...(isAdmin && !visibleFilter ? [] : effectiveCenters)) as { total: number };

  const filterBase = "/stock";
  const hasFilters = Boolean(q || onlyLow || destino || visibleFilter);
  const PAGE_SIZE = 100;
  const totalPages = Math.max(1, Math.ceil(materials.length / PAGE_SIZE));
  const page = Math.min(totalPages, Math.max(1, Math.trunc(Number(params.pagina) || 1)));
  const pageMaterials = materials.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const pageHref = (n: number) => {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (onlyLow) sp.set("bajo", "1");
    if (destino) sp.set("destino", destino);
    if (visibleFilter) sp.set("centro", String(visibleFilter));
    if (n > 1) sp.set("pagina", String(n));
    const s = sp.toString();
    return "/stock" + (s ? `?${s}` : "");
  };
  const pickerUrl = `/api/catalogo/opciones?tipo=stock${visibleFilter ? `&centro=${visibleFilter}` : ""}`;
  const exportCenter = visibleFilter ? `&centro=${visibleFilter}` : "";

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Stock / almacén</h1>
          <p>
            Existencias separadas por destino: <strong>fábrica</strong> y <strong>empresa</strong>. Al recepcionar un pedido, el
            material entra aquí.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {user.role !== "user" ? (
            <a className="btn btn-secondary" href={`/api/stock/informe${visibleFilter ? `?centro=${visibleFilter}` : ""}`}>
              ⬇ Informe de inventario (Excel)
            </a>
          ) : null}
          <Link className="btn btn-secondary" href={`/stock?destino=fabrica`}>
            Ver fábrica
          </Link>
        </div>
      </div>

      <Flash ok={params.ok} error={params.error} />

      {effectiveCenters.length ? (
        <div className="stock-kpis">
          <Link className={`kpi${lowMaterials.length ? " kpi-alert" : ""}`} href="/stock?bajo=1">
            <span className="kpi-label">📉 Bajo mínimo</span>
            <b>{lowMaterials.length}</b>
            <small>{outOfStock.length} sin stock</small>
          </Link>
          <div className="kpi">
            <span className="kpi-label">💶 Valor del stock</span>
            <b>{hasPrices ? money(totalValue) : "—"}</b>
            <small>{hasPrices ? "Según el precio de cada producto" : "Pon precios en el catálogo o al recibir"}</small>
          </div>
          <div className="kpi">
            <span className="kpi-label">📦 Productos</span>
            <b>{allMaterials.length}</b>
            <small>{noMovementCount.total} sin movimiento en 90 días</small>
          </div>
        </div>
      ) : null}

      <div className="dest-tabs">
        <Link href="/stock" className={destino === null ? "active" : undefined}>
          Todo
        </Link>
        <Link href="/stock?destino=fabrica" className={destino === "fabrica" ? "active" : undefined}>
          Fábrica
        </Link>
        <Link href="/stock?destino=empresa" className={destino === "empresa" ? "active" : undefined}>
          Empresa
        </Link>
      </div>

      <form method="get" className="inline" style={{ marginBottom: 16 }}>
        {destino ? <input type="hidden" name="destino" value={destino} /> : null}
        <label htmlFor="q">Buscar</label>
        <input id="q" name="q" type="search" defaultValue={q} placeholder="Código, nombre, centro…" style={{ maxWidth: 210 }} />
        {(isAdmin || (allowedCenters !== null && allowedCenters.length > 1)) ? (
          <>
            <label htmlFor="centro">Centro</label>
            <select id="centro" name="centro" defaultValue={filter ? String(filter) : ""} style={{ maxWidth: 220 }}>
              <option value="">Todos los centros</option>
              {centers.filter((center) => isAdmin || allowedCenters === null || allowedCenters.includes(center.id)).map((center) => (
                <option key={center.id} value={center.id}>
                  {center.code} · {center.name}
                </option>
              ))}
            </select>
          </>
        ) : null}
        <label className="check" style={{ margin: 0 }}>
          <input type="checkbox" name="bajo" value="1" defaultChecked={onlyLow} /> Solo bajo mínimo
        </label>
        <button className="btn btn-secondary btn-sm" type="submit">
          Filtrar
        </button>
        {hasFilters ? (
          <Link className="btn btn-ghost btn-sm" href={filterBase}>
            Limpiar
          </Link>
        ) : null}
      </form>

      {effectiveCenters.length ? (
        <>
          <div className="table-wrap" style={{ marginBottom: 20 }}>
            {materials.length === 0 ? (
              <p className="empty">
                {allMaterials.length === 0
                  ? "Este centro aún no tiene materiales. Crea materiales para empezar a sumar stock."
                  : "Ningún producto coincide con el filtro."}
              </p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Material</th>
                    {showCenterColumn ? <th>Centro</th> : null}
                    <th>Fábrica</th>
                    <th>Empresa</th>
                    <th>Total</th>
                    <th>Stock mínimo</th>
                    <th>Precio</th>
                    <th>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {pageMaterials.map((material) => {
                    const total = material.stock_fabrica + material.stock_empresa;
                    const low = material.min_stock > 0 && total <= material.min_stock;
                    return (
                      <tr key={material.id}>
                        <td>
                          <strong>{material.name}</strong>
                          <div className="muted">{[material.code, material.unit].filter(Boolean).join(" · ")}</div>
                        </td>
                        {showCenterColumn ? <td>{material.center_code}</td> : null}
                        <td>
                          {material.stock_fabrica} {material.unit}
                        </td>
                        <td>
                          {material.stock_empresa} {material.unit}
                        </td>
                        <td>
                          <strong>{total}</strong> {low ? <span className="badge warn">Bajo mínimo</span> : null}
                        </td>
                        <td>{material.min_stock}</td>
                        <td>{material.price !== null && material.price !== undefined ? money(material.price) : <span className="muted">—</span>}</td>
                        <td>{material.price !== null && material.price !== undefined ? money(total * material.price) : <span className="muted">—</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {totalPages > 1 ? (
            <div className="pager" style={{ marginBottom: 12 }}>
              {page > 1 ? <Link className="btn btn-secondary btn-sm" href={pageHref(page - 1)}>← Anterior</Link> : null}
              <span className="muted">Página {page} de {totalPages}</span>
              {page < totalPages ? <Link className="btn btn-secondary btn-sm" href={pageHref(page + 1)}>Siguiente →</Link> : null}
            </div>
          ) : null}

          <p className="hint" style={{ marginBottom: 16 }}>
            Mostrando {pageMaterials.length} de {materials.length} productos del stock (filtro actual).{" "}
            {hasPrices ? `Valor total del stock: ${money(totalValue)}. Los materiales sin precio no suman.` : ""}
            {visibleFilter ? ` Exporta el informe del centro elegido con el botón de arriba.` : ""}
          </p>

          {canMove && materials.length > 0 ? (
            <div className="card" style={{ marginBottom: 20 }}>
              <h2>🧮 Recuento rápido de varios productos</h2>
              <p className="muted" style={{ marginTop: 6 }}>
                Cuenta lo que hay en el estante y escribe solo las cantidades que has contado. Deja vacío lo que no has contado. La app calcula la diferencia, guarda un ajuste y apunta el recuento en el historial con tu nombre y la fecha.
              </p>
              <form action={countStockBulkAction} style={{ marginTop: 14 }}>
                <div className="table-wrap" style={{ border: 0 }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Producto</th>
                        <th>Sistema fábrica</th>
                        <th>Contado fábrica</th>
                        <th>Sistema empresa</th>
                        <th>Contado empresa</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageMaterials.map((material) => (
                        <tr key={material.id}>
                          <td>
                            <strong>{material.name}</strong>
                            <div className="muted">{[material.code, material.unit, material.center_code].filter(Boolean).join(" · ")}</div>
                          </td>
                          <td>{material.stock_fabrica}</td>
                          <td>
                            <input
                              aria-label={`Contado en fábrica de ${material.name}`}
                              name={`counted_${material.id}_fabrica`}
                              type="number"
                              min="0"
                              step="1"
                              placeholder="—"
                              style={{ maxWidth: 90 }}
                            />
                          </td>
                          <td>{material.stock_empresa}</td>
                          <td>
                            <input
                              aria-label={`Contado en empresa de ${material.name}`}
                              name={`counted_${material.id}_empresa`}
                              type="number"
                              min="0"
                              step="1"
                              placeholder="—"
                              style={{ maxWidth: 90 }}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="hint" style={{ marginTop: 8 }}>Se cuentan los {pageMaterials.length} productos de esta página. Usa el buscador de arriba o el paginador para acotar la lista.</p>
                <div className="form-grid" style={{ marginTop: 12 }}>
                  <div className="field">
                    <label htmlFor="bulk_note">Motivo o nota</label>
                    <input id="bulk_note" name="note" type="text" placeholder="Recuento mensual, inventario…" />
                  </div>
                </div>
                <div className="form-actions">
                  <button className="btn" type="submit">Guardar recuento</button>
                </div>
              </form>
            </div>
          ) : null}

          {canMove ? (
            <div className="grid" style={{ alignItems: "start", marginBottom: 20 }}>
              <div className="card">
                <h2>↔ Traspaso entre fábrica y empresa</h2>
                <p className="muted" style={{ marginTop: 6 }}>Mueve cantidad de un destino al otro sin entrada ni salida. El total no cambia.</p>
                <form action={transferStockAction} style={{ marginTop: 14 }}>
                  <div className="form-grid">
                    <div className="field full">
                      <label htmlFor="transfer_material_id">Material *</label>
                      <SearchSelect
                        id="transfer_material_id"
                        name="material_id"
                        options={[]}
                        remoteUrl={pickerUrl}
                        required
                        placeholder="Escribe para buscar un producto…"
                        emptyText="Ningún producto coincide."
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="transfer_from">Desde *</label>
                      <select id="transfer_from" name="from" defaultValue={destino === "empresa" ? "empresa" : "fabrica"} required>
                        <option value="fabrica">Fábrica</option>
                        <option value="empresa">Empresa</option>
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="transfer_quantity">Cantidad *</label>
                      <input id="transfer_quantity" name="quantity" type="number" min="1" step="1" required />
                    </div>
                    <div className="field full">
                      <label htmlFor="transfer_note">Nota</label>
                      <input id="transfer_note" name="note" type="text" placeholder="Opcional" />
                    </div>
                  </div>
                  <div className="form-actions">
                    <button className="btn btn-secondary" type="submit">Guardar traspaso</button>
                  </div>
                </form>
              </div>

              <div className="card">
                <h2>Entrada, salida o ajuste manual</h2>
                <p className="muted" style={{ marginTop: 6 }}>
                  Para material que no llega por pedido, o para corregir una diferencia. En «ajuste» un número negativo resta stock.
                </p>
                <form action={adjustStockAction} style={{ marginTop: 14 }}>
                  <div className="form-grid">
                    <div className="field full">
                      <label htmlFor="adjust_material_id">Material *</label>
                      <SearchSelect
                        id="adjust_material_id"
                        name="material_id"
                        options={[]}
                        remoteUrl={pickerUrl}
                        required
                        placeholder="Escribe para buscar un producto…"
                        emptyText="Ningún producto coincide."
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="destination">Destino *</label>
                      <select id="destination" name="destination" defaultValue={destino ?? "fabrica"} required>
                        <option value="fabrica">Fábrica</option>
                        <option value="empresa">Empresa</option>
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="type">Tipo *</label>
                      <select id="type" name="type" required>
                        <option value="entrada">Entrada (suma)</option>
                        <option value="salida">Salida (resta)</option>
                        <option value="ajuste">Ajuste (puede ser negativo)</option>
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="quantity">Cantidad *</label>
                      <input id="quantity" name="quantity" type="number" step="1" required />
                    </div>
                    <div className="field full">
                      <label htmlFor="note">Motivo</label>
                      <input id="note" name="note" type="text" placeholder="Consumo en planta, conteo, rotura…" />
                    </div>
                  </div>
                  <div className="form-actions">
                    <button className="btn" type="submit">Guardar movimiento</button>
                  </div>
                </form>
              </div>
            </div>
          ) : null}

          <div className="card" style={{ marginBottom: 20 }}>
            <h2>🏷 Lotes y caducidad</h2>
            <p className="muted" style={{ marginTop: 6 }}>
              Apunta el lote y la fecha de caducidad de los productos que lo necesiten, como EPI o ropa. La app avisa cuando caducan o están a punto de caducar.
              {expiredLots.length || soonLots.length ? ` Ahora hay ${expiredLots.length} caducados y ${soonLots.length} que caducan en 30 días.` : ""}
            </p>
            {lots.length > 0 ? (
              <div className="table-wrap" style={{ border: 0, marginTop: 12 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Producto</th>
                      <th>Lote</th>
                      <th>Caduca</th>
                      <th>Cantidad</th>
                      <th>Destino</th>
                      <th>Centro</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {lots.map((lot) => {
                      const expired = lot.expires_on < today;
                      const soon = !expired && lot.expires_on <= soonLimit;
                      return (
                        <tr key={lot.id}>
                          <td><strong>{lot.material_name}</strong><div className="muted">{lot.material_code}</div></td>
                          <td>{lot.lot || <span className="muted">—</span>}</td>
                          <td>
                            {lot.expires_on ? (
                              <span className={expired ? "order-late" : undefined}>
                                {lot.expires_on}
                                {expired ? " · caducado" : soon ? " · caduca pronto" : ""}
                              </span>
                            ) : (
                              <span className="muted">—</span>
                            )}
                          </td>
                          <td>{lot.quantity} {lot.material_unit}</td>
                          <td>{destinationBadge(lot.destination)}</td>
                          <td>{lot.center_code}</td>
                          <td className="actions">
                            {canMove ? (
                              <form action={deleteStockLotAction}>
                                <input type="hidden" name="id" value={lot.id} />
                                <ConfirmButton message="¿Borrar este lote?" label="Borrar" />
                              </form>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted" style={{ marginTop: 10 }}>No hay lotes apuntados.</p>
            )}
            {canMove && materials.length > 0 ? (
              <form action={addStockLotAction} style={{ marginTop: 16 }}>
                <h3 style={{ marginBottom: 10 }}>Añadir un lote</h3>
                <div className="form-grid">
                  <div className="field full">
                    <label htmlFor="lot_material_id">Material *</label>
                    <SearchSelect
                      id="lot_material_id"
                      name="material_id"
                      options={[]}
                      remoteUrl={pickerUrl}
                      required
                      placeholder="Escribe para buscar un producto…"
                      emptyText="Ningún producto coincide."
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="lot_code">Lote</label>
                    <input id="lot_code" name="lot" type="text" placeholder="Ejemplo: L-2026-04" />
                  </div>
                  <div className="field">
                    <label htmlFor="expires_on">Caduca *</label>
                    <input id="expires_on" name="expires_on" type="date" required />
                  </div>
                  <div className="field">
                    <label htmlFor="lot_quantity">Cantidad *</label>
                    <input id="lot_quantity" name="quantity" type="number" min="1" step="1" required />
                  </div>
                  <div className="field">
                    <label htmlFor="lot_destination">Destino</label>
                    <select id="lot_destination" name="destination" defaultValue={destino ?? "fabrica"}>
                      <option value="fabrica">Fábrica</option>
                      <option value="empresa">Empresa</option>
                    </select>
                  </div>
                  <div className="field full">
                    <label htmlFor="lot_note">Nota</label>
                    <input id="lot_note" name="note" type="text" placeholder="Opcional" />
                  </div>
                </div>
                <div className="form-actions">
                  <button className="btn btn-secondary" type="submit">Guardar lote</button>
                </div>
              </form>
            ) : null}
          </div>

          <div className="card" style={{ marginBottom: 20 }}>
            <h2>📋 Historial de recuentos</h2>
            {counts.length === 0 ? (
              <p className="empty">Aún no hay recuentos guardados.</p>
            ) : (
              <div className="table-wrap" style={{ border: 0, marginTop: 12 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Material</th>
                      <th>Centro</th>
                      <th>Destino</th>
                      <th>Sistema</th>
                      <th>Contado</th>
                      <th>Diferencia</th>
                      <th>Quién</th>
                    </tr>
                  </thead>
                  <tbody>
                    {counts.map((count) => (
                      <tr key={count.id}>
                        <td>{count.created_at.slice(0, 16)}</td>
                        <td><strong>{count.material_name}</strong><div className="muted">{count.material_code}</div></td>
                        <td>{count.center_code}</td>
                        <td>{destinationBadge(count.destination)}</td>
                        <td>{count.previous}</td>
                        <td>{count.counted}</td>
                        <td>
                          <strong>{count.difference > 0 ? `+${count.difference}` : count.difference}</strong>
                        </td>
                        <td>
                          {count.user_name || <span className="muted">—</span>}
                          {count.note ? <div className="muted">{count.note}</div> : null}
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
        <div className="card" style={{ marginBottom: 20 }}>
          <p className="muted">Elige un centro arriba para ver sus existencias de fábrica y empresa.</p>
        </div>
      )}

      <div className="card">
        <h2>Últimos movimientos</h2>
        {movements.length === 0 ? (
          <p className="empty">Aún no hay movimientos de stock.</p>
        ) : (
          <div className="table-wrap" style={{ border: 0, marginTop: 12 }}>
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Material</th>
                  <th>Centro</th>
                  <th>Destino</th>
                  <th>Tipo</th>
                  <th>Cantidad</th>
                  <th>Motivo</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((movement) => (
                  <tr key={movement.id}>
                    <td>{movement.created_at.slice(0, 16)}</td>
                    <td>
                      <strong>{movement.material_name}</strong>
                      <div className="muted">{movement.material_code}</div>
                    </td>
                    <td>{movement.center_code}</td>
                    <td>{destinationBadge(movement.destination)}</td>
                    <td>{movement.type === "entrada" ? "Entrada" : movement.type === "salida" ? "Salida" : "Ajuste"}</td>
                    <td>
                      <strong>
                        {movement.quantity > 0 ? "+" : ""}
                        {movement.quantity}
                      </strong>
                    </td>
                    <td>
                      {movement.note || <span className="muted">—</span>}
                      {movement.user_name ? <div className="muted">por {movement.user_name}</div> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="hint" style={{ marginTop: 12 }}>
        {DESTINATION_LABEL.fabrica} = material que queda en planta. {DESTINATION_LABEL.empresa} = material que queda en la empresa.
      </p>
    </>
  );
}
