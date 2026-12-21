import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getCompanySettings } from "@/lib/equipment";
import Flash from "@/components/Flash";
import ConfirmButton from "@/components/ConfirmButton";
import { removeLogoAction, saveCompanyAction } from "@/app/actions/company";

export const dynamic = "force-dynamic";

export default async function CompanyPage({
  searchParams
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  if (user.role !== "admin") {
    redirect("/?error=" + encodeURIComponent("Solo un administrador puede cambiar los datos de la empresa."));
  }
  const company = getCompanySettings();
  const hasLogo = Boolean(company.logo_path);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Empresa y logo</h1>
          <p>El nombre y el logo salen en el menú, en la pantalla de entrar y en los informes PDF.</p>
        </div>
      </div>

      <Flash ok={params.ok} error={params.error} />

      <div className="card">
        <h2>Datos de la empresa</h2>
        <form action={saveCompanyAction} encType="multipart/form-data" style={{ marginTop: 14 }}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="name">Nombre de la empresa</label>
              <input id="name" name="name" type="text" defaultValue={company.name || "Insumos"} maxLength={80} />
              <span className="hint">Si lo dejas vacío se usa «Insumos».</span>
            </div>

            <div className="field">
              <label htmlFor="logo">Logo de la empresa</label>
              <input id="logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif,image/*" />
              <span className="hint">PNG, JPEG, WEBP, GIF, BMP o AVIF. Máximo 2 MB. Mejor una imagen horizontal.</span>
            </div>

            {hasLogo ? (
              <div className="field full">
                <label>Logo actual</label>
                <div className="company-logo-preview">
                  <img src={`/api/logo?v=${encodeURIComponent(company.updated_at)}`} alt="Logo actual de la empresa" />
                </div>
              </div>
            ) : null}
          </div>

          <div className="form-actions">
            <button className="btn" type="submit">
              Guardar datos
            </button>
          </div>
        </form>

        {hasLogo ? (
          <form action={removeLogoAction} style={{ marginTop: 14 }}>
            <ConfirmButton message="¿Quitar el logo de la empresa?" label="Quitar logo" className="btn btn-danger" />
          </form>
        ) : (
          <p className="muted" style={{ marginTop: 12 }}>Todavía no hay logo. Sube una imagen para verlo en el menú y en la pantalla de entrar.</p>
        )}
      </div>
    </>
  );
}
