import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, assignedCenterIds } from "@/lib/auth";
import { visibleCenters } from "@/lib/locations";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import { MACHINE_SELECT, statusBadgeClass } from "@/lib/machines";
import { deleteMachineAction, deleteMachineStateAction, deleteMachineTypeAction } from "@/app/actions/machines";
import { parseAnswerPairs } from "@/lib/types";
import type {
  Machine,
  MachineLoan,
  MachineState,
  MachineStatusLog,
  MachineType
} from "@/lib/types";

export const dynamic = "force-dynamic";

const TABS = [
  { key: "maquinaria", label: "Maquinaria", icon: "🧺" },
  { key: "uso", label: "Uso y registro", icon: "🛠" },
  { key: "historico", label: "Histórico", icon: "🕓" },
  { key: "situaciones", label: "Situaciones", icon: "📋" },
  { key: "tipos", label: "Tipos de máquina", icon: "⚙️" }
] as const;

type TabKey = (typeof TABS)[number]["key"];

type Params = {
  tab?: string;
  ok?: string;
  error?: string;
  q?: string;
  centro?: string;
  tipo?: string;
  situacion?: string;
  estado?: string;
  maquina?: string;
  desde?: string;
  hasta?: string;
};

export default async function MachineControlPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const user = await requireUser();
  const isManager = user.role !== "user";
  const isAdmin = user.role === "admin";
  const requestedTab = (TABS.find((tab) => tab.key === params.tab)?.key ?? "maquinaria") as TabKey;
  if (!isManager && requestedTab !== "maquinaria") {
    redirect("/control-maquinaria?tab=maquinaria");
  }
  const tab = requestedTab;
  const visibleTabs = isManager ? TABS : TABS.filter((item) => item.key === "maquinaria");

  const centers = visibleCenters(user);
  const scope = user.role === "admin" ? null : assignedCenterIds(user);
  const filterCenter = params.centro ? Number(params.centro) : null;
  const useCenter = filterCenter && centers.some((center) => center.id === filterCenter) ? filterCenter : null;
  const query = (params.q ?? "").trim().toLowerCase();
  const filterType = params.tipo ? Number(params.tipo) : null;
  const filterState = params.situacion ? Number(params.situacion) : null;

  const tabHref = (key: TabKey) => `/control-maquinaria?tab=${key}`;

  const newButton =
    tab === "maquinaria" && isManager ? (
      <Link className="btn" href="/maquinas/nueva">+ Nuevo registro</Link>
    ) : tab === "situaciones" ? (
      <Link className="btn" href="/estados-maquina/nuevo">+ Nueva situación</Link>
    ) : tab === "tipos" ? (
      <Link className="btn" href="/tipos-maquina/nuevo">+ Nuevo tipo</Link>
    ) : null;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Control de maquinaria</h1>
          <p>Gestión del inventario de planta: máquinas, préstamos, histórico, situaciones y tipos.</p>
        </div>
        {newButton}
      </div>

      <Flash ok={params.ok} error={params.error} />

      <nav className="cm-tabs" aria-label="Secciones de maquinaria">
        {visibleTabs.map((item) => (
          <Link key={item.key} href={tabHref(item.key)} className={tab === item.key ? "cm-tab active" : "cm-tab"}>
            <span aria-hidden="true">{item.icon}</span> {item.label}
          </Link>
        ))}
      </nav>

      {tab === "maquinaria" ? (
        <MachinesTab
          isManager={isManager}
          centers={centers}
          scope={scope}
          params={params}
          query={query}
          useCenter={useCenter}
          filterType={filterType}
          filterState={filterState}
        />
      ) : null}

      {tab === "uso" ? (
        <UsageTab scope={scope} centers={centers} params={params} query={query} useCenter={useCenter} />
      ) : null}

      {tab === "historico" ? (
        <HistoryTab
          scope={scope}
          centers={centers}
          params={params}
          query={query}
          useCenter={useCenter}
          filterState={filterState}
        />
      ) : null}

      {tab === "situaciones" ? <StatesTab isAdmin={isAdmin} query={query} /> : null}

      {tab === "tipos" ? <TypesTab isAdmin={isAdmin} query={query} /> : null}
    </>
  );
}

function MachinesTab({
  isManager,
  centers,
  scope,
  params,
  query,
  useCenter,
  filterType,
  filterState
}: {
  isManager: boolean;
  centers: { id: number; code: string; name: string }[];
  scope: number[] | null;
  params: Params;
  query: string;
  useCenter: number | null;
  filterType: number | null;
  filterState: number | null;
}) {
  const conditions: string[] = [];
  const args: unknown[] = [];
  if (scope) {
    if (scope.length === 0) conditions.push("1 = 0");
    else {
      conditions.push(`m.center_id IN (${scope.map(() => "?").join(",")})`);
      args.push(...scope);
    }
  }
  if (useCenter) {
    conditions.push("m.center_id = ?");
    args.push(useCenter);
  }
  let machines = db
    .prepare(MACHINE_SELECT + (conditions.length ? ` WHERE ${conditions.join(" AND ")}` : "") + " ORDER BY m.center_id, m.code")
    .all(...args) as Machine[];
  if (filterType) machines = machines.filter((machine) => machine.machine_type_id === filterType);
  if (filterState) machines = machines.filter((machine) => machine.status_id === filterState);
  if (query) {
    machines = machines.filter((machine) =>
      [machine.code, machine.brand, machine.model, machine.serial_number, machine.type_name, machine.center_code, machine.center_name]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query)
    );
  }

  const types = db.prepare("SELECT id, code, name FROM machine_types WHERE active = 1 ORDER BY name").all() as {
    id: number;
    code: string;
    name: string;
  }[];
  const states = db.prepare("SELECT id, code, name FROM machine_states WHERE active = 1 ORDER BY name").all() as {
    id: number;
    code: string;
    name: string;
  }[];
  const csvHref = `/api/exportar?tipo=maquinas${useCenter ? `&centro=${useCenter}` : ""}`;

  return (
    <>
      <div className="cm-toolbar">
      <form method="get" className="inline" style={{ flexWrap: "wrap" }}>
        <input type="hidden" name="tab" value="maquinaria" />
        <label htmlFor="cm-q" className="sr-only">Buscar</label>
        <input id="cm-q" type="search" name="q" defaultValue={params.q ?? ""} placeholder="Buscar código, marca, modelo…" style={{ maxWidth: 260 }} />
        {centers.length > 1 ? (
          <>
            <label htmlFor="cm-centro">Centro</label>
            <select id="cm-centro" name="centro" defaultValue={useCenter ? String(useCenter) : ""} style={{ maxWidth: 220 }}>
              <option value="">Todos los centros</option>
              {centers.map((center) => <option key={center.id} value={center.id}>{center.code} · {center.name}</option>)}
            </select>
          </>
        ) : null}
        <label htmlFor="cm-tipo">Tipo</label>
        <select id="cm-tipo" name="tipo" defaultValue={filterType ? String(filterType) : ""} style={{ maxWidth: 220 }}>
          <option value="">Todos los tipos</option>
          {types.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
        </select>
        <label htmlFor="cm-situacion">Situación</label>
        <select id="cm-situacion" name="situacion" defaultValue={filterState ? String(filterState) : ""} style={{ maxWidth: 220 }}>
          <option value="">Todas</option>
          {states.map((state) => <option key={state.id} value={state.id}>{state.name}</option>)}
        </select>
        <button className="btn btn-secondary btn-sm" type="submit">Filtrar</button>
      </form>
        <div className="inline">
          {isManager ? <a className="btn btn-secondary btn-sm" href={csvHref}>⬇ CSV</a> : null}
        </div>
      </div>

      <div className="table-wrap">
        {machines.length === 0 ? (
          <p className="empty">No hay máquinas con estos filtros.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Marca</th><th>Modelo</th><th>Nº de serie</th><th>Tipo</th><th>Centro</th>
                <th>Zona</th><th>Subzona</th><th>Uso</th><th>Foto</th><th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {machines.map((machine) => (
                <tr key={machine.id}>
                  <td><strong>{machine.brand || "—"}</strong><div className="muted">{machine.code}</div></td>
                  <td>{machine.model || "—"}</td>
                  <td>{machine.serial_number || "—"}</td>
                  <td>{machine.type_name}</td>
                  <td>{machine.center_name}</td>
                  <td>{machine.zone_name || <span className="muted">—</span>}</td>
                  <td>{machine.subzone_name || <span className="muted">—</span>}</td>
                  <td>{machine.use_notes || <span className="muted">—</span>}</td>
                  <td>
                    {machine.photo_path ? (
                      <img src={`/api/machine-photo/${machine.id}`} alt={`Foto de ${machine.code}`} width={44} height={44} style={{ width: 44, height: 44, objectFit: "cover", borderRadius: 8, display: "block" }} />
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td className="actions">
                    <div className="cm-actions">
                      <Link className="btn btn-secondary btn-sm" href={`/maquinas/${machine.id}`}>📋 Historial</Link>
                      <Link className="btn btn-secondary btn-sm" href={`/control-maquinaria?tab=uso&maquina=${machine.id}`}>🕓 Histórico</Link>
                      {isManager ? <Link className="btn btn-secondary btn-sm" href={`/maquinas/${machine.id}/editar`}>✏️ Editar</Link> : null}
                      {isManager ? (
                        <form action={deleteMachineAction}>
                          <input type="hidden" name="id" value={machine.id} />
                          <ConfirmButton message={`¿Borrar la máquina ${machine.code}?`} label="🗑 Borrar" className="btn btn-danger btn-sm" />
                        </form>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="muted" style={{ marginTop: 10 }}>
        {machines.length} de {machines.length} registros · Marca, modelo, nº de serie, tipo y ubicación · el estado sale del histórico
      </p>
    </>
  );
}

function UsageTab({
  scope,
  centers,
  params,
  query,
  useCenter
}: {
  scope: number[] | null;
  centers: { id: number; code: string; name: string }[];
  params: Params;
  query: string;
  useCenter: number | null;
}) {
  const where: string[] = [];
  const args: unknown[] = [];
  if (scope) {
    if (scope.length === 0) where.push("1 = 0");
    else {
      where.push(`l.center_id IN (${scope.map(() => "?").join(",")})`);
      args.push(...scope);
    }
  }
  if (useCenter) {
    where.push("l.center_id = ?");
    args.push(useCenter);
  }
  if (params.estado === "abierta") where.push("l.returned_at IS NULL");
  if (params.estado === "cerrada") where.push("l.returned_at IS NOT NULL");
  if (params.maquina) {
    where.push("l.machine_id = ?");
    args.push(Number(params.maquina));
  }
  const loans = db
    .prepare(
      `SELECT l.*,
        m.code AS machine_code, m.brand AS machine_brand, m.model AS machine_model,
        m.checkout_questions, m.return_questions,
        t.name AS machine_type_name,
        c.code AS center_code, c.name AS center_name,
        u.name AS user_name, r.name AS returned_by_name
       FROM machine_loans l
       JOIN machines m ON m.id = l.machine_id
       JOIN machine_types t ON t.id = m.machine_type_id
       JOIN centers c ON c.id = l.center_id
       LEFT JOIN users u ON u.id = l.user_id
       LEFT JOIN users r ON r.id = l.returned_by
      ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY l.taken_at DESC, l.id DESC LIMIT 300`
    )
    .all(...args) as (MachineLoan & { checkout_questions: string; return_questions: string })[];

  const filtered = query
    ? loans.filter((loan) =>
        [loan.machine_code, loan.machine_brand, loan.machine_model, loan.machine_type_name, loan.user_name, loan.center_name]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(query)
      )
    : loans;

  return (
    <>
      <form method="get" className="inline" style={{ marginBottom: 16 }}>
        <input type="hidden" name="tab" value="uso" />
        <label htmlFor="uso-q" className="sr-only">Buscar</label>
        <input id="uso-q" type="search" name="q" defaultValue={params.q ?? ""} placeholder="Buscar máquina u operario…" style={{ maxWidth: 260 }} />
        <label htmlFor="uso-estado">Uso</label>
        <select id="uso-estado" name="estado" defaultValue={params.estado ?? ""} style={{ maxWidth: 180 }}>
          <option value="">Todos los usos</option>
          <option value="abierta">Prestada ahora</option>
          <option value="cerrada">Devuelta</option>
        </select>
        {centers.length > 1 ? (
          <>
            <label htmlFor="uso-centro">Centro</label>
            <select id="uso-centro" name="centro" defaultValue={useCenter ? String(useCenter) : ""} style={{ maxWidth: 220 }}>
              <option value="">Todos los centros</option>
              {centers.map((center) => <option key={center.id} value={center.id}>{center.name}</option>)}
            </select>
          </>
        ) : null}
        <button className="btn btn-secondary btn-sm" type="submit">Filtrar</button>
      </form>

      <div className="table-wrap">
        {filtered.length === 0 ? (
          <p className="empty">No hay usos con estos filtros.</p>
        ) : (
          <table>
            <thead>
              <tr><th>Máquina</th><th>Usuario</th><th>Recogida</th><th>Devolución</th><th>Estado</th><th>Cuestionario</th><th>Acciones</th></tr>
            </thead>
            <tbody>
              {filtered.map((loan) => {
                const checkout = parseAnswerPairs(loan.checkout_answers, []);
                const ret = parseAnswerPairs(loan.return_answers, []);
                const incidents = [...checkout, ...ret].filter((pair) => pair.a === "no").length;
                return (
                  <tr key={loan.id}>
                    <td><Link href={`/maquinas/${loan.machine_id}`}><strong>{loan.machine_code}</strong></Link><div className="muted">{[loan.machine_brand, loan.machine_model].filter(Boolean).join(" ")}</div></td>
                    <td>{loan.user_name ?? "—"}{loan.returned_by_name ? <div className="muted">Devuelve: {loan.returned_by_name}</div> : null}</td>
                    <td>{loan.taken_at}</td>
                    <td>{loan.returned_at ?? "—"}</td>
                    <td>{loan.returned_at ? <span className="badge on">Devuelta</span> : <span className="badge warn">Prestada</span>}</td>
                    <td>{checkout.length + ret.length} respuestas{incidents > 0 ? ` · ⚠ ${incidents} incidencias` : ""}</td>
                    <td className="actions"><Link href={`/maquinas/${loan.machine_id}`}>Ver</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

function HistoryTab({
  scope,
  centers,
  params,
  query,
  useCenter,
  filterState
}: {
  scope: number[] | null;
  centers: { id: number; code: string; name: string }[];
  params: Params;
  query: string;
  useCenter: number | null;
  filterState: number | null;
}) {
  const where: string[] = [];
  const args: unknown[] = [];
  if (scope) {
    if (scope.length === 0) where.push("1 = 0");
    else {
      where.push(`l.center_id IN (${scope.map(() => "?").join(",")})`);
      args.push(...scope);
    }
  }
  if (useCenter) {
    where.push("l.center_id = ?");
    args.push(useCenter);
  }
  if (filterState) {
    where.push("l.status_id = ?");
    args.push(filterState);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(params.desde ?? "")) {
    where.push("date(l.created_at) >= ?");
    args.push(params.desde);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(params.hasta ?? "")) {
    where.push("date(l.created_at) <= ?");
    args.push(params.hasta);
  }
  const rows = db
    .prepare(
      `SELECT l.*,
        m.code AS machine_code, m.brand AS machine_brand, m.model AS machine_model,
        t.name AS machine_type_name,
        c.code AS center_code, c.name AS center_name,
        u.name AS user_name
       FROM machine_status_log l
       JOIN machines m ON m.id = l.machine_id
       JOIN machine_types t ON t.id = m.machine_type_id
       JOIN centers c ON c.id = l.center_id
       LEFT JOIN users u ON u.id = l.user_id
      ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY l.created_at DESC, l.id DESC LIMIT 300`
    )
    .all(...args) as MachineStatusLog[];

  const filtered = query
    ? rows.filter((row) =>
        [row.machine_code, row.machine_brand, row.machine_model, row.machine_type_name, row.status_name, row.center_name, row.note]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(query)
      )
    : rows;

  const states = db.prepare("SELECT id, name FROM machine_states ORDER BY active DESC, name").all() as { id: number; name: string }[];

  return (
    <>
      <form method="get" className="inline" style={{ marginBottom: 16 }}>
        <input type="hidden" name="tab" value="historico" />
        <label htmlFor="hist-q" className="sr-only">Buscar</label>
        <input id="hist-q" type="search" name="q" defaultValue={params.q ?? ""} placeholder="Buscar máquina, marca…" style={{ maxWidth: 240 }} />
        {centers.length > 1 ? (
          <>
            <label htmlFor="hist-centro">Centro</label>
            <select id="hist-centro" name="centro" defaultValue={useCenter ? String(useCenter) : ""} style={{ maxWidth: 200 }}>
              <option value="">Todos los centros</option>
              {centers.map((center) => <option key={center.id} value={center.id}>{center.name}</option>)}
            </select>
          </>
        ) : null}
        <label htmlFor="hist-estado">Situación</label>
        <select id="hist-estado" name="situacion" defaultValue={filterState ? String(filterState) : ""} style={{ maxWidth: 200 }}>
          <option value="">Todas</option>
          {states.map((state) => <option key={state.id} value={state.id}>{state.name}</option>)}
        </select>
        <label htmlFor="hist-desde">Desde</label>
        <input id="hist-desde" name="desde" type="date" defaultValue={params.desde ?? ""} style={{ maxWidth: 170 }} />
        <label htmlFor="hist-hasta">Hasta</label>
        <input id="hist-hasta" name="hasta" type="date" defaultValue={params.hasta ?? ""} style={{ maxWidth: 170 }} />
        <button className="btn btn-secondary btn-sm" type="submit">Filtrar</button>
      </form>

      <div className="table-wrap">
        {filtered.length === 0 ? (
          <p className="empty">Todavía no hay registros de situación.</p>
        ) : (
          <table>
            <thead>
              <tr><th>Fecha</th><th>Máquina</th><th>Situación</th><th>Marca</th><th>Modelo</th><th>Centro</th><th>Notas</th></tr>
            </thead>
            <tbody>
              {filtered.map((row) => (
                <tr key={row.id}>
                  <td>{row.created_at}</td>
                  <td><Link href={`/maquinas/${row.machine_id}`}>{row.machine_code}</Link><div className="muted">{row.machine_type_name}</div></td>
                  <td><span className={statusBadgeClass(row.status_name === "Operativo" || row.status_name === "Activa" ? "ACTIVA" : "", 0)}>{row.status_name || "—"}</span></td>
                  <td>{row.machine_brand || "—"}</td>
                  <td>{row.machine_model || "—"}</td>
                  <td>{row.center_name}</td>
                  <td>{row.note || "—"}{row.user_name ? <div className="muted">{row.user_name}</div> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

function StatesTab({ isAdmin, query }: { isAdmin: boolean; query: string }) {
  const states = db.prepare("SELECT * FROM machine_states ORDER BY active DESC, name").all() as MachineState[];
  const counts = db.prepare("SELECT status_id, COUNT(*) AS total FROM machines GROUP BY status_id").all() as { status_id: number; total: number }[];
  const countMap = new Map(counts.map((row) => [row.status_id, row.total]));
  const filtered = query
    ? states.filter((state) => `${state.name} ${state.code} ${state.description}`.toLowerCase().includes(query))
    : states;

  return (
    <>
      <form method="get" className="inline" style={{ marginBottom: 16 }}>
        <input type="hidden" name="tab" value="situaciones" />
        <label htmlFor="st-q" className="sr-only">Buscar</label>
        <input id="st-q" type="search" name="q" defaultValue={query} placeholder="Buscar situación…" style={{ maxWidth: 280 }} />
        <button className="btn btn-secondary btn-sm" type="submit">Filtrar</button>
      </form>
      <div className="table-wrap">
        {filtered.length === 0 ? <p className="empty">No hay situaciones. Crea la primera con «+ Nueva situación».</p> : (
          <table>
            <thead><tr><th>Situación</th><th>Descripción</th><th>Permite usar</th><th>Máquinas</th><th>Estado</th><th>Acciones</th></tr></thead>
            <tbody>
              {filtered.map((state) => (
                <tr key={state.id}>
                  <td><strong>{state.name}</strong><div className="muted">{state.code}</div></td>
                  <td>{state.description || <span className="muted">—</span>}</td>
                  <td>{state.blocks_use ? <span className="badge off">No</span> : <span className="badge on">Sí</span>}</td>
                  <td>{countMap.get(state.id) ?? 0}</td>
                  <td><span className={state.active ? "badge on" : "badge off"}>{state.active ? "Activo" : "Inactivo"}</span></td>
                  <td className="actions">
                    <Link href={`/estados-maquina/${state.id}/editar`}>Editar</Link>
                    {isAdmin && !(countMap.get(state.id) ?? 0) ? (
                      <form action={deleteMachineStateAction}>
                        <input type="hidden" name="id" value={state.id} />
                        <ConfirmButton message={`¿Borrar la situación ${state.name}?`} />
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

function TypesTab({ isAdmin, query }: { isAdmin: boolean; query: string }) {
  const types = db.prepare("SELECT * FROM machine_types ORDER BY active DESC, name").all() as MachineType[];
  const counts = db.prepare("SELECT machine_type_id, COUNT(*) AS total FROM machines GROUP BY machine_type_id").all() as { machine_type_id: number; total: number }[];
  const countMap = new Map(counts.map((row) => [row.machine_type_id, row.total]));
  const filtered = query
    ? types.filter((type) => `${type.name} ${type.code} ${type.description}`.toLowerCase().includes(query))
    : types;

  return (
    <>
      <form method="get" className="inline" style={{ marginBottom: 16 }}>
        <input type="hidden" name="tab" value="tipos" />
        <label htmlFor="ty-q" className="sr-only">Buscar</label>
        <input id="ty-q" type="search" name="q" defaultValue={query} placeholder="Buscar tipo…" style={{ maxWidth: 280 }} />
        <button className="btn btn-secondary btn-sm" type="submit">Filtrar</button>
      </form>
      <div className="table-wrap">
        {filtered.length === 0 ? <p className="empty">No hay tipos. Crea el primero con «+ Nuevo tipo».</p> : (
          <table>
            <thead><tr><th>Tipo</th><th>Descripción</th><th>Máquinas</th><th>Estado</th><th>Acciones</th></tr></thead>
            <tbody>
              {filtered.map((type) => (
                <tr key={type.id}>
                  <td><strong>{type.name}</strong><div className="muted">{type.code}</div></td>
                  <td>{type.description || <span className="muted">—</span>}</td>
                  <td>{countMap.get(type.id) ?? 0}</td>
                  <td><span className={type.active ? "badge on" : "badge off"}>{type.active ? "Activo" : "Inactivo"}</span></td>
                  <td className="actions">
                    <Link href={`/tipos-maquina/${type.id}/editar`}>Editar</Link>
                    {isAdmin && !(countMap.get(type.id) ?? 0) ? (
                      <form action={deleteMachineTypeAction}>
                        <input type="hidden" name="id" value={type.id} />
                        <ConfirmButton message={`¿Borrar el tipo ${type.name}?`} />
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
