import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { buildExport, EXPORT_KINDS, type ExportKind } from "@/lib/exports";
import { logError } from "@/lib/errors";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role === "user") return NextResponse.json({ error: "Sin permiso." }, { status: 403 });
  const url = new URL(req.url);
  const tipo = url.searchParams.get("tipo") ?? "";
  if (!EXPORT_KINDS.includes(tipo as ExportKind)) return NextResponse.json({ error: "Tipo no válido." }, { status: 400 });
  const centroRaw = Number(url.searchParams.get("centro"));
  const centerId = Number.isFinite(centroRaw) && centroRaw > 0 ? Math.trunc(centroRaw) : null;
  try {
    const { filename, buffer } = await buildExport(tipo as ExportKind, user, centerId);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    logError("No se pudo exportar a Excel: " + (error as Error).message, "/exportar", tipo, user.id, user.name);
    return NextResponse.json({ error: "No se pudo crear el Excel." }, { status: 500 });
  }
}
