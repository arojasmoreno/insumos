import Link from "next/link";
import { db } from "@/lib/db";
import { getCompanySettings } from "@/lib/equipment";
import Flash from "@/components/Flash";
import { resetPasswordAction } from "@/app/actions/auth";

export default async function ResetPage({
  params,
  searchParams
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { token } = await params;
  const query = await searchParams;
  const company = getCompanySettings();
  const row = db
    .prepare("SELECT pr.user_id, u.email FROM password_resets pr JOIN users u ON u.id = pr.user_id WHERE pr.token = ? AND pr.used = 0 AND pr.expires_at > datetime('now')")
    .get(token) as { user_id: number; email: string } | undefined;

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
            <small>Nueva contraseña</small>
          </div>
        </div>
        <h1>Poner una contraseña nueva</h1>
        <div style={{ marginTop: 12 }}>
          <Flash ok={query.ok} error={query.error} />
        </div>
        {!row ? (
          <>
            <p className="muted">Este enlace no es válido o ya caducó. Pide otro enlace o pide a tu administrador que te cambie la contraseña.</p>
            <p style={{ marginTop: 14 }}><Link href="/recuperar">Pedir otro enlace</Link> · <Link href="/login">Entrar</Link></p>
          </>
        ) : (
          <>
            <p className="muted">Cuenta: {row.email}. Escribe la contraseña nueva dos veces (mínimo 8 caracteres).</p>
            <form action={resetPasswordAction}>
              <input type="hidden" name="token" value={token} />
              <div className="field">
                <label htmlFor="new_password">Contraseña nueva *</label>
                <input id="new_password" name="new_password" type="password" autoComplete="new-password" minLength={8} required />
              </div>
              <div className="field">
                <label htmlFor="repeat_password">Repite la contraseña *</label>
                <input id="repeat_password" name="repeat_password" type="password" autoComplete="new-password" minLength={8} required />
              </div>
              <button className="btn" type="submit" style={{ minHeight: 52, fontSize: 17 }}>Guardar y entrar</button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
