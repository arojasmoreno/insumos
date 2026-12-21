import { headers } from "next/headers";

/** Public URL of the app, based on the current request host. */
export async function siteOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** True when the value is an internal route such as "/puntos" or "/c/PC-001". */
export function safeLocalPath(raw: string | null | undefined): string | null {
  const value = String(raw ?? "").trim();
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  return value;
}
