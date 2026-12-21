import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { databaseBuffer, dumpSql, tursoConfigured, r2Configured } from "@/lib/cloud";
import { logError } from "@/lib/errors";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return NextResponse.json({ error: "Solo administrador." }, { status: 403 });
  try {
    const url = new URL(req.url);
    if (url.searchParams.get("status") === "1") {
      return NextResponse.json({ turso: tursoConfigured(), r2: r2Configured() });
    }
    const format = url.searchParams.get("format") === "sql" ? "sql" : "db";
    const date = new Date().toISOString().slice(0, 10);
    if (format === "sql") {
      const sql = dumpSql();
      return new NextResponse(sql, {
        headers: {
          "Content-Type": "application/sql; charset=utf-8",
          "Content-Disposition": `attachment; filename="copia-insumos-${date}.sql"`,
          "Cache-Control": "no-store"
        }
      });
    }
    const buffer = databaseBuffer();
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="copia-insumos-${date}.db"`,
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    logError("No se pudo descargar la copia: " + (error as Error).message, "/copia-nube", "Descarga", user.id, user.name);
    return NextResponse.json({ error: "No se pudo crear la copia." }, { status: 500 });
  }
}
