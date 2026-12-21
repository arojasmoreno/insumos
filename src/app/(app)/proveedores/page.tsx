import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import type { Provider } from "@/lib/types";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import { deleteProviderAction } from "@/app/actions/providers";
import { importProvidersAction } from "@/app/actions/imports";
import ImportExcel from "@/components/ImportExcel";
import { normalizeSearch } from "@/lib/catalog";

export default async function ProvidersPage({
  searchParams
}: {
  searchParams: Promise<{ ok?: string; error?: string; q?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") {
    redirect("/?error=" + encodeURIComponent("No tienes permiso para ver los proveedores."));
  }

  const query = (params.q ?? "").trim();
  const needle = normalizeSearch(query);
  const allProviders = db.prepare("SELECT * FROM providers ORDER BY active DESC, name").all() as Provider[];
  const providers = needle
    ? allProviders.filter((p) => normalizeSearch(`${p.code} ${p.name} ${p.contact_name} ${p.email} ${p.notes}`).includes(needle))
    : allProviders;
  const orderCounts = db
    .prepare("SELECT provider_id, COUNT(*) AS total FROM purchase_orders GROUP BY provider_id")
    .all() as { provider_id: number; total: number }[];
  const countMap = new Map(orderCounts.map((row) => [row.provider_id, row.total]));
  const offerCounts = db
    .prepare("SELECT provider_id, COUNT(*) AS total FROM product_providers GROUP BY provider_id")
    .all() as { provider_id: number; total: number }[];
  const materialCountMap = new Map(offerCounts.map((row) => [row.provider_id, row.total]));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Proveedores</h1>
          <p>Todos los centros tienen los mismos proveedores. El código y el nombre son obligatorios; los datos de contacto son opcionales.</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <ImportExcel
            action={importProvidersAction}
            title="Subir Excel de proveedores"
            description="Excel .xlsx con cabeceras en la primera fila: codigo (obligatorio), nombre (obligatorio), persona_de_contacto, email, telefono, direccion, notas (opcionales). Si hay errores, no se importa nada."
            submitLabel="Importar proveedores"
          />
          <Link className="btn" href="/proveedores/nuevo">
            + Nuevo proveedor
          </Link>
        </div>
      </div>

      <Flash ok={params.ok} error={params.error} />

      <form method="get" className="inline" style={{ marginBottom: 16 }}>
        <label htmlFor="q">Buscar</label>
        <input id="q" name="q" type="search" defaultValue={query} placeholder="Código, nombre, contacto…" style={{ maxWidth: 280 }} />
        <button className="btn btn-secondary btn-sm" type="submit">Buscar</button>
        {query ? <Link className="btn btn-ghost btn-sm" href="/proveedores">Limpiar</Link> : null}
      </form>

      <div className="table-wrap">
        {providers.length === 0 ? (
          <p className="empty">{query ? `Ningún proveedor coincide con «${query}».` : "No hay proveedores. Crea el primero con «+ Nuevo proveedor»."}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Proveedor</th>
                <th>Contacto</th>
                <th>Email / teléfono</th>
                <th>Productos que ofrece</th>
                <th>Pedidos</th>
                <th>Estado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {providers.map((provider) => (
                <tr key={provider.id}>
                  <td>
                    <strong>{provider.name}</strong>
                    {provider.code ? <div className="muted">{provider.code}</div> : null}
                  </td>
                  <td>{provider.contact_name || <span className="muted">—</span>}</td>
                  <td>
                    {provider.email || <span className="muted">—</span>}
                    <br />
                    <span className="muted">{provider.phone}</span>
                  </td>
                  <td>{materialCountMap.get(provider.id) ?? 0}</td>
                  <td>{countMap.get(provider.id) ?? 0}</td>
                  <td>
                    <span className={provider.active ? "badge on" : "badge off"}>
                      {provider.active ? "Activo" : "Inactivo"}
                    </span>
                  </td>
                  <td className="actions">
                    <Link href={`/proveedores/${provider.id}/editar`}>Editar</Link>
                    {user.role === "admin" && !(countMap.get(provider.id) ?? 0) && !(materialCountMap.get(provider.id) ?? 0) ? (
                      <form action={deleteProviderAction}>
                        <input type="hidden" name="id" value={provider.id} />
                        <ConfirmButton message={`¿Borrar el proveedor ${provider.name}?`} />
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
