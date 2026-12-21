"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import type { Role } from "@/lib/types";

type Item = { href: string; label: string; search?: string; group: string };

const GROUPS = ["Inicio", "Personas", "Almacén", "Higiene y máquinas", "Documentación", "Sistema"];

/** Short words a person would type to find a section. */
const SEARCH_WORDS: Record<string, string> = {
  "/": "inicio portada principal comprar",
  "/panel": "panel control kpi resumen indicadores valor stock consumo estaciones alertas dashboard",
  "/centros": "centro centros direccion telefono contacto",
  "/operarios": "operario persona trabajador empleado gente",
  "/usuarios": "usuario cuenta acceso contrasena clave rol",
  "/formaciones": "formacion formaciones matriz operarios carnet curso medico revision",
  "/formaciones-catalogo": "catalogo formacion carnet curso medico revision validez",
  "/avisos-formaciones": "aviso caduca caducar vence vencimiento expirar",
  "/plan-higiene": "plan higiene limpieza tarea turno manana tarde noche tablas cumplimiento calendario faena marcar planificar",
  "/rutas-limpieza": "ruta limpieza higiene faena tarea hoy recorrido guiada",
  "/asistente": "asistente ayuda preguntar pregunta ia chat stock maquinas",
  "/plan-higiene/extra": "extra mensual trimestral anual",
  "/frecuencias-higiene": "frecuencia diaria semanal mensual anual",
  "/documentacion": "documentacion documento documentos ficha pdf manual seguridad tecnica instruccion maquinaria",
  "/proveedores": "proveedor proveedor contacto empresa comprar",
  "/pedidos": "pedido compra encargo recibir llegada",
  "/productos": "producto catalogo productos global proveedores precio",
  "/materiales": "material producto articulo insumo pieza centro",
  "/stock": "stock almacen inventario existencias minimo",
  "/equipacion": "equipacion epi epis ropa prenda talla uniforme entrega equipar",
  "/zonas": "zona area lugar planta",
  "/subzonas": "subzona aseo oficina almacen area",
  "/soportes": "soporte papelera jabonera portarrollos dispensador",
  "/consumibles": "consumible papel jabon bolsa tipo",
  "/puntos": "punto puntos estacion estaciones consumo consumir qr papelera jabonera portarrollos stock",
  "/consumos": "consumos historial consumo estaciones descuento stock",
  "/control-maquinaria": "control maquinaria maquina prestamo coger devolver prestar escaneo serie historico situacion tipo cuestionario",
  "/formularios": "formulario rellenar encuesta datos parte incidencia",
  "/respuestas": "respuesta rellenado enviado formulario",
  "/buscar": "buscar todo global encontrar maquina material pedido operario",
  "/escanear": "escanear qr codigo movil camara",
  "/informes": "informe pdf mes centro mensual descargar imprimir",
  "/empresa": "empresa logo imagen marca cabecera nombre",
  "/copia-nube": "copia nube seguridad respaldo turso cloudflare fotos restaurar descargar backup",
  "/avisos": "avisos correo automatico vencimiento caducidad stock pedidos mantenimiento enviar",
  "/importar": "importar plantilla plantillas excel subir datos centros proveedores materiales operarios maquinas",
  "/exportar": "exportar excel descargar informe stock pedidos entregas maquinas higiene",
  "/registro": "registro cambios historial actividad quién creo borro",
  "/errores": "errores fallos registro problemas",
  "/cuenta": "cuenta contrasena clave cambiar perfil",
  "/manual": "manual usuario guia instrucciones como se hace ayuda",
  "/manual/administradores": "manual administradores admin guia configurar gestion",
  "/ayuda": "ayuda como se hace pasos guiar ?"
};

function searchableText(item: Item): string {
  return `${item.label} ${item.href} ${SEARCH_WORDS[item.href] ?? ""}`.toLowerCase();
}

export default function SideNav({ role }: { role: Role }) {
  const pathname = usePathname();
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);

  const items: Item[] = [];

  const add = (href: string, label: string) => {
    const group =
      href === "/"
        ? "Inicio"
        : ["/centros", "/operarios", "/usuarios", "/formaciones", "/formaciones-catalogo", "/avisos-formaciones"].includes(href)
          ? "Personas"
          : ["/proveedores", "/productos", "/pedidos", "/materiales", "/stock", "/equipacion"].includes(href)
            ? "Almacén"
            : ["/plan-higiene", "/plan-higiene/extra", "/frecuencias-higiene", "/rutas-limpieza", "/control-maquinaria", "/zonas", "/subzonas", "/soportes", "/consumibles", "/puntos", "/consumos"].includes(href)
              ? "Higiene y máquinas"
              : ["/documentacion", "/formularios", "/respuestas", "/buscar", "/escanear", "/asistente"].includes(href)
                ? "Documentación"
                : "Sistema";
    items.push({ href, label, search: SEARCH_WORDS[href], group });
  };

  const isAdmin = role === "admin";
  const isManager = role === "admin" || role === "center_admin";

  add("/", "Inicio");
  add("/panel", "Panel de control");
  add("/centros", role === "user" ? "Mi centro" : "Centros");
  if (isManager) add("/operarios", "Operarios");
  if (isAdmin) add("/usuarios", "Usuarios");
  if (isManager) {
    add("/formaciones", "Formaciones");
    add("/formaciones-catalogo", "Catálogo de formaciones");
    add("/avisos-formaciones", "Avisos de caducidad");
  }

  add("/proveedores", "Proveedores");
  if (isManager) add("/productos", "Catálogo de productos");
  add("/pedidos", role === "user" ? "Pedidos de mi centro" : "Pedidos");
  add("/materiales", "Materiales por centro");
  add("/stock", "Stock / almacén");
  if (isManager) add("/equipacion", "Equipación");

  add("/plan-higiene", "Limpieza");
  if (isManager) {
    add("/plan-higiene/extra", "Tabla Extra");
    add("/frecuencias-higiene", "Frecuencias");
  }
  add("/rutas-limpieza", "Ruta guiada");
  add("/control-maquinaria", "Control de maquinaria");
  add("/puntos", "Estaciones de consumo");
  if (isManager) {
    add("/zonas", "Zonas");
    add("/subzonas", "Subzonas");
    add("/soportes", "Soportes");
    add("/consumibles", "Tipos de consumible");
    add("/consumos", "Consumos");
  }

  add("/documentacion", role === "user" ? "Documentación de mi centro" : "Documentación");
  add("/formularios", "Formularios");
  add("/respuestas", role === "user" ? "Mis respuestas" : "Respuestas");
  add("/buscar", "Buscar en todo");
  add("/escanear", "Escanear código");
  add("/asistente", "Asistente");

  if (isManager) add("/informes", "Informes y PDF");
  if (isManager) add("/avisos", "Avisos automáticos");
  if (isManager) add("/importar", "Plantillas e importar");
  if (isManager) add("/exportar", "Exportar a Excel");
  if (isAdmin) add("/registro", "Registro de cambios");
  if (isAdmin) add("/errores", "Registro de errores");
  if (isAdmin) add("/empresa", "Empresa y logo");
  if (isAdmin) add("/copia-nube", "Copia de seguridad");
  add("/cuenta", "Mi cuenta");
  add("/manual", "Manual de usuario");
  if (isManager) add("/manual/administradores", "Manual de administradores");
  add("/ayuda", "Ayuda");

  const q = query.trim().toLowerCase();
  const visible = q ? items.filter((item) => searchableText(item).includes(q)) : items;

  const isActive = (item: Item) => {
    if (item.href === "/") return pathname === "/";
    if (pathname === item.href) return true;
    if (!pathname.startsWith(item.href + "/")) return false;
    // Do not light up a parent item when a more specific item matches.
    return !items.some(
      (other) =>
        other.href !== item.href &&
        other.href.startsWith(item.href + "/") &&
        (pathname === other.href || pathname.startsWith(other.href + "/"))
    );
  };

  return (
    <div>
      <button
        type="button"
        className="nav-toggle"
        aria-expanded={menuOpen}
        aria-controls="main-nav"
        onClick={() => setMenuOpen((open) => !open)}
      >
        {menuOpen ? "✕ Cerrar menú" : "☰ Abrir menú"}
      </button>

      <div className={menuOpen ? "nav-panel open" : "nav-panel"}>
        <div className="nav-search">
          <label className="sr-only" htmlFor="nav-search-input">Buscar en el menú</label>
          <input
            id="nav-search-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar: máquina, pedido…"
            autoComplete="off"
          />
          {q ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuery("")}>
              Borrar búsqueda
            </button>
          ) : null}
        </div>

        <nav className="nav" id="main-nav" aria-label="Menú principal">
          {GROUPS.map((group) => {
            const groupItems = visible.filter((item) => item.group === group);
            if (groupItems.length === 0) return null;
            return (
              <div className="nav-group" key={group}>
                <span className="nav-group-title">{group}</span>
                {groupItems.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={isActive(item) ? "active" : undefined}
                    onClick={() => setMenuOpen(false)}
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            );
          })}
          {visible.length === 0 ? (
            <p className="nav-empty">No encuentro nada con «{query}». Prueba con otra palabra, por ejemplo «máquina» o «pedido».</p>
          ) : null}
        </nav>
      </div>
    </div>
  );
}
