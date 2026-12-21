import { db } from "./db";
import { assignedCenterIds } from "./auth";
import type { SessionUser } from "./types";

export function importCenterOptions(user: SessionUser) {
  const centers = db.prepare("SELECT id, code, name FROM centers ORDER BY code").all() as {
    id: number; code: string; name: string;
  }[];
  if (user.role === "admin") return centers;
  const assigned = new Set(assignedCenterIds(user));
  return centers.filter((center) => assigned.has(center.id));
}
