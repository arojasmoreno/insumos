import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser, canAccessCenter } from "@/lib/auth";
import { addStock } from "@/lib/inventory";
import { logActivity } from "@/lib/activity";

/** Consume one unit of a station by its code. Used by the QR page and its offline queue. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Tu sesión caducó. Entra otra vez en la app." }, { status: 401 });

  let code = "";
  try {
    const body = (await request.json()) as { code?: unknown };
    code = String(body.code ?? "").trim();
  } catch {
    code = "";
  }
  if (!code) return NextResponse.json({ error: "Falta el código de la estación." }, { status: 400 });

  const found = db
    .prepare(
      `SELECT id, center_id, code, name, material_id, active
         FROM consumption_points WHERE UPPER(code) = UPPER(?) ORDER BY id`
    )
    .all(code) as { id: number; center_id: number; code: string; name: string; material_id: number | null; active: number }[];
  const point = found.find((row) => canAccessCenter(user, row.center_id));
  if (!point) return NextResponse.json({ error: `No encuentro la estación ${code} en tus centros.` }, { status: 404 });
  if (!point.active) return NextResponse.json({ error: "Esta estación está inactiva." }, { status: 400 });
  if (!point.material_id) return NextResponse.json({ error: "Esta estación no tiene artículo de stock asignado." }, { status: 400 });

  const material = db
    .prepare("SELECT id, center_id, code, name, unit, stock_fabrica, stock_empresa FROM materials WHERE id = ?")
    .get(point.material_id) as
    | { id: number; center_id: number; code: string; name: string; unit: string; stock_fabrica: number; stock_empresa: number }
    | undefined;
  if (!material) return NextResponse.json({ error: "El artículo asignado ya no existe." }, { status: 400 });
  if (material.center_id !== point.center_id) return NextResponse.json({ error: "El artículo no pertenece al centro de la estación." }, { status: 400 });

  const total = material.stock_fabrica + material.stock_empresa;
  if (total <= 0) return NextResponse.json({ error: `No hay stock de ${material.code} · ${material.name}.` }, { status: 400 });

  const destination = material.stock_fabrica > 0 ? "fabrica" : "empresa";
  const label = point.name || point.code;
  db.transaction(() => {
    addStock(material.id, point.center_id, 1, destination, "salida", `Consumo en ${point.code} · ${label}`, user.id, null);
    db.prepare("INSERT INTO consumption_log (point_id, center_id, material_id, quantity, destination, user_id) VALUES (?, ?, ?, 1, ?, ?)")
      .run(point.id, point.center_id, material.id, destination, user.id);
  })();
  logActivity(user, "consumo", "punto", point.id, `Consumió 1 ${material.unit} de ${material.code} · ${material.name} en ${point.code} · ${label}.`);
  revalidatePath("/puntos");
  revalidatePath("/panel");
  revalidatePath("/consumos");
  revalidatePath("/stock");
  revalidatePath(`/c/${encodeURIComponent(point.code)}`);

  return NextResponse.json({ ok: true, message: `Consumo registrado: -1 ${material.unit} de ${material.name}.`, stock: total - 1 });
}
