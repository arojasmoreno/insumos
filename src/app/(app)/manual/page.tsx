import Link from "next/link";
import { requireUser } from "@/lib/auth";
import ManualView, { type ManualSection } from "@/components/ManualView";

export const dynamic = "force-dynamic";

const SECTIONS: ManualSection[] = [
  {
    id: "entrar",
    title: "1. Entrar y salir",
    steps: [
      "Abre la web de la app en el navegador.",
      "Escribe tu correo y tu contraseña.",
      "Pulsa «Entrar →».",
      "Para salir, pulsa «Cerrar sesión» al final del menú izquierdo."
    ],
    tip: "Si olvidas la contraseña, pulsa «¿Olvidaste tu contraseña?» en la pantalla de entrada. Tu administrador también te la puede cambiar."
  },
  {
    id: "inicio",
    title: "2. Inicio: qué hacer hoy",
    body: [
      "Al entrar ves la pantalla «Hola». En «¿Qué quieres hacer?» hay botones grandes con las acciones más usadas: coger una máquina, rellenar un formulario, ver pedidos, ver el almacén, ver la limpieza de hoy y ver tu centro.",
      "En «Hoy tienes que hacer» aparecen los avisos importantes: formaciones que caducan, material bajo mínimo, pedidos pendientes, máquinas con mantenimiento y tareas de limpieza de hoy."
    ],
    tip: "Toca un enlace de la lista para ir directamente a resolverlo."
  },
  {
    id: "centro",
    title: "3. Mi centro",
    steps: [
      "Abre «Centros» en el menú.",
      "Verás los datos de tu centro: dirección, persona de contacto y teléfonos.",
      "Solo ves los centros que tienes asignados."
    ]
  },
  {
    id: "limpieza",
    title: "4. Limpieza: tareas de hoy",
    body: [
      "La sección «Limpieza» muestra el plan de higiene del centro. Puedes ver el calendario del mes o las tablas por turno: Día, Tarde y Noche.",
      "Cada tarea tiene su frecuencia. Al marcar una tarea, la app guarda quién la hizo y el día."
    ],
    steps: [
      "Abre «Limpieza» en el menú.",
      "Elige el centro y el turno (Día, Tarde o Noche).",
      "Busca la tarea en la tabla o en el calendario y pulsa el botón de la casilla para marcarla como hecha.",
      "Para deshacer una marca, pulsa la misma casilla otra vez."
    ],
    tip: "Si una tarea pide foto o firma, rellena la ventana que se abre y pulsa «Guardar»."
  },
  {
    id: "ruta",
    title: "5. Ruta guiada de limpieza",
    body: ["La ruta ordena las tareas de un día por zonas para hacerlas una detrás de otra."],
    steps: [
      "Abre «Ruta guiada».",
      "Elige centro, fecha y turno.",
      "Pulsa «Ver ruta».",
      "Haz cada tarea en orden y pulsa «Hecho» al terminarla."
    ],
    tip: "Puedes imprimir la ruta con el botón «Imprimir» para llevarla en papel."
  },
  {
    id: "maquinas",
    title: "6. Máquinas: coger y devolver",
    body: [
      "En «Control de maquinaria» ves las máquinas de tu centro. Cada máquina tiene su estado: activa, en uso, en mantenimiento, averiada o baja.",
      "Antes de coger una máquina, la app te hace unas preguntas de seguridad. Al devolverla, te hace otras preguntas."
    ],
    steps: [
      "Abre «Control de maquinaria».",
      "Busca la máquina y pulsa «Coger».",
      "Contesta las preguntas y pulsa el botón para confirmar.",
      "Cuando termines, pulsa «Devolver» en la misma ficha y contesta las preguntas de devolución."
    ],
    tip: "También puedes apuntar con la cámara al QR de la máquina desde «Escanear código»."
  },
  {
    id: "puntos",
    title: "7. Estaciones de consumo",
    body: [
      "Las estaciones de consumo son puntos con un soporte y un artículo en stock: portarrollos, jabonera, papelera, etc. Cada consumo resta 1 unidad del stock del artículo.",
      "La tabla está agrupada por centro, zona y subzona."
    ],
    steps: [
      "Abre «Estaciones de consumo».",
      "Usa los filtros de centro, zona, tipo, «Stock bajo» o «Sin consumo 30 días» para encontrar una estación.",
      "Pulsa «➖ −1» en la primera columna de la estación para consumir 1 unidad.",
      "Si te equivocas y el consumo tiene menos de 24 horas, pulsa «↩ Deshacer».",
      "Pulsa «▦ QR» para abrir la ficha de la estación e imprimir su código QR.",
      "En «Ver historial» ves los consumos de esa estación."
    ],
    tip: "Con el móvil, apunta la cámara al QR de la estación: se abre una página para consumir 1 unidad. Si no hay cobertura, el consumo queda guardado y se envía solo al volver la conexión."
  },
  {
    id: "documentacion",
    title: "8. Documentación",
    body: ["Aquí están los documentos de tus centros: manuales, fichas técnicas, instrucciones y fichas de seguridad en PDF."],
    steps: [
      "Abre «Documentación».",
      "Escribe en el buscador o usa los filtros de tipo y centro.",
      "Pulsa el título o el enlace del archivo para abrir el PDF."
    ],
    tip: "Solo ves los documentos asignados a tus centros."
  },
  {
    id: "formularios",
    title: "9. Formularios y respuestas",
    steps: [
      "Abre «Formularios».",
      "Elige el formulario que quieres rellenar.",
      "Contesta las preguntas. Las que tienen * son obligatorias.",
      "Pulsa «Enviar».",
      "En «Mis respuestas» puedes ver lo que ya has enviado."
    ]
  },
  {
    id: "pedidos",
    title: "10. Pedidos y almacén",
    body: [
      "En «Pedidos» ves los pedidos de tu centro y su estado: pendiente, confirmado, recibido en parte, recibido o cancelado.",
      "En «Stock / almacén» ves el material que hay en el centro, separado en fábrica y empresa."
    ],
    steps: [
      "Abre «Pedidos» para ver los pedidos de tu centro.",
      "Pulsa un pedido para ver sus líneas y los artículos.",
      "Abre «Stock / almacén» para consultar cantidades y productos bajo mínimo."
    ],
    tip: "En «Materiales por centro» y «Catálogo de productos» consultas la ficha de cada producto."
  },
  {
    id: "buscar",
    title: "11. Buscar y Asistente",
    body: [
      "La caja de búsqueda de arriba busca en toda la app: máquinas, materiales, operarios, pedidos, proveedores, formularios, centros y tareas. Solo muestra lo de tus centros.",
      "El «Asistente» contesta preguntas sobre tus datos: stock, pedidos, máquinas, limpieza, formaciones y estaciones."
    ],
    steps: [
      "Escribe una palabra en «Buscar en todo» y pulsa «Buscar».",
      "O abre «Asistente», escribe tu pregunta y pulsa «Preguntar»."
    ]
  },
  {
    id: "cuenta",
    title: "12. Mi cuenta y ayuda",
    body: [
      "En «Mi cuenta» cambias tu nombre y tu contraseña.",
      "En «Ayuda» hay explicaciones cortas paso a paso. En «Manual de usuario» tienes esta guía completa."
    ],
    tip: "Si algo no sale bien, no borres nada. Apunta qué pantalla veías y qué botón pulsaste, y avisa a tu administrador."
  }
];

export default async function UserManualPage() {
  const user = await requireUser();
  const isManager = user.role !== "user";
  return (
    <ManualView
      eyebrow="Manual de usuario"
      title="Manual de usuario"
      intro="Guía para usar la app en el día a día. Sirve para todos los usuarios. Pulsa un tema del índice para ir a sus pasos."
      sections={SECTIONS}
      otherHref={isManager ? "/manual/administradores" : undefined}
      otherLabel={isManager ? "Manual de administradores" : undefined}
      backHref="/ayuda"
      backLabel="Ayuda rápida"
    />
  );
}
