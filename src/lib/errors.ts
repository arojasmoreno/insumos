import { db } from "./db";

/** Save an error in the error log. Never throws. */
export function logError(
  message: string,
  path = "",
  context = "",
  userId: number | null = null,
  userName = ""
) {
  try {
    db.prepare(
      "INSERT INTO error_log (user_id, user_name, message, path, context) VALUES (?, ?, ?, ?, ?)"
    ).run(
      userId,
      String(userName ?? "").slice(0, 120),
      String(message ?? "Error desconocido").slice(0, 1000),
      String(path ?? "").slice(0, 300),
      String(context ?? "").slice(0, 1000)
    );
  } catch {
    // The error log must never break the app.
  }
}

export function logUserError(
  user: { id: number; name: string } | null | undefined,
  message: string,
  path = "",
  context = ""
) {
  logError(message, path, context, user?.id ?? null, user?.name ?? "");
}
