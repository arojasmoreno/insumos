import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { importCenterOptions } from "@/lib/importCenters";
import { IMPORT_TEMPLATES } from "@/lib/templates";
import ImportExcel from "@/components/ImportExcel";
import Flash from "@/components/Flash";
import {
  importCentersAction,
  importMachinesAction,
  importMaterialsAction,
  importOperatorsAction,
  importProvidersAction
} from "@/app/actions/imports";

export const dynamic = "force-dynamic";

const ACTIONS = {
  centros: importCentersAction,
  proveedores: importProvidersAction,
  materiales: importMaterialsAction,
  operarios: importOperatorsAction,
  maquinas: importMachinesAction
} as const;

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role === "user") redirect("/?error=" + encodeURIComponent("Importar datos es para administradores."));
  const centers = importCenterOptions(user);
  const templates = IMPORT_TEMPLATES.filter((t) => t.id !== "higiene" && (!t.adminOnly || user.role === "admin"));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Plantillas e importar</h1>
          <p>Descarga la plantilla de cada tabla, rellénala en Excel y súbela. Si hay un error, no se importa nada y queda apuntado en el <Link href="/errores">registro de errores</Link>.</p>
        </div>
      </div>

      <Flash ok={params.ok} error={params.error} />

      <div className="grid" style={{ alignItems: "start" }}>
        {templates.map((template) => {
          const action = ACTIONS[template.id as keyof typeof ACTIONS];
          return (
            <div className="card" key={template.id}>
              <h2>{template.title}</h2>
              <p className="muted" style={{ margin: "8px 0 12px" }}>{template.description}</p>
              <div className="inline" style={{ flexWrap: "wrap", marginBottom: 10 }}>
                <a className="btn btn-secondary" href={`/api/plantilla/${template.id}`} style={{ minHeight: 44 }}>
                  ⬇ Descargar plantilla
                </a>
              </div>
              <ImportExcel
                action={action as unknown as (formData: FormData) => void | Promise<void>}
                title={`⬆ Importar ${template.title.toLowerCase()}`}
                description={
                  template.requiresCenter
                    ? "Elige el centro y sube el Excel relleno con la plantilla. La primera fila debe tener las cabeceras."
                    : "Sube el Excel relleno con la plantilla. La primera fila debe tener las cabeceras."
                }
                submitLabel={`Importar ${template.title.toLowerCase()}`}
                showCenter={Boolean(template.requiresCenter)}
                centers={centers}
                centerValue={centers[0]?.id}
                back="/importar"
              />
            </div>
          );
        })}
      </div>
    </>
  );
}
