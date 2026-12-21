import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, assignedCenterIds } from "@/lib/auth";
import { documentColor, splitTimestamp } from "@/lib/documents";
import type { DocumentCenterLink } from "@/lib/documents";
import type { DocumentRow } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function DocumentViewerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const documentId = Number(id);
  const user = await requireUser();
  if (!Number.isFinite(documentId) || documentId <= 0) notFound();

  const doc = db
    .prepare(
      `SELECT d.id, d.type_id, d.title, d.description, d.url, d.product, d.manufacturer,
              d.created_at, d.updated_at, t.name AS type_name
         FROM documents d
         LEFT JOIN document_types t ON t.id = d.type_id
        WHERE d.id = ?`
    )
    .get(documentId) as DocumentRow | undefined;
  if (!doc) notFound();

  const centers = db
    .prepare(
      `SELECT dc.document_id, c.id AS center_id, c.code, c.name
         FROM document_centers dc
         JOIN centers c ON c.id = dc.center_id
        WHERE dc.document_id = ?
        ORDER BY c.code`
    )
    .all(documentId) as DocumentCenterLink[];

  const allowed =
    user.role === "admin" || centers.some((center) => assignedCenterIds(user).includes(center.center_id));
  if (!allowed) {
    redirect("/documentacion?error=" + encodeURIComponent("Esta ficha no pertenece a tu centro."));
  }

  const canManage = user.role === "admin" || user.role === "center_admin";
  const stamp = splitTimestamp(doc.updated_at);

  return (
    <>
      <div className="page-head">
        <div>
          <p className="doc-back"><Link href="/documentacion">← Documentación</Link></p>
          <h1>{doc.title}</h1>
          <p>
            <span className={`doc-badge c${documentColor(doc.type_id)}`}>{doc.type_name ?? "Sin tipo"}</span>
            {" · "}Actualizado el {stamp.date} a las {stamp.time}
          </p>
        </div>
        <div className="inline">
          {canManage ? <Link className="btn btn-secondary" href="/documentacion">Gestionar fichas</Link> : null}
          <a className="btn" href={doc.url} target="_blank" rel="noopener noreferrer">Abrir PDF ↗</a>
        </div>
      </div>

      <section className="doc-meta" aria-label="Datos de la ficha">
        <div>
          <span>Centros</span>
          <div className="doc-pills">
            {centers.map((center) => (
              <span key={center.center_id} className="doc-pill light">{center.code} · {center.name}</span>
            ))}
          </div>
        </div>
        <div><span>Fabricante</span><strong>{doc.manufacturer || "—"}</strong></div>
        <div><span>Producto o equipo</span><strong>{doc.product || "—"}</strong></div>
      </section>

      {doc.description ? <p className="doc-description">{doc.description}</p> : null}

      <section className="card doc-viewer-card">
        <div className="doc-viewer-head">
          <h2>Documento</h2>
          <a href={doc.url} target="_blank" rel="noopener noreferrer">Abrir en una pestaña nueva ↗</a>
        </div>
        <iframe className="doc-viewer" src={doc.url} title={doc.title} loading="lazy" />
        <p className="muted">
          Si el documento no aparece, el sitio del PDF no permite verlo dentro de la app. Usa «Abrir en una pestaña nueva».
        </p>
      </section>
    </>
  );
}
