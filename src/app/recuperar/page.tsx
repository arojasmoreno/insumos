import Link from "next/link";
import { getCompanySettings } from "@/lib/equipment";
import Flash from "@/components/Flash";
import { requestPasswordResetAction } from "@/app/actions/auth";

export default async function RecoverPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const params = await searchParams;
  const company = getCompanySettings();
  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="brand">
          {company.logo_path ? (
            <img className="brand-logo" src={`/api/logo?v=${encodeURIComponent(company.updated_at)}`} alt={`Logo de ${company.name || "la empresa"}`} />
          ) : (
            <span className="brand-mark">IN</span>
          )}
          <div>
            <strong>{company.name || "Insumos"}</strong>
            <small>Recuperar el acceso</small>
          </div>
        </div>
        <h1>He olvidado mi contraseña</h1>
        <p className="muted">Escribe tu correo. Te enviaremos un enlace para poner una contraseña nueva. El enlace caduca en 1 hora.</p>
        <div style={{ marginTop: 16 }}>
          <Flash ok={params.ok} error={params.error} />
        </div>
        <form action={requestPasswordResetAction}>
          <div className="field">
            <label htmlFor="email">Correo</label>
            <input id="email" name="email" type="email" autoComplete="email" required />
          </div>
          <button className="btn" type="submit" style={{ minHeight: 52, fontSize: 17 }}>Enviarme el enlace</button>
        </form>
        <p style={{ marginTop: 14 }}><Link href="/login">← Volver a entrar</Link></p>
      </div>
    </div>
  );
}
