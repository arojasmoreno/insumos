import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { createClient } from "@libsql/client";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { db } from "./db";
import { logError } from "./errors";

// Backup to Turso (data) and Cloudflare R2 (photos), plus local downloadable copies.
// Without env vars, everything stays local. No code changes needed later.

export function tursoConfigured() { return Boolean(process.env.TURSO_DATABASE_URL && process.env.TURSO_AUTH_TOKEN); }
export function r2Configured() { return Boolean(process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_BUCKET); }

let client: ReturnType<typeof createClient> | null = null;
function turso() {
  if (!client) client = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN! });
  return client;
}

const DATA_DIR = path.join(process.cwd(), "data");
const QUEUE_PATH = path.join(DATA_DIR, "cloud-uploads.json");

type Job = { kind: "photo"; key: string; file: string };

function readQueue(): Job[] { try { return JSON.parse(fs.readFileSync(QUEUE_PATH, "utf8")); } catch { return []; } }
function writeQueue(j: Job[]) { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(QUEUE_PATH, JSON.stringify(j)); }

async function r2(): Promise<S3Client> {
  return new S3Client({
    region: "auto",
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID!, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY! }
  });
}

async function uploadPhoto(key: string, file: string): Promise<boolean> {
  if (!r2Configured()) return false;
  try {
    const body = fs.readFileSync(file);
    const ext = path.extname(file).toLowerCase();
    const type = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : ext === ".gif" ? "image/gif" : "image/jpeg";
    await (await r2()).send(new PutObjectCommand({ Bucket: process.env.R2_BUCKET!, Key: key, Body: body, ContentType: type }));
    return true;
  } catch { return false; }
}

export async function readPhotoFromR2(key: string): Promise<Buffer | null> {
  if (!r2Configured()) return null;
  try {
    const out = await (await r2()).send(new GetObjectCommand({ Bucket: process.env.R2_BUCKET!, Key: key }));
    if (!out.Body) return null;
    return Buffer.from(await out.Body.transformToByteArray());
  } catch { return null; }
}

export async function deletePhotoFromR2(key: string): Promise<void> {
  if (!r2Configured() || !key) return;
  try { await (await r2()).send(new DeleteObjectCommand({ Bucket: process.env.R2_BUCKET!, Key: key })); } catch {}
}

/** Queue a photo upload. Runs now if possible, otherwise later. Never blocks the save. */
export function enqueuePhotoUpload(fileName: string, machineId: number) {
  const file = path.join(DATA_DIR, "machine-photos", path.basename(fileName));
  const key = `machine-photos/${fileName}`;
  void machineId;
  uploadPhoto(key, file).then((ok) => {
    if (!ok) { const q = readQueue(); q.push({ kind: "photo", key, file }); writeQueue(q); }
  });
}

function quote(name: string): string {
  return `"${String(name).replace(/"/g, '""')}"`;
}

function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Uint8Array) return `X'${Buffer.from(value).toString("hex")}'`;
  return `'${String(value).replace(/'/g, "''")}'`;
}

type LocalTable = { name: string; sql: string };
type LocalObject = { type: string; name: string; sql: string };

function schemaObjects(): LocalObject[] {
  return db
    .prepare("SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY CASE type WHEN 'table' THEN 0 ELSE 1 END, name")
    .all() as LocalObject[];
}

function tableRows(table: LocalTable): { columns: string[]; rows: Record<string, unknown>[]; statements: string[] } {
  const cols = db.prepare(`PRAGMA table_info(${quote(table.name)})`).all() as { name: string }[];
  const rows = db.prepare(`SELECT * FROM ${quote(table.name)}`).all() as Record<string, unknown>[];
  const columnList = cols.map((c) => quote(c.name)).join(", ");
  const statements: string[] = [];
  for (const row of rows) {
    const values = cols.map((c) => sqlLiteral(row[c.name])).join(", ");
    statements.push(`INSERT INTO ${quote(table.name)} (${columnList}) VALUES (${values});`);
  }
  return { columns: cols.map((c) => c.name), rows, statements };
}

/** Complete SQL dump as statements, built in JavaScript. Needs no sqlite3 CLI. */
export function dumpStatements(): string[] {
  const objects = schemaObjects();
  const tables = objects.filter((o) => o.type === "table");
  const others = objects.filter((o) => o.type !== "table");
  const statements: string[] = [];
  for (const t of tables) statements.push(t.sql.endsWith(";") ? t.sql : t.sql + ";");
  for (const t of tables) statements.push(...tableRows(t).statements);
  for (const o of others) statements.push(o.sql.endsWith(";") ? o.sql : o.sql + ";");
  return statements;
}

/** SQL dump of the local SQLite database (text). */
export function dumpSql(): string {
  return dumpStatements().join("\n");
}

/** Snapshot of the local database file. */
export function databaseBuffer(): Buffer {
  try { db.pragma("wal_checkpoint(TRUNCATE)"); } catch {}
  return (db as unknown as { serialize(): Buffer }).serialize();
}

type TableData = { name: string; columns: string[]; rows: Record<string, unknown>[] };

function replaceDatabase(tables: TableData[]) {
  const currentTables = (db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[])
    .map((row) => row.name);
  db.pragma("foreign_keys = OFF");
  try {
    const run = db.transaction(() => {
      for (const name of currentTables) db.prepare(`DELETE FROM ${quote(name)}`).run();
      const backupNames = new Set(tables.map((t) => t.name));
      for (const table of tables) {
        if (!backupNames.has(table.name) || !currentTables.includes(table.name) || table.columns.length === 0) continue;
        const colList = table.columns.map((c) => quote(c)).join(", ");
        const marks = table.columns.map(() => "?").join(", ");
        const insert = db.prepare(`INSERT INTO ${quote(table.name)} (${colList}) VALUES (${marks})`);
        for (const row of table.rows) insert.run(...table.columns.map((c) => (row[c] ?? null) as never));
      }
    });
    run();
  } finally {
    db.pragma("foreign_keys = ON");
  }
}

/** Send the full local database to Turso. Returns true on success. */
export async function backupToTurso(): Promise<boolean> {
  if (!tursoConfigured()) return false;
  try {
    const c = turso();
    const remoteTables = (await c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"))
      .rows.map((r: any) => String(r.name));
    const statements: string[] = [];
    for (const name of remoteTables) statements.push(`DELETE FROM ${quote(name)};`);
    for (const stmt of dumpStatements()) {
      if (stmt.toUpperCase().startsWith("PRAGMA")) continue;
      statements.push(stmt);
    }
    // libsql batches have a size limit. Send in small groups.
    for (let i = 0; i < statements.length; i += 120) {
      const chunk = statements.slice(i, i + 120);
      await c.batch(chunk.map((sql) => ({ sql })), "write");
    }
    // Flush queued photos too.
    const q = readQueue(); const rest: Job[] = [];
    for (const j of q) { const ok = await uploadPhoto(j.key, j.file); if (!ok) rest.push(j); }
    writeQueue(rest);
    return true;
  } catch (error) {
    logError("No se pudo subir la copia a Turso: " + (error as Error).message, "/copia-nube", "Turso");
    return false;
  }
}

/** Download the Turso database and rebuild the local data. Admin tool. */
export async function restoreFromTurso(): Promise<boolean> {
  if (!tursoConfigured()) return false;
  try {
    const c = turso();
    const names = (await c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"))
      .rows.map((r: any) => String(r.name));
    const tables: TableData[] = [];
    for (const name of names) {
      const cols = (await c.execute(`PRAGMA table_info(${quote(name)})`)).rows.map((r: any) => String(r.name));
      const rows = (await c.execute(`SELECT * FROM ${quote(name)}`)).rows.map((r: any) => {
        const row: Record<string, unknown> = {};
        for (const col of cols) {
          const value = r[col];
          row[col] = value instanceof Uint8Array ? Buffer.from(value) : value;
        }
        return row;
      });
      tables.push({ name, columns: cols, rows });
    }
    if (!tables.some((t) => t.name === "users")) {
      logError("La copia de Turso no tiene la tabla de usuarios.", "/copia-nube", "Turso");
      return false;
    }
    replaceDatabase(tables);
    return true;
  } catch (error) {
    logError("No se pudo restaurar desde Turso: " + (error as Error).message, "/copia-nube", "Turso");
    return false;
  }
}

/** Restore the local data from an uploaded .db backup file. */
export function restoreFromBuffer(buffer: Buffer): { ok: boolean; message: string } {
  if (buffer.length < 16 || buffer.subarray(0, 16).toString("latin1") !== "SQLite format 3\u0000") {
    return { ok: false, message: "El archivo no es una copia .db válida." };
  }
  const tmp = path.join(DATA_DIR, `restore-${Date.now()}.db`);
  let source: Database.Database | null = null;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(tmp, buffer);
    source = new Database(tmp, { readonly: true });
    const names = source.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[];
    if (!names.some((t) => t.name === "users")) {
      return { ok: false, message: "La copia no parece de esta aplicación: falta la tabla de usuarios." };
    }
    const tables: TableData[] = names.map((t) => {
      const cols = source!.prepare(`PRAGMA table_info(${quote(t.name)})`).all() as { name: string }[];
      const rows = source!.prepare(`SELECT * FROM ${quote(t.name)}`).all() as Record<string, unknown>[];
      return { name: t.name, columns: cols.map((c) => c.name), rows };
    });
    replaceDatabase(tables);
    return { ok: true, message: "Copia restaurada. Los datos son los del archivo." };
  } catch (error) {
    logError("No se pudo restaurar la copia: " + (error as Error).message, "/copia-nube", "Restaurar .db");
    return { ok: false, message: "No se pudo restaurar la copia. Revisa que el archivo sea correcto." };
  } finally {
    try { source?.close(); } catch {}
    try { fs.unlinkSync(tmp); } catch {}
  }
}
