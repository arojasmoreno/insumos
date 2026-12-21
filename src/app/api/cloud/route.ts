import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { backupToTurso, restoreFromTurso, tursoConfigured, r2Configured } from "@/lib/cloud";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return NextResponse.json({ error: "Solo administrador." }, { status: 403 });
  return NextResponse.json({ turso: tursoConfigured(), r2: r2Configured() });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return NextResponse.json({ error: "Solo administrador." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  if (body.action === "restore") {
    const ok = await restoreFromTurso();
    return NextResponse.json({ ok, message: ok ? "Datos recuperados de la nube. Recarga la página." : "No se pudo recuperar. Revisa las claves." });
  }
  const ok = await backupToTurso();
  return NextResponse.json({ ok, message: ok ? "Copia guardada en la nube ✓" : "No se guardó. Revisa las claves TURSO_DATABASE_URL y TURSO_AUTH_TOKEN." });
}
