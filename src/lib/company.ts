import fs from "node:fs";
import path from "node:path";

export const LOGO_DIR = path.join(process.cwd(), "data", "uploads");

export const LOGO_EXT_BY_TYPE: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/bmp": ".bmp",
  "image/avif": ".avif"
};

export const LOGO_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".avif"];

/** Save the logo file and return its name. Empty string if the type is not valid. */
export async function saveLogoFile(file: File): Promise<string> {
  const ext = LOGO_EXT_BY_TYPE[file.type.toLowerCase()] ?? path.extname(file.name).toLowerCase();
  if (!LOGO_EXTENSIONS.includes(ext)) return "";
  if (!fs.existsSync(LOGO_DIR)) fs.mkdirSync(LOGO_DIR, { recursive: true });
  const fileName = `logo-${Date.now()}${ext}`;
  fs.writeFileSync(path.join(LOGO_DIR, fileName), Buffer.from(await file.arrayBuffer()));
  return fileName;
}

export function deleteLogoFile(fileName: string) {
  if (!fileName) return;
  try {
    const target = path.join(LOGO_DIR, path.basename(fileName));
    if (fs.existsSync(target)) fs.unlinkSync(target);
  } catch {
    // Ignore file errors. The database record is the source of truth.
  }
}
