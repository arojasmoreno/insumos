import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { hashPassword } from "./password";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS centers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  contact_name TEXT NOT NULL DEFAULT '',
  phones TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS operators (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  document TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  job TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','center_admin','user')),
  center_id INTEGER REFERENCES centers(id) ON DELETE SET NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_centers (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, center_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS forms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  center_id INTEGER REFERENCES centers(id) ON DELETE CASCADE,
  fields TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS responses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  form_id INTEGER NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (form_id, user_id)
);

CREATE TABLE IF NOT EXISTS providers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  center_id INTEGER REFERENCES centers(id) ON DELETE SET NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  contact_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS materials (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
  provider_id INTEGER REFERENCES providers(id) ON DELETE SET NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'uds',
  category TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'material' CHECK (kind IN ('material','epi','ropa')),
  price REAL,
  min_stock INTEGER NOT NULL DEFAULT 0,
  stock_fabrica INTEGER NOT NULL DEFAULT 0,
  stock_empresa INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (center_id, code)
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
  provider_id INTEGER NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente','recibido','cancelado')),
  notes TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  received_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  received_at TEXT NOT NULL DEFAULT '',
  receive_note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS order_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  material_id INTEGER NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  quantity_ordered INTEGER NOT NULL CHECK (quantity_ordered > 0),
  quantity_received INTEGER NOT NULL DEFAULT 0,
  destination TEXT NOT NULL DEFAULT 'fabrica' CHECK (destination IN ('fabrica','empresa'))
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
  material_id INTEGER NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  destination TEXT NOT NULL CHECK (destination IN ('fabrica','empresa')),
  type TEXT NOT NULL CHECK (type IN ('entrada','salida','ajuste')),
  quantity INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  order_id INTEGER REFERENCES purchase_orders(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS zones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (center_id, code)
);

CREATE TABLE IF NOT EXISTS subzones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
  zone_id INTEGER NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (zone_id, code)
);

CREATE TABLE IF NOT EXISTS supports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS consumable_types (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL DEFAULT 'uds',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS consumption_points (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
  subzone_id INTEGER NOT NULL REFERENCES subzones(id) ON DELETE CASCADE,
  support_id INTEGER NOT NULL REFERENCES supports(id) ON DELETE RESTRICT,
  consumable_type_id INTEGER NOT NULL REFERENCES consumable_types(id) ON DELETE RESTRICT,
  material_id INTEGER REFERENCES materials(id) ON DELETE SET NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (center_id, code)
);

CREATE TABLE IF NOT EXISTS consumption_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  point_id INTEGER NOT NULL REFERENCES consumption_points(id) ON DELETE CASCADE,
  center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
  material_id INTEGER REFERENCES materials(id) ON DELETE SET NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  destination TEXT NOT NULL DEFAULT 'fabrica',
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_consumption_log_point ON consumption_log(point_id);
CREATE INDEX IF NOT EXISTS idx_consumption_log_center ON consumption_log(center_id);
CREATE INDEX IF NOT EXISTS idx_consumption_log_date ON consumption_log(created_at);

CREATE TABLE IF NOT EXISTS machine_types (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS machine_states (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  blocks_use INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS machines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
  machine_type_id INTEGER NOT NULL REFERENCES machine_types(id) ON DELETE RESTRICT,
  status_id INTEGER NOT NULL REFERENCES machine_states(id) ON DELETE RESTRICT,
  subzone_id INTEGER REFERENCES subzones(id) ON DELETE SET NULL,
  code TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  serial_number TEXT NOT NULL DEFAULT '',
  use_notes TEXT NOT NULL DEFAULT '',
  photo_path TEXT NOT NULL DEFAULT '',
  purchase_date TEXT NOT NULL DEFAULT '',
  next_maintenance_date TEXT NOT NULL DEFAULT '',
  checkout_questions TEXT NOT NULL DEFAULT '[]',
  return_questions TEXT NOT NULL DEFAULT '[]',
  notes TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (center_id, code)
);

CREATE TABLE IF NOT EXISTS machine_status_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  machine_id INTEGER NOT NULL REFERENCES machines(id) ON DELETE CASCADE,
  center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
  status_id INTEGER REFERENCES machine_states(id) ON DELETE SET NULL,
  status_name TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_machine_status_log_machine ON machine_status_log(machine_id);
CREATE INDEX IF NOT EXISTS idx_machine_status_log_center ON machine_status_log(center_id);
CREATE INDEX IF NOT EXISTS idx_machine_status_log_date ON machine_status_log(created_at);

CREATE TABLE IF NOT EXISTS training_types (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'formacion',
  description TEXT NOT NULL DEFAULT '',
  validity_months INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS operator_trainings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  operator_id INTEGER NOT NULL REFERENCES operators(id) ON DELETE CASCADE,
  training_type_id INTEGER NOT NULL REFERENCES training_types(id) ON DELETE RESTRICT,
  completed_date TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS hygiene_frequencies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT 'dias' CHECK (unit IN ('dias','semanas','meses','anos')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS hygiene_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  center_id INTEGER NOT NULL UNIQUE REFERENCES centers(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS hygiene_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
  plan_id INTEGER REFERENCES hygiene_plans(id) ON DELETE CASCADE,
  frequency_id INTEGER NOT NULL REFERENCES hygiene_frequencies(id) ON DELETE RESTRICT,
  shift TEXT NOT NULL CHECK (shift IN ('manana','tarde','noche')),
  code TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  zone TEXT NOT NULL DEFAULT '',
  subzone TEXT NOT NULL DEFAULT '',
  element TEXT NOT NULL DEFAULT '',
  task_type TEXT NOT NULL DEFAULT '',
  zone_type TEXT NOT NULL DEFAULT '',
  frequency_days INTEGER NOT NULL DEFAULT 0,
  frequency_info TEXT NOT NULL DEFAULT '',
  estimated_minutes REAL NOT NULL DEFAULT 0,
  factor REAL NOT NULL DEFAULT 1,
  auditable INTEGER NOT NULL DEFAULT 0,
  start_date TEXT NOT NULL DEFAULT '',
  last_date TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS machine_loans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  machine_id INTEGER NOT NULL REFERENCES machines(id) ON DELETE CASCADE,
  center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  taken_at TEXT NOT NULL DEFAULT (datetime('now')),
  returned_at TEXT,
  returned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  checkout_answers TEXT NOT NULL DEFAULT '[]',
  checkout_notes TEXT NOT NULL DEFAULT '',
  return_answers TEXT NOT NULL DEFAULT '[]',
  return_notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_operators_center ON operators(center_id);
CREATE INDEX IF NOT EXISTS idx_users_center ON users(center_id);
CREATE INDEX IF NOT EXISTS idx_user_centers_center ON user_centers(center_id);
CREATE INDEX IF NOT EXISTS idx_responses_form ON responses(form_id);
CREATE INDEX IF NOT EXISTS idx_providers_active ON providers(active);
CREATE INDEX IF NOT EXISTS idx_materials_center ON materials(center_id);
CREATE INDEX IF NOT EXISTS idx_orders_center ON purchase_orders(center_id);
CREATE INDEX IF NOT EXISTS idx_order_lines_order ON order_lines(order_id);
CREATE INDEX IF NOT EXISTS idx_movements_material ON stock_movements(material_id);
CREATE INDEX IF NOT EXISTS idx_zones_center ON zones(center_id);
CREATE INDEX IF NOT EXISTS idx_subzones_zone ON subzones(zone_id);
CREATE INDEX IF NOT EXISTS idx_subzones_center ON subzones(center_id);
CREATE INDEX IF NOT EXISTS idx_points_center ON consumption_points(center_id);
CREATE INDEX IF NOT EXISTS idx_points_subzone ON consumption_points(subzone_id);
CREATE INDEX IF NOT EXISTS idx_points_support ON consumption_points(support_id);
CREATE INDEX IF NOT EXISTS idx_points_consumable ON consumption_points(consumable_type_id);
CREATE INDEX IF NOT EXISTS idx_machines_center ON machines(center_id);
CREATE INDEX IF NOT EXISTS idx_machines_type ON machines(machine_type_id);
CREATE INDEX IF NOT EXISTS idx_machines_status ON machines(status_id);
CREATE INDEX IF NOT EXISTS idx_machines_serial ON machines(serial_number);
CREATE INDEX IF NOT EXISTS idx_loans_machine ON machine_loans(machine_id);
CREATE INDEX IF NOT EXISTS idx_loans_center ON machine_loans(center_id);
CREATE INDEX IF NOT EXISTS idx_loans_user ON machine_loans(user_id);
CREATE INDEX IF NOT EXISTS idx_loans_open ON machine_loans(returned_at);
CREATE INDEX IF NOT EXISTS idx_operator_trainings_operator ON operator_trainings(operator_id);
CREATE INDEX IF NOT EXISTS idx_operator_trainings_type ON operator_trainings(training_type_id);
CREATE INDEX IF NOT EXISTS idx_operator_trainings_date ON operator_trainings(completed_date);
CREATE INDEX IF NOT EXISTS idx_hygiene_tasks_center ON hygiene_tasks(center_id);
CREATE INDEX IF NOT EXISTS idx_hygiene_tasks_shift ON hygiene_tasks(shift);
CREATE INDEX IF NOT EXISTS idx_hygiene_tasks_frequency ON hygiene_tasks(frequency_id);
CREATE INDEX IF NOT EXISTS idx_hygiene_frequencies_sort ON hygiene_frequencies(sort_order);

CREATE TABLE IF NOT EXISTS hygiene_completions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
  task_id INTEGER NOT NULL REFERENCES hygiene_tasks(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  completed_on TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (task_id, completed_on, user_id)
);
CREATE INDEX IF NOT EXISTS idx_hygiene_completions_center ON hygiene_completions(center_id);
CREATE INDEX IF NOT EXISTS idx_hygiene_completions_date ON hygiene_completions(completed_on);

CREATE TABLE IF NOT EXISTS hygiene_holidays (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (center_id, date)
);
CREATE INDEX IF NOT EXISTS idx_hygiene_holidays_center ON hygiene_holidays(center_id);
CREATE INDEX IF NOT EXISTS idx_hygiene_holidays_date ON hygiene_holidays(date);

CREATE TABLE IF NOT EXISTS hygiene_day_overrides (
  task_id INTEGER NOT NULL REFERENCES hygiene_tasks(id) ON DELETE CASCADE,
  dia TEXT NOT NULL,
  incluido INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (task_id, dia)
);
CREATE INDEX IF NOT EXISTS idx_hygiene_overrides_dia ON hygiene_day_overrides(dia);

CREATE TABLE IF NOT EXISTS document_types (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type_id INTEGER REFERENCES document_types(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  product TEXT NOT NULL DEFAULT '',
  manufacturer TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS document_centers (
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
  PRIMARY KEY (document_id, center_id)
);

CREATE INDEX IF NOT EXISTS idx_documents_type ON documents(type_id);
CREATE INDEX IF NOT EXISTS idx_document_centers_center ON document_centers(center_id);

CREATE TABLE IF NOT EXISTS equipment_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  operator_id INTEGER NOT NULL REFERENCES operators(id) ON DELETE CASCADE,
  center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
  material_id INTEGER NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('epi','ropa')),
  size TEXT NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  delivered_on TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  deducted_fabrica INTEGER NOT NULL DEFAULT 0,
  deducted_empresa INTEGER NOT NULL DEFAULT 0,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_equipment_operator ON equipment_deliveries(operator_id);
CREATE INDEX IF NOT EXISTS idx_equipment_center ON equipment_deliveries(center_id);
CREATE INDEX IF NOT EXISTS idx_equipment_material ON equipment_deliveries(material_id);

CREATE TABLE IF NOT EXISTS company_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name TEXT NOT NULL DEFAULT '',
  logo_path TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT OR IGNORE INTO company_settings (id, name) VALUES (1, 'Insumos');

CREATE TABLE IF NOT EXISTS machine_maintenance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  machine_id INTEGER NOT NULL REFERENCES machines(id) ON DELETE CASCADE,
  center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
  performed_on TEXT NOT NULL,
  cost REAL,
  next_date TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_machine_maintenance_machine ON machine_maintenance(machine_id);
CREATE INDEX IF NOT EXISTS idx_machine_maintenance_center ON machine_maintenance(center_id);

CREATE TABLE IF NOT EXISTS activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  user_name TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id INTEGER,
  summary TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_activity_log_date ON activity_log(created_at);
CREATE INDEX IF NOT EXISTS idx_activity_log_entity ON activity_log(entity_type);

CREATE TABLE IF NOT EXISTS error_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  user_name TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '',
  context TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_error_log_date ON error_log(created_at);

CREATE TABLE IF NOT EXISTS password_resets (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

`;

function seed(db: Database.Database) {
  const { total } = db.prepare("SELECT COUNT(*) AS total FROM users").get() as { total: number };
  if (total > 0) return;

  const insertCenter = db.prepare(
    "INSERT INTO centers (code, name, address, contact_name, phones) VALUES (?, ?, ?, ?, ?)"
  );
  const centroNorte = insertCenter.run(
    "CT-001",
    "Centro Norte",
    "Calle Mayor 12, 28013 Madrid",
    "Ana Torres",
    JSON.stringify(["910 111 222", "600 111 222"])
  ).lastInsertRowid as number;

  const centroSur = insertCenter.run(
    "CT-002",
    "Centro Sur",
    "Avenida de la Constitución 8, 41001 Sevilla",
    "Luis Ramos",
    JSON.stringify(["954 333 444"])
  ).lastInsertRowid as number;

  const insertOperator = db.prepare(
    "INSERT INTO operators (center_id, name, document, email, phone, job, active) VALUES (?, ?, ?, ?, ?, ?, 1)"
  );
  insertOperator.run(centroNorte, "Carlos Méndez", "12345678A", "carlos@insumos.app", "600 100 200", "Técnico");
  insertOperator.run(centroNorte, "María López", "87654321B", "maria@insumos.app", "600 300 400", "Almacén");
  insertOperator.run(centroSur, "Javier Ortega", "11223344C", "javier@insumos.app", "600 500 600", "Técnico");

  const insertUser = db.prepare(
    "INSERT INTO users (email, name, password_hash, role, center_id) VALUES (?, ?, ?, ?, ?)"
  );
  insertUser.run("admin@insumos.app", "Administrador general", hashPassword("admin1234"), "admin", null);
  const insertUserCenter = db.prepare("INSERT OR IGNORE INTO user_centers (user_id, center_id) VALUES (?, ?)");
  const centroAdminId = insertUser.run(
    "centro@insumos.app",
    "Ana Torres",
    hashPassword("centro1234"),
    "center_admin",
    centroNorte
  ).lastInsertRowid as number;
  insertUserCenter.run(centroAdminId, centroNorte);
  const usuarioId = insertUser.run("usuario@insumos.app", "Carlos Méndez", hashPassword("usuario1234"), "user", centroNorte).lastInsertRowid as number;
  insertUserCenter.run(usuarioId, centroNorte);

  const admin = db.prepare("SELECT id FROM users WHERE email = ?").get("admin@insumos.app") as { id: number };

  db.prepare(
    "INSERT INTO forms (title, description, center_id, fields, active, created_by) VALUES (?, ?, ?, ?, 1, ?)"
  ).run(
    "Parte de incidencia",
    "Rellena este parte cuando detectes una incidencia en tu centro de trabajo.",
    null,
    JSON.stringify([
      { label: "Fecha de la incidencia", type: "date", required: true },
      { label: "Descripción", type: "textarea", required: true },
      { label: "Equipo o zona afectada", type: "text", required: false },
      { label: "Gravedad", type: "text", required: false }
    ]),
    admin.id
  );
}

function seedInventory(db: Database.Database) {
  const { total } = db.prepare("SELECT COUNT(*) AS total FROM providers").get() as { total: number };
  if (total > 0) return;

  const centro = db.prepare("SELECT id FROM centers WHERE code = 'CT-001'").get() as { id: number } | undefined;
  if (!centro) return;

  const insertProvider = db.prepare(
    "INSERT INTO providers (code, name, contact_name, email, phone, address, active) VALUES (?, ?, ?, ?, ?, ?, 1)"
  );
  const p1 = insertProvider.run("PROV-01", "Suministros Industriales Norte", "Mario Gil", "pedidos@sinorte.es", "910 555 001", "Polígono Industrial 4, Madrid").lastInsertRowid as number;
  insertProvider.run("PROV-02", "Papel y Oficina Centro", "Sara Prats", "hola@papelcentro.es", "915 555 002", "Calle del Papel 7, Madrid");

  const admin = db.prepare("SELECT id FROM users WHERE email = 'admin@insumos.app'").get() as { id: number } | undefined;
  const insertMaterial = db.prepare(
    "INSERT INTO materials (center_id, provider_id, code, name, unit, category, min_stock, stock_fabrica, stock_empresa) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  );
  const insertMovement = db.prepare(
    "INSERT INTO stock_movements (center_id, material_id, destination, type, quantity, note, user_id) VALUES (?, ?, ?, 'entrada', ?, 'Stock inicial', ?)"
  );

  const insertProviderP2 = db.prepare("SELECT id FROM providers WHERE code = 'PROV-02'").get() as { id: number } | undefined;
  const materials: [number, number, string, string, string, string, number, number, number][] = [
    [centro.id, p1, "MAT-001", "Tornillos M8", "uds", "Ferretería", 100, 450, 50],
    [centro.id, p1, "MAT-002", "Guantes de trabajo", "pares", "Seguridad", 20, 35, 10],
    [centro.id, p1, "MAT-004", "Aceite industrial", "litros", "Mantenimiento", 5, 0, 8],
    [centro.id, p1, "MAT-005", "Cajas de cartón", "uds", "Embalaje", 50, 120, 0],
    [centro.id, insertProviderP2?.id ?? p1, "MAT-003", "Papel A4 80g", "paquetes", "Oficina", 10, 2, 3]
  ];
  const materialIds: Record<string, number> = {};
  for (const m of materials) {
    const id = insertMaterial.run(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8]).lastInsertRowid as number;
    materialIds[m[2]] = id;
    if (m[7] > 0) insertMovement.run(centro.id, id, "fabrica", m[7], admin?.id ?? null);
    if (m[8] > 0) insertMovement.run(centro.id, id, "empresa", m[8], admin?.id ?? null);
  }

  const orderId = db
    .prepare(
      "INSERT INTO purchase_orders (code, center_id, provider_id, status, notes, created_by) VALUES (?, ?, ?, 'pendiente', ?, ?)"
    )
    .run("CT-001-PED-001", centro.id, p1, "Pedido semanal de ferretería", admin?.id ?? null).lastInsertRowid as number;
  const insertLine = db.prepare(
    "INSERT INTO order_lines (order_id, material_id, quantity_ordered, destination) VALUES (?, ?, ?, ?)"
  );
  insertLine.run(orderId, materialIds["MAT-001"], 200, "fabrica");
  insertLine.run(orderId, materialIds["MAT-002"], 30, "empresa");
}

function migrateSharedProviders(db: Database.Database) {
  const columns = db.prepare("PRAGMA table_info(providers)").all() as { name: string; notnull: number }[];
  const centerColumn = columns.find((c) => c.name === "center_id");
  if (!centerColumn || centerColumn.notnull === 0) return;

  // Old providers belonged to one center. Providers are now shared by all
  // centers, so center_id becomes nullable and equal providers are merged.
  db.pragma("foreign_keys = OFF");
  const rebuild = db.transaction(() => {
    db.exec(`
      CREATE TABLE providers_shared (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        center_id INTEGER REFERENCES centers(id) ON DELETE SET NULL,
        code TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL,
        contact_name TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
    const rows = db.prepare("SELECT id, code, name FROM providers ORDER BY id").all() as {
      id: number; code: string; name: string;
    }[];
    const keptByKey = new Map<string, number>();
    const remap = new Map<number, number>();
    for (const row of rows) {
      const key = row.code.trim() ? `code:${row.code.trim().toLowerCase()}` : `name:${row.name.trim().toLowerCase()}`;
      const kept = keptByKey.get(key);
      if (kept) remap.set(row.id, kept);
      else { keptByKey.set(key, row.id); remap.set(row.id, row.id); }
    }
    db.exec(`
      INSERT INTO providers_shared (id, code, name, contact_name, email, phone, address, notes, active, created_at)
      SELECT id, code, name, contact_name, email, phone, address, notes, active, created_at
        FROM providers WHERE id IN (${[...new Set(remap.values())].join(", ")});
      DROP TABLE providers;
      ALTER TABLE providers_shared RENAME TO providers;
    `);
    const updateOrder = db.prepare("UPDATE purchase_orders SET provider_id = ? WHERE provider_id = ?");
    for (const [oldId, keptId] of remap) if (oldId !== keptId) updateOrder.run(keptId, oldId);
    db.exec("DROP INDEX IF EXISTS idx_providers_center; CREATE INDEX IF NOT EXISTS idx_providers_active ON providers(active);");
  });
  try { rebuild(); } finally { db.pragma("foreign_keys = ON"); }
}

function migrateProviderCodeRequired(db: Database.Database) {
  const columns = db.prepare("PRAGMA table_info(providers)").all() as { name: string; notnull: number }[];
  const codeColumn = columns.find((c) => c.name === "code");
  if (!codeColumn || codeColumn.notnull === 1) return;
  db.pragma("foreign_keys = OFF");
  const rebuild = db.transaction(() => {
    db.exec(`
      CREATE TABLE providers_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        center_id INTEGER REFERENCES centers(id) ON DELETE SET NULL,
        code TEXT NOT NULL,
        name TEXT NOT NULL,
        contact_name TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO providers_new (id, center_id, code, name, contact_name, email, phone, address, notes, active, created_at)
      SELECT id, center_id,
             CASE WHEN TRIM(code) <> '' THEN code ELSE 'PROV-' || id END,
             name, contact_name, email, phone, address, notes, active, created_at
        FROM providers;
      DROP TABLE providers;
      ALTER TABLE providers_new RENAME TO providers;
    `);
    db.exec("CREATE INDEX IF NOT EXISTS idx_providers_active ON providers(active);");
  });
  try { rebuild(); } finally { db.pragma("foreign_keys = ON"); }
}

function migrateMaterialProvider(db: Database.Database) {
  const columns = db.prepare("PRAGMA table_info(materials)").all() as { name: string; notnull: number }[];
  const hasProvider = columns.some((c) => c.name === "provider_id");
  const codeColumn = columns.find((c) => c.name === "code");
  const codeNotNull = codeColumn?.notnull === 1;
  if (hasProvider && codeNotNull) {
    // Backfill old materials that no order linked to a provider.
    db.exec("UPDATE materials SET provider_id = (SELECT id FROM providers ORDER BY id LIMIT 1) WHERE provider_id IS NULL AND EXISTS (SELECT 1 FROM providers)");
    return;
  }

  // Materials now belong to one provider. The product code is required.
  // Old materials without an orders provider take the provider of their first order.
  db.pragma("foreign_keys = OFF");
  const rebuild = db.transaction(() => {
    db.exec(`
      CREATE TABLE materials_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
        provider_id INTEGER REFERENCES providers(id) ON DELETE SET NULL,
        code TEXT NOT NULL,
        name TEXT NOT NULL,
        unit TEXT NOT NULL DEFAULT 'uds',
        category TEXT NOT NULL DEFAULT '',
        min_stock INTEGER NOT NULL DEFAULT 0,
        stock_fabrica INTEGER NOT NULL DEFAULT 0,
        stock_empresa INTEGER NOT NULL DEFAULT 0,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (center_id, code)
      );
    `);
    const providerExpr = hasProvider
      ? "COALESCE(m.provider_id, (SELECT po.provider_id FROM purchase_orders po JOIN order_lines ol ON ol.order_id = po.id WHERE ol.material_id = m.id ORDER BY po.id LIMIT 1))"
      : "(SELECT po.provider_id FROM purchase_orders po JOIN order_lines ol ON ol.order_id = po.id WHERE ol.material_id = m.id ORDER BY po.id LIMIT 1)";
    db.exec(`
      INSERT INTO materials_new (id, center_id, provider_id, code, name, unit, category, min_stock, stock_fabrica, stock_empresa, active, created_at)
      SELECT m.id, m.center_id,
             ${providerExpr},
             CASE WHEN TRIM(m.code) <> '' THEN m.code ELSE 'MAT-' || m.id END,
             m.name, m.unit, m.category, m.min_stock, m.stock_fabrica, m.stock_empresa, m.active, m.created_at
        FROM materials m;
      DROP TABLE materials;
      ALTER TABLE materials_new RENAME TO materials;
    `);
    db.exec("CREATE INDEX IF NOT EXISTS idx_materials_provider ON materials(provider_id);");
  });
  try { rebuild(); } finally { db.pragma("foreign_keys = ON"); }
}

function seedLocations(db: Database.Database) {
  const insertSupport = db.prepare("INSERT OR IGNORE INTO supports (code, name, description) VALUES (?, ?, ?)");
  const supports: [string, string, string][] = [
    ["SOP-PAPELERA", "Papelera", "Papelera para bolsas de basura."],
    ["SOP-JABONERA", "Jabonera", "Dispensador de jabón."],
    ["SOP-PORTARROLLOS", "Portarrollos WC", "Soporte para rollos de papel WC."],
    ["SOP-SECAMANOS", "Dispensador secamanos", "Soporte para papel secamanos."],
    ["SOP-AMBIENTADOR", "Ambientador", "Ambientador de aire."]
  ];
  for (const s of supports) insertSupport.run(...s);

  const insertConsumable = db.prepare("INSERT OR IGNORE INTO consumable_types (code, name, description, unit) VALUES (?, ?, ?, ?)");
  const consumables: [string, string, string, string][] = [
    ["CONS-PAPEL-WC", "Papel WC", "Papel higiénico.", "uds"],
    ["CONS-PAPEL-SECAMANOS", "Papel secamanos", "Papel para secar las manos.", "paquetes"],
    ["CONS-BOLSA-BASURA", "Bolsa de basura", "Bolsa para la papelera.", "uds"],
    ["CONS-JABON", "Jabón", "Jabón para la jabonera.", "litros"]
  ];
  for (const c of consumables) insertConsumable.run(...c);

  const zoneCount = db.prepare("SELECT COUNT(*) AS total FROM zones").get() as { total: number };
  if (zoneCount.total > 0) return;

  const centro = db.prepare("SELECT id FROM centers WHERE code = 'CT-001'").get() as { id: number } | undefined;
  if (!centro) return;

  const insertZone = db.prepare("INSERT INTO zones (center_id, code, name, description) VALUES (?, ?, ?, ?)");
  const insertSubzone = db.prepare("INSERT INTO subzones (center_id, zone_id, code, name, description) VALUES (?, ?, ?, ?, ?)");
  const zoneDefs: [string, string, string, [string, string][]][] = [
    ["Z-OFI", "Oficinas", "Zona de oficinas.", [["OFI-1", "Oficina 1"], ["OFI-2", "Oficina 2"]]],
    ["Z-ASEO", "Aseos", "Zona de aseos.", [["ASEO-1", "Aseo planta baja"], ["ASEO-2", "Aseo primera planta"]]],
    ["Z-ALM", "Almacén", "Zona de almacén.", [["ALM-1", "Almacén principal"]]]
  ];
  const subzoneIds: Record<string, number> = {};
  for (const [zCode, zName, zDesc, subs] of zoneDefs) {
    const zoneId = insertZone.run(centro.id, zCode, zName, zDesc).lastInsertRowid as number;
    for (const [sCode, sName] of subs) {
      subzoneIds[sCode] = insertSubzone.run(centro.id, zoneId, sCode, sName, "").lastInsertRowid as number;
    }
  }

  const supportId = (code: string) =>
    (db.prepare("SELECT id FROM supports WHERE code = ?").get(code) as { id: number }).id;
  const consumableId = (code: string) =>
    (db.prepare("SELECT id FROM consumable_types WHERE code = ?").get(code) as { id: number }).id;

  const insertPoint = db.prepare(
    "INSERT INTO consumption_points (center_id, subzone_id, support_id, consumable_type_id, code, name, notes) VALUES (?, ?, ?, ?, ?, ?, ?)"
  );
  const points: [string, string, string, string, string][] = [
    ["ASEO-1", "SOP-PORTARROLLOS", "CONS-PAPEL-WC", "PC-001", "Portarrollos WC del aseo de planta baja"],
    ["ASEO-1", "SOP-PAPELERA", "CONS-BOLSA-BASURA", "PC-002", "Papelera del aseo de planta baja"],
    ["ASEO-1", "SOP-JABONERA", "CONS-JABON", "PC-003", "Jabonera del aseo de planta baja"],
    ["ASEO-2", "SOP-SECAMANOS", "CONS-PAPEL-SECAMANOS", "PC-004", "Secamanos de primera planta"],
    ["OFI-1", "SOP-PAPELERA", "CONS-BOLSA-BASURA", "PC-005", "Papelera de la oficina 1"]
  ];
  for (const [subCode, supCode, consCode, pointCode, pointName] of points) {
    insertPoint.run(centro.id, subzoneIds[subCode], supportId(supCode), consumableId(consCode), pointCode, pointName, "");
  }
}

function seedMachines(db: Database.Database) {
  const insertType = db.prepare("INSERT OR IGNORE INTO machine_types (code, name, description) VALUES (?, ?, ?)");
  const types: [string, string, string][] = [
    ["TM-ROTATIVA", "Rotativa", "Máquina rotativa de suelo."],
    ["TM-HIDRO", "Hidrolimpiadora", "Hidrolimpiadora de alta presión."],
    ["TM-FREGADORA", "Fregadora", "Fregadora de suelos."],
    ["TM-ASPIRADORA", "Aspiradora", "Aspiradora industrial."],
    ["TM-BARREDORA", "Barredora", "Barredora mecánica."]
  ];
  for (const t of types) insertType.run(...t);

  const insertState = db.prepare("INSERT OR IGNORE INTO machine_states (code, name, description, blocks_use) VALUES (?, ?, ?, ?)");
  const states: [string, string, string, number][] = [
    ["ACTIVA", "Activa", "Disponible para usar.", 0],
    ["EN_USO", "En uso", "Prestada a un usuario ahora.", 1],
    ["EN_MANTENIMIENTO", "En mantenimiento", "En revisión o reparación programada.", 1],
    ["AVERIADA", "Averiada", "Tiene una avería. No se puede usar.", 1],
    ["BAJA", "Baja", "Fuera de servicio.", 1]
  ];
  for (const s of states) insertState.run(...s);

  const machineCount = db.prepare("SELECT COUNT(*) AS total FROM machines").get() as { total: number };
  if (machineCount.total > 0) return;

  const centro = db.prepare("SELECT id FROM centers WHERE code = 'CT-001'").get() as { id: number } | undefined;
  if (!centro) return;
  const typeId = (code: string) => (db.prepare("SELECT id FROM machine_types WHERE code = ?").get(code) as { id: number }).id;
  const stateId = (code: string) => (db.prepare("SELECT id FROM machine_states WHERE code = ?").get(code) as { id: number }).id;
  const subzone = db.prepare("SELECT id FROM subzones WHERE center_id = ? AND code = 'ALM-1'").get(centro.id) as { id: number } | undefined;

  const insertMachine = db.prepare(
    `INSERT INTO machines (center_id, machine_type_id, status_id, subzone_id, code, brand, model, serial_number, use_notes, purchase_date, next_maintenance_date, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const m1 = insertMachine.run(centro.id, typeId("TM-HIDRO"), stateId("ACTIVA"), subzone?.id ?? null, "MAQ-001", "Kärcher", "HD 6/15 M", "KA-2021-8841", "Limpieza de suelos y exteriores", "2021-03-15", "", "Manguera y lanza en el armario del almacén.").lastInsertRowid as number;
  insertMachine.run(centro.id, typeId("TM-FREGADORA"), stateId("ACTIVA"), subzone?.id ?? null, "MAQ-002", "Comac", "Nova 55 B", "CO-2022-0317", "Fregado de pasillos y oficinas", "2022-06-01", "", "").lastInsertRowid as number;
  insertMachine.run(centro.id, typeId("TM-ROTATIVA"), stateId("EN_MANTENIMIENTO"), subzone?.id ?? null, "MAQ-003", "IPC", "Rotojet 165", "IP-2019-5520", "Pulido de suelos", "2019-09-20", "2026-07-01", "En revisión. No usar.").lastInsertRowid as number;

  // One closed example loan so the history screen shows real data.
  const usuario = db.prepare("SELECT id FROM users WHERE email = 'usuario@insumos.app'").get() as { id: number } | undefined;
  if (usuario) {
    db.prepare(
      `INSERT INTO machine_loans (machine_id, center_id, user_id, taken_at, returned_at, returned_by, checkout_answers, checkout_notes, return_answers, return_notes)
       VALUES (?, ?, ?, datetime('now', '-6 days'), datetime('now', '-6 days', '+3 hours'), ?, ?, ?, ?, ?)`
    ).run(
      m1, centro.id, usuario.id, usuario.id,
      JSON.stringify(["no", "si", "si", "si"]), "Sin daños. Accesorios completos.",
      JSON.stringify(["si", "si", "si", "no"]), "Devuelta sin daños. Le falta una limpieza rápida."
    );
  }
}

function seedTrainings(db: Database.Database) {
  const insert = db.prepare("INSERT OR IGNORE INTO training_types (code, name, category, description, validity_months) VALUES (?, ?, ?, ?, ?)");
  const types: [string, string, string, string, number | null][] = [
    ["FOR-PREV", "Prevención de riesgos laborales", "formacion", "Formación general de prevención de riesgos laborales.", 60],
    ["FOR-CARRETILLA", "Carnet de carretilla elevadora", "carnet", "Carnet para conducir carretillas elevadoras.", 60],
    ["FOR-PLATAFORMA", "Carnet de plataforma elevadora", "carnet", "Carnet para plataformas elevadoras.", 60],
    ["MED-ANUAL", "Revisión médica anual", "medica", "Revisión médica anual obligatoria.", 12]
  ];
  for (const t of types) insert.run(...t);

  const { total } = db.prepare("SELECT COUNT(*) AS total FROM operator_trainings").get() as { total: number };
  if (total > 0) return;
  const centros = db.prepare("SELECT id, code FROM centers ORDER BY id").all() as { id: number; code: string }[];
  const centro = centros.find((c) => c.code === "CT-001") ?? centros[0];
  if (!centro) return;
  const operator = db.prepare("SELECT id FROM operators WHERE center_id = ? ORDER BY id LIMIT 1").get(centro.id) as { id: number } | undefined;
  if (!operator) return;
  const typeId = (code: string) => (db.prepare("SELECT id FROM training_types WHERE code = ?").get(code) as { id: number }).id;
  const insertTarget = db.prepare("INSERT INTO operator_trainings (operator_id, training_type_id, completed_date, notes) VALUES (?, ?, ?, ?)");
  db.exec(`INSERT INTO operator_trainings (operator_id, training_type_id, completed_date, notes) SELECT ${operator.id}, id, date('now', '-58 months'), 'Ejemplo: prevención vigente.' FROM training_types WHERE code = 'FOR-PREV'`);
  db.exec(`INSERT INTO operator_trainings (operator_id, training_type_id, completed_date, notes) SELECT ${operator.id}, id, date('now', '-340 days'), 'Ejemplo: revisión médica que caduca pronto.' FROM training_types WHERE code = 'MED-ANUAL'`);
}

function seedDocumentTypes(db: Database.Database) {
  const insert = db.prepare("INSERT OR IGNORE INTO document_types (name) VALUES (?)");
  const names = [
    "Manual de maquinaria",
    "Ficha técnica",
    "Póster uso y mantenimiento",
    "Instrucción de trabajo",
    "Ficha de seguridad",
    "Manual de producto"
  ];
  for (const name of names) insert.run(name);
}

function seedHygiene(db: Database.Database) {
  const insertFreq = db.prepare("INSERT OR IGNORE INTO hygiene_frequencies (code, name, quantity, unit, sort_order) VALUES (?, ?, ?, ?, ?)");
  const freqs: [string, string, number, string, number][] = [
    ["d", "Diaria", 1, "dias", 10],
    ["2d", "Cada 2 días", 2, "dias", 20],
    ["3d", "Cada 3 días", 3, "dias", 30],
    ["s", "Semanal", 1, "semanas", 40],
    ["2s", "Cada 2 semanas (quincenal)", 2, "semanas", 50],
    ["m", "Mensual", 1, "meses", 60],
    ["2m", "Bimestral", 2, "meses", 70],
    ["3m", "Trimestral", 3, "meses", 80],
    ["4m", "Cuatrimestral", 4, "meses", 90],
    ["6m", "Semestral", 6, "meses", 100],
    ["8m", "Cada 8 meses", 8, "meses", 110],
    ["a", "Anual", 1, "anos", 120],
    ["2a", "Bianual", 2, "anos", 130],
    ["3a", "Cada 3 años", 3, "anos", 140],
    ["5a", "Cada 5 años", 5, "anos", 150]
  ];
  for (const f of freqs) insertFreq.run(...f);

  const { total } = db.prepare("SELECT COUNT(*) AS total FROM hygiene_tasks").get() as { total: number };
  if (total > 0) return;
  const centro = db.prepare("SELECT id FROM centers WHERE code = 'CT-001'").get() as { id: number } | undefined;
  if (!centro) return;
  const planId = db.prepare("INSERT INTO hygiene_plans (center_id, name, notes) VALUES (?, ?, ?)")
    .run(centro.id, "Plan de higiene (ejemplo)", "Este plan es de ejemplo. Sustitúyelo importando tu Excel.").lastInsertRowid as number;
  const freqId = (code: string) => (db.prepare("SELECT id FROM hygiene_frequencies WHERE code = ?").get(code) as { id: number }).id;
  const insertTask = db.prepare(
    "INSERT INTO hygiene_tasks (center_id, plan_id, frequency_id, shift, code, title, description, zone, subzone, zone_type, frequency_days, frequency_info, estimated_minutes, factor, auditable, start_date, last_date, notes, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  );
  const tasks: [string, string, string, string, string, string, number][] = [
    ["d", "manana", "TAR-001", "Limpieza de aseos", "Limpiar y desinfectar", "ASEO-1", 10],
    ["d", "manana", "TAR-002", "Vaciar papeleras", "", "Oficinas", 20],
    ["2d", "manana", "TAR-003", "Fregar suelos de pasillos", "", "Pasillos", 30],
    ["d", "tarde", "TAR-004", "Reponer consumibles", "Papel WC y jabón", "ASEO-1, ASEO-2", 10],
    ["s", "tarde", "TAR-005", "Limpieza profunda de vestuarios", "", "Vestuarios", 20],
    ["m", "tarde", "TAR-006", "Limpieza de cristales", "", "Oficinas", 30],
    ["3m", "noche", "TAR-007", "Desinfección profunda", "", "Todo el centro", 10],
    ["a", "noche", "TAR-008", "Revisión anual de higiene", "", "Todo el centro", 20]
  ];
  const exampleMeta: Record<string, { frequency_days: number; minutes: number }> = {
    "TAR-001": { frequency_days: 1, minutes: 20 },
    "TAR-002": { frequency_days: 1, minutes: 10 },
    "TAR-003": { frequency_days: 2, minutes: 15 },
    "TAR-004": { frequency_days: 1, minutes: 10 },
    "TAR-005": { frequency_days: 7, minutes: 45 },
    "TAR-006": { frequency_days: 30, minutes: 60 },
    "TAR-007": { frequency_days: 90, minutes: 120 },
    "TAR-008": { frequency_days: 365, minutes: 180 }
  };
  for (const [fc, shift, code, title, desc, zone, sort] of tasks) {
    const meta = exampleMeta[code] ?? { frequency_days: 0, minutes: 0 };
    insertTask.run(centro.id, planId, freqId(fc), shift, code, title, desc, zone, "", "", meta.frequency_days, "", meta.minutes, 1, 0, "", "", "Ejemplo", sort);
  }
}

function migrateHygieneEvidence(db: Database.Database) {
  const columns = db.prepare("PRAGMA table_info(hygiene_completions)").all() as { name: string }[];
  const names = new Set(columns.map((c) => c.name));
  const additions: [string, string][] = [
    ["photo", "TEXT NOT NULL DEFAULT ''"],
    ["signature", "TEXT NOT NULL DEFAULT ''"],
    ["zone_verified", "INTEGER NOT NULL DEFAULT 0"],
    ["zone_code", "TEXT NOT NULL DEFAULT ''"]
  ];
  for (const [name, type] of additions) {
    if (!names.has(name)) db.exec(`ALTER TABLE hygiene_completions ADD COLUMN ${name} ${type}`);
  }
}

function migrateHygieneOverrides(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS hygiene_day_overrides (
      task_id INTEGER NOT NULL REFERENCES hygiene_tasks(id) ON DELETE CASCADE,
      dia TEXT NOT NULL,
      incluido INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (task_id, dia)
    );
    CREATE INDEX IF NOT EXISTS idx_hygiene_overrides_dia ON hygiene_day_overrides(dia);
  `);
}

function migrateHygieneColumns(db: Database.Database) {
  const columns = db.prepare("PRAGMA table_info(hygiene_tasks)").all() as { name: string }[];
  const names = new Set(columns.map((c) => c.name));
  const additions: [string, string][] = [
    ["subzone", "TEXT NOT NULL DEFAULT ''"],
    ["element", "TEXT NOT NULL DEFAULT ''"],
    ["task_type", "TEXT NOT NULL DEFAULT ''"],
    ["zone_type", "TEXT NOT NULL DEFAULT ''"],
    ["frequency_days", "INTEGER NOT NULL DEFAULT 0"],
    ["frequency_info", "TEXT NOT NULL DEFAULT ''"],
    ["estimated_minutes", "REAL NOT NULL DEFAULT 0"],
    ["factor", "REAL NOT NULL DEFAULT 1"],
    ["auditable", "INTEGER NOT NULL DEFAULT 0"],
    ["start_date", "TEXT NOT NULL DEFAULT ''"],
    ["last_date", "TEXT NOT NULL DEFAULT ''"]
  ];
  for (const [name, type] of additions) {
    if (!names.has(name)) db.exec(`ALTER TABLE hygiene_tasks ADD COLUMN ${name} ${type}`);
  }
}

function migrateMachineQuestions(db: Database.Database) {
  const columns = db.prepare("PRAGMA table_info(machines)").all() as { name: string }[];
  const names = new Set(columns.map((column) => column.name));
  if (!names.has("checkout_questions")) {
    db.exec("ALTER TABLE machines ADD COLUMN checkout_questions TEXT NOT NULL DEFAULT '[]'");
  }
  if (!names.has("return_questions")) {
    db.exec("ALTER TABLE machines ADD COLUMN return_questions TEXT NOT NULL DEFAULT '[]'");
  }
}

/** Materials can be normal material, PPE (epi) or work clothes (ropa). */
function migrateMaterialKind(db: Database.Database) {
  const columns = db.prepare("PRAGMA table_info(materials)").all() as { name: string }[];
  if (!columns.some((column) => column.name === "kind")) {
    db.exec("ALTER TABLE materials ADD COLUMN kind TEXT NOT NULL DEFAULT 'material'");
  }
}

/** Optional price per unit of each material. */
function migrateMaterialPrice(db: Database.Database) {
  const columns = db.prepare("PRAGMA table_info(materials)").all() as { name: string }[];
  if (!columns.some((column) => column.name === "price")) {
    db.exec("ALTER TABLE materials ADD COLUMN price REAL");
  }
}

/** Consumption points link to a stock material, and each consumption is saved. */
function migrateConsumptionLog(db: Database.Database) {
  const columns = db.prepare("PRAGMA table_info(consumption_points)").all() as { name: string }[];
  if (!columns.some((column) => column.name === "material_id")) {
    db.exec("ALTER TABLE consumption_points ADD COLUMN material_id INTEGER REFERENCES materials(id) ON DELETE SET NULL");
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS consumption_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      point_id INTEGER NOT NULL REFERENCES consumption_points(id) ON DELETE CASCADE,
      center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
      material_id INTEGER REFERENCES materials(id) ON DELETE SET NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_consumption_log_point ON consumption_log(point_id);
    CREATE INDEX IF NOT EXISTS idx_consumption_log_center ON consumption_log(center_id);
    CREATE INDEX IF NOT EXISTS idx_consumption_log_date ON consumption_log(created_at);
  `);
  const logColumns = db.prepare("PRAGMA table_info(consumption_log)").all() as { name: string }[];
  if (!logColumns.some((column) => column.name === "destination")) {
    db.exec("ALTER TABLE consumption_log ADD COLUMN destination TEXT NOT NULL DEFAULT 'fabrica'");
  }
}

/** Example PPE and work clothes in the demo center, ordered from its provider. */
function seedEquipment(db: Database.Database) {
  const existing = db.prepare("SELECT COUNT(*) AS total FROM materials WHERE kind IN ('epi','ropa')").get() as { total: number };
  if (existing.total > 0) return;
  const centro = db.prepare("SELECT id FROM centers WHERE code = 'CT-001'").get() as { id: number } | undefined;
  const provider = db.prepare("SELECT id FROM providers WHERE active = 1 ORDER BY id LIMIT 1").get() as { id: number } | undefined;
  if (!centro || !provider) return;
  const admin = db.prepare("SELECT id FROM users WHERE email = 'admin@insumos.app'").get() as { id: number } | undefined;
  const items: [string, string, string, string, string, number, number][] = [
    ["epi", "EPI-001", "Guantes de nitrilo", "pares", "EPI", 10, 20],
    ["epi", "EPI-002", "Casco de seguridad", "uds", "EPI", 3, 6],
    ["ropa", "ROPA-001", "Polo de trabajo", "uds", "Ropa de trabajo", 5, 12],
    ["ropa", "ROPA-002", "Pantalón de trabajo", "uds", "Ropa de trabajo", 5, 10],
    ["ropa", "ROPA-003", "Botas de seguridad", "pares", "Ropa de trabajo", 4, 8]
  ];
  const insertMaterial = db.prepare(
    "INSERT INTO materials (center_id, provider_id, code, name, unit, category, kind, min_stock, stock_fabrica, stock_empresa, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1)"
  );
  const insertMovement = db.prepare(
    "INSERT INTO stock_movements (center_id, material_id, destination, type, quantity, note, user_id) VALUES (?, ?, 'fabrica', 'entrada', ?, 'Stock inicial de equipación', ?)"
  );
  for (const [kind, code, name, unit, category, minStock, stock] of items) {
    const id = insertMaterial.run(centro.id, provider.id, code, name, unit, category, kind, minStock, stock).lastInsertRowid as number;
    insertMovement.run(centro.id, id, stock, admin?.id ?? null);
  }
}

/** Give every machine a first status record, so the history is not empty. */
function backfillMachineStatusLog(db: Database.Database) {
  db.exec(`
    INSERT INTO machine_status_log (machine_id, center_id, status_id, status_name, note, created_at)
    SELECT m.id, m.center_id, m.status_id, s.name, 'Situación inicial', m.created_at
      FROM machines m
      JOIN machine_states s ON s.id = m.status_id
     WHERE NOT EXISTS (SELECT 1 FROM machine_status_log l WHERE l.machine_id = m.id)
  `);
}

function migrateUserCenters(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS user_centers (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
      PRIMARY KEY (user_id, center_id)
    );
  `);
  const legacy = db.prepare("SELECT id, center_id FROM users WHERE center_id IS NOT NULL").all() as {
    id: number;
    center_id: number;
  }[];
  const insert = db.prepare("INSERT OR IGNORE INTO user_centers (user_id, center_id) VALUES (?, ?)");
  for (const row of legacy) insert.run(row.id, row.center_id);
}

/**
 * Global product catalog shared by all centers.
 * Each center keeps its row in materials (stock, minimum, habitual provider)
 * and links to a global product. Providers offer products with a price.
 */
function migrateProductCatalog(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT 'uds',
      category TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL DEFAULT 'material' CHECK (kind IN ('material','epi','ropa')),
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS product_providers (
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      provider_id INTEGER NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
      price REAL,
      lead_days INTEGER NOT NULL DEFAULT 0,
      supplier_ref TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (product_id, provider_id)
    );
    CREATE TABLE IF NOT EXISTS product_price_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      provider_id INTEGER NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
      price REAL NOT NULL,
      order_id INTEGER REFERENCES purchase_orders(id) ON DELETE SET NULL,
      recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS stock_counts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
      material_id INTEGER NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
      destination TEXT NOT NULL CHECK (destination IN ('fabrica','empresa')),
      previous INTEGER NOT NULL DEFAULT 0,
      counted INTEGER NOT NULL DEFAULT 0,
      difference INTEGER NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT '',
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS stock_lots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
      material_id INTEGER NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
      lot TEXT NOT NULL DEFAULT '',
      expires_on TEXT NOT NULL DEFAULT '',
      quantity INTEGER NOT NULL DEFAULT 0,
      destination TEXT NOT NULL DEFAULT 'fabrica' CHECK (destination IN ('fabrica','empresa')),
      note TEXT NOT NULL DEFAULT '',
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_product_providers_provider ON product_providers(provider_id);
    CREATE INDEX IF NOT EXISTS idx_price_history_product ON product_price_history(product_id);
    CREATE INDEX IF NOT EXISTS idx_stock_counts_center ON stock_counts(center_id);
    CREATE INDEX IF NOT EXISTS idx_stock_lots_expires ON stock_lots(expires_on);
  `);

  const materialColumns = db.prepare("PRAGMA table_info(materials)").all() as { name: string }[];
  if (!materialColumns.some((c) => c.name === "product_id")) {
    db.exec("ALTER TABLE materials ADD COLUMN product_id INTEGER REFERENCES products(id) ON DELETE SET NULL");
  }
  const orderColumns = db.prepare("PRAGMA table_info(purchase_orders)").all() as { name: string }[];
  const orderAdditions: [string, string][] = [
    ["expected_date", "TEXT NOT NULL DEFAULT ''"],
    ["confirmed_at", "TEXT NOT NULL DEFAULT ''"],
    ["confirmed_by", "INTEGER REFERENCES users(id) ON DELETE SET NULL"],
    ["albaran", "TEXT NOT NULL DEFAULT ''"],
    ["albaran_photo", "TEXT NOT NULL DEFAULT ''"]
  ];
  for (const [name, type] of orderAdditions) {
    if (!orderColumns.some((c) => c.name === name)) db.exec(`ALTER TABLE purchase_orders ADD COLUMN ${name} ${type}`);
  }
  const lineColumns = db.prepare("PRAGMA table_info(order_lines)").all() as { name: string }[];
  if (!lineColumns.some((c) => c.name === "unit_price")) {
    db.exec("ALTER TABLE order_lines ADD COLUMN unit_price REAL");
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_materials_product ON materials(product_id);");
  syncProductsFromMaterials(db);
}

/** Link every material row to its global product and seed provider offers. */
function syncProductsFromMaterials(db: Database.Database) {
  const rows = db.prepare(
    `SELECT m.id, m.code, m.name, m.unit, m.category, m.kind, m.provider_id, m.price,
            COALESCE(c.code, '') AS center_code
       FROM materials m LEFT JOIN centers c ON c.id = m.center_id
      WHERE m.product_id IS NULL ORDER BY m.id`
  ).all() as { id: number; code: string; name: string; unit: string; category: string; kind: string; provider_id: number | null; price: number | null; center_code: string }[];
  if (rows.length === 0) return;
  const run = db.transaction(() => {
    const findByCode = db.prepare("SELECT id FROM products WHERE UPPER(code) = UPPER(?)");
    const insertProduct = db.prepare("INSERT INTO products (code, name, unit, category, kind, active) VALUES (?, ?, ?, ?, ?, 1)");
    const link = db.prepare("UPDATE materials SET product_id = ? WHERE id = ?");
    const offer = db.prepare("INSERT OR IGNORE INTO product_providers (product_id, provider_id, price) VALUES (?, ?, ?)");
    for (const row of rows) {
      let code = row.code.trim() || `MAT-${row.id}`;
      let existing = findByCode.get(code) as { id: number } | undefined;
      if (existing && row.center_code) {
        // Same code in another center with a different product: keep both.
        const other = db.prepare("SELECT name FROM products WHERE id = ?").get(existing.id) as { name: string } | undefined;
        if (other && other.name.trim().toLowerCase() !== row.name.trim().toLowerCase()) {
          code = `${code}-${row.center_code.replace(/[^A-Za-z0-9]+/g, "").slice(0, 6) || row.id}`.toUpperCase();
          existing = findByCode.get(code) as { id: number } | undefined;
        }
      }
      const productId = existing?.id ?? Number(insertProduct.run(code.toUpperCase(), row.name, row.unit || "uds", row.category || "", row.kind || "material").lastInsertRowid);
      link.run(productId, row.id);
      if (row.provider_id) offer.run(productId, row.provider_id, row.price);
    }
  });
  run();
}

const globalForDb = globalThis as unknown as { __insumosDb?: Database.Database };

function createDb(): Database.Database {
  const dataDir = path.join(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  const db = new Database(path.join(dataDir, "app.db"));
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  migrateSharedProviders(db);
  migrateProviderCodeRequired(db);
  migrateMaterialProvider(db);
  db.exec("CREATE INDEX IF NOT EXISTS idx_materials_provider ON materials(provider_id);");
  migrateUserCenters(db);
  migrateHygieneColumns(db);
  migrateHygieneOverrides(db);
  migrateHygieneEvidence(db);
  migrateMachineQuestions(db);
  migrateMaterialKind(db);
  migrateMaterialPrice(db);
  migrateConsumptionLog(db);
  migrateProductCatalog(db);
  seed(db);
  seedInventory(db);
  seedLocations(db);
  seedMachines(db);
  backfillMachineStatusLog(db);
  seedTrainings(db);
  seedHygiene(db);
  seedDocumentTypes(db);
  seedEquipment(db);
  syncProductsFromMaterials(db);
  return db;
}

export const db: Database.Database = globalForDb.__insumosDb ?? (globalForDb.__insumosDb = createDb());
