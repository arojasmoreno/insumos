import fs from "node:fs";
import path from "node:path";
import { db } from "./db";
import { assignedCenterIds } from "./auth";
import { CHECKOUT_QUESTIONS, RETURN_QUESTIONS, parseQuestions } from "./types";
import type { SessionUser, Machine } from "./types";

export const MACHINE_PHOTO_DIR = path.join(process.cwd(), "data", "machine-photos");

export const MACHINE_SELECT = `
  SELECT m.*,
    c.code AS center_code, c.name AS center_name,
    t.code AS type_code, t.name AS type_name,
    s.code AS status_code, s.name AS status_name, s.blocks_use AS blocks_use,
    z.code AS zone_code, z.name AS zone_name,
    sz.code AS subzone_code, sz.name AS subzone_name,
    ou.name AS open_loan_user, ou.id AS open_loan_user_id, ol.taken_at AS open_loan_at
  FROM machines m
  JOIN centers c ON c.id = m.center_id
  JOIN machine_types t ON t.id = m.machine_type_id
  JOIN machine_states s ON s.id = m.status_id
  LEFT JOIN subzones sz ON sz.id = m.subzone_id
  LEFT JOIN zones z ON z.id = sz.zone_id
  LEFT JOIN machine_loans ol ON ol.machine_id = m.id AND ol.returned_at IS NULL
  LEFT JOIN users ou ON ou.id = ol.user_id
`;

export function getMachine(id: number): Machine | undefined {
  return db.prepare(`${MACHINE_SELECT} WHERE m.id = ?`).get(id) as Machine | undefined;
}

/** The questionnaire of a machine. An empty custom list uses the default questions. */
export function machineQuestions(machine: { checkout_questions?: string | null; return_questions?: string | null }): {
  checkout: string[];
  ret: string[];
} {
  const checkout = parseQuestions(machine.checkout_questions);
  const ret = parseQuestions(machine.return_questions);
  return {
    checkout: checkout.length ? checkout : CHECKOUT_QUESTIONS,
    ret: ret.length ? ret : RETURN_QUESTIONS
  };
}

export function machineLabel(m: { code: string; brand?: string; model?: string; type_name?: string }): string {
  const name = [m.brand, m.model].filter(Boolean).join(" ").trim();
  return name ? `${m.code} · ${name}` : `${m.code}${m.type_name ? ` · ${m.type_name}` : ""}`;
}

export function canSeeCenter(user: SessionUser, centerId: number): boolean {
  return user.role === "admin" || assignedCenterIds(user).includes(centerId);
}

export async function saveMachinePhotoAsync(file: File, machineId: number): Promise<string> {
  if (!fs.existsSync(MACHINE_PHOTO_DIR)) fs.mkdirSync(MACHINE_PHOTO_DIR, { recursive: true });
  const extByType: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif"
  };
  const ext = extByType[file.type] ?? "jpg";
  const fileName = `machine-${machineId}-${Date.now()}.${ext}`;
  const target = path.join(MACHINE_PHOTO_DIR, fileName);
  fs.writeFileSync(target, Buffer.from(await file.arrayBuffer()));
  try { const { enqueuePhotoUpload } = await import("./cloud"); enqueuePhotoUpload(fileName, machineId); } catch {}
  return fileName;
}

export function deleteMachinePhotoFile(fileName: string) {
  if (!fileName) return;
  const target = path.join(MACHINE_PHOTO_DIR, path.basename(fileName));
  try {
    if (fs.existsSync(target)) fs.unlinkSync(target);
  } catch {
    // Ignore file errors. The database record is the source of truth.
  }
}

export function statusBadgeClass(code: string | undefined, blocksUse: number | undefined): string {
  if (code === "ACTIVA") return "badge on";
  if (code === "AVERIADA" || code === "BAJA") return "badge off";
  if (blocksUse === 1) return "badge warn";
  return "badge";
}
