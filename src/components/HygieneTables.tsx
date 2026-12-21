"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import HygieneEvidenceModal, { type EvidencePayload } from "@/components/HygieneEvidenceModal";
import { postHygieneJson, useHygieneOffline } from "@/lib/hygieneOffline";
import type { HygieneShift } from "@/lib/types";

export type TableDone = { userId: number; userName: string };
export type TableTask = {
  id: number;
  title: string;
  zone: string;
  subzone: string;
  element: string;
  frequencyInfo: string;
  frequencyCalc: string;
  minutes: number;
  auditable: boolean;
  days: number[];
  baseDays: number[];
  done: Record<number, TableDone>;
};
export type TableBlock = { key: string; label: string; tasks: TableTask[] };
export type TableShift = { key: HygieneShift; label: string; icon: string; blocks: TableBlock[]; extras: TableTask[] };

type Props = {
  year: number;
  month: number;
  daysInMonth: number;
  todayIso: string;
  holidays: number[];
  shifts: TableShift[];
  canManage: boolean;
  currentUserId: number;
};

const WEEKDAY_LETTERS = ["D", "L", "M", "X", "J", "V", "S"];

function dayMeta(year: number, month: number, day: number) {
  const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const utc = new Date(Date.UTC(year, month - 1, day));
  const dow = utc.getUTCDay();
  return { date, letter: WEEKDAY_LETTERS[dow], weekend: dow === 0 || dow === 6 };
}

export default function HygieneTables({
  year,
  month,
  daysInMonth,
  todayIso,
  holidays,
  shifts,
  canManage,
  currentUserId
}: Props) {
  const router = useRouter();
  const offline = useHygieneOffline();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [evidence, setEvidence] = useState<{ task: TableTask; day: number; date: string } | null>(null);
  const [evidenceBusy, setEvidenceBusy] = useState(false);
  const holidaySet = new Set(holidays);

  useEffect(() => {
    if (offline.syncedTick > 0) router.refresh();
  }, [offline.syncedTick, router]);
  const days = Array.from({ length: daysInMonth }, (_, index) => ({ day: index + 1, ...dayMeta(year, month, index + 1) }));

  async function sendMark(
    task: TableTask,
    day: number,
    date: string,
    proof?: EvidencePayload
  ): Promise<{ ok: boolean; error?: string }> {
    if (date > todayIso) {
      const text = "No se pueden marcar faenas de días futuros.";
      setNotice({ kind: "error", text });
      return { ok: false, error: text };
    }
    const existing = task.done[day];
    if (existing && !canManage && existing.userId !== currentUserId) {
      const text = "Solo un responsable puede desmarcar una faena hecha por otra persona.";
      setNotice({ kind: "error", text });
      return { ok: false, error: text };
    }
    setBusy(`${task.id}-${day}`);
    setNotice(null);
    const result = await postHygieneJson(
      "/api/higiene/registro",
      { task_id: task.id, date, ...(proof ?? {}) },
      `${existing ? "Desmarcar" : "Marcar"} ${task.title}`
    );
    setBusy(null);
    if (!result.ok) {
      const text = result.data.error || "No se pudo guardar la marca.";
      setNotice({ kind: "error", text });
      return { ok: false, error: text };
    }
    setNotice({ kind: "ok", text: result.data.message || (result.queued ? "Sin conexión: guardado en cola." : "Faena marcada como realizada") });
    if (!result.queued) router.refresh();
    return { ok: true };
  }

  async function toggleDone(task: TableTask, day: number, date: string) {
    if (date > todayIso) {
      setNotice({ kind: "error", text: "No se pueden marcar faenas de días futuros." });
      return;
    }
    const existing = task.done[day];
    if (existing && !canManage && existing.userId !== currentUserId) {
      setNotice({ kind: "error", text: "Solo un responsable puede desmarcar una faena hecha por otra persona." });
      return;
    }
    if (!existing && task.auditable) {
      setNotice(null);
      setEvidence({ task, day, date });
      return;
    }
    await sendMark(task, day, date);
  }

  async function submitEvidence(payload: EvidencePayload): Promise<string | null> {
    if (!evidence) return null;
    setEvidenceBusy(true);
    const result = await sendMark(evidence.task, evidence.day, evidence.date, payload);
    setEvidenceBusy(false);
    if (result.ok) {
      setEvidence(null);
      return null;
    }
    return result.error ?? "No se pudo guardar la evidencia.";
  }

  function renderRow(task: TableTask) {
    const scheduled = new Set(task.days);
    return (
      <tr key={task.id}>
        <td className="hyg-task lint-col-task">
          <strong>{task.title}</strong>
          <div className="muted">{[task.zone, task.subzone].filter(Boolean).join(" / ") || "—"}</div>
          {task.element ? <div className="muted">{task.element}</div> : null}
        </td>
        <td className="lint-col-freq hyg-nowrap">{task.frequencyInfo || task.frequencyCalc || "—"}</td>
        {days.map((d) => {
          const isScheduled = scheduled.has(d.day);
          const done = task.done[d.day];
          const future = d.date > todayIso;
          const otherBlocked = Boolean(done) && !canManage && done.userId !== currentUserId;
          const cellClass = [
            "hyg-cell",
            d.weekend ? "weekend" : "",
            holidaySet.has(d.day) ? "holiday" : "",
            d.date === todayIso ? "today" : ""
          ]
            .filter(Boolean)
            .join(" ");
          if (!isScheduled) return <td key={d.date} className={cellClass} />;
          return (
            <td key={d.date} className={cellClass}>
              <button
                type="button"
                disabled={busy === `${task.id}-${d.day}` || future || otherBlocked}
                onClick={() => toggleDone(task, d.day, d.date)}
                className={`lint-cell-btn ${done ? "done" : ""} ${future ? "future" : ""} ${otherBlocked ? "blocked" : ""}`}
                title={`${task.title} · ${d.date}${
                  done ? ` · hecha por ${done.userName}` : future ? " · día futuro" : " · pendiente"
                }`}
                aria-label={`${task.title} el ${d.date}${done ? " (hecha)" : ""}`}
              >
                {done ? "✓" : "•"}
              </button>
            </td>
          );
        })}
      </tr>
    );
  }

  function renderHeader() {
    return (
      <thead>
        <tr>
          <th className="lint-col-task">Tarea</th>
          <th className="lint-col-freq">Frecuencia</th>
          {days.map((d) => (
            <th
              key={d.date}
              className={[
                "hyg-day-head",
                d.weekend ? "weekend" : "",
                holidaySet.has(d.day) ? "holiday" : "",
                d.date === todayIso ? "today" : ""
              ]
                .filter(Boolean)
                .join(" ")}
              title={holidaySet.has(d.day) ? "Festivo" : undefined}
            >
              <span className="hyg-wd">{d.letter}</span>
              <span className="hyg-daynum">{d.day}</span>
            </th>
          ))}
        </tr>
      </thead>
    );
  }

  return (
    <div>
      {notice ? (
        <div className={`alert ${notice.kind === "error" ? "error" : "ok"}`} role="status" style={{ marginBottom: 12 }}>
          {notice.text}
        </div>
      ) : null}

      {!offline.online || offline.pending > 0 ? (
        <div className="lint-offline" role="status">
          <span>
            {offline.online
              ? `Hay ${offline.pending} ${offline.pending === 1 ? "cambio pendiente" : "cambios pendientes"} de enviar.`
              : "Sin conexión. Puedes marcar faenas: los cambios se guardan en cola."}
          </span>
          {offline.pending > 0 ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={offline.syncing}
              onClick={() => void offline.syncNow().then(() => router.refresh())}
            >
              {offline.syncing ? "Sincronizando…" : "Sincronizar ahora"}
            </button>
          ) : null}
        </div>
      ) : null}

      {shifts.map((shift) => {
        const totalTasks = shift.blocks.reduce((sum, block) => sum + block.tasks.length, 0) + shift.extras.length;
        return (
          <section className="card lint-table-card" key={shift.key}>
            <div className="lint-table-head">
              <div>
                <h2>
                  {shift.icon} Turno de {shift.label.toLowerCase()}
                </h2>
                <p className="muted">
                  {totalTasks} {totalTasks === 1 ? "faena" : "faenas"} · toca un día hasta hoy para marcar o desmarcar.
                </p>
              </div>
            </div>

            {totalTasks === 0 ? <p className="empty">Sin faenas en este turno.</p> : null}

            {shift.blocks.map((block) => {
              const planned = block.tasks.reduce((sum, task) => sum + task.days.length, 0);
              return (
                <div className="lint-block" key={`${shift.key}-${block.key}`}>
                  <h3>
                    {block.label} <span className="muted">· {block.tasks.length} {block.tasks.length === 1 ? "tarea" : "tareas"} · {planned} días programados</span>
                  </h3>
                  <div className="hyg-cal-wrap">
                    <table className="hyg-cal lint-cal lint-cal-2">
                      {renderHeader()}
                      <tbody>{block.tasks.map((task) => renderRow(task))}</tbody>
                    </table>
                  </div>
                </div>
              );
            })}

            <div className="lint-block">
              <h3>
                Tareas de más de 32 días <span className="muted">· {shift.extras.length}</span>
              </h3>
              {shift.extras.length === 0 ? (
                <p className="muted">Sin tareas de más de 32 días en este turno.</p>
              ) : (
                <div className="hyg-cal-wrap">
                  <table className="hyg-cal lint-cal lint-cal-2">
                    {renderHeader()}
                    <tbody>
                      {shift.extras.map((task) => {
                        if (task.days.length === 0) {
                          const status = task.baseDays.length > 0 ? "Sin programar" : "No toca este mes";
                          return (
                            <tr key={task.id}>
                              <td className="hyg-task lint-col-task">
                                <strong>{task.title}</strong>
                                <div className="muted">{[task.zone, task.subzone].filter(Boolean).join(" / ") || "—"}</div>
                              </td>
                              <td className="lint-col-freq hyg-nowrap">{task.frequencyInfo || task.frequencyCalc || "—"}</td>
                              <td colSpan={daysInMonth} className="lint-extras-note">
                                {status}
                              </td>
                            </tr>
                          );
                        }
                        return renderRow(task);
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        );
      })}

      {evidence ? (
        <HygieneEvidenceModal
          title={evidence.task.title}
          zone={evidence.task.zone}
          busy={evidenceBusy}
          onCancel={() => setEvidence(null)}
          onSubmit={submitEvidence}
        />
      ) : null}
    </div>
  );
}
