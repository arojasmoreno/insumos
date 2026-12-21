import { db } from "./db";
import { canAccessCenter } from "./auth";
import type { SessionUser } from "./types";

export const TRAINING_SELECT = `
SELECT ot.id, ot.operator_id, ot.training_type_id, ot.completed_date, ot.notes, ot.created_at,
  o.name AS operator_name, o.center_id, c.code AS center_code, c.name AS center_name,
  tt.name AS training_name, tt.code AS training_code, tt.validity_months,
  CASE WHEN ot.completed_date = '' OR tt.validity_months IS NULL THEN NULL
       ELSE date(ot.completed_date, '+' || tt.validity_months || ' months') END AS expires_at,
  CASE WHEN ot.completed_date = '' OR tt.validity_months IS NULL THEN NULL
       ELSE CAST(julianday(date(ot.completed_date, '+' || tt.validity_months || ' months')) - julianday(date('now')) AS INTEGER) END AS days_until_expiry
FROM operator_trainings ot
JOIN operators o ON o.id = ot.operator_id
JOIN centers c ON c.id = o.center_id
JOIN training_types tt ON tt.id = ot.training_type_id
`;

export type TrainingStatus = "vigente" | "pronto" | "caducada" | "sin_fecha" | "sin_caducidad";

export function trainingStatus(row: { completed_date: string; validity_months?: number | null; days_until_expiry?: number | null }): TrainingStatus {
  if (!row.completed_date) return "sin_fecha";
  if (row.validity_months === null || row.validity_months === undefined) return "sin_caducidad";
  if (row.days_until_expiry === null || row.days_until_expiry === undefined) return "sin_caducidad";
  if (row.days_until_expiry < 0) return "caducada";
  if (row.days_until_expiry <= 30) return "pronto";
  return "vigente";
}

export function trainingStatusLabel(row: { completed_date: string; validity_months?: number | null; days_until_expiry?: number | null }): string {
  const status = trainingStatus(row);
  if (status === "sin_fecha") return "Sin fecha";
  if (status === "sin_caducidad") return "Sin caducidad";
  if (status === "caducada") return `Caducada hace ${Math.abs(row.days_until_expiry ?? 0)} días`;
  if (status === "pronto") return row.days_until_expiry === 0 ? "Caduca hoy" : `Caduca en ${row.days_until_expiry} días`;
  return "Vigente";
}

export function trainingBadgeClass(row: { completed_date: string; validity_months?: number | null; days_until_expiry?: number | null }): string {
  const status = trainingStatus(row);
  if (status === "vigente" || status === "sin_caducidad") return "badge on";
  if (status === "pronto") return "badge warn";
  return "badge off";
}

export function canSeeOperator(user: SessionUser, centerId: number): boolean {
  return canAccessCenter(user, centerId);
}

export function validityLabel(months: number | null | undefined): string {
  if (months === null || months === undefined) return "Sin caducidad";
  if (months % 12 === 0) {
    const years = months / 12;
    return years === 1 ? "1 año" : `${years} años`;
  }
  return months === 1 ? "1 mes" : `${months} meses`;
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function getTrainingType(id: number) {
  return db.prepare("SELECT * FROM training_types WHERE id = ?").get(id) as
    | { id: number; code: string; name: string; category: string; validity_months: number | null; active: number }
    | undefined;
}
