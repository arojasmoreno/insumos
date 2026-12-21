import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser, canAccessCenter } from "@/lib/auth";
import { todayIso } from "@/lib/hygieneCalendar";
import { hygieneZoneCode } from "@/lib/hygieneZone";

function validImage(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(value) &&
    value.length <= 1_600_000
  );
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function revalidateHygiene() {
  revalidatePath("/plan-higiene");
  revalidatePath("/plan-higiene/extra");
  revalidatePath("/rutas-limpieza");
  revalidatePath("/");
  revalidatePath("/panel");
}

/** Mark or unmark one task on one day. Users can mark and unmark only their own marks. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false, error: "Inicia sesión para marcar faenas." }, { status: 401 });

  let body: { task_id?: unknown; date?: unknown; photo?: unknown; signature?: unknown; zone_code?: unknown };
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
  const task = db.prepare("SELECT id, center_id, title, zone, auditable FROM hygiene_tasks WHERE id = ?").get(taskId) as
    | { id: number; center_id: number; title: string; zone: string; auditable: number }
    | undefined;
  if (!task) return NextResponse.json({ ok: false, error: "Tarea no encontrada." }, { status: 404 });
  if (!canAccessCenter(user, task.center_id)) {
    return NextResponse.json({ ok: false, error: "No tienes permiso en este centro." }, { status: 403 });
  }

  const existing = db
    .prepare("SELECT id, user_id FROM hygiene_completions WHERE task_id = ? AND completed_on = ? ORDER BY id DESC")
    .all(taskId, date) as { id: number; user_id: number | null }[];

  if (existing.length > 0) {
    if (user.role === "user" && existing.some((row) => row.user_id !== user.id)) {
      return NextResponse.json(
        { ok: false, error: "Solo un responsable puede desmarcar una faena hecha por otra persona." },
        { status: 403 }
      );
    }
    db.prepare("DELETE FROM hygiene_completions WHERE task_id = ? AND completed_on = ?").run(taskId, date);
    const latest = db.prepare("SELECT MAX(completed_on) AS max_on FROM hygiene_completions WHERE task_id = ?").get(taskId) as { max_on: string | null };
    db.prepare("UPDATE hygiene_tasks SET last_date = ? WHERE id = ?").run(latest.max_on ?? "", taskId);
    revalidateHygiene();
    return NextResponse.json({ ok: true, done: false, message: "Marca retirada" });
  }

  if (date > todayIso()) {
    return NextResponse.json({ ok: false, error: "No se pueden marcar faenas de días futuros." }, { status: 400 });
  }

  const photo = body.photo === undefined || body.photo === "" ? "" : body.photo;
  const signature = body.signature === undefined || body.signature === "" ? "" : body.signature;
  if (photo !== "" && !validImage(photo)) {
    return NextResponse.json({ ok: false, error: "La foto no es válida." }, { status: 400 });
  }
  if (signature !== "" && !validImage(signature)) {
    return NextResponse.json({ ok: false, error: "La firma no es válida." }, { status: 400 });
  }
  const zoneCodeRaw = String(body.zone_code ?? "").trim().toUpperCase();
  const expectedCode = hygieneZoneCode(task.center_id, task.zone || "");
  if (task.auditable === 1) {
    if (!validImage(photo)) {
      return NextResponse.json({ ok: false, error: "Esta faena es auditable: falta la foto." }, { status: 400 });
    }
    if (!validImage(signature)) {
      return NextResponse.json({ ok: false, error: "Esta faena es auditable: falta la firma." }, { status: 400 });
    }
    if (!zoneCodeRaw || zoneCodeRaw !== expectedCode) {
      return NextResponse.json(
        { ok: false, error: "Escanea el QR de la zona para verificar la ubicación antes de marcar." },
        { status: 400 }
      );
    }
  }
  const zoneVerified = zoneCodeRaw && zoneCodeRaw === expectedCode ? 1 : 0;

  db.prepare(
    "INSERT OR IGNORE INTO hygiene_completions (center_id, task_id, user_id, completed_on, note, photo, signature, zone_verified, zone_code) VALUES (?, ?, ?, ?, '', ?, ?, ?, ?)"
  ).run(task.center_id, taskId, user.id, date, photo, signature, zoneVerified, zoneCodeRaw);
  const latest = db.prepare("SELECT MAX(completed_on) AS max_on FROM hygiene_completions WHERE task_id = ?").get(taskId) as { max_on: string | null };
  db.prepare("UPDATE hygiene_tasks SET last_date = ? WHERE id = ?").run(latest.max_on ?? "", taskId);
  revalidateHygiene();
  return NextResponse.json({ ok: true, done: true, message: "Faena marcada como realizada" });
}
