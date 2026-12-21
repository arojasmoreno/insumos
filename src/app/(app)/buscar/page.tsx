import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser, centerScope, centerPlaceholders } from "@/lib/auth";
import { visibleCenters } from "@/lib/locations";
import Flash from "@/components/Flash";
import { consumePointAction } from "@/app/actions/locations";

export const dynamic = "force-dynamic";

type Section = { title: string; items: { href: string; label: string; detail: string; consume?: { id: number; back: string } }[] };

export default async function BuscarPage({ searchParams }: { searchParams: Promise<{ q?: string; ok?: string; error?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  const q = (params.q ?? "").trim();
  const like = `%${q}%`;
  const scope = centerScope(user);
  const ph = scope ? centerPlaceholders(scope) : "";
  const inScope = (col: string) => scope === null ? "1=1" : scope.length ? `${col} IN (${ph})` : "1=0";
  const scopeParams = scope ?? [];
  const sections: Section[] = [];

  if (q.length >= 2) {
    const mgr = user.role !== "user";

    const machines = db.prepare(`SELECT m.id,m.code,m.brand,m.model,m.serial_number,s.name AS status_name,c.code AS ccode FROM machines m JOIN centers c ON c.id=m.center_id JOIN machine_states s ON s.id=m.status_id WHERE ${inScope("m.center_id")} AND (m.code LIKE ? OR m.brand LIKE ? OR m.model LIKE ? OR m.serial_number LIKE ?) ORDER BY m.code LIMIT 20`).all(...scopeParams, like, like, like, like) as any[];
    if (machines.length) sections.push({ title: "Máquinas", items: machines.map((m) => ({ href: `/maquinas/${m.id}`, label: `${m.ccode} · ${m.code}`, detail: `${m.brand} ${m.model} · serie ${m.serial_number || "—"} · ${m.status_name}` })) });

    const points = db.prepare(`SELECT p.id,p.code,p.name,c.code AS ccode,m.name AS mname,m.code AS mcode FROM consumption_points p JOIN centers c ON c.id=p.center_id LEFT JOIN materials m ON m.id=p.material_id WHERE ${inScope("p.center_id")} AND (p.code LIKE ? OR p.name LIKE ? OR m.code LIKE ? OR m.name LIKE ?) ORDER BY p.code LIMIT 20`).all(...scopeParams, like, like, like, like) as any[];
    if (points.length) sections.push({ title: "Estaciones de consumo", items: points.map((p) => ({ href: `/puntos/${p.id}/qr`, label: `${p.ccode} · ${p.code}`, detail: `${p.name}${p.mname ? ` · ${p.mname}` : ""}`, consume: { id: p.id, back: `/buscar?q=${encodeURIComponent(q)}` } })) });

    const mats = mgr ? db.prepare(`SELECT m.id,m.code,m.name,c.code AS ccode FROM materials m JOIN centers c ON c.id=m.center_id WHERE ${inScope("m.center_id")} AND (m.code LIKE ? OR m.name LIKE ?) ORDER BY m.code LIMIT 20`).all(...scopeParams, like, like) as any[] : [];
    if (mats.length) sections.push({ title: "Materiales", items: mats.map((m) => ({ href: "/stock", label: `${m.ccode} · ${m.code}`, detail: m.name })) });

    const ops = mgr ? db.prepare(`SELECT o.id,o.name,c.code AS ccode FROM operators o JOIN centers c ON c.id=o.center_id WHERE ${inScope("o.center_id")} AND (o.name LIKE ? OR o.document LIKE ?) ORDER BY o.name LIMIT 20`).all(...scopeParams, like, like) as any[] : [];
    if (ops.length) sections.push({ title: "Operarios", items: ops.map((o) => ({ href: `/operarios/${o.id}`, label: o.name, detail: o.ccode })) });

    const ords = db.prepare(`SELECT po.id,po.code,c.code AS ccode,p.name AS pname FROM purchase_orders po JOIN centers c ON c.id=po.center_id JOIN providers p ON p.id=po.provider_id WHERE ${inScope("po.center_id")} AND (po.code LIKE ? OR p.name LIKE ?) ORDER BY po.created_at DESC LIMIT 20`).all(...scopeParams, like, like) as any[];
    if (ords.length) sections.push({ title: "Pedidos", items: ords.map((o) => ({ href: `/pedidos/${o.id}`, label: o.code, detail: `${o.ccode} · ${o.pname}` })) });

    const provs = db.prepare(`SELECT id,code,name FROM providers WHERE code LIKE ? OR name LIKE ? ORDER BY code LIMIT 20`).all(like, like) as any[];
    if (provs.length) sections.push({ title: "Proveedores", items: provs.map((p) => ({ href: "/proveedores", label: `${p.code} · ${p.name}`, detail: "Proveedor" })) });

    const cents = db.prepare(`SELECT id,code,name FROM centers WHERE ${user.role === "admin" ? "1=1" : `id IN (${ph})`} AND (code LIKE ? OR name LIKE ?) ORDER BY code LIMIT 20`).all(...(user.role === "admin" ? [] : scopeParams), like, like) as any[];
    if (cents.length) sections.push({ title: "Centros", items: cents.map((c) => ({ href: "/centros", label: `${c.code} · ${c.name}`, detail: "Centro" })) });

    const forms = db.prepare(`SELECT f.id,f.title FROM forms f WHERE f.active=1 AND ${scope === null ? "1=1" : `(f.center_id IS NULL OR f.center_id IN (${ph}))`} AND (f.title LIKE ? OR f.description LIKE ?) ORDER BY f.title LIMIT 20`).all(...scopeParams, like, like) as any[];
    if (forms.length) sections.push({ title: "Formularios", items: forms.map((f) => ({ href: "/formularios", label: f.title, detail: "Formulario" })) });

    if (mgr) {
      const tasks = db.prepare(`SELECT t.id,t.title,t.code,c.code AS ccode FROM hygiene_tasks t JOIN centers c ON c.id=t.center_id WHERE ${inScope("t.center_id")} AND (t.title LIKE ? OR t.code LIKE ?) ORDER BY t.title LIMIT 20`).all(...scopeParams, like, like) as any[];
      if (tasks.length) sections.push({ title: "Tareas de higiene", items: tasks.map((t) => ({ href: "/plan-higiene", label: t.title, detail: `${t.ccode}${t.code ? " · " + t.code : ""}` })) });
    }
  }

  const total = sections.reduce((n, s) => n + s.items.length, 0);
  return (
    <>
      <div className="page-head"><div><h1>Buscar en todo</h1><p>Una sola caja busca en máquinas, materiales, operarios, pedidos, proveedores, formularios, centros y tareas. Solo ves lo de tus centros.</p></div></div>
      <Flash ok={params.ok} error={params.error} />
      <div className="card" style={{ marginBottom: 16 }}>
        <form method="get" className="inline">
          <label className="sr-only" htmlFor="buscar-q">¿Qué buscas?</label>
          <input id="buscar-q" name="q" type="search" defaultValue={q} placeholder="Ejemplo: MAQ-001, papel, María…" style={{ maxWidth: 420 }} autoFocus />
          <button className="btn" type="submit" style={{ minHeight: 48 }}>🔍 Buscar</button>
        </form>
        <p className="muted" style={{ marginTop: 8 }}>Escribe al menos 2 letras. Prueba también con el móvil en <Link href="/escanear">Escanear código</Link>.</p>
      </div>
      {q.length < 2 ? <p className="empty">Escribe algo arriba y pulsa Buscar.</p>
        : total === 0 ? <p className="empty">No encuentro «{q}». Prueba con otra palabra o con tan solo el código, por ejemplo «MAQ».</p>
        : sections.map((s) => (
          <section key={s.title} className="card" style={{ marginBottom: 14 }}>
            <h2>{s.title} <span className="muted">({s.items.length})</span></h2>
            <ul className="today-list" style={{ marginTop: 8 }}>
              {s.items.map((it, i) => (
                <li key={i}>
                  <Link href={it.href}>{it.label}</Link> <span className="muted">— {it.detail}</span>
                  {it.consume ? (
                    <form action={consumePointAction} style={{ display: "inline", marginLeft: 10 }}>
                      <input type="hidden" name="id" value={it.consume.id} />
                      <input type="hidden" name="back" value={it.consume.back} />
                      <button className="btn btn-sm" type="submit">▶ Consumir 1</button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ))}
      <p className="muted" style={{ marginTop: 10 }}>Tus centros: {visibleCenters(user).map((c) => c.code).join(", ") || "ninguno"}.</p>
    </>
  );
}
