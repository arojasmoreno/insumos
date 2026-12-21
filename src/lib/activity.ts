import { db } from "./db";

export type ActivityAction = "crear" | "editar" | "borrar" | "stock" | "consumo" | "entrega" | "pedido" | "mantenimiento" | "importar";

export function logActivity(
  user: { id: number; name: string } | null | undefined,
  action: ActivityAction,
  entityType: string,
  entityId: number | null,
  summary: string
) {
  try {
    db.prepare(
      "INSERT INTO activity_log (user_id, user_name, action, entity_type, entity_id, summary) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(
      user?.id ?? null,
      user?.name ?? "Sistema",
      action,
      entityType,
      entityId,
      String(summary ?? "").slice(0, 500)
    );
  } catch {
    // The change log must never break the main action.
  }
}
