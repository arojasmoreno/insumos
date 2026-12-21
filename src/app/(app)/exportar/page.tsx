import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { visibleCenters } from "@/lib/locations";
import { EXPORT_KINDS, EXPORT_LABELS } from "@/lib/exports";
import Flash from "@/components/Flash";

export const dynamic = "force-dynamic";

const DESCRIPTIONS: Record<string, string> = {
  stock: "Existencias por centro, stock mínimo, precio y valor total.",
  pedidos: "Pedidos con estado, cantidades y coste estimado. Incluye una hoja con las líneas.",
  entregas: "Entregas de EPIs y ropa a los operarios, con talla y notas.",
  maquinas: "Máquinas, situación y próximo mantenimiento. Incluye hoja de mantenimientos.",
  higiene: "Tareas del plan de higiene y veces hechas en los últimos 30 días.",
  formaciones: "Matriz de operarios y formaciones con la fecha de realización.",
  estaciones: "Estaciones de consumo con el artículo asignado, su stock y el último consumo."
};

export default async function ExportPage({ searchParams }: { searchParams: Promise<{ centro?: string; ok?: string; error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/?error=" + encodeURIComponent("Exportar es para administradores."));
  const centers = visibleCenters(user);
  const requested = params.centro ? Number(params.centro) : null;
  const centerId = requested && centers.some((c) => c.id === requested) ? requested : null;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Exportar a Excel</h1>
          <p>Baja los datos en un archivo .xlsx para abrirlo en Excel o compartirlo.</p>
        </div>
      </div>

      <Flash ok={params.ok} error={params.error} />

      <form method="get" className="inline" style={{ marginBottom: 16 }}>
        <label htmlFor="centro">Centro</label>
        <select id="centro" name="centro" defaultValue={centerId ? String(centerId) : ""} style={{ maxWidth: 280 }}>
          <option value="">Todos mis centros</option>
          {centers.map((center) => (
            <option key={center.id} value={center.id}>{center.code} · {center.name}</option>
          ))}
        </select>
        <button className="btn btn-secondary btn-sm" type="submit">Cambiar centro</button>
      </form>

      <div className="grid">
        {EXPORT_KINDS.map((kind) => (
          <div className="card" key={kind}>
            <h2>{EXPORT_LABELS[kind]}</h2>
            <p className="muted" style={{ margin: "8px 0 14px" }}>{DESCRIPTIONS[kind]}</p>
            <a className="btn" href={`/api/exportar?tipo=${kind}${centerId ? `&centro=${centerId}` : ""}`} style={{ minHeight: 48 }}>
              ⬇ Descargar Excel
            </a>
          </div>
        ))}
      </div>

      <p className="hint" style={{ marginTop: 12 }}>
        ¿Buscas subir datos en vez de bajarlos? Ve a <Link href="/importar">Plantillas e importar</Link>.
      </p>
    </>
  );
}
