import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import { deleteFrequencyAction } from "@/app/actions/hygiene";
import { isExtraFrequency } from "@/lib/hygiene";
import { FREQUENCY_UNIT_LABEL } from "@/lib/types";
import type { HygieneFrequency } from "@/lib/types";

export default async function FrequenciesPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/?error=" + encodeURIComponent("Los usuarios no gestionan las frecuencias de higiene."));
  const frequencies = db.prepare("SELECT * FROM hygiene_frequencies ORDER BY sort_order, code").all() as HygieneFrequency[];
  const counts = db.prepare("SELECT frequency_id, COUNT(*) AS total FROM hygiene_tasks GROUP BY frequency_id").all() as { frequency_id: number; total: number }[];
  const countMap = new Map(counts.map((r) => [r.frequency_id, r.total]));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Frecuencias de higiene</h1>
          <p>Catálogo común para todos los centros. Si falta una frecuencia, créala aquí.</p>
        </div>
        <Link className="btn" href="/frecuencias-higiene/nueva">+ Nueva frecuencia</Link>
      </div>
      <Flash ok={params.ok} error={params.error} />
      <div className="table-wrap">
        {frequencies.length === 0 ? (
          <p className="empty">No hay frecuencias. Crea la primera con «+ Nueva frecuencia».</p>
        ) : (
          <table>
            <thead><tr><th>Código</th><th>Nombre</th><th>Cantidad</th><th>Unidad</th><th>Tabla</th><th>Tareas</th><th>Estado</th><th /></tr></thead>
            <tbody>
              {frequencies.map((f) => (
                <tr key={f.id}>
                  <td><strong>{f.code}</strong></td>
                  <td>{f.name}</td>
                  <td>{f.quantity}</td>
                  <td>{FREQUENCY_UNIT_LABEL[f.unit]}</td>
                  <td>{isExtraFrequency(f.code) ? <span className="badge warn">Extra</span> : <span className="muted">Por turno</span>}</td>
                  <td>{countMap.get(f.id) ?? 0}</td>
                  <td><span className={f.active ? "badge on" : "badge off"}>{f.active ? "Activo" : "Inactivo"}</span></td>
                  <td className="actions">
                    <Link href={`/frecuencias-higiene/${f.id}/editar`}>Editar</Link>
                    {user.role === "admin" && !(countMap.get(f.id) ?? 0) ? (
                      <form action={deleteFrequencyAction}>
                        <input type="hidden" name="id" value={f.id} />
                        <ConfirmButton message={`¿Borrar la frecuencia ${f.code} · ${f.name}?`} />
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="muted" style={{ marginTop: 12 }}>
        Las frecuencias marcadas «Extra» (superiores a mensual) salen solas en la tabla Extra del plan.
      </p>
    </>
  );
}
