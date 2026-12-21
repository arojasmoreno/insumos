import Link from "next/link";
import { requireUser, roleLabel } from "@/lib/auth";
import SideNav from "@/components/SideNav";
import LogoutButton from "@/components/LogoutButton";
import { getCompanySettings } from "@/lib/equipment";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const company = getCompanySettings();

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          {company.logo_path ? (
            <img className="brand-logo" src={`/api/logo?v=${encodeURIComponent(company.updated_at)}`} alt={`Logo de ${company.name || "la empresa"}`} />
          ) : (
            <span className="brand-mark">IN</span>
          )}
          <div>
            <strong>{company.name || "Insumos"}</strong>
            <small>Gestión de centros</small>
          </div>
        </div>

        <SideNav role={user.role} />

        <div className="userbox">
          <div className="user-name">{user.name}</div>
          <div className="user-role">
            {roleLabel(user.role)}
            {user.center_names.length ? ` · ${user.center_names.join(", ")}` : user.center_name ? ` · ${user.center_name}` : ""}
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
            <Link className="btn btn-ghost btn-sm" href="/cuenta">Mi cuenta</Link>
          </div>
          <LogoutButton />
        </div>
      </aside>

      <main className="main">
        <form className="topsearch" method="get" action="/buscar" role="search">
          <label className="sr-only" htmlFor="global-search">Buscar en todo</label>
          <input id="global-search" name="q" type="search" placeholder="🔍 Buscar en todo: máquina, material, estación…" autoComplete="off" />
          <button className="btn btn-secondary btn-sm" type="submit">Buscar</button>
        </form>
        {children}
      </main>
    </div>
  );
}
