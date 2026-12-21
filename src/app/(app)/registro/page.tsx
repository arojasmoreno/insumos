import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import type { ActivityLog } from "@/lib/types";
import Flash from "@/components/Flash";

export const dynamic = "force-dynamic";

const ENTITY_LABEL: Record<string, string> = {
  material: "Material",
  pedido: "Pedido",
  equipacion: "Equipación",
  maquina: "Máquina",
  usuario: "Usuario",
  centro: "Centro",
  proveedor: "Proveedor",
  operario: "Operario",
  importar: "Importación",
  copia: "Copia",
  avisos: "Avisos"
};
const ACTION_LABEL: Record<string, string> = {
  crear: "Creó",
  editar: "Editó",
  borrar: "Borró",
  stock: "Stock",
  entrega: "Entrega",
  pedido: "Pedido",
  mantenimiento: "Mantenimiento",
  importar: "Importó"
};

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ q?: string; tipo?: string; ok?: string; error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role !== "admin") redirect("/?error=" + encodeURIComponent("El registro de cambios es solo para administradores."));

  const where: string[] = [];
  const args: unknown[] = [];
  const q = (params.q ?? "").trim();
  if (q) {
    where.push("(summary LIKE ? OR user_name LIKE ? OR action LIKE ? OR entity_type LIKE ?)");
    const like = `%${q}%`;
    args.push(like, like, like, like);
  }
  if (params.tipo && ENTITY_LABEL[params.tipo]) {
    where.push("entity_type = ?");
    args.push(params.tipo);
  }
  const rows = db
    .prepare("SELECT * FROM activity_log" + (where.length ? " WHERE " + where.join(" AND ") : "") + " ORDER BY id DESC LIMIT 300")
    .all(...args) as ActivityLog[];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Registro de cambios</h1>
          <p>Quién creó, editó, borró, movió stock, entregó material o cambió un pedido. Los 300 últimos.</p>
        </div>
      </div>

      <Flash ok={params.ok} error={params.error} />

      <form method="get" className="inline" style={{ marginBottom: 16 }}>
        <label htmlFor="q">Buscar</label>
        <input id="q" name="q" type="search" defaultValue={q} placeholder="Persona, material, pedido…" style={{ maxWidth: 260 }} />
        <label htmlFor="tipo">Tipo</label>
        <select id="tipo" name="tipo" defaultValue={params.tipo ?? ""} style={{ maxWidth: 180 }}>
          <option value="">Todo</option>
          {Object.entries(ENTITY_LABEL).map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>
        <button className="btn btn-secondary btn-sm" type="submit">Filtrar</button>
      </form>

      <div className="table-wrap">
        {rows.length === 0 ? (
          <p className="empty">Aún no hay cambios guardados con ese filtro.</p>
        ) : (
          <table>
            <thead>
              <tr><th>Fecha</th><th>Quién</th><th>Acción</th><th>Tipo</th><th>Detalle</th></tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{row.created_at}</td>
                  <td><strong>{row.user_name || "Sistema"}</strong></td>
                  <td><span className="badge">{ACTION_LABEL[row.action] ?? row.action}</span></td>
                  <td>{ENTITY_LABEL[row.entity_type] ?? row.entity_type}</td>
                  <td>{row.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
