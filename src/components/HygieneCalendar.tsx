"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import HygieneEvidenceModal, { type EvidencePayload } from "@/components/HygieneEvidenceModal";
import { postHygieneJson, useHygieneOffline } from "@/lib/hygieneOffline";

export type CalendarDone = { userId: number; userName: string };
export type CalendarTask = {
  id: number;
  title: string;
  zone: string;
  subzone: string;
  frequencyInfo: string;
  minutes: number;
  auditable: boolean;
  days: number[];
  done: Record<number, CalendarDone>;
};

type Props = {
  centerId: number;
  year: number;
  month: number;
  daysInMonth: number;
  todayIso: string;
  shiftLabel: string;
  tasks: CalendarTask[];
  holidays: number[];
  currentUserId: number;
  canManage: boolean;
  addHref: string;
  planHref: string;
  qrHref: string;
  backParams: string;
};

const WEEKDAY_LETTERS = ["D", "L", "M", "X", "J", "V", "S"];

function dayMeta(year: number, month: number, day: number) {
  const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const utc = new Date(Date.UTC(year, month - 1, day));
  const dow = utc.getUTCDay();
  return {
    date,
    letter: WEEKDAY_LETTERS[dow],
    weekend: dow === 0 || dow === 6
  };
}

export default function HygieneCalendar({
  centerId,
  year,
  month,
  daysInMonth,
  todayIso,
  shiftLabel,
  tasks,
  holidays,
  currentUserId,
  canManage,
  addHref,
  planHref,
  qrHref,
  backParams
}: Props) {
  const router = useRouter();
  const offline = useHygieneOffline();
  const [mode, setMode] = useState<"planificar" | "marcar">(canManage ? "planificar" : "marcar");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [evidence, setEvidence] = useState<{ task: CalendarTask; day: number; date: string } | null>(null);
  const [evidenceBusy, setEvidenceBusy] = useState(false);

  useEffect(() => {
    if (offline.syncedTick > 0) router.refresh();
  }, [offline.syncedTick, router]);

  const holidaySet = new Set(holidays);
  const days = Array.from({ length: daysInMonth }, (_, index) => ({ day: index + 1, ...dayMeta(year, month, index + 1) }));

  async function togglePlan(task: CalendarTask, day: number, date: string) {
    setBusy(`${task.id}-${day}`);
    setNotice(null);
    const result = await postHygieneJson("/api/higiene/dia", { task_id: task.id, date }, `Planificar ${task.title}`);
    setBusy(null);
    if (!result.ok) {
      setNotice({ kind: "error", text: result.data.error || "No se pudo cambiar el día." });
      return;
    }
    setNotice({ kind: "ok", text: result.data.message || (result.queued ? "Sin conexión: guardado en cola." : "Calendario actualizado") });
    if (!result.queued) router.refresh();
  }

  async function sendMark(
    task: CalendarTask,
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

  async function toggleDone(task: CalendarTask, day: number, date: string) {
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

  return (
    <section className="card" style={{ marginBottom: 18 }}>
      <div className="hyg-cal-head">
        <div>
          <h2>Calendario de {shiftLabel.toLowerCase()}</h2>
          <p className="muted">
            {mode === "planificar"
              ? "Toca cualquier día para añadir o quitar esa faena del calendario."
              : "Toca un día programado hasta hoy para marcarlo como hecho. Toca otra vez para deshacerlo."}
          </p>
        </div>
        <div className="inline" style={{ gap: 8 }}>
          {canManage ? (
            <div className="lint-modes" role="group" aria-label="Modo de trabajo">
              <button type="button" className={mode === "planificar" ? "active" : undefined} onClick={() => setMode("planificar")}>
                🗓️ Planificar
              </button>
              <button type="button" className={mode === "marcar" ? "active" : undefined} onClick={() => setMode("marcar")}>
                ✅ Marcar
              </button>
            </div>
          ) : (
            <span className="lint-mode-pill">✅ Marcar</span>
          )}
          {canManage ? (
            <Link className="btn btn-sm" href={addHref}>
              ＋ Añadir faena
            </Link>
          ) : null}
          <Link className="btn btn-secondary btn-sm" href={qrHref}>
            🔳 QR de zonas
          </Link>
          <Link className="btn btn-secondary btn-sm" href={planHref}>
            📋 Plan de higiene
          </Link>
        </div>
      </div>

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
              : "Sin conexión. Puedes marcar y planificar: los cambios se guardan en cola."}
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

      <div className="hyg-cal-wrap">
        {tasks.length === 0 ? (
          <p className="empty">No hay faenas en este turno. Sube el plan en Excel o añade una faena con «＋ Añadir faena».</p>
        ) : (
          <table className="hyg-cal lint-cal lint-cal-4">
            <thead>
              <tr>
                <th className="lint-col-zone">Zona</th>
                <th className="lint-col-subzone">Subzona</th>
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
            <tbody>
              {tasks.map((task) => {
                const scheduled = new Set(task.days);
                return (
                  <tr key={task.id}>
                    <td className="lint-col-zone hyg-nowrap" title={task.zone || undefined}>
                      <strong>{task.zone || "—"}</strong>
                    </td>
                    <td className="lint-col-subzone hyg-nowrap" title={task.subzone || undefined}>{task.subzone || "—"}</td>
                    <td className="hyg-task lint-col-task">
                      <Link href={`/plan-higiene/${task.id}/editar${backParams ? `?${backParams}` : ""}`}>{task.title}</Link>
                      {task.auditable ? (
                        <span className="badge warn" style={{ marginLeft: 6 }}>
                          Auditable
                        </span>
                      ) : null}
                      {task.minutes > 0 ? <div className="muted">{Math.round(task.minutes)} min</div> : null}
                    </td>
                    <td className="lint-col-freq hyg-nowrap">{task.frequencyInfo || "—"}</td>
                    {days.map((d) => {
                      const isScheduled = scheduled.has(d.day);
                      const done = task.done[d.day];
                      const future = d.date > todayIso;
                      const otherBlocked = Boolean(done) && !canManage && done.userId !== currentUserId;
                      const key = `${task.id}-${d.day}`;
                      const isBusy = busy === key;

                      const cellClass = [
                        "hyg-cell",
                        d.weekend ? "weekend" : "",
                        holidaySet.has(d.day) ? "holiday" : "",
                        d.date === todayIso ? "today" : ""
                      ]
                        .filter(Boolean)
                        .join(" ");

                      if (mode === "planificar" && canManage) {
                        return (
                          <td key={d.date} className={cellClass}>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => togglePlan(task, d.day, d.date)}
                              className={`lint-cell-btn ${isScheduled ? "" : "empty"} ${done ? "done" : ""}`}
                              title={`${task.title} · ${d.date}${isScheduled ? " (programada)" : " (sin programar)"}${
                                done ? ` · hecha por ${done.userName}` : ""
                              }`}
                              aria-label={`${isScheduled ? "Quitar" : "Añadir"} ${task.title} el ${d.date}`}
                            >
                              {done ? "✓" : isScheduled ? "•" : "+"}
                            </button>
                          </td>
                        );
                      }

                      if (!isScheduled) return <td key={d.date} className={cellClass} />;
                      const disabled = isBusy || future || otherBlocked;
                      return (
                        <td key={d.date} className={cellClass}>
                          <button
                            type="button"
                            disabled={disabled}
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
              })}
            </tbody>
          </table>
        )}
      </div>

      {evidence ? (
        <HygieneEvidenceModal
          title={evidence.task.title}
          zone={evidence.task.zone}
          busy={evidenceBusy}
          onCancel={() => setEvidence(null)}
          onSubmit={submitEvidence}
        />
      ) : null}
    </section>
  );
}
