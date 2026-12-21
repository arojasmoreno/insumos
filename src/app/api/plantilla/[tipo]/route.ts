import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { buildTemplate, findTemplate } from "@/lib/templates";
import { logError } from "@/lib/errors";

export async function GET(_req: Request, { params }: { params: Promise<{ tipo: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role === "user") return NextResponse.json({ error: "Sin permiso." }, { status: 403 });
  const { tipo } = await params;
  const template = findTemplate(tipo);
  if (!template) return NextResponse.json({ error: "Plantilla no encontrada." }, { status: 404 });
  if (template.adminOnly && user.role !== "admin") return NextResponse.json({ error: "Solo administrador." }, { status: 403 });
  try {
    const buffer = await buildTemplate(template);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="plantilla-${template.id}.xlsx"`,
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    logError("No se pudo crear la plantilla Excel: " + (error as Error).message, "/importar", tipo, user.id, user.name);
    return NextResponse.json({ error: "No se pudo crear la plantilla." }, { status: 500 });
  }
}
