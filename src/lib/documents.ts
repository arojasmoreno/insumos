import type { DocumentRow } from "./types";

export const DOCUMENT_SELECT = `
SELECT d.id, d.type_id, d.title, d.description, d.url, d.product, d.manufacturer,
       d.created_by, d.updated_by, d.created_at, d.updated_at,
       t.name AS type_name
FROM documents d
LEFT JOIN document_types t ON t.id = d.type_id
`;

export type DocumentCenterLink = {
  document_id: number;
  center_id: number;
  code: string;
  name: string;
};

/** Map of document id to the centers where the ficha is visible. */
export function attachCenters(rows: DocumentRow[], links: DocumentCenterLink[]): DocumentRow[] {
  const byDoc = new Map<number, DocumentCenterLink[]>();
  for (const link of links) {
    const list = byDoc.get(link.document_id);
    if (list) list.push(link);
    else byDoc.set(link.document_id, [link]);
  }
  return rows.map((row) => {
    const centers = byDoc.get(row.id) ?? [];
    return {
      ...row,
      center_ids: centers.map((c) => c.center_id),
      center_codes: centers.map((c) => c.code),
      center_names: centers.map((c) => c.name)
    };
  });
}

export const DOCUMENT_COLORS = 5;

/** Stable badge color for a type. */
export function documentColor(typeId: number | null | undefined): number {
  if (!typeId) return 0;
  return Math.abs(typeId) % DOCUMENT_COLORS;
}

/** Split "2026-10-27 10:37:12" into a short date and time. */
export function splitTimestamp(value: string): { date: string; time: string } {
  const [date = "", time = ""] = (value || "").split(" ");
  return { date, time: time.slice(0, 5) };
}

export function documentSearchText(doc: DocumentRow): string {
  return [
    doc.title,
    doc.description,
    doc.product,
    doc.manufacturer,
    doc.type_name ?? "",
    ...(doc.center_names ?? []),
    ...(doc.center_codes ?? [])
  ]
    .join(" ")
    .toLowerCase();
}
