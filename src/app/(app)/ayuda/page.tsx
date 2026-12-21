import Link from "next/link";
import { requireUser } from "@/lib/auth";
import HelpCard from "@/components/HelpCard";
import Flash from "@/components/Flash";

export default async function HelpPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser();
  const params = await searchParams;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Ayuda</h1>
          <p>Pasos simples, uno a uno. Toca un tema para abrirlo.</p>
        </div>
        <div className="inline">
          <Link className="btn btn-secondary" href="/manual">📘 Manual de usuario</Link>
          {user.role !== "user" ? <Link className="btn btn-secondary" href="/manual/administradores">📗 Manual de administradores</Link> : null}
        </div>
      </div>
      <Flash error={params.error} />
      <HelpCard role={user.role} />
      <p className="muted" style={{ marginTop: 12 }}>
        Si algo no sale bien, no borres nada. Habla con tu administrador y dile qué pantalla veías y qué tocaste.
      </p>
    </>
  );
}
