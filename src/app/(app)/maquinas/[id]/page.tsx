import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { getMachine, canSeeCenter, statusBadgeClass, machineQuestions } from "@/lib/machines";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import MachineQuestions from "@/components/MachineQuestions";
import HelpCard from "@/components/HelpCard";
import QrCode from "@/components/QrCode";
import { returnMachineAction, deleteMachineAction, checkoutMachineAction, addMaintenanceAction } from "@/app/actions/machines";
import { parseAnswerPairs } from "@/lib/types";
import type { MachineLoan, MachineMaintenance } from "@/lib/types";
import { formatDate } from "@/lib/today";

function answerText(v: string): string {
  return v === "si" ? "Sí" : v === "no" ? "No" : "—";
}

export default async function MachineDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  const machineId = Number(id);
  const machine = getMachine(machineId);
  if (!machine) redirect("/control-maquinaria?tab=maquinaria&error=" + encodeURIComponent("Máquina no encontrada."));
  if (!canSeeCenter(user, machine.center_id)) redirect("/control-maquinaria?tab=maquinaria&error=" + encodeURIComponent("Esta máquina no pertenece a tu centro."));

  const canManage = user.role !== "user";
  const questions = machineQuestions(machine);
  const openLoan = db.prepare("SELECT * FROM machine_loans WHERE machine_id = ? AND returned_at IS NULL ORDER BY taken_at DESC LIMIT 1").get(machineId) as MachineLoan | undefined;
  const history = db.prepare(
    `SELECT l.*, u.name AS user_name, r.name AS returned_by_name
       FROM machine_loans l LEFT JOIN users u ON u.id = l.user_id LEFT JOIN users r ON r.id = l.returned_by
      WHERE l.machine_id = ? ORDER BY l.taken_at DESC, l.id DESC LIMIT 50`
  ).all(machineId) as (MachineLoan & { user_name?: string | null; returned_by_name?: string | null })[];
  const maintenance = db.prepare(
    `SELECT mm.*, u.name AS user_name FROM machine_maintenance mm LEFT JOIN users u ON u.id = mm.user_id
      WHERE mm.machine_id = ? ORDER BY mm.performed_on DESC, mm.id DESC`
  ).all(machineId) as MachineMaintenance[];
  const today = new Date().toISOString().slice(0, 10);
  const money = (value: number) => `${value.toFixed(2).replace(".", ",")} €`;
  const canCheckout = machine.active && !openLoan && machine.blocks_use !== 1 && machine.status_code !== "EN_USO";
  const maintenanceDue = machine.next_maintenance_date && machine.next_maintenance_date <= new Date().toISOString().slice(0, 10);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{machine.code}</h1>
          <p>{[machine.brand, machine.model].filter(Boolean).join(" ")} · {machine.type_name} ({machine.type_code})</p>
        </div>
        <div className="inline">
          {canManage ? <Link className="btn btn-secondary btn-sm" href={`/maquinas/${machine.id}/editar`}>Editar</Link> : null}
          {canManage ? <Link className="btn btn-secondary btn-sm" href={`/maquinas/${machine.id}/cuestionario`}>Cuestionario</Link> : null}
          <Link className="btn btn-secondary btn-sm" href="/control-maquinaria?tab=maquinaria">Volver a máquinas</Link>
        </div>
      </div>
      <Flash ok={query.ok} error={query.error} />

      {maintenanceDue ? <div className="alert error">Esta máquina tiene el mantenimiento vencido o para hoy: {formatDate(machine.next_maintenance_date)}. Revísala antes de usarla.</div> : null}
      {openLoan ? <div className="alert ok">Esta máquina está prestada. La cogió {machine.open_loan_user ?? "un usuario"} el {machine.open_loan_at ?? openLoan.taken_at}.</div> : null}
      <HelpCard role={user.role} onlyIds={["machines"]} />

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>Código para escanear</h2>
        <p className="muted" style={{ margin: "6px 0 10px" }}>Imprime esta tarjeta y pégala en la máquina. En el móvil, ábrela con <Link href="/escanear">Escanear código</Link>.</p>
        <QrCode value={machine.code} label={`Máquina ${machine.code}`} />
      </div>

      <div className="card">
        <div className="form-grid">
          <div className="field"><span className="field-label">Centro</span><span>{machine.center_code} · {machine.center_name}</span></div>
          <div className="field"><span className="field-label">Zona / Subzona</span><span>{machine.zone_name ? `${machine.zone_code} · ${machine.zone_name}` : "—"}{machine.subzone_name ? <span className="muted"> — {machine.subzone_code} · {machine.subzone_name}</span> : null}</span></div>
          <div className="field"><span className="field-label">Situación</span><span className={statusBadgeClass(machine.status_code, machine.blocks_use)}>{machine.status_name ?? machine.status_code}</span>{!machine.active ? <span className="muted"> · Inactiva</span> : null}</div>
          <div className="field"><span className="field-label">Número de serie</span><span>{machine.serial_number || "—"}</span></div>
          <div className="field"><span className="field-label">Uso</span><span>{machine.use_notes || "—"}</span></div>
          <div className="field"><span className="field-label">Fecha de compra</span><span>{machine.purchase_date ? formatDate(machine.purchase_date) : "—"}</span></div>
          <div className="field"><span className="field-label">Próximo mantenimiento</span><span>{machine.next_maintenance_date ? formatDate(machine.next_maintenance_date) : "—"}</span></div>
          <div className="field full"><span className="field-label">Notas</span><span>{machine.notes || "—"}</span></div>
        </div>
        {machine.photo_path ? (
          <div style={{ marginTop: 16 }}>
            <div className="field-label">Foto</div>
            <img src={`/api/machine-photo/${machine.id}`} alt={`Foto de ${machine.code}`} style={{ maxWidth: 420, width: "100%", borderRadius: 10, marginTop: 8 }} />
          </div>
        ) : null}
      </div>

      {canCheckout ? (
        <div className="card">
          <h2>Coger la máquina</h2>
          <p className="muted">Responde a las {questions.checkout.length} preguntas. Si algo va mal, deja una nota.</p>
          <form action={checkoutMachineAction} style={{ marginTop: 12 }}>
            <input type="hidden" name="id" value={machine.id} />
            <MachineQuestions questions={questions.checkout} />
            <div className="field" style={{ marginTop: 12 }}>
              <label htmlFor="checkout_notes">Notas al coger (opcional)</label>
              <input id="checkout_notes" name="notes" type="text" formNoValidate={false} />
            </div>
            <div className="form-actions">
              <button className="btn" type="submit" style={{ minHeight: 56, fontSize: 17 }}>Confirmar: cogí la máquina ✓</button>
            </div>
          </form>
        </div>
      ) : null}

      {openLoan ? (
        <div className="card">
          <h2>Devolver la máquina</h2>
          <p className="muted">Prestada desde {openLoan.taken_at} por {machine.open_loan_user ?? "un usuario"}. Responde a las {questions.ret.length} preguntas.</p>
          <form action={returnMachineAction} style={{ marginTop: 12 }}>
            <input type="hidden" name="loan_id" value={openLoan.id} />
            <input type="hidden" name="machine_id" value={machine.id} />
            <MachineQuestions questions={questions.ret} />
            <div className="field" style={{ marginTop: 12 }}>
              <label htmlFor="return_notes">Notas al devolver (opcional)</label>
              <input id="return_notes" name="notes" type="text" />
            </div>
            <div className="form-actions">
              <button className="btn" type="submit" style={{ minHeight: 56, fontSize: 17 }}>Confirmar: devolví la máquina ✓</button>
            </div>
          </form>
        </div>
      ) : null}

      <div className="card">
        <h2>Mantenimientos</h2>
        <p className="muted" style={{ marginTop: 4 }}>Historial de revisiones y reparaciones. La próxima fecha cambia sola al guardar una revisión con fecha próxima.</p>
        {maintenance.length === 0 ? (
          <p className="empty">Todavía no hay mantenimientos apuntados.</p>
        ) : (
          <div className="table-wrap" style={{ border: 0, marginTop: 12 }}>
            <table>
              <thead><tr><th>Fecha</th><th>Coste</th><th>Próxima revisión</th><th>Notas</th><th>Quién</th></tr></thead>
              <tbody>
                {maintenance.map((row) => (
                  <tr key={row.id}>
                    <td>{row.performed_on}</td>
                    <td>{row.cost !== null && row.cost !== undefined ? money(row.cost) : <span className="muted">—</span>}</td>
                    <td>{row.next_date || <span className="muted">—</span>}</td>
                    <td>{row.notes || <span className="muted">—</span>}</td>
                    <td>{row.user_name || <span className="muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {canManage ? (
          <form action={addMaintenanceAction} style={{ marginTop: 16 }}>
            <input type="hidden" name="machine_id" value={machine.id} />
            <h3>Apuntar un mantenimiento</h3>
            <div className="form-grid" style={{ marginTop: 10 }}>
              <div className="field">
                <label htmlFor="performed_on">Fecha *</label>
                <input id="performed_on" name="performed_on" type="date" defaultValue={today} required />
              </div>
              <div className="field">
                <label htmlFor="mcost">Coste (€)</label>
                <input id="mcost" name="cost" type="number" min="0" step="0.01" placeholder="Opcional" />
              </div>
              <div className="field">
                <label htmlFor="next_date">Próxima revisión</label>
                <input id="next_date" name="next_date" type="date" defaultValue={machine.next_maintenance_date || ""} />
              </div>
              <div className="field full">
                <label htmlFor="mnotes">Notas</label>
                <input id="mnotes" name="notes" type="text" placeholder="Cambio de aceite, revisión de batería…" />
              </div>
            </div>
            <div className="form-actions">
              <button className="btn" type="submit">Guardar mantenimiento</button>
            </div>
          </form>
        ) : null}
      </div>

      <div className="card">
        <h2>Histórico de esta máquina</h2>
        {history.length === 0 ? <p className="empty">Aún no hay movimientos. Cuando alguien coja o devuelva la máquina, quedará guardado aquí.</p> : (
          <div className="table-wrap" style={{ border: 0, marginTop: 12 }}>
            <table>
              <thead><tr><th>Cogida por</th><th>Cogida el</th><th>Devuelta el</th><th>Respuestas al coger</th><th>Respuestas al devolver</th><th>Estado</th></tr></thead>
              <tbody>
                {history.map((loan) => {
                  const checkout = parseAnswerPairs(loan.checkout_answers, questions.checkout);
                  const ret = parseAnswerPairs(loan.return_answers, questions.ret);
                  const isOpen = !loan.returned_at;
                  return (
                    <tr key={loan.id}>
                      <td>{loan.user_name ?? (loan.user_id === user.id ? "Tú" : "—")}{loan.user_id === user.id ? " (tú)" : ""}</td>
                      <td>{loan.taken_at}</td>
                      <td>{loan.returned_at ?? "—"}</td>
                      <td><div className="muted">{checkout.map((pair) => `${pair.q} ${answerText(pair.a)}`).join(" · ")}</div>{loan.checkout_notes ? <div>{loan.checkout_notes}</div> : null}</td>
                      <td>{isOpen ? <span className="muted">Pendiente</span> : <><div className="muted">{ret.map((pair) => `${pair.q} ${answerText(pair.a)}`).join(" · ")}</div>{loan.return_notes ? <div>{loan.return_notes}</div> : null}</>}</td>
                      <td>{isOpen ? <span className="badge warn">Prestada</span> : <span className="badge on">Devuelta</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {canManage ? (
        <div className="card">
          <h2>Borrar máquina</h2>
          <p className="muted">Solo se puede borrar si no está prestada y no tiene histórico. Si tiene histórico, déjala inactiva.</p>
          <form action={deleteMachineAction} style={{ marginTop: 10 }}>
            <input type="hidden" name="id" value={machine.id} />
            <ConfirmButton message={`¿Borrar la máquina ${machine.code}?`} label="Borrar máquina" className="btn btn-danger btn-sm" />
          </form>
        </div>
      ) : null}
    </>
  );
}
