"use server";

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { verifyPassword, hashPassword } from "@/lib/password";
import { createSession, destroySession, getSessionToken, setSessionCookie, requireUser } from "@/lib/auth";
import { sendEmail, emailConfigured } from "@/lib/alerts";
import { logActivity } from "@/lib/activity";
import { safeLocalPath } from "@/lib/site";

function msg(text: string): string {
  return encodeURIComponent(text);
}

function loginError(message: string, next: string): string {
  const params = new URLSearchParams({ error: message });
  const safe = safeLocalPath(next);
  if (safe) params.set("next", safe);
  return "/login?" + params.toString();
}

export async function loginAction(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const next = safeLocalPath(String(formData.get("next") ?? "")) ?? "/";

  if (!email || !password) {
    redirect(loginError("Escribe tu correo y tu contraseña.", next));
  }

  const row = db
    .prepare("SELECT id, password_hash, active FROM users WHERE email = ?")
    .get(email) as { id: number; password_hash: string; active: number } | undefined;

  if (!row || !row.active || !verifyPassword(password, row.password_hash)) {
    redirect(loginError("Correo o contraseña incorrectos.", next));
  }

  const token = await createSession(row.id);
  await setSessionCookie(token);
  redirect(next);
}

export async function logoutAction() {
  const token = await getSessionToken();
  if (token) await destroySession(token);
  redirect("/login");
}

/** Change the password of the user on this session. */
export async function changePasswordAction(formData: FormData) {
  const user = await requireUser();
  const current = String(formData.get("current_password") ?? "");
  const next = String(formData.get("new_password") ?? "");
  const repeat = String(formData.get("repeat_password") ?? "");

  if (!current || !next || !repeat) redirect("/cuenta?error=" + msg("Rellena los tres cuadros."));
  const row = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(user.id) as { password_hash: string } | undefined;
  if (!row || !verifyPassword(current, row.password_hash)) {
    redirect("/cuenta?error=" + msg("La contraseña actual no es correcta."));
  }
  if (next.length < 8) redirect("/cuenta?error=" + msg("La contraseña nueva debe tener al menos 8 caracteres."));
  if (next !== repeat) redirect("/cuenta?error=" + msg("Las dos contraseñas nuevas no son iguales."));
  if (next === current) redirect("/cuenta?error=" + msg("La contraseña nueva debe ser diferente de la actual."));

  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(next), user.id);
  logActivity(user, "editar", "usuario", user.id, "Cambió su propia contraseña.");
  redirect("/cuenta?ok=" + encodeURIComponent("Contraseña cambiada. Úsala la próxima vez que entres."));
}

/** Ask for a recovery link by email. */
export async function requestPasswordResetAction(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email) redirect("/recuperar?error=" + msg("Escribe tu correo."));
  const row = db.prepare("SELECT id, email, name, active FROM users WHERE email = ?").get(email) as
    | { id: number; email: string; name: string; active: number }
    | undefined;
  if (!row || !row.active) {
    // Do not reveal whether the email exists.
    redirect("/recuperar?ok=" + encodeURIComponent("Si ese correo está en la app, recibirás un enlace para cambiar la contraseña."));
  }
  if (!emailConfigured() && !process.env.RESEND_API_KEY) {
    redirect("/recuperar?error=" + encodeURIComponent("El envío de correo no está configurado. Pide a tu administrador que te cambie la contraseña en Usuarios."));
  }
  const token = randomBytes(24).toString("hex");
  db.prepare("DELETE FROM password_resets WHERE user_id = ? OR expires_at <= datetime('now')").run(row.id);
  db.prepare("INSERT INTO password_resets (token, user_id, expires_at) VALUES (?, ?, datetime('now', '+1 hour'))").run(token, row.id);
  const host = (await headers()).get("host") ?? "localhost:3000";
  const proto = (await headers()).get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const link = `${proto}://${host}/recuperar/${token}`;
  const ok = await sendEmail(
    row.email,
    "Recuperar el acceso",
    `<p>Hola ${row.name},</p><p>Para cambiar tu contraseña entra aquí. El enlace caduca en 1 hora:</p><p><a href="${link}">${link}</a></p><p>Si no lo has pedido tú, ignora este correo.</p>`
  );
  if (!ok) {
    redirect("/recuperar?error=" + encodeURIComponent("No se pudo enviar el correo. Pide a tu administrador que te cambie la contraseña en Usuarios."));
  }
  redirect("/recuperar?ok=" + encodeURIComponent("Te hemos enviado un correo con el enlace. Mira también la carpeta de spam."));
}

/** Set a new password with a valid recovery token. */
export async function resetPasswordAction(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const next = String(formData.get("new_password") ?? "");
  const repeat = String(formData.get("repeat_password") ?? "");
  const back = `/recuperar/${token}`;
  if (!token) redirect("/recuperar?error=" + msg("Enlace no válido."));
  const row = db.prepare("SELECT user_id FROM password_resets WHERE token = ? AND used = 0 AND expires_at > datetime('now')").get(token) as
    | { user_id: number }
    | undefined;
  if (!row) redirect("/recuperar?error=" + msg("El enlace caducó o ya se usó. Pide otro enlace."));
  if (next.length < 8) redirect(`${back}?error=` + msg("La contraseña debe tener al menos 8 caracteres."));
  if (next !== repeat) redirect(`${back}?error=` + msg("Las dos contraseñas no son iguales."));
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(next), row.user_id);
  db.prepare("UPDATE password_resets SET used = 1 WHERE token = ?").run(token);
  db.prepare("DELETE FROM sessions WHERE user_id = ?").run(row.user_id);
  redirect("/login?ok=" + encodeURIComponent("Contraseña cambiada. Entra con la contraseña nueva."));
}
