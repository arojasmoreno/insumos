import { db } from "./db";
import { centerScope, centerPlaceholders, assignedCenterIds } from "./auth";
import type { SessionUser } from "./types";

export type CenterOption = { id: number; code: string; name: string };

export function visibleCenters(user: SessionUser): CenterOption[] {
  const centers = db.prepare("SELECT id, code, name FROM centers ORDER BY code").all() as CenterOption[];
  if (user.role === "admin") return centers;
  const assigned = new Set(assignedCenterIds(user));
  return centers.filter((center) => assigned.has(center.id));
}

export function scopedRows<T extends { center_id: number }>(user: SessionUser, sqlBase: string, filterCenter: number | null): T[] {
  const scope = centerScope(user);
  if (scope !== null) {
    if (scope.length === 0) return [];
    const useFilter = filterCenter !== null && scope.includes(filterCenter);
    const sql = sqlBase + ` WHERE center_id IN (${centerPlaceholders(scope)})` + (useFilter ? " AND center_id = ?" : "");
    return db.prepare(sql).all(...(useFilter ? [...scope, filterCenter] : scope)) as T[];
  }
  if (filterCenter !== null) return db.prepare(sqlBase + " WHERE center_id = ?").all(filterCenter) as T[];
  return db.prepare(sqlBase).all() as T[];
}
