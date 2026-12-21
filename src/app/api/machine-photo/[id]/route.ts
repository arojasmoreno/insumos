import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { MACHINE_PHOTO_DIR, canSeeCenter } from "@/lib/machines";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return new NextResponse("No autorizado.", { status: 401 });
  const machine = db.prepare("SELECT center_id, photo_path FROM machines WHERE id = ?").get(Number(id)) as
    | { center_id: number; photo_path: string }
    | undefined;
  if (!machine || !machine.photo_path) return new NextResponse("Foto no encontrada.", { status: 404 });
  if (!canSeeCenter(user, machine.center_id)) return new NextResponse("No autorizado.", { status: 403 });
  const filePath = path.join(MACHINE_PHOTO_DIR, path.basename(machine.photo_path));
  if (!fs.existsSync(filePath)) {
    try {
      const { readPhotoFromR2 } = await import("@/lib/cloud");
      const buf = await readPhotoFromR2("machine-photos/" + path.basename(machine.photo_path));
      if (buf) {
        const ext = path.extname(machine.photo_path).toLowerCase();
        const type2 = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : ext === ".gif" ? "image/gif" : "image/jpeg";
        return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": type2, "Cache-Control": "private, max-age=60" } });
      }
    } catch {}
    return new NextResponse("Foto no encontrada.", { status: 404 });
  }
  const ext = path.extname(filePath).toLowerCase();
  const type = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : ext === ".gif" ? "image/gif" : "image/jpeg";
  const data = fs.readFileSync(filePath);
  return new NextResponse(data, {
    headers: {
      "Content-Type": type,
      "Cache-Control": "private, max-age=60"
    }
  });
}
