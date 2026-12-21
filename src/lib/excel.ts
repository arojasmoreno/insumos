import ExcelJS from "exceljs";

export function normalizeHeader(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    const record = value as { text?: unknown; result?: unknown; richText?: { text?: unknown }[] };
    if (Array.isArray(record.richText)) return record.richText.map((part) => String(part.text ?? "")).join("").trim();
    if (record.result !== undefined) {
      const result = record.result;
      if (result instanceof Date) return result.toISOString().slice(0, 10);
      return String(result).trim();
    }
    if (record.text !== undefined) return String(record.text).trim();
    return String(value).trim();
  }
  return String(value).trim();
}

/**
 * Keep the header row, but read data rows with their real cell types.
 * Formulas with a date result stay as Date values, so date columns do not break.
 */
export type ExcelTableTyped = {
  headers: string[];
  rows: Array<Record<string, string | number | Date>>;
};

export async function readExcelTableTyped(file: File): Promise<ExcelTableTyped> {
  const workbook = new ExcelJS.Workbook();
  const buffer = Buffer.from(await file.arrayBuffer());
  await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error("El archivo no tiene hojas.");

  const rawRows: Array<Array<string | number | Date>> = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values = row.values as unknown[];
    const cells = values.slice(1).map((value) => {
      if (value instanceof Date) return value;
      if (typeof value === "number" || typeof value === "string") return value;
      const text = cellText(value);
      return text;
    });
    while (cells.length && (cells[cells.length - 1] === "" || cells[cells.length - 1] === undefined)) cells.pop();
    if (cells.some((cell) => cell !== "")) rawRows.push(cells);
  });

  if (rawRows.length === 0) throw new Error("No hay filas en el archivo.");

  const headers = rawRows[0].map((cell) => normalizeHeader(cell));
  if (headers.some((header) => !header)) throw new Error("La primera fila tiene una cabecera vacía.");

  const rows = rawRows.slice(1).map((cells) => {
    const row: Record<string, string | number | Date> = {};
    headers.forEach((header, index) => {
      row[header] = cells[index] ?? "";
    });
    return row;
  });

  return { headers, rows };
}

export type ExcelTable = {
  headers: string[];
  rows: Record<string, string>[];
};

export async function readExcelTable(file: File): Promise<ExcelTable> {
  const workbook = new ExcelJS.Workbook();
  const buffer = Buffer.from(await file.arrayBuffer());
  await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error("El archivo no tiene hojas.");

  const rawRows: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values = row.values as unknown[];
    const cells = values.slice(1).map((value) => cellText(value));
    while (cells.length && cells[cells.length - 1] === "") cells.pop();
    if (cells.some((cell) => cell !== "")) rawRows.push(cells);
  });

  if (rawRows.length === 0) throw new Error("No hay filas en el archivo.");

  const headers = rawRows[0].map(normalizeHeader);
  if (headers.some((header) => !header)) throw new Error("La primera fila tiene una cabecera vacía.");

  const rows = rawRows.slice(1).map((cells) => {
    const row: Record<string, string> = {};
    headers.forEach((header, index) => {
      row[header] = cells[index] ?? "";
    });
    return row;
  });

  return { headers, rows };
}

export function pick(row: Record<string, string>, keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (value !== undefined && value.trim() !== "") return value.trim();
  }
  return "";
}

export function parseActive(value: string): number {
  const normalized = normalizeHeader(value);
  if (["0", "no", "false", "inactivo", "off", "n"].includes(normalized)) return 0;
  return 1;
}

export function parseNonNegativeInt(value: string): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
}
