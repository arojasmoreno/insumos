import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import { LOGO_DIR } from "@/lib/company";

export async function GET() {
  const row = db.prepare("SELECT logo_path FROM company_settings WHERE id = 1").get() as { logo_path: string } | undefined;
  if (!row?.logo_path) return new NextResponse("Sin logo.", { status: 404 });
  const filePath = path.join(LOGO_DIR, path.basename(row.logo_path));
  if (!fs.existsSync(filePath)) return new NextResponse("Logo no encontrado.", { status: 404 });
  const ext = path.extname(filePath).toLowerCase();
  const types: Record<string, string> = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".bmp": "image/bmp",
    ".avif": "image/avif"
  };
  const data = fs.readFileSync(filePath);
  return new NextResponse(data, {
    headers: {
      "Content-Type": types[ext] ?? "image/png",
      "Cache-Control": "public, max-age=30"
    }
  });
}
