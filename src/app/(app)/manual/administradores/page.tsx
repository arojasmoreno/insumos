import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import ManualView, { type ManualSection } from "@/components/ManualView";

export const dynamic = "force-dynamic";

const SECTIONS: ManualSection[] = [
  {
    id: "roles",
    title: "1. Roles y alcance",
    body: [
      "Administrador: ve todos los centros y configura toda la app, usuarios, empresa, copias y avisos.",
      "Administrador de centro: gestiona sus centros asignados (operarios, formaciones, limpieza, máquinas, pedidos, stock, estaciones, documentación y formularios). No puede crear usuarios ni cambiar la configuración general.",
      "Usuario: ve su centro y usa la app en el día a día. No ve este manual."
    ],
    tip: "Todo lo que cambias queda apuntado en «Registro de cambios» con tu nombre y la fecha."
  },
  {
    id: "centros",
    title: "2. Centros",
    steps: [
      "Abre «Centros».",
      "Pulsa «+ Nuevo centro» y rellena código, nombre, dirección, persona de contacto y teléfonos.",
      "Para cambiar un centro existente, pulsa «Editar».",
      "Puedes desactivar un centro sin borrar sus datos."
    ],
    tip: "El código del centro se usa en códigos de material, pedidos y estaciones."
  },
  {
    id: "usuarios",
    title: "3. Usuarios, roles y centros",
    steps: [
      "Abre «Usuarios» (solo administrador).",
      "Pulsa «+ Nuevo usuario».",
      "Escribe correo y nombre, elige el rol y marca uno o varios centros.",
      "Pon una contraseña inicial y guarda.",
      "En «Editar» cambias el rol, los centros, la contraseña o si el usuario está activo."
    ],
    tip: "Si una persona no debe entrar, desactívala en vez de borrarla. Así se conserva su historial."
  },
  {
    id: "operarios",
    title: "4. Operarios",
    steps: [
      "Abre «Operarios».",
      "Pulsa «+ Nuevo operario», elige el centro y rellena nombre, documento, correo, teléfono y puesto.",
      "En la ficha de cada operario ves sus formaciones, equipación y máquinas."
    ],
    tip: "Puedes crear el operario antes de asignarle formaciones o equipación."
  },
  {
    id: "formaciones",
    title: "5. Formaciones, carnets y revisiones",
    body: [
      "El catálogo es común para todos los centros. Ahí defines cada formación, carnet o revisión médica y su validez en meses.",
      "Después registras cuándo la hizo cada operario. La app calcula la caducidad y te avisa un mes antes."
    ],
    steps: [
      "Abre «Catálogo de formaciones» y pulsa «+ Nueva formación, carnet o revisión».",
      "Escribe código y nombre. Indica la categoría y la validez en meses. Si no caduca, deja la validez vacía.",
      "Abre «Formaciones» y elige el operario.",
      "Añade la formación con su fecha de realización.",
      "En «Avisos de caducidad» ves lo que caduca pronto o ya caducó.",
      "Cuando se renueva, registra la nueva fecha en el operario."
    ],
    tip: "Si cambias la validez en el catálogo, la app recalcula la caducidad de todos los operarios."
  },
  {
    id: "equipacion",
    title: "6. Equipación (EPI y ropa)",
    body: ["Los EPI y la ropa son materiales de tipo epi o ropa. Al entregar equipación se descuenta stock del centro."],
    steps: [
      "Abre «Equipación».",
      "En «Entregar EPI o ropa» elige operario, material, talla y cantidad.",
      "Pulsa el botón de guardar. El stock baja solo.",
      "En «Entregas de equipación» y «Movimientos de equipación» consultas el historial."
    ],
    tip: "Define tallas por operario en «Tallas por operario» para no preguntarlas cada vez."
  },
  {
    id: "proveedores",
    title: "7. Proveedores y catálogo de productos",
    body: [
      "El catálogo de productos es global. Cada producto tiene sus proveedores y su histórico de precios.",
      "Los proveedores también son comunes para todos los centros."
    ],
    steps: [
      "Abre «Proveedores» y crea o edita los proveedores.",
      "Abre «Catálogo de productos» y pulsa «+ Nuevo producto» (o crea el producto al añadir material).",
      "En la ficha del producto añade proveedores y precios.",
      "Abre «Materiales por centro» y usa «Añadir un producto del catálogo a un centro» para asignar producto, centro, proveedor habitual y stock mínimo.",
      "En cada material puedes cambiar proveedor, precio y mínimo con «Editar»."
    ],
    tip: "Un pedido siempre es de un solo proveedor. Por eso cada material tiene su proveedor habitual."
  },
  {
    id: "pedidos",
    title: "8. Pedidos y recepción",
    steps: [
      "Abre «Pedidos» y pulsa «+ Nuevo pedido».",
      "Primero elige centro y proveedor. Después añade los productos de ese proveedor.",
      "Guarda el pedido. Aparece como «Pendiente».",
      "Cuando llegue el material, abre el pedido y pulsa «Recibir».",
      "Apunta la cantidad recibida, el albarán y, si quieres, sube una foto del albarán.",
      "Pulsa el botón de recepción. El material entra en stock (fábrica o empresa según la línea)."
    ],
    body: [
      "Puedes recibir solo una parte del pedido: el pedido pasa a «Recibido en parte» y el resto queda pendiente.",
      "«Confirmado» significa que ya hablaste con el proveedor y el pedido va en camino.",
      "En la parte superior de «Pedidos» aparece el material bajo mínimo con la cantidad sugerida y un botón «Pedir».",
      "Pulsa «⬇ Exportar pedidos a Excel» para bajar la lista."
    ],
    tip: "La fecha de entrega prevista en rojo indica que el pedido está vencido."
  },
  {
    id: "stock",
    title: "9. Stock / almacén",
    body: [
      "El stock se separa en dos destinos: fábrica (queda en planta) y empresa (queda en la empresa).",
      "En «Stock / almacén» solo salen los productos que tienen stock o que se han pedido alguna vez. El informe de inventario sigue la misma regla."
    ],
    steps: [
      "Abre «Stock / almacén» y elige centro si hace falta.",
      "En «Recuento rápido de varios productos» escribe solo las cantidades contadas. La app calcula la diferencia y guarda el ajuste.",
      "En «Traspaso entre fábrica y empresa» mueve cantidad de un destino al otro.",
      "En «Entrada, salida o ajuste manual» apunta movimientos que no vienen de un pedido. En «ajuste» un número negativo resta.",
      "En «Lotes y caducidad» apunta lote y fecha de caducidad de los productos que lo necesiten.",
      "Pulsa «⬇ Informe de inventario (Excel)» para descargar el inventario del centro."
    ],
    tip: "Usa los filtros «Fábrica», «Empresa», «Solo bajo mínimo» y el buscador para acotar la tabla."
  },
  {
    id: "limpieza",
    title: "10. Limpieza: plan, tablas y frecuencias",
    body: [
      "La sección «Limpieza» tiene vistas de calendario por turno y tablas del mes. Las columnas de zona, subzona, tarea y frecuencia quedan fijas al hacer scroll.",
      "Las tareas se crean a mano o se importan desde el Excel del plan."
    ],
    steps: [
      "Abre «Limpieza» y elige centro, mes y turno.",
      "Pulsa «+ Nueva tarea» para crear una tarea. Elige zona, subzona, turno y frecuencia.",
      "La «Frecuencia info» se elige de la lista de frecuencias. La «Frecuencia cálculo (días)» se calcula sola y no se edita.",
      "Para cambiar una tarea existente, pulsa «Editar» en la tabla.",
      "En «Frecuencias» (solo administrador) creas o cambias las frecuencias disponibles.",
      "Apunta festivos con el botón de festivos; los días festivos no cuentan como tareas.",
      "Usa «Importar» para subir el Excel del plan de higiene.",
      "En «Informe de auditoría» eliges centro y mes y ves el cumplimiento con el botón de imprimir o PDF.",
      "En «QR de zonas de limpieza» imprimes los QR para marcar tareas con el móvil."
    ],
    tip: "La vista «Tabla Extra» muestra las tareas extra (mensuales, trimestrales, anuales) separadas del plan diario."
  },
  {
    id: "maquinas",
    title: "11. Control de maquinaria",
    body: ["Las pestañas de «Control de maquinaria» son: Maquinaria, Uso y registro, Histórico, Situaciones y Tipos de máquina."],
    steps: [
      "En «Tipos de máquina» crea los tipos (fregadora, rotativa, etc.).",
      "En «Situaciones» crea los estados. Marca «bloquea uso» en los estados que no permiten coger la máquina.",
      "En «Maquinaria» pulsa «+ Nuevo registro» y rellena código, tipo, situación, centro, subzona, marca, modelo, serie, uso, foto y fechas.",
      "En la ficha de la máquina puedes cambiar la situación, apuntar mantenimiento y ver el histórico.",
      "En «Uso y registro» ves los préstamos abiertos y cerrados.",
      "En «Histórico» filtras por centro, máquina, situación y fechas."
    ],
    tip: "Si una máquina está averiada o en mantenimiento, no se puede prestar hasta que cambies su situación."
  },
  {
    id: "estaciones",
    title: "12. Estaciones de consumo",
    body: [
      "Las estaciones se organizan por centro, zona, subzona y soporte. Cada una tiene un tipo de consumible y un artículo en stock.",
      "Los soportes y los tipos de consumible son comunes para todos los centros."
    ],
    steps: [
      "Crea zonas en «Zonas» y subzonas en «Subzonas».",
      "Revisa «Soportes» y «Tipos de consumible» y añade los que falten.",
      "Abre «Estaciones de consumo» y pulsa «+ Nueva estación».",
      "Elige centro, subzona, soporte, tipo de consumible, artículo en stock, código y nombre.",
      "Pulsa «▦ QR» para abrir la ficha e imprimir el QR de la estación.",
      "En «Consumos» ves el historial con coste y usuario. Puedes filtrar por estación."
    ],
    tip: "La página de consumos y la ficha QR permiten deshacer el último consumo si tiene menos de 24 horas."
  },
  {
    id: "documentacion",
    title: "13. Documentación",
    steps: [
      "Abre «Documentación» y pulsa el botón de nueva ficha.",
      "Rellena título, tipo, descripción, producto, fabricante y la URL del PDF.",
      "Marca los centros que deben ver el documento.",
      "Pulsa guardar. Los usuarios de esos centros ya lo pueden abrir.",
      "Para cambiar o borrar una ficha, usa los botones de la tabla."
    ],
    tip: "Los tipos de documento se crean desde la misma ventana de la ficha."
  },
  {
    id: "formularios",
    title: "14. Formularios y respuestas",
    steps: [
      "Abre «Formularios» y pulsa «+ Nuevo formulario».",
      "Escribe título y descripción. Elige uno o varios centros o «todos».",
      "Añade las preguntas con «Añadir campo». Elige tipo: texto, texto largo, número, fecha, sí/no, lista, foto o firma.",
      "Marca las preguntas obligatorias y guarda.",
      "En «Respuestas» consultas lo enviado por los usuarios."
    ],
    tip: "Puedes desactivar un formulario sin borrarlo. Así deja de salir a los usuarios pero conservas sus respuestas."
  },
  {
    id: "informes",
    title: "15. Informes y PDF",
    body: [
      "«Informes y PDF» crea el informe mensual del centro: resumen, pedidos, movimientos, préstamos, limpieza, equipación y formaciones.",
      "Puedes descargar el PDF o imprimir el informe desde el navegador."
    ],
    steps: [
      "Abre «Informes y PDF».",
      "Elige centro y mes.",
      "Pulsa «Ver informe».",
      "Pulsa «⬇ PDF» o «Imprimir»."
    ],
    tip: "En «Exportar a Excel» puedes bajar listas completas de stock, movimientos, pedidos, máquinas, higiene y más."
  },
  {
    id: "avisos",
    title: "16. Avisos automáticos",
    body: ["Los avisos revisan vencimientos y avisan por correo o Telegram: formaciones, stock, pedidos, mantenimiento de máquinas y otros."],
    steps: [
      "Abre «Avisos automáticos».",
      "Configura el correo de envío y los destinatarios.",
      "Marca qué avisos quieres y la antelación en días.",
      "Pulsa «Enviar prueba» para comprobar que llega.",
      "Pulsa «Enviar ahora» para lanzar una revisión cuando quieras."
    ],
    tip: "Si no hay correo configurado, la app te lo dice en la misma pantalla."
  },
  {
    id: "importar",
    title: "17. Importar y exportar",
    steps: [
      "Abre «Plantillas e importar».",
      "Descarga la plantilla del tipo de dato que quieres subir: centros, proveedores, materiales, operarios o máquinas.",
      "Rellena la plantilla y pulsa «Subir Excel».",
      "La app revisa los datos. Si hay errores, no importa nada y te dice la fila y el problema.",
      "En «Exportar a Excel» elige el tipo de lista y pulsa el botón de descarga."
    ],
    tip: "Corrige los errores en el Excel y súbelo otra vez. No hace falta empezar de cero."
  },
  {
    id: "sistema",
    title: "18. Empresa, copias y registros",
    steps: [
      "En «Empresa y logo» cambias el nombre de la empresa y subes el logo que sale en el menú.",
      "En «Copia de seguridad» descargas una copia en tu ordenador y puedes restaurarla. La copia en la nube es opcional y necesita claves.",
      "En «Registro de cambios» ves quién hizo qué y cuándo.",
      "En «Registro de errores» ves los fallos de la app para avisar al soporte."
    ],
    tip: "Haz una copia antes de importar muchos datos o de hacer cambios grandes."
  },
  {
    id: "cuenta",
    title: "19. Mi cuenta y buenas prácticas",
    body: [
      "En «Mi cuenta» cambias tu nombre y tu contraseña.",
      "Cada persona debe tener su propio usuario. No compartas contraseñas.",
      "Antes de borrar algo, comprueba si puedes desactivarlo. Así no pierdes el historial.",
      "Revisa a menudo «Panel de control»: muestra stock bajo, consumo, estaciones paradas, avisos y errores."
    ]
  }
];

export default async function AdminManualPage() {
  const user = await requireUser();
  if (user.role === "user") {
    redirect("/manual?error=" + encodeURIComponent("No tienes permiso para ver el manual de administradores."));
  }
  return (
    <ManualView
      eyebrow="Manual de administradores"
      title="Manual de administradores"
      intro="Guía de configuración y gestión para administradores generales y administradores de centro. Solo la ven los administradores."
      sections={SECTIONS}
      otherHref="/manual"
      otherLabel="Manual de usuario"
      backHref="/panel"
      backLabel="Panel de control"
    />
  );
}
