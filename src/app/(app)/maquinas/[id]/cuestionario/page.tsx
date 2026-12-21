import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, assignedCenterIds } from "@/lib/auth";
import { getMachine, canSeeCenter, machineQuestions } from "@/lib/machines";
import Flash from "@/components/Flash";
import { saveMachineQuestionsAction, copyMachineQuestionsAction } from "@/app/actions/machines";

export const dynamic = "force-dynamic";

export default async function MachineQuestionsPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser();
  if (user.role === "user") {
    redirect("/control-maquinaria?tab=maquinaria&error=" + encodeURIComponent("No tienes permiso para cambiar cuestionarios."));
  }
  const machine = getMachine(Number(id));
  if (!machine) redirect("/control-maquinaria?tab=maquinaria&error=" + encodeURIComponent("Máquina no encontrada."));
  if (!canSeeCenter(user, machine.center_id)) {
    redirect("/control-maquinaria?tab=maquinaria&error=" + encodeURIComponent("Esta máquina no pertenece a tu centro."));
  }

  const questions = machineQuestions(machine);
  const centers = user.role === "admin" ? null : assignedCenterIds(user);
  const placeholders = centers ? centers.map(() => "?").join(",") : "";
  const sources = db
    .prepare(
      `SELECT m.id, m.code, m.brand, m.model, m.machine_type_id, t.name AS type_name
         FROM machines m JOIN machine_types t ON t.id = m.machine_type_id
        ${centers ? `WHERE m.center_id IN (${placeholders}) AND m.id <> ?` : "WHERE m.id <> ?"}
        ORDER BY (m.machine_type_id = ?) DESC, m.code`
    )
    .all(...(centers ? [...centers, machine.id, machine.machine_type_id] : [machine.id, machine.machine_type_id])) as {
    id: number;
    code: string;
    brand: string;
    model: string;
    machine_type_id: number;
    type_name: string;
  }[];

  return (
    <>
      <div className="page-head">
        <div>
          <p className="doc-back"><Link href={`/maquinas/${machine.id}`}>← {machine.code}</Link></p>
          <h1>Cuestionario de la máquina</h1>
          <p>{[machine.brand, machine.model].filter(Boolean).join(" ")} · {machine.type_name}</p>
        </div>
        <Link className="btn btn-secondary" href={`/maquinas/${machine.id}`}>Volver a la ficha</Link>
      </div>
      <Flash ok={query.ok} error={query.error} />

      <div className="card">
        <h2>Preguntas de esta máquina</h2>
        <p className="muted" style={{ margin: "6px 0 12px" }}>
          Escribe una pregunta por línea. Se usan en el botón «Coger la máquina» y en «Devolver la máquina».
          Máximo 10 preguntas en cada lista.
        </p>
        <form action={saveMachineQuestionsAction}>
          <input type="hidden" name="id" value={machine.id} />
          <div className="form-grid">
            <div className="field">
              <label htmlFor="checkout">Preguntas al coger la máquina *</label>
              <textarea id="checkout" name="checkout" rows={6} required defaultValue={questions.checkout.join("\n")} />
            </div>
            <div className="field">
              <label htmlFor="return">Preguntas al devolver la máquina *</label>
              <textarea id="return" name="return" rows={6} required defaultValue={questions.ret.join("\n")} />
            </div>
          </div>
          <div className="form-actions">
            <button className="btn" type="submit">Guardar cuestionario</button>
            <Link className="btn btn-secondary" href={`/maquinas/${machine.id}`}>Cancelar</Link>
          </div>
        </form>
      </div>

      <div className="card">
        <h2>Copiar de una máquina similar</h2>
        <p className="muted" style={{ margin: "6px 0 12px" }}>
          Copia las dos listas de preguntas de otra máquina. Las máquinas del mismo tipo salen primero.
        </p>
        {sources.length === 0 ? (
          <p className="empty">No hay otras máquinas para copiar.</p>
        ) : (
          <form action={copyMachineQuestionsAction} className="inline">
            <input type="hidden" name="id" value={machine.id} />
            <label className="sr-only" htmlFor="source_id">Máquina de origen</label>
            <select id="source_id" name="source_id" required defaultValue="" style={{ maxWidth: 420 }}>
              <option value="">Elige una máquina</option>
              {sources.map((source) => (
                <option key={source.id} value={source.id}>
                  {source.code} · {[source.brand, source.model].filter(Boolean).join(" ")} ({source.type_name})
                </option>
              ))}
            </select>
            <button className="btn btn-secondary" type="submit">Copiar cuestionario</button>
          </form>
        )}
      </div>
    </>
  );
}
