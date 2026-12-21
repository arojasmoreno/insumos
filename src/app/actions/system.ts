"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { sendAlertEmail } from "@/lib/alerts";
import { restoreFromBuffer } from "@/lib/cloud";
import { logActivity } from "@/lib/activity";
import { logUserError } from "@/lib/errors";

/** Send the alert summary by email now. Admin only. */
export async function sendAlertsAction() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/avisos?error=" + encodeURIComponent("Solo un administrador puede enviar los avisos por correo."));
  const result = await sendAlertEmail();
  if (result.ok) logActivity(user, "editar", "avisos", null, "Envió los avisos por correo.");
  else logUserError(user, result.message, "/avisos", "Envío de avisos");
  redirect("/avisos?" + (result.ok ? "ok=" : "error=") + encodeURIComponent(result.message));
}

/** Restore the whole database from an uploaded .db backup. Admin only. */
export async function restoreBackupAction(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/copia-nube?error=" + encodeURIComponent("Solo un administrador puede restaurar una copia."));
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    redirect("/copia-nube?error=" + encodeURIComponent("Elige un archivo de copia (.db)."));
  }
  if (file.size > 80 * 1024 * 1024) {
    redirect("/copia-nube?error=" + encodeURIComponent("El archivo es demasiado grande. Máximo 80 MB."));
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  const result = restoreFromBuffer(buffer);
  if (result.ok) logActivity(user, "editar", "copia", null, "Restauró la base de datos desde un archivo .db.");
  else logUserError(user, result.message, "/copia-nube", "Restaurar .db");
  revalidatePath("/", "layout");
  redirect("/copia-nube?" + (result.ok ? "ok=" : "error=") + encodeURIComponent(result.message));
}

/** Empty the error log. Admin only. */
export async function clearErrorsAction() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/errores?error=" + encodeURIComponent("Solo un administrador puede borrar el registro de errores."));
  db.prepare("DELETE FROM error_log").run();
  revalidatePath("/errores");
  redirect("/errores?ok=" + encodeURIComponent("Registro de errores vaciado."));
}
