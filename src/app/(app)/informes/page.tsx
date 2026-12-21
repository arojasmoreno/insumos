import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, centerScope, canAccessCenter } from "@/lib/auth";
import { visibleCenters } from "@/lib/locations";
import Flash from "@/components/Flash";
import PdfButton from "@/components/PdfButton";
import { formatDate } from "@/lib/today";

export const dynamic = "force-dynamic";

const MONTH_NAMES = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];

export default async function InformesPage({ searchParams }: { searchParams: Promise<{ centro?: string; mes?: string; ok?: string; error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/?error=" + encodeURIComponent("Los informes son para administradores."));
  const scope = centerScope(user);
  const centers = visibleCenters(user);
  const now = new Date();
  const monthParam = /^\d{4}-\d{2}$/.test(params.mes ?? "") ? params.mes! : `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}`;
  const [yPart, mPart] = monthParam.split("-").map(Number);
  const start = `${monthParam}-01`;
  const end = mPart === 12 ? `${yPart+1}-01-01` : `${yPart}-${String(mPart+1).padStart(2,"0")}-01`;
  const requested = params.centro ? Number(params.centro) : null;
  const centerId = requested && (scope === null || scope.includes(requested)) ? requested : centers[0]?.id ?? null;
  const center = centerId ? centers.find((c) => c.id === centerId) : undefined;
  const monthLabel = `${MONTH_NAMES[mPart-1]} de ${yPart}`;

  const orders = centerId ? db.prepare(`SELECT po.code,po.status,po.created_at,po.received_at,p.name AS pname,COUNT(ol.id) AS lines,SUM(ol.quantity_ordered) AS qty FROM purchase_orders po JOIN providers p ON p.id=po.provider_id LEFT JOIN order_lines ol ON ol.order_id=po.id WHERE po.center_id=? AND po.created_at>=? AND po.created_at<? GROUP BY po.id ORDER BY po.created_at`).all(centerId, start, end) as any[] : [];
  const movements = centerId ? db.prepare(`SELECT sm.type,sm.quantity,sm.destination,sm.note,sm.created_at,m.code AS mcode,m.name AS mname,u.name AS uname FROM stock_movements sm JOIN materials m ON m.id=sm.material_id LEFT JOIN users u ON u.id=sm.user_id WHERE sm.center_id=? AND sm.created_at>=? AND sm.created_at<? ORDER BY sm.created_at LIMIT 200`).all(centerId, start, end) as any[] : [];
  const loans = centerId ? db.prepare(`SELECT l.taken_at,l.returned_at,m.code AS mcode,u.name AS uname FROM machine_loans l JOIN machines m ON m.id=l.machine_id LEFT JOIN users u ON u.id=l.user_id WHERE l.center_id=? AND l.taken_at>=? AND l.taken_at<? ORDER BY l.taken_at`).all(centerId, start, end) as any[] : [];
  const done = centerId ? db.prepare(`SELECT hc.completed_on,ht.title,u.name AS uname FROM hygiene_completions hc JOIN hygiene_tasks ht ON ht.id=hc.task_id LEFT JOIN users u ON u.id=hc.user_id WHERE hc.center_id=? AND hc.completed_on>=? AND hc.completed_on<? ORDER BY hc.completed_on`).all(centerId, start, end) as any[] : [];
  const trainings = centerId ? db.prepare(`SELECT ot.completed_date,o.name AS oname,tt.name AS tname FROM operator_trainings ot JOIN operators o ON o.id=ot.operator_id JOIN training_types tt ON tt.id=ot.training_type_id WHERE o.center_id=? AND ot.completed_date>=? AND ot.completed_date<? ORDER BY ot.completed_date`).all(centerId, start, end) as any[] : [];
  const equipment = centerId ? db.prepare(`SELECT ed.delivered_on,o.name AS oname,m.name AS mname,ed.kind,ed.size,ed.quantity,m.unit FROM equipment_deliveries ed JOIN operators o ON o.id=ed.operator_id JOIN materials m ON m.id=ed.material_id WHERE ed.center_id=? AND ed.delivered_on>=? AND ed.delivered_on<? ORDER BY ed.delivered_on`).all(centerId, start, end) as any[] : [];

  const report = { center: center ? `${center.code} · ${center.name}` : "—", month: monthLabel,
    orders: orders.map((o:any)=>[o.code,o.pname,o.status,formatDate(o.created_at),String(o.lines),String(o.qty)]),
    movements: movements.map((m:any)=>[formatDate(m.created_at),m.mcode,m.mname,m.type,String(m.quantity),m.destination,m.uname??"—"]),
    loans: loans.map((l:any)=>[l.mcode,formatDate(l.taken_at),l.returned_at?formatDate(l.returned_at):"En uso",l.uname??"—"]),
    hygiene: done.map((d:any)=>[formatDate(d.completed_on),d.title,d.uname??"—"]),
    trainings: trainings.map((t:any)=>[t.oname,t.tname,formatDate(t.completed_date)]),
    equipment: equipment.map((e:any)=>[formatDate(e.delivered_on),e.oname,e.mname,e.kind==="epi"?"EPI":"Ropa",e.size||"-",`${e.quantity} ${e.unit}`]) };

  return (
    <>
      <div className="page-head"><div><h1>Informes del mes</h1><p>Elige centro y mes. Luego baja el PDF o imprímelo.</p></div></div>
      <Flash ok={params.ok} error={params.error} />
      <div className="card" style={{ marginBottom: 16 }}>
        <form method="get" className="inline">
          <label htmlFor="centro">Centro</label>
          <select id="centro" name="centro" defaultValue={centerId ? String(centerId) : ""} style={{ maxWidth: 320 }}>
            {centers.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
          </select>
          <label htmlFor="mes">Mes</label>
          <input id="mes" name="mes" type="month" defaultValue={monthParam} />
          <button className="btn" type="submit" style={{ minHeight: 48 }}>Ver informe</button>
          <PdfButton data={report} title={`Informe ${center?.code ?? ""} ${monthLabel}`} filename={`informe-${center?.code ?? "centro"}-${monthParam}.pdf`} />
        </form>
      </div>
      {!centerId ? <p className="empty">No tienes centros asignados.</p> : (<>
        <div className="card" style={{ marginBottom: 14 }}><h2>🚚 Pedidos ({orders.length})</h2>
          {orders.length===0?<p className="muted" style={{marginTop:6}}>Sin pedidos este mes.</p>:<div className="table-wrap"><table><thead><tr><th>Código</th><th>Proveedor</th><th>Estado</th><th>Fecha</th><th>Líneas</th><th>Cantidad</th></tr></thead><tbody>{orders.map((o:any,i:number)=>(<tr key={i}><td><Link href={`/pedidos`}>{o.code}</Link></td><td>{o.pname}</td><td>{o.status}</td><td>{formatDate(o.created_at)}</td><td>{o.lines}</td><td>{o.qty}</td></tr>))}</tbody></table></div>}</div>
        <div className="card" style={{ marginBottom: 14 }}><h2>📦 Movimientos de stock ({movements.length})</h2>
          {movements.length===0?<p className="muted" style={{marginTop:6}}>Sin movimientos este mes.</p>:<div className="table-wrap"><table><thead><tr><th>Fecha</th><th>Material</th><th>Tipo</th><th>Cantidad</th><th>Destino</th><th>Quién</th></tr></thead><tbody>{movements.map((m:any,i:number)=>(<tr key={i}><td>{formatDate(m.created_at)}</td><td>{m.mcode} · {m.mname}</td><td>{m.type}</td><td>{m.quantity}</td><td>{m.destination}</td><td>{m.uname??"—"}</td></tr>))}</tbody></table></div>}</div>
        <div className="card" style={{ marginBottom: 14 }}><h2>🔧 Préstamos de máquinas ({loans.length})</h2>
          {loans.length===0?<p className="muted" style={{marginTop:6}}>Sin préstamos este mes.</p>:<div className="table-wrap"><table><thead><tr><th>Máquina</th><th>Cogido</th><th>Devuelto</th><th>Usuario</th></tr></thead><tbody>{loans.map((l:any,i:number)=>(<tr key={i}><td>{l.mcode}</td><td>{formatDate(l.taken_at)}</td><td>{l.returned_at?formatDate(l.returned_at):"En uso"}</td><td>{l.uname??"—"}</td></tr>))}</tbody></table></div>}</div>
        <div className="card" style={{ marginBottom: 14 }}><h2>🧹 Limpieza hecha ({done.length})</h2>
          {done.length===0?<p className="muted" style={{marginTop:6}}>Aún no hay tareas marcadas como hechas este mes.</p>:<div className="table-wrap"><table><thead><tr><th>Día</th><th>Tarea</th><th>Quién</th></tr></thead><tbody>{done.map((d:any,i:number)=>(<tr key={i}><td>{formatDate(d.completed_on)}</td><td>{d.title}</td><td>{d.uname??"—"}</td></tr>))}</tbody></table></div>}</div>
        <div className="card" style={{ marginBottom: 14 }}><h2>🦺 Entregas de equipación ({equipment.length})</h2>
          {equipment.length===0?<p className="muted" style={{marginTop:6}}>Sin entregas de EPIs o ropa este mes.</p>:<div className="table-wrap"><table><thead><tr><th>Fecha</th><th>Operario</th><th>Material</th><th>Tipo</th><th>Talla</th><th>Cantidad</th></tr></thead><tbody>{equipment.map((e:any,i:number)=>(<tr key={i}><td>{formatDate(e.delivered_on)}</td><td>{e.oname}</td><td>{e.mname}</td><td>{e.kind==="epi"?"EPI":"Ropa"}</td><td>{e.size||"—"}</td><td>{e.quantity} {e.unit}</td></tr>))}</tbody></table></div>}</div>
        <div className="card"><h2>🎓 Formaciones hechas ({trainings.length})</h2>
          {trainings.length===0?<p className="muted" style={{marginTop:6}}>Sin formaciones este mes.</p>:<div className="table-wrap"><table><thead><tr><th>Operario</th><th>Formación</th><th>Fecha</th></tr></thead><tbody>{trainings.map((t:any,i:number)=>(<tr key={i}><td>{t.oname}</td><td>{t.tname}</td><td>{formatDate(t.completed_date)}</td></tr>))}</tbody></table></div>}</div>
      </>)}
    </>
  );
}
