import { redirect } from "next/navigation";
import Link from "next/link";
import { loginAction } from "@/app/actions/auth";
import { getCurrentUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import { getCompanySettings } from "@/lib/equipment";
import { safeLocalPath } from "@/lib/site";

export default async function LoginPage({
  searchParams
}: {
  searchParams: Promise<{ error?: string; ok?: string; next?: string }>;
}) {
  const params = await searchParams;
  const next = safeLocalPath(params.next) ?? "";
  const user = await getCurrentUser();
  if (user) redirect(next || "/");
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
            <small>Gestión de centros y operarios</small>
          </div>
        </div>

        <h1>Entra en la app</h1>
        <p className="muted">Escribe tu correo y tu contraseña. Después pulsa el botón grande «Entrar».</p>

        <div style={{ marginTop: 18 }}>
          <Flash ok={params.ok} error={params.error} />
        </div>

        <form action={loginAction}>
          <input type="hidden" name="next" value={next} />
          <div className="field">
            <label htmlFor="email">Correo</label>
            <input id="email" name="email" type="email" autoComplete="email" required />
          </div>

          <div className="field">
            <label htmlFor="password">Contraseña</label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </div>

          <button className="btn" type="submit" style={{ minHeight: 56, fontSize: 18 }}>
            Entrar →
          </button>
        </form>

        <p style={{ marginTop: 12 }}>
          <Link href="/recuperar">¿Olvidaste tu contraseña? Recuperar el acceso</Link>
        </p>

        <div className="login-hint">
          <strong>Cuentas de prueba</strong>
          <br />
          Administrador: admin@insumos.app · admin1234
          <br />
          Admin. de centro: centro@insumos.app · centro1234
          <br />
          Usuario: usuario@insumos.app · usuario1234
        </div>

        <p className="muted" style={{ marginTop: 16 }}>
          Si no puedes entrar, habla con tu administrador. Él te dará tu cuenta.
        </p>
      </div>
    </div>
  );
}
