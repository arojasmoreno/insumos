import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser, canAccessCenter } from "@/lib/auth";
import { parseHygieneFile, replaceHygienePlan } from "@/lib/hygieneImport";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** Preview or import a hygiene plan Excel file for one center. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false, error: "Inicia sesión." }, { status: 401 });
  if (user.role === "user") return NextResponse.json({ ok: false, error: "No tienes permiso para importar." }, { status: 403 });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ ok: false, error: "No se pudo leer el archivo." }, { status: 400 });
  }

  const centerId = Number(form.get("center_id"));
  if (!Number.isInteger(centerId) || centerId <= 0) {
    return NextResponse.json({ ok: false, error: "Elige un centro." }, { status: 400 });
  }
  const center = db.prepare("SELECT id, name FROM centers WHERE id = ?").get(centerId) as { id: number; name: string } | undefined;
  if (!center) return NextResponse.json({ ok: false, error: "Centro no encontrado." }, { status: 404 });
  if (!canAccessCenter(user, centerId)) {
    return NextResponse.json({ ok: false, error: "No tienes permiso en este centro." }, { status: 403 });
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ ok: false, error: "Elige un archivo Excel (.xlsx)." }, { status: 400 });
  }
  if (!file.name.toLowerCase().endsWith(".xlsx")) {
    return NextResponse.json({ ok: false, error: "El archivo debe ser Excel .xlsx." }, { status: 400 });
  }
  if (file.size > MAX_FILE_BYTES) {
    return NextResponse.json({ ok: false, error: "El archivo es demasiado grande. Máximo 5 MB." }, { status: 400 });
  }

  let result;
  try {
    result = await parseHygieneFile(file);
  } catch (error) {
    return NextResponse.json({ ok: false, error: "No se pudo leer el Excel: " + (error as Error).message }, { status: 400 });
  }

  const accion = String(form.get("accion") ?? "preview");
  const common = {
    ok: true,
    centro: center.name,
    totalRows: result.totalRows,
    count: result.rows.length,
    errors: result.errors,
    warnings: result.warnings,
    insights: result.insights,
    headers: result.headers,
    preview: result.preview
  };

  if (accion !== "import") return NextResponse.json(common);

  if (result.errors.length > 0) {
    return NextResponse.json(
      { ...common, ok: false, error: "El archivo tiene errores. Corrígelos antes de importar." },
      { status: 400 }
    );
  }
  if (result.rows.length === 0) {
    return NextResponse.json({ ...common, ok: false, error: "No hay filas de tareas para importar." }, { status: 400 });
  }

  replaceHygienePlan(centerId, result.rows, "Plan de higiene");
  revalidatePath("/plan-higiene");
  revalidatePath("/plan-higiene/extra");
  revalidatePath("/rutas-limpieza");
  revalidatePath("/");
  revalidatePath("/panel");
  return NextResponse.json({
    ...common,
    imported: result.rows.length,
    message: `Se importaron ${result.rows.length} tareas en el plan de higiene.`
  });
}
