import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser, assignedCenterIds, centerScope } from "@/lib/auth";
import { visibleCenters } from "@/lib/locations";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import DocumentModal from "@/components/DocumentModal";
import {
  DOCUMENT_SELECT,
  attachCenters,
  documentColor,
  documentSearchText,
  splitTimestamp
} from "@/lib/documents";
import type { DocumentCenterLink } from "@/lib/documents";
import { createDocumentAction, deleteDocumentAction, updateDocumentAction } from "@/app/actions/documents";
import type { DocumentRow } from "@/lib/types";

export const dynamic = "force-dynamic";

type Params = { ok?: string; error?: string; q?: string; tipo?: string; centro?: string };

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const user = await requireUser();
  const canManage = user.role === "admin" || user.role === "center_admin";
  const centers = visibleCenters(user);
  const scope = centerScope(user);

  const filterType = params.tipo ? Number(params.tipo) : null;
  const filterCenter = params.centro ? Number(params.centro) : null;
  const useCenter = filterCenter && centers.some((center) => center.id === filterCenter) ? filterCenter : null;
  const query = (params.q ?? "").trim();

  let sql = DOCUMENT_SELECT;
  const args: number[] = [];
  if (scope !== null) {
    if (scope.length === 0) sql += " WHERE 0";
    else {
      sql += ` WHERE EXISTS (SELECT 1 FROM document_centers dc WHERE dc.document_id = d.id AND dc.center_id IN (${scope
        .map(() => "?")
        .join(",")}))`;
      args.push(...scope);
    }
  }
  sql += " ORDER BY d.updated_at DESC, d.id DESC";

  const links = db
    .prepare(
      `SELECT dc.document_id, c.id AS center_id, c.code, c.name
         FROM document_centers dc
         JOIN centers c ON c.id = dc.center_id
        ORDER BY c.code`
    )
    .all() as DocumentCenterLink[];
  let documents = attachCenters(db.prepare(sql).all(...args) as DocumentRow[], links);

  if (filterType) documents = documents.filter((doc) => doc.type_id === filterType);
  if (useCenter) documents = documents.filter((doc) => (doc.center_ids ?? []).includes(useCenter));
  if (query) {
    const needle = query.toLowerCase();
    documents = documents.filter((doc) => documentSearchText(doc).includes(needle));
  }

  const types = db
    .prepare("SELECT id, name FROM document_types WHERE active = 1 ORDER BY name")
    .all() as { id: number; name: string }[];
  const centerOptions = user.role === "admin" ? centers : centers.filter((c) => assignedCenterIds(user).includes(c.id));

  const emptyValues = {
    title: "",
    description: "",
    type_id: null,
    url: "",
    product: "",
    manufacturer: "",
    centerIds: centerOptions.length === 1 ? [centerOptions[0].id] : []
  };

  const newButton = canManage ? (
    <DocumentModal
      label="+ Nueva ficha"
      buttonClassName="doc-new-btn"
      title="Nueva ficha"
      subtitle="Añade un documento al catálogo y asígnalo a los centros donde se utiliza."
      submitLabel="Añadir ficha"
      action={createDocumentAction}
      types={types}
      centers={centerOptions}
      values={emptyValues}
    />
  ) : null;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Documentación</h1>
          <p>Fichas de seguridad, fichas técnicas, manuales de maquinaria e instrucciones de trabajo, por centro.</p>
        </div>
        {newButton}
      </div>

      <Flash ok={params.ok} error={params.error} />

      <section className="doc-panel" aria-label="Listado de documentación">
        <div className="doc-panel-head">
          <div>
            <span className="doc-eyebrow">📚 Documentación</span>
            <p>Busca una ficha por nombre, tipo o centro. Abre el PDF sin salir de la app.</p>
          </div>
          {centerOptions.length === 0 ? (
            <p className="doc-note">Tu cuenta no tiene centros asignados.</p>
          ) : null}
        </div>

        <form method="get" className="doc-filters" role="search">
          <label className="sr-only" htmlFor="doc-search">Buscar fichas</label>
          <div className="doc-search">
            <span aria-hidden="true">🔎</span>
            <input
              id="doc-search"
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Buscar en todas las fichas…"
              autoComplete="off"
            />
          </div>
          <label className="sr-only" htmlFor="doc-filter-type">Tipo</label>
          <select id="doc-filter-type" name="tipo" defaultValue={filterType ? String(filterType) : ""}>
            <option value="">Todos los tipos</option>
            {types.map((type) => (
              <option key={type.id} value={type.id}>{type.name}</option>
            ))}
          </select>
          {centers.length > 1 ? (
            <>
              <label className="sr-only" htmlFor="doc-filter-center">Centro</label>
              <select id="doc-filter-center" name="centro" defaultValue={useCenter ? String(useCenter) : ""}>
                <option value="">Todos los centros</option>
                {centers.map((center) => (
                  <option key={center.id} value={center.id}>{center.name}</option>
                ))}
              </select>
            </>
          ) : null}
          <button type="submit" className="doc-filter-btn">Filtrar</button>
          <span className="doc-count">{documents.length} {documents.length === 1 ? "ficha" : "fichas"}</span>
        </form>

        <div className="doc-table-wrap">
          {documents.length === 0 ? (
            <p className="doc-empty">
              {query || filterType || useCenter
                ? "No hay fichas con estos filtros. Prueba a quitar algún filtro."
                : canManage
                  ? "Todavía no hay fichas. Añade la primera con «+ Nueva ficha»."
                  : "Todavía no hay fichas en tus centros."}
            </p>
          ) : (
            <table className="doc-table">
              <thead>
                <tr>
                  <th>Tipo</th>
                  <th>Ficha</th>
                  <th>Centros</th>
                  <th>Fabricante</th>
                  <th>Documento</th>
                  <th>Actualizado</th>
                  {canManage ? <th>Acciones</th> : null}
                </tr>
              </thead>
              <tbody>
                {documents.map((doc) => {
                  const stamp = splitTimestamp(doc.updated_at);
                  return (
                    <tr key={doc.id}>
                      <td>
                        <span className={`doc-badge c${documentColor(doc.type_id)}`}>
                          {doc.type_name ?? "Sin tipo"}
                        </span>
                      </td>
                      <td>
                        <Link className="doc-title" href={`/documentacion/${doc.id}`}>{doc.title}</Link>
                        {doc.description ? <div className="doc-desc">{doc.description}</div> : null}
                        {doc.product ? <div className="doc-desc">Equipo: {doc.product}</div> : null}
                      </td>
                      <td>
                        <div className="doc-pills">
                          {(doc.center_names ?? []).map((name, index) => (
                            <span key={`${doc.id}-${index}`} className="doc-pill">
                              {name}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td>{doc.manufacturer || "—"}</td>
                      <td>
                        <Link className="doc-file" href={`/documentacion/${doc.id}`}>📄 Leer aquí</Link>
                      </td>
                      <td className="doc-date">
                        {stamp.date}
                        <span>{stamp.time}</span>
                      </td>
                      {canManage ? (
                        <td>
                          <div className="doc-actions">
                            <DocumentModal
                              label="✏️ Editar"
                              buttonClassName="doc-act"
                              title="Editar ficha"
                              subtitle="Cambia los datos de la ficha. Se verá en los centros marcados."
                              submitLabel="Guardar cambios"
                              action={updateDocumentAction}
                              types={types}
                              centers={centerOptions}
                              values={{
                                id: doc.id,
                                title: doc.title,
                                description: doc.description,
                                type_id: doc.type_id,
                                url: doc.url,
                                product: doc.product,
                                manufacturer: doc.manufacturer,
                                centerIds: doc.center_ids ?? []
                              }}
                            />
                            <form action={deleteDocumentAction}>
                              <input type="hidden" name="id" value={doc.id} />
                              <ConfirmButton
                                message={`¿Borrar la ficha «${doc.title}»? Esta acción no se puede deshacer.`}
                                label="🗑 Borrar"
                                className="doc-act doc-act-danger"
                              />
                            </form>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </>
  );
}
