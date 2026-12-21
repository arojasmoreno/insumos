import Link from "next/link";
import { requireUser } from "@/lib/auth";
import Flash from "@/components/Flash";
import { changePasswordAction } from "@/app/actions/auth";

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Mi cuenta</h1>
          <p>{user.email} · {user.name}</p>
        </div>
      </div>

      <Flash ok={params.ok} error={params.error} />

      <div className="card">
        <h2>Cambiar mi contraseña</h2>
        <p className="muted" style={{ marginTop: 4 }}>Escribe tu contraseña actual y la nueva dos veces. La nueva debe tener al menos 8 caracteres.</p>
        <form action={changePasswordAction} style={{ marginTop: 14 }}>
          <div className="form-grid">
            <div className="field full">
              <label htmlFor="current_password">Contraseña actual *</label>
              <input id="current_password" name="current_password" type="password" autoComplete="current-password" required />
            </div>
            <div className="field">
              <label htmlFor="new_password">Contraseña nueva *</label>
              <input id="new_password" name="new_password" type="password" autoComplete="new-password" minLength={8} required />
            </div>
            <div className="field">
              <label htmlFor="repeat_password">Repite la contraseña nueva *</label>
              <input id="repeat_password" name="repeat_password" type="password" autoComplete="new-password" minLength={8} required />
            </div>
          </div>
          <div className="form-actions">
            <button className="btn" type="submit">Guardar contraseña nueva</button>
            <Link className="btn btn-secondary" href="/">Volver al inicio</Link>
          </div>
        </form>
      </div>

      <div className="card">
        <h2>¿No puedes entrar?</h2>
        <p className="muted" style={{ marginTop: 6 }}>
          Cierra sesión y entra en <Link href="/recuperar">Recuperar el acceso</Link>. Si el correo no está configurado, pide a tu administrador que te cambie la contraseña en Usuarios.
        </p>
      </div>
    </>
  );
}
