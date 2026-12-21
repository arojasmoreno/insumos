import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { logUserError } from "@/lib/errors";

// The browser sends unexpected screen errors here so they appear in /errores.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const user = await getCurrentUser().catch(() => null);
  const message = String(body?.message ?? "Error en la pantalla");
  const path = String(body?.path ?? "");
  const context = String(body?.context ?? "");
  logUserError(user, message, path, context);
  return NextResponse.json({ ok: true });
}
