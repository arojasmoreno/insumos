import ExcelJS from "exceljs";

export type ImportTemplate = {
  id: string;
  title: string;
  description: string;
  adminOnly?: boolean;
  requiresCenter?: boolean;
  columns: { header: string; help: string; example: string }[];
};

export const IMPORT_TEMPLATES: ImportTemplate[] = [
  {
    id: "higiene",
    title: "Plan de higiene",
    description: "Sube el plan de higiene con la pestaña Limpieza → Plan de higiene → Importar. Columnas del Excel: CLIENTE, ELEMENTO, CENTRO, ZONA, TIPO, SUBZONA, FRECUENCIA_CALCULO, FRECUENCIA_INFO, TIEMPO, FACTOR, HORAS_SEM, TURNO, AUDITABLE, FECHA_INICIO, FECHA_ULTIMA_VALIDACION y PROXIMA_FECHA.",
    columns: [
      { header: "CLIENTE", help: "Nombre del cliente o centro. Opcional.", example: "Mondelez Montornes" },
      { header: "ELEMENTO", help: "Elemento que se limpia. Opcional.", example: "LIMPIEZA MANUAL" },
      { header: "CENTRO", help: "Zona o línea de trabajo.", example: "BUHLER" },
      { header: "ZONA", help: "Subzona dentro del centro.", example: "FALSO TECHO" },
      { header: "TIPO", help: "Tipo de limpieza. Opcional.", example: "PIC" },
      { header: "SUBZONA", help: "Detalle de la faena. Se usa como nombre de la tarea.", example: "PAREDES Y PARAMETROS" },
      { header: "FRECUENCIA_CALCULO", help: "Días entre repeticiones. Obligatorio junto a FRECUENCIA_INFO.", example: "183" },
      { header: "FRECUENCIA_INFO", help: "Código visible: D, S, M, 6M, A…", example: "6M" },
      { header: "TIEMPO", help: "Minutos estimados por faena. Opcional.", example: "195" },
      { header: "FACTOR", help: "Factor de cálculo de horas. Opcional.", example: "52" },
      { header: "HORAS_SEM", help: "Horas por semana. Se calcula sola en la app.", example: "0:03:45" },
      { header: "TURNO", help: "dia, tarde o noche. Vacío = dia.", example: "dia" },
      { header: "AUDITABLE", help: "S o N.", example: "S" },
      { header: "FECHA_INICIO", help: "Fecha de inicio de la faena.", example: "01/01/2024" },
      { header: "FECHA_ULTIMA_VALIDACION", help: "Última vez que se hizo la faena.", example: "07/10/2026" },
      { header: "PROXIMA_FECHA", help: "Próxima ejecución. La app la calcula con fecha última + frecuencia.", example: "08/04/2027" }
    ]
  },
  {
    id: "centros",
    title: "Centros",
    description: "Crea centros de trabajo. El código no puede repetirse.",
    adminOnly: true,
    columns: [
      { header: "codigo", help: "Código único del centro. Obligatorio.", example: "CT-003" },
      { header: "nombre", help: "Nombre del centro. Obligatorio.", example: "Centro Este" },
      { header: "direccion", help: "Dirección completa. Opcional.", example: "Calle Sol 5, Valencia" },
      { header: "persona_de_contacto", help: "Persona de contacto. Opcional.", example: "Elena Ruiz" },
      { header: "telefonos", help: "Teléfonos separados por comas. Opcional.", example: "960 111 222, 600 111 222" }
    ]
  },
  {
    id: "proveedores",
    title: "Proveedores",
    description: "Crea proveedores compartidos por todos los centros.",
    columns: [
      { header: "codigo", help: "Código único del proveedor. Obligatorio.", example: "PROV-03" },
      { header: "nombre", help: "Nombre del proveedor. Obligatorio.", example: "Limpiezas del Este" },
      { header: "persona_de_contacto", help: "Opcional.", example: "Marta Gil" },
      { header: "correo", help: "Opcional.", example: "pedidos@limpiezas.es" },
      { header: "telefono", help: "Opcional.", example: "960 555 003" },
      { header: "direccion", help: "Opcional.", example: "Polígono 3, Valencia" },
      { header: "notas", help: "Opcional.", example: "Entrega en 48 horas" },
      { header: "activo", help: "Sí o No. Vacío = Sí.", example: "Sí" }
    ]
  },
  {
    id: "materiales",
    title: "Materiales",
    description: "Crea materiales, EPIs o ropa en un centro. El proveedor debe existir antes. El stock empieza a cero.",
    requiresCenter: true,
    columns: [
      { header: "codigo_proveedor", help: "Código del proveedor ya creado. Obligatorio.", example: "PROV-01" },
      { header: "codigo_producto", help: "Código único en el centro. Obligatorio.", example: "MAT-010" },
      { header: "nombre_producto", help: "Nombre. Obligatorio.", example: "Bolsas grandes" },
      { header: "unidad", help: "uds, pares, litros… Vacío = uds.", example: "uds" },
      { header: "categoria", help: "Opcional.", example: "Limpieza" },
      { header: "tipo", help: "material, epi o ropa. Vacío = material.", example: "material" },
      { header: "precio", help: "Precio por unidad en €. Opcional.", example: "2,50" },
      { header: "stock_minimo", help: "Número. Opcional.", example: "20" },
      { header: "activo", help: "Sí o No. Vacío = Sí.", example: "Sí" }
    ]
  },
  {
    id: "operarios",
    title: "Operarios",
    description: "Crea operarios en un centro.",
    requiresCenter: true,
    columns: [
      { header: "nombre", help: "Nombre y apellidos. Obligatorio.", example: "Lucía Gómez" },
      { header: "documento", help: "DNI / NIE. Opcional.", example: "23456789D" },
      { header: "puesto", help: "Puesto de trabajo. Opcional.", example: "Limpiadora" },
      { header: "correo", help: "Opcional.", example: "lucia@insumos.app" },
      { header: "telefono", help: "Opcional.", example: "600 222 333" },
      { header: "activo", help: "Sí o No. Vacío = Sí.", example: "Sí" }
    ]
  },
  {
    id: "maquinas",
    title: "Máquinas",
    description: "Crea máquinas en un centro. El tipo y la situación deben existir en los catálogos.",
    requiresCenter: true,
    columns: [
      { header: "codigo", help: "Código único en el centro. Obligatorio.", example: "MAQ-010" },
      { header: "tipo_maquina", help: "Código o nombre del tipo ya creado. Obligatorio.", example: "TM-ASPIRADORA" },
      { header: "situacion", help: "Código o nombre de la situación. Vacío = ACTIVA.", example: "ACTIVA" },
      { header: "marca", help: "Opcional.", example: "Kärcher" },
      { header: "modelo", help: "Opcional.", example: "T 10/1" },
      { header: "numero_de_serie", help: "Opcional.", example: "KA-2024-001" },
      { header: "subzona", help: "Código de subzona del mismo centro. Opcional.", example: "ALM-1" },
      { header: "fecha_compra", help: "AAAA-MM-DD. Opcional.", example: "2024-05-01" },
      { header: "proximo_mantenimiento", help: "AAAA-MM-DD. Opcional.", example: "2026-12-01" },
      { header: "uso", help: "Para qué se usa. Opcional.", example: "Aspirado de oficinas" },
      { header: "notas", help: "Opcional.", example: "" },
      { header: "activo", help: "Sí o No. Vacío = Sí.", example: "Sí" }
    ]
  }
];

export function findTemplate(id: string): ImportTemplate | undefined {
  return IMPORT_TEMPLATES.find((t) => t.id === id);
}

export async function buildTemplate(template: ImportTemplate): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Insumos";

  const data = workbook.addWorksheet("Datos");
  data.addRow(template.columns.map((c) => c.header));
  data.getRow(1).font = { bold: true };
  data.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF7" } };
  template.columns.forEach((col, index) => {
    data.getColumn(index + 1).width = Math.max(14, col.header.length + 4);
  });

  const help = workbook.addWorksheet("Instrucciones");
  help.addRow([template.title]);
  help.getRow(1).font = { bold: true, size: 14 };
  help.addRow([template.description]);
  help.addRow([]);
  help.addRow(["Columna", "Qué poner", "Ejemplo"]);
  help.getRow(4).font = { bold: true };
  for (const col of template.columns) help.addRow([col.header, col.help, col.example]);
  help.getColumn(1).width = 26;
  help.getColumn(2).width = 55;
  help.getColumn(3).width = 24;

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
