import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser, canAccessCenter } from "@/lib/auth";
import { scheduledDatesInMonth } from "@/lib/hygieneCalendar";
import type { HygieneTask } from "@/lib/types";

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Planificar mode: a manager adds or removes one day of a task in the calendar. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false, error: "Inicia sesión." }, { status: 401 });
  if (user.role === "user") return NextResponse.json({ ok: false, error: "No tienes permiso para planificar." }, { status: 403 });

  let body: { task_id?: unknown; date?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Petición no válida." }, { status: 400 });
  }
  const taskId = Number(body.task_id);
  const date = String(body.date ?? "");
  if (!Number.isInteger(taskId) || taskId <= 0 || !validDate(date)) {
    return NextResponse.json({ ok: false, error: "La tarea o la fecha no son válidas." }, { status: 400 });
  }

  const task = db
    .prepare(
      `SELECT t.id, t.center_id, t.frequency_days, t.start_date, t.created_at, f.quantity, f.unit
         FROM hygiene_tasks t JOIN hygiene_frequencies f ON f.id = t.frequency_id
        WHERE t.id = ?`
    )
    .get(taskId) as
    | Pick<HygieneTask, "id" | "center_id" | "frequency_days" | "start_date" | "created_at" | "quantity" | "unit">
    | undefined;
  if (!task) return NextResponse.json({ ok: false, error: "Tarea no encontrada." }, { status: 404 });
  if (!canAccessCenter(user, task.center_id)) {
    return NextResponse.json({ ok: false, error: "No tienes permiso en este centro." }, { status: 403 });
  }

  const year = Number(date.slice(0, 4));
  const month0 = Number(date.slice(5, 7)) - 1;
  const base = scheduledDatesInMonth(task, { year, month0 }).includes(date);
  const override = db
    .prepare("SELECT incluido FROM hygiene_day_overrides WHERE task_id = ? AND dia = ?")
    .get(taskId, date) as { incluido: number } | undefined;
  const current = override ? override.incluido === 1 : base;
  const next = !current;

  if (next === base) {
    db.prepare("DELETE FROM hygiene_day_overrides WHERE task_id = ? AND dia = ?").run(taskId, date);
  } else {
    db.prepare(
      "INSERT INTO hygiene_day_overrides (task_id, dia, incluido) VALUES (?, ?, ?) ON CONFLICT(task_id, dia) DO UPDATE SET incluido = excluded.incluido"
    ).run(taskId, date, next ? 1 : 0);
  }

  revalidatePath("/plan-higiene");
  revalidatePath("/plan-higiene/extra");
  revalidatePath("/rutas-limpieza");
  return NextResponse.json({
    ok: true,
    scheduled: next,
    message: next ? "Día añadido al calendario" : "Día quitado del calendario"
  });
}
