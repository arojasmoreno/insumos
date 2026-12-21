export type Role = "admin" | "center_admin" | "user";

export type SessionUser = {
  id: number;
  email: string;
  name: string;
  role: Role;
  center_id: number | null;
  center_name: string | null;
  center_ids: number[];
  center_names: string[];
  active: number;
};

export type Center = {
  id: number;
  code: string;
  name: string;
  address: string;
  contact_name: string;
  phones: string; // JSON array of strings
  created_at: string;
};

export type Operator = {
  id: number;
  center_id: number;
  name: string;
  document: string;
  email: string;
  phone: string;
  job: string;
  active: number;
  created_at: string;
  center_name?: string;
  center_code?: string;
};

export type AppUser = {
  id: number;
  email: string;
  name: string;
  role: Role;
  center_id: number | null;
  active: number;
  created_at: string;
  center_name?: string | null;
  center_ids?: string;
  center_names?: string;
};

export type FormField = {
  label: string;
  type: "text" | "textarea" | "number" | "date" | "email" | "tel" | "checkbox" | "foto" | "firma";
  required: boolean;
};

export type FormTemplate = {
  id: number;
  title: string;
  description: string;
  center_id: number | null;
  fields: string; // JSON array of FormField
  active: number;
  created_by: number | null;
  created_at: string;
  center_name?: string | null;
};

export type ResponseRow = {
  id: number;
  form_id: number;
  user_id: number;
  data: string; // JSON array of {label, value}
  created_at: string;
  form_title?: string;
  user_name?: string;
  center_name?: string | null;
};

export type Destination = "fabrica" | "empresa";

export const DESTINATION_LABEL: Record<Destination, string> = {
  fabrica: "Fábrica",
  empresa: "Empresa"
};

export type Provider = {
  id: number;
  center_id: number | null; // null = shared by all centers
  code: string;
  name: string;
  contact_name: string;
  email: string;
  phone: string;
  address: string;
  notes: string;
  active: number;
  created_at: string;
  center_name?: string;
  center_code?: string;
};

export type MaterialKind = "material" | "epi" | "ropa";

export const MATERIAL_KIND_LABEL: Record<MaterialKind, string> = {
  material: "Material",
  epi: "EPI",
  ropa: "Ropa"
};

export function parseMaterialKind(value: unknown): MaterialKind {
  return value === "epi" || value === "ropa" ? value : "material";
}

export type EquipmentDelivery = {
  id: number;
  operator_id: number;
  center_id: number;
  material_id: number;
  kind: "epi" | "ropa";
  size: string;
  quantity: number;
  delivered_on: string;
  notes: string;
  deducted_fabrica: number;
  deducted_empresa: number;
  user_id: number | null;
  created_at: string;
  material_code?: string;
  material_name?: string;
  material_unit?: string;
  operator_name?: string;
  center_code?: string;
  center_name?: string;
  user_name?: string | null;
};

export type CompanySettings = {
  id: number;
  name: string;
  logo_path: string;
  updated_at: string;
};

export type Material = {
  id: number;
  center_id: number;
  product_id?: number | null;
  provider_id: number | null;
  code: string;
  name: string;
  unit: string;
  category: string;
  kind: MaterialKind;
  price: number | null;
  min_stock: number;
  stock_fabrica: number;
  stock_empresa: number;
  active: number;
  created_at: string;
  center_name?: string;
  center_code?: string;
  provider_name?: string | null;
  provider_code?: string | null;
};

export type OrderStatus = "pendiente" | "recibido" | "cancelado";

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pendiente: "Pendiente",
  recibido: "Recibido",
  cancelado: "Cancelado"
};

/** Visible status: a pending order can be confirmed or partly received. */
export function orderDisplayStatus(order: { status: string; confirmed_at?: string | null; received_any?: number | boolean | null }): string {
  if (order.status === "recibido") return "recibido";
  if (order.status === "cancelado") return "cancelado";
  if (order.received_any) return "parcial";
  if (order.confirmed_at) return "confirmado";
  return "pendiente";
}

export const ORDER_DISPLAY_LABEL: Record<string, string> = {
  pendiente: "Pendiente",
  confirmado: "Confirmado",
  parcial: "Recibido en parte",
  recibido: "Recibido",
  cancelado: "Cancelado"
};

export type Product = {
  id: number;
  code: string;
  name: string;
  unit: string;
  category: string;
  kind: MaterialKind;
  active: number;
  created_at: string;
  offers_count?: number;
  centers_count?: number;
  min_offer_price?: number | null;
  provider_ids?: string | null;
};

export type ProductOffer = {
  product_id: number;
  provider_id: number;
  price: number | null;
  lead_days: number;
  supplier_ref: string;
  updated_at: string;
  provider_code?: string;
  provider_name?: string;
};

export type PurchaseOrder = {
  id: number;
  code: string;
  center_id: number;
  provider_id: number;
  status: OrderStatus;
  notes: string;
  created_by: number | null;
  created_at: string;
  received_by: number | null;
  received_at: string;
  receive_note: string;
  expected_date?: string;
  confirmed_at?: string;
  confirmed_by?: number | null;
  albaran?: string;
  albaran_photo?: string;
  received_any?: number | boolean | null;
  center_name?: string;
  center_code?: string;
  provider_name?: string;
  lines_count?: number;
  total_cost?: number | null;
};

export type OrderLine = {
  id: number;
  order_id: number;
  material_id: number;
  quantity_ordered: number;
  quantity_received: number;
  destination: Destination;
  unit_price?: number | null;
  material_code?: string;
  material_name?: string;
  unit?: string;
  price?: number | null;
};

export type StockCount = {
  id: number;
  center_id: number;
  material_id: number;
  destination: Destination;
  previous: number;
  counted: number;
  difference: number;
  note: string;
  user_id: number | null;
  created_at: string;
  material_code?: string;
  material_name?: string;
  center_code?: string;
  user_name?: string | null;
};

export type StockLot = {
  id: number;
  center_id: number;
  material_id: number;
  lot: string;
  expires_on: string;
  quantity: number;
  destination: Destination;
  note: string;
  created_at: string;
  material_code?: string;
  material_name?: string;
  material_unit?: string;
  center_code?: string;
};

export type MachineMaintenance = {
  id: number;
  machine_id: number;
  center_id: number;
  performed_on: string;
  cost: number | null;
  next_date: string;
  notes: string;
  user_id: number | null;
  created_at: string;
  user_name?: string | null;
};

export type ActivityLog = {
  id: number;
  user_id: number | null;
  user_name: string;
  action: string;
  entity_type: string;
  entity_id: number | null;
  summary: string;
  created_at: string;
};

export type ErrorLog = {
  id: number;
  user_id: number | null;
  user_name: string;
  message: string;
  path: string;
  context: string;
  created_at: string;
};

export type StockMovement = {
  id: number;
  center_id: number;
  material_id: number;
  destination: Destination;
  type: "entrada" | "salida" | "ajuste";
  quantity: number;
  note: string;
  user_id: number | null;
  order_id: number | null;
  created_at: string;
  material_code?: string;
  material_name?: string;
  center_code?: string;
  user_name?: string | null;
};

export type Zone = {
  id: number;
  center_id: number;
  code: string;
  name: string;
  description: string;
  active: number;
  created_at: string;
  center_name?: string;
  center_code?: string;
  subzone_count?: number;
  point_count?: number;
};

export type Subzone = {
  id: number;
  center_id: number;
  zone_id: number;
  code: string;
  name: string;
  description: string;
  active: number;
  created_at: string;
  center_name?: string;
  center_code?: string;
  zone_name?: string;
  zone_code?: string;
  point_count?: number;
};

export type Support = {
  id: number;
  code: string;
  name: string;
  description: string;
  active: number;
  created_at: string;
};

export type ConsumableType = {
  id: number;
  code: string;
  name: string;
  description: string;
  unit: string;
  active: number;
  created_at: string;
};

export type ConsumptionPoint = {
  id: number;
  center_id: number;
  subzone_id: number;
  support_id: number;
  consumable_type_id: number;
  material_id: number | null;
  code: string;
  name: string;
  notes: string;
  active: number;
  created_at: string;
  center_name?: string;
  center_code?: string;
  zone_name?: string;
  zone_code?: string;
  subzone_name?: string;
  subzone_code?: string;
  support_name?: string;
  support_code?: string;
  consumable_name?: string;
  consumable_code?: string;
  material_name?: string | null;
  material_code?: string | null;
  material_unit?: string | null;
  stock_fabrica?: number | null;
  stock_empresa?: number | null;
  min_stock?: number | null;
  last_consumption?: string | null;
};

export type ConsumptionLog = {
  id: number;
  point_id: number;
  center_id: number;
  material_id: number | null;
  quantity: number;
  destination?: "fabrica" | "empresa";
  user_id: number | null;
  created_at: string;
  point_code?: string;
  point_name?: string;
  center_code?: string;
  center_name?: string;
  material_code?: string | null;
  material_name?: string | null;
  material_unit?: string | null;
  material_price?: number | null;
  user_name?: string | null;
};

export type MachineType = {
  id: number;
  code: string;
  name: string;
  description: string;
  active: number;
  created_at: string;
  machine_count?: number;
};

export type MachineState = {
  id: number;
  code: string;
  name: string;
  description: string;
  blocks_use: number;
  active: number;
  created_at: string;
  machine_count?: number;
};

export type Machine = {
  id: number;
  center_id: number;
  machine_type_id: number;
  status_id: number;
  subzone_id: number | null;
  code: string;
  brand: string;
  model: string;
  serial_number: string;
  use_notes: string;
  photo_path: string;
  purchase_date: string;
  next_maintenance_date: string;
  checkout_questions: string;
  return_questions: string;
  notes: string;
  active: number;
  created_at: string;
  center_name?: string;
  center_code?: string;
  type_name?: string;
  type_code?: string;
  status_name?: string;
  status_code?: string;
  blocks_use?: number;
  zone_name?: string | null;
  zone_code?: string | null;
  subzone_name?: string | null;
  subzone_code?: string | null;
  open_loan_user?: string | null;
  open_loan_user_id?: number | null;
  open_loan_at?: string | null;
};

export type MachineStatusLog = {
  id: number;
  machine_id: number;
  center_id: number;
  status_id: number | null;
  status_name: string;
  note: string;
  user_id: number | null;
  created_at: string;
  machine_code?: string;
  machine_brand?: string;
  machine_model?: string;
  machine_type_name?: string;
  center_code?: string;
  center_name?: string;
  user_name?: string | null;
};

export type MachineLoan = {
  id: number;
  machine_id: number;
  center_id: number;
  user_id: number | null;
  taken_at: string;
  returned_at: string | null;
  returned_by: number | null;
  checkout_answers: string;
  checkout_notes: string;
  return_answers: string;
  return_notes: string;
  created_at: string;
  machine_code?: string;
  machine_brand?: string;
  machine_model?: string;
  machine_type_name?: string;
  center_code?: string;
  center_name?: string;
  user_name?: string | null;
  returned_by_name?: string | null;
};

export type AnswerPair = { q: string; a: string };

/** Questions stored as JSON. An empty list uses the default questions. */
export function parseQuestions(value: string | null | undefined): string[] {
  try {
    const parsed = JSON.parse(value ?? "[]");
    return Array.isArray(parsed) ? parsed.map(String).map((q) => q.trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

/**
 * Answers are stored as [{ q, a }]. Old loans stored ["si", "no", ...],
 * so those use the given fallback questions.
 */
export function parseAnswerPairs(value: string, fallback: string[]): AnswerPair[] {
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item, index) => {
      if (item && typeof item === "object") {
        const record = item as { q?: unknown; a?: unknown };
        return {
          q: String(record.q ?? fallback[index] ?? `Pregunta ${index + 1}`),
          a: String(record.a ?? "")
        };
      }
      return { q: fallback[index] ?? `Pregunta ${index + 1}`, a: String(item) };
    });
  } catch {
    return [];
  }
}

export const CHECKOUT_QUESTIONS: string[] = [
  "¿La máquina está limpia?",
  "¿Tiene todos los accesorios?",
  "¿El cable y la manguera están en buen estado?",
  "¿Has probado que arranca y funciona?"
];

export const RETURN_QUESTIONS: string[] = [
  "¿La máquina funciona bien al entregarla?",
  "¿La has limpiado?",
  "¿Tiene todos los accesorios?",
  "¿Ha tenido alguna avería o daño durante el uso?"
];

export function parseYesNo(value: string): string[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export type TrainingCategory = "formacion" | "carnet" | "medica";

export const TRAINING_CATEGORY_LABEL: Record<TrainingCategory, string> = {
  formacion: "Formación",
  carnet: "Carnet",
  medica: "Revisión médica"
};

export type TrainingType = {
  id: number;
  code: string;
  name: string;
  category: TrainingCategory;
  description: string;
  validity_months: number | null;
  active: number;
  created_at: string;
  operator_count?: number;
};

export type OperatorTraining = {
  id: number;
  operator_id: number;
  training_type_id: number;
  completed_date: string;
  notes: string;
  created_at: string;
  operator_name?: string;
  center_name?: string | null;
  center_code?: string;
  center_id?: number;
  training_name?: string;
  training_code?: string;
  validity_months?: number | null;
  expires_at?: string | null;
  days_until_expiry?: number | null;
};

export type FrequencyUnit = "dias" | "semanas" | "meses" | "anos";

export const FREQUENCY_UNIT_LABEL: Record<FrequencyUnit, string> = {
  dias: "días",
  semanas: "semanas",
  meses: "meses",
  anos: "años"
};

export type HygieneFrequency = {
  id: number;
  code: string;
  name: string;
  quantity: number;
  unit: FrequencyUnit;
  sort_order: number;
  active: number;
  created_at: string;
  task_count?: number;
};

export type HygienePlan = {
  id: number;
  center_id: number;
  name: string;
  notes: string;
  active: number;
  created_at: string;
  center_name?: string;
  center_code?: string;
};

export type HygieneShift = "manana" | "tarde" | "noche";

export const HYGIENE_SHIFT_LABEL: Record<HygieneShift, string> = {
  manana: "Turno de mañana",
  tarde: "Turno de tarde",
  noche: "Turno de noche"
};

export type HygieneCompletion = {
  id: number;
  center_id: number;
  task_id: number;
  user_id: number | null;
  completed_on: string;
  note: string;
  created_at: string;
  user_name?: string | null;
  task_title?: string | null;
  shift?: string | null;
  center_code?: string | null;
};

export type HygieneTask = {
  id: number;
  center_id: number;
  plan_id: number | null;
  frequency_id: number;
  shift: HygieneShift;
  code: string;
  title: string;
  description: string;
  zone: string;
  subzone: string;
  element: string;
  task_type: string;
  zone_type: string;
  frequency_days: number;
  frequency_info: string;
  estimated_minutes: number;
  factor: number;
  auditable: number;
  start_date: string;
  last_date: string;
  next_date?: string | null;
  hours_week?: number;
  notes: string;
  sort_order: number;
  active: number;
  created_at: string;
  center_name?: string;
  center_code?: string;
  plan_name?: string | null;
  frequency_code?: string;
  frequency_name?: string;
  quantity?: number;
  unit?: FrequencyUnit;
  done_by?: string | null;
  done_today?: number;
};

export type DocumentType = {
  id: number;
  name: string;
  active: number;
  created_at: string;
};

export type DocumentRow = {
  id: number;
  type_id: number | null;
  title: string;
  description: string;
  url: string;
  product: string;
  manufacturer: string;
  created_by: number | null;
  updated_by: number | null;
  created_at: string;
  updated_at: string;
  type_name?: string | null;
  center_ids?: number[];
  center_names?: string[];
  center_codes?: string[];
};

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Administrador",
  center_admin: "Administrador de centro",
  user: "Usuario",
};

export function parsePhones(value: string): string[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function parseFields(value: string): FormField[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function parseAnswers(value: string): { label: string; value: string }[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
