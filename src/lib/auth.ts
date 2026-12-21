import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { randomBytes } from "node:crypto";
import { db } from "./db";
import type { Role, SessionUser } from "./types";

const COOKIE_NAME = "insumos_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

export async function getSessionToken(): Promise<string | null> {
  return (await cookies()).get(COOKIE_NAME)?.value ?? null;
}

export async function createSession(userId: number): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + MAX_AGE_SECONDS * 1000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
  db.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')").run();
  db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)").run(token, userId, expires);
  return token;
}

export async function setSessionCookie(token: string) {
  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
    secure: process.env.NODE_ENV === "production"
  });
}

export async function destroySession(token: string) {
  db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
  (await cookies()).delete(COOKIE_NAME);
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const token = await getSessionToken();
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.name, u.role, u.center_id, u.active, c.name AS center_name
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         LEFT JOIN centers c ON c.id = u.center_id
        WHERE s.token = ? AND s.expires_at > datetime('now')`
    )
    .get(token) as (Omit<SessionUser, "center_ids" | "center_names">) | undefined;
  if (!row || !row.active) return null;
  const assigned = db
    .prepare(
      `SELECT uc.center_id, c.code, c.name
         FROM user_centers uc JOIN centers c ON c.id = uc.center_id
        WHERE uc.user_id = ?
        ORDER BY c.code`
    )
    .all(row.id) as { center_id: number; code: string; name: string }[];
  const ids = assigned.map((item) => item.center_id);
  const names = assigned.map((item) => `${item.code} · ${item.name}`);
  // Keep the legacy columns for screens that show one center name.
  const first = assigned[0];
  return {
    ...row,
    center_id: first?.center_id ?? row.center_id,
    center_name: first ? `${first.code} · ${first.name}` : row.center_name,
    center_ids: ids,
    center_names: names
  };
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/?error=" + encodeURIComponent("No tienes permiso para esa sección."));
  return user;
}

/** null = all centers (admin). Otherwise, the centers assigned to the user. */
export function assignedCenterIds(user: SessionUser): number[] {
  const ids = new Set<number>(user.center_ids ?? []);
  if (user.center_id !== null) ids.add(user.center_id);
  return [...ids];
}

export function centerScope(user: SessionUser): number[] | null {
  return user.role === "admin" ? null : assignedCenterIds(user);
}

export function centerPlaceholders(ids: number[]): string {
  return ids.map(() => "?").join(",");
}

export function canManageCenters(user: SessionUser): boolean {
  return user.role === "admin";
}

export function canManageOperators(user: SessionUser): boolean {
  return user.role === "admin" || user.role === "center_admin";
}

export function canManageForms(user: SessionUser): boolean {
  return user.role === "admin" || user.role === "center_admin";
}

export function canManageCatalog(user: SessionUser): boolean {
  return user.role === "admin" || user.role === "center_admin";
}

export function canManageOrders(user: SessionUser): boolean {
  return user.role === "admin" || user.role === "center_admin";
}

export function canAccessCenter(user: SessionUser, centerId: number): boolean {
  return user.role === "admin" || assignedCenterIds(user).includes(centerId);
}

export function canAccessAnyCenter(user: SessionUser, centerIds: number[]): boolean {
  if (user.role === "admin") return true;
  const assigned = new Set(assignedCenterIds(user));
  return centerIds.some((id) => assigned.has(id));
}

export function roleLabel(role: Role): string {
  if (role === "admin") return "Administrador";
  if (role === "center_admin") return "Administrador de centro";
  return "Usuario";
}
