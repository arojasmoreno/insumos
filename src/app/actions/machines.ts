"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import fs from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fail, text, intValue, resolveCenter, canAccessCenter } from "@/lib/inventory";
import { saveMachinePhotoAsync, deleteMachinePhotoFile, MACHINE_PHOTO_DIR, getMachine, machineQuestions } from "@/lib/machines";
import { logActivity } from "@/lib/activity";
import { CHECKOUT_QUESTIONS, RETURN_QUESTIONS, parseQuestions } from "@/lib/types";
import type { AnswerPair } from "@/lib/types";

function activeFlag(formData: FormData): number {
  return formData.get("active") ? 1 : 0;
}

function revalidateMachines() {
  revalidatePath("/control-maquinaria");
  revalidatePath("/maquinas");
  revalidatePath("/historial-maquinas");
  revalidatePath("/tipos-maquina");
  revalidatePath("/estados-maquina");
}

function parseAnswers(formData: FormData, errorPath: string, questions: string[]): AnswerPair[] {
  const answers: AnswerPair[] = [];
  for (let i = 0; i < questions.length; i++) {
    const value = String(formData.get(`q${i}`) ?? "").trim();
    if (value !== "si" && value !== "no") fail(errorPath, `Debes responder a todas las preguntas. Falta: ${questions[i]}`);
    answers.push({ q: questions[i], a: value });
  }
  return answers;
}

/** Save one row of the machine status history. */
function logStatus(machineId: number, centerId: number, statusId: number, userId: number, note: string) {
  const state = db.prepare("SELECT name FROM machine_states WHERE id = ?").get(statusId) as { name: string } | undefined;
  db.prepare(
    "INSERT INTO machine_status_log (machine_id, center_id, status_id, status_name, note, user_id) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(machineId, centerId, statusId, state?.name ?? "", note, userId);
}

/** Questions written one per line, for the questionnaire form. */
function readQuestionList(formData: FormData, key: string, errorPath: string, label: string): string[] {
  const list = String(formData.get(key) ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (list.length === 0) fail(errorPath, `Escribe al menos una pregunta para ${label}.`);
  if (list.length > 10) fail(errorPath, "Puedes poner como máximo 10 preguntas en cada lista.");
  if (list.some((question) => question.length > 250)) fail(errorPath, "Cada pregunta debe tener 250 letras o menos.");
  return list;
}

function readStateId(formData: FormData, errorPath: string, label = "situación"): number {
  const id = intValue(formData, "status_id", 0);
  if (!id) fail(errorPath, `Debes indicar la ${label}.`);
  const row = db.prepare("SELECT id, blocks_use, active FROM machine_states WHERE id = ?").get(id) as
    | { id: number; blocks_use: number; active: number }
    | undefined;
  if (!row) fail(errorPath, "La situación indicada no existe.");
  if (!row.active) fail(errorPath, "La situación indicada ya no está activa.");
  return id;
}

function readTypeId(formData: FormData, errorPath: string): number {
  const id = intValue(formData, "machine_type_id", 0);
  if (!id) fail(errorPath, "Debes indicar el tipo de maquinaria.");
  const row = db.prepare("SELECT id FROM machine_types WHERE id = ?").get(id) as { id: number } | undefined;
  if (!row) fail(errorPath, "El tipo de maquinaria indicado no existe.");
  return id;
}

function readSubzone(formData: FormData, centerId: number, errorPath: string): number | null {
  const id = intValue(formData, "subzone_id", 0);
  if (!id) return null;
  const row = db.prepare("SELECT id, center_id FROM subzones WHERE id = ?").get(id) as
    | { id: number; center_id: number }
    | undefined;
  if (!row) fail(errorPath, "La subzona indicada no existe.");
  if (row.center_id !== centerId) fail(errorPath, "La subzona no pertenece a este centro.");
  return id;
}

function readPhoto(formData: FormData): File | null {
  const file = formData.get("photo");
  if (file instanceof File && file.size > 0) return file;
  return null;
}

// ---------- Machine types (shared) ----------
export async function createMachineTypeAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/tipos-maquina", "No tienes permiso para crear tipos de maquinaria.");
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!code) fail("/tipos-maquina/nuevo", "El código del tipo de maquinaria es obligatorio.");
  if (!name) fail("/tipos-maquina/nuevo", "El nombre del tipo de maquinaria es obligatorio.");
  const dup = db.prepare("SELECT id FROM machine_types WHERE UPPER(code) = ?").get(code);
  if (dup) fail("/tipos-maquina/nuevo", `Ya existe un tipo de maquinaria con el código ${code}.`);
  db.prepare("INSERT INTO machine_types (code, name, description, active) VALUES (?, ?, ?, ?)")
    .run(code, name, text(formData, "description"), activeFlag(formData));
  revalidateMachines();
  redirect("/control-maquinaria?tab=tipos&ok=" + encodeURIComponent("Tipo de maquinaria creado. Lo ven todos los centros."));
}

export async function updateMachineTypeAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/tipos-maquina", "No tienes permiso para editar tipos de maquinaria.");
  const id = intValue(formData, "id", 0);
  const existing = db.prepare("SELECT id FROM machine_types WHERE id = ?").get(id) as { id: number } | undefined;
  if (!existing) fail("/tipos-maquina", "Tipo de maquinaria no encontrado.");
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!code) fail(`/tipos-maquina/${id}/editar`, "El código del tipo de maquinaria es obligatorio.");
  if (!name) fail(`/tipos-maquina/${id}/editar`, "El nombre del tipo de maquinaria es obligatorio.");
  const dup = db.prepare("SELECT id FROM machine_types WHERE UPPER(code) = ? AND id <> ?").get(code, id);
  if (dup) fail(`/tipos-maquina/${id}/editar`, `Ya existe otro tipo de maquinaria con el código ${code}.`);
  db.prepare("UPDATE machine_types SET code = ?, name = ?, description = ?, active = ? WHERE id = ?")
    .run(code, name, text(formData, "description"), activeFlag(formData), id);
  revalidateMachines();
  redirect("/control-maquinaria?tab=tipos&ok=" + encodeURIComponent("Tipo de maquinaria actualizado."));
}

export async function deleteMachineTypeAction(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") fail("/tipos-maquina", "Solo un administrador puede borrar tipos de maquinaria.");
  const id = intValue(formData, "id", 0);
  const used = db.prepare("SELECT COUNT(*) AS total FROM machines WHERE machine_type_id = ?").get(id) as { total: number };
  if (used.total > 0) fail("/tipos-maquina", "No se puede borrar: ya hay máquinas con este tipo. Déjalo inactivo.");
  db.prepare("DELETE FROM machine_types WHERE id = ?").run(id);
  revalidateMachines();
  redirect("/control-maquinaria?tab=tipos&ok=" + encodeURIComponent("Tipo de maquinaria borrado."));
}

// ---------- Machine states (shared) ----------
export async function createMachineStateAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/estados-maquina", "No tienes permiso para crear situaciones.");
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!code) fail("/estados-maquina/nuevo", "El código de la situación es obligatorio.");
  if (!name) fail("/estados-maquina/nuevo", "El nombre de la situación es obligatorio.");
  const dup = db.prepare("SELECT id FROM machine_states WHERE UPPER(code) = ?").get(code);
  if (dup) fail("/estados-maquina/nuevo", `Ya existe una situación con el código ${code}.`);
  db.prepare("INSERT INTO machine_states (code, name, description, blocks_use, active) VALUES (?, ?, ?, ?, ?)")
    .run(code, name, text(formData, "description"), formData.get("blocks_use") ? 1 : 0, activeFlag(formData));
  revalidateMachines();
  redirect("/control-maquinaria?tab=situaciones&ok=" + encodeURIComponent("Situación creada. La ven todos los centros."));
}

export async function updateMachineStateAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/estados-maquina", "No tienes permiso para editar situaciones.");
  const id = intValue(formData, "id", 0);
  const existing = db.prepare("SELECT id FROM machine_states WHERE id = ?").get(id) as { id: number } | undefined;
  if (!existing) fail("/estados-maquina", "Situación no encontrada.");
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!code) fail(`/estados-maquina/${id}/editar`, "El código de la situación es obligatorio.");
  if (!name) fail(`/estados-maquina/${id}/editar`, "El nombre de la situación es obligatorio.");
  const dup = db.prepare("SELECT id FROM machine_states WHERE UPPER(code) = ? AND id <> ?").get(code, id);
  if (dup) fail(`/estados-maquina/${id}/editar`, `Ya existe otra situación con el código ${code}.`);
  db.prepare("UPDATE machine_states SET code = ?, name = ?, description = ?, blocks_use = ?, active = ? WHERE id = ?")
    .run(code, name, text(formData, "description"), formData.get("blocks_use") ? 1 : 0, activeFlag(formData), id);
  revalidateMachines();
  redirect("/control-maquinaria?tab=situaciones&ok=" + encodeURIComponent("Situación actualizada."));
}

export async function deleteMachineStateAction(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "admin") fail("/estados-maquina", "Solo un administrador puede borrar situaciones.");
  const id = intValue(formData, "id", 0);
  const used = db.prepare("SELECT COUNT(*) AS total FROM machines WHERE status_id = ?").get(id) as { total: number };
  if (used.total > 0) fail("/estados-maquina", "No se puede borrar: ya hay máquinas con esta situación. Déjala inactiva.");
  db.prepare("DELETE FROM machine_states WHERE id = ?").run(id);
  revalidateMachines();
  redirect("/control-maquinaria?tab=situaciones&ok=" + encodeURIComponent("Situación borrada."));
}

// ---------- Machines (per center) ----------
export async function createMachineAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/maquinas", "No tienes permiso para crear máquinas.");
  const errorPath = "/maquinas/nueva";
  const centerId = resolveCenter(user, intValue(formData, "center_id", 0) || null, errorPath);
  const typeId = readTypeId(formData, errorPath);
  const statusId = readStateId(formData, errorPath);
  const subzoneId = readSubzone(formData, centerId, errorPath);
  const code = text(formData, "code").toUpperCase();
  if (!code) fail(errorPath, "El código de la máquina es obligatorio.");
  const dup = db.prepare("SELECT id FROM machines WHERE center_id = ? AND UPPER(code) = ?").get(centerId, code);
  if (dup) fail(errorPath, `Ya existe una máquina con el código ${code} en este centro.`);

  const station = db.prepare("SELECT code FROM machine_states WHERE id = ?").get(statusId) as { code: string };
  if (station.code === "EN_USO") fail(errorPath, "Una máquina nueva no puede estar «En uso». Cógela con el botón Coger.");

  const info = db.transaction(() => {
    const id = db.prepare(
      `INSERT INTO machines (center_id, machine_type_id, status_id, subzone_id, code, brand, model, serial_number, use_notes, photo_path, purchase_date, next_maintenance_date, notes, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?)`
    ).run(centerId, typeId, statusId, subzoneId, code, text(formData, "brand"), text(formData, "model"),
      text(formData, "serial_number"), text(formData, "use_notes"), text(formData, "purchase_date"),
      text(formData, "next_maintenance_date"), text(formData, "notes"), activeFlag(formData)).lastInsertRowid as number;
    return id;
  })();
  logStatus(info, centerId, statusId, user.id, "Alta de la máquina");

  const photo = readPhoto(formData);
  if (photo) {
    const fileName = await saveMachinePhotoAsync(photo, info);
    db.prepare("UPDATE machines SET photo_path = ? WHERE id = ?").run(fileName, info);
  }
  revalidateMachines();
  redirect("/control-maquinaria?tab=maquinaria&ok=" + encodeURIComponent(`Máquina ${code} creada.`));
}

export async function updateMachineAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/maquinas", "No tienes permiso para editar máquinas.");
  const id = intValue(formData, "id", 0);
  const existing = getMachine(id);
  if (!existing) fail("/maquinas", "Máquina no encontrada.");
  if (!canAccessCenter(user, existing.center_id)) fail("/maquinas", "Esta máquina no pertenece a tu centro.");
  const errorPath = `/maquinas/${id}/editar`;
  const centerId = user.role === "admin" ? (intValue(formData, "center_id", 0) || existing.center_id) : existing.center_id;
  if (centerId !== existing.center_id && existing.open_loan_at) {
    fail(errorPath, "No puedes mover la máquina a otro centro mientras está prestada. Devuélvela primero.");
  }
  const typeId = readTypeId(formData, errorPath);
  const statusId = readStateId(formData, errorPath);
  const subzoneId = readSubzone(formData, centerId, errorPath);
  const code = text(formData, "code").toUpperCase();
  if (!code) fail(errorPath, "El código de la máquina es obligatorio.");
  const dup = db.prepare("SELECT id FROM machines WHERE center_id = ? AND UPPER(code) = ? AND id <> ?").get(centerId, code, id);
  if (dup) fail(errorPath, `Ya existe otra máquina con el código ${code} en este centro.`);

  let photoPath = existing.photo_path;
  const photo = readPhoto(formData);
  const removePhoto = formData.get("remove_photo") === "1";

  db.prepare(
    `UPDATE machines SET center_id = ?, machine_type_id = ?, status_id = ?, subzone_id = ?, code = ?, brand = ?, model = ?, serial_number = ?,
       use_notes = ?, purchase_date = ?, next_maintenance_date = ?, notes = ?, active = ? WHERE id = ?`
  ).run(centerId, typeId, statusId, subzoneId, code, text(formData, "brand"), text(formData, "model"),
    text(formData, "serial_number"), text(formData, "use_notes"), text(formData, "purchase_date"),
    text(formData, "next_maintenance_date"), text(formData, "notes"), activeFlag(formData), id);
  if (statusId !== existing.status_id) {
    logStatus(id, centerId, statusId, user.id, "Cambio de situación");
  }

  if (removePhoto && !photo) {
    deleteMachinePhotoFile(photoPath);
    photoPath = "";
  } else if (photo) {
    const fileName = await saveMachinePhotoAsync(photo, id);
    if (photoPath) deleteMachinePhotoFile(photoPath);
    photoPath = fileName;
  }
  db.prepare("UPDATE machines SET photo_path = ? WHERE id = ?").run(photoPath, id);

  revalidateMachines();
  redirect(`/maquinas/${id}?ok=` + encodeURIComponent("Máquina actualizada."));
}

export async function deleteMachineAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/maquinas", "No tienes permiso para borrar máquinas.");
  const id = intValue(formData, "id", 0);
  const existing = getMachine(id);
  if (!existing) fail("/maquinas", "Máquina no encontrada.");
  if (!canAccessCenter(user, existing.center_id)) fail("/maquinas", "Esta máquina no pertenece a tu centro.");
  if (existing.open_loan_at) fail("/maquinas", "No se puede borrar: la máquina está prestada. Devuélvela primero.");
  const loans = db.prepare("SELECT COUNT(*) AS total FROM machine_loans WHERE machine_id = ?").get(id) as { total: number };
  if (loans.total > 0) fail("/maquinas", "No se puede borrar: la máquina tiene historial. Déjala inactiva.");
  deleteMachinePhotoFile(existing.photo_path);
  db.prepare("DELETE FROM machines WHERE id = ?").run(id);
  revalidateMachines();
  redirect("/control-maquinaria?tab=maquinaria&ok=" + encodeURIComponent("Máquina borrada."));
}

// ---------- Take out / return ----------
export async function checkoutMachineAction(formData: FormData) {
  const user = await requireUser();
  const id = intValue(formData, "id", 0);
  const errorPath = `/maquinas/${id}/coger`;
  const machine = getMachine(id);
  if (!machine) fail("/maquinas", "Máquina no encontrada.");
  if (!machine.active) fail(errorPath, "La máquina está inactiva. No se puede coger.");
  if (!canAccessCenter(user, machine.center_id)) fail(errorPath, "Esta máquina no pertenece a tu centro.");
  if (machine.open_loan_at) fail(errorPath, `La máquina ya está prestada a ${machine.open_loan_user ?? "otro usuario"}.`);
  const state = db.prepare("SELECT code, blocks_use FROM machine_states WHERE id = ?").get(machine.status_id) as
    | { code: string; blocks_use: number }
    | undefined;
  if (!state) fail(errorPath, "La situación indicada no existe.");
  if (state.code === "EN_USO") fail(errorPath, "La máquina ya está en uso.");
  if (state.blocks_use === 1) fail(errorPath, `No se puede coger: la máquina está «${machine.status_name ?? state.code}».`);
  const answers = parseAnswers(formData, errorPath, CHECKOUT_QUESTIONS);
  const inUseState = db.prepare("SELECT id FROM machine_states WHERE code = 'EN_USO'").get() as { id: number } | undefined;
  if (!inUseState) fail(errorPath, "Falta la situación «En uso». Pide a un administrador que la cree.");

  const run = db.transaction(() => {
    db.prepare(
      "INSERT INTO machine_loans (machine_id, center_id, user_id, checkout_answers, checkout_notes) VALUES (?, ?, ?, ?, ?)"
    ).run(id, machine.center_id, user.id, JSON.stringify(answers), text(formData, "notes"));
    db.prepare("UPDATE machines SET status_id = ? WHERE id = ?").run(inUseState.id, id);
  });
  run();
  logStatus(id, machine.center_id, inUseState.id, user.id, "Máquina cogida");
  revalidateMachines();
  redirect(`/maquinas/${id}?ok=` + encodeURIComponent("Máquina cogida. Queda registrada en el histórico."));
}

export async function returnMachineAction(formData: FormData) {
  const user = await requireUser();
  const loanId = intValue(formData, "loan_id", 0);
  const machineId = intValue(formData, "machine_id", 0);
  const errorPath = `/maquinas/${machineId}`;
  if (!loanId || !machineId) fail("/maquinas", "Faltan los datos de la máquina.");
  const machine = getMachine(machineId);
  if (!machine) fail("/maquinas", "Máquina no encontrada.");
  if (!canAccessCenter(user, machine.center_id)) fail(errorPath, "Esta máquina no pertenece a tu centro.");
  const loan = db.prepare("SELECT * FROM machine_loans WHERE id = ? AND machine_id = ? AND returned_at IS NULL").get(loanId, machineId) as
    | { id: number; user_id: number | null }
    | undefined;
  if (!loan) fail(errorPath, "Esta máquina no está prestada ahora.");
  const answers = parseAnswers(formData, errorPath, RETURN_QUESTIONS);
  const notes = text(formData, "notes");
  const hasDamage = answers[0]?.a === "no" || answers[answers.length - 1]?.a === "si";

  const run = db.transaction(() => {
    db.prepare(
      "UPDATE machine_loans SET returned_at = datetime('now'), returned_by = ?, return_answers = ?, return_notes = ? WHERE id = ?"
    ).run(user.id, JSON.stringify(answers), notes, loanId);
    if (hasDamage) {
      const broken = db.prepare("SELECT id FROM machine_states WHERE code = 'AVERIADA'").get() as { id: number } | undefined;
      if (broken) {
        db.prepare("UPDATE machines SET status_id = ?, notes = CASE WHEN TRIM(notes) = '' THEN ? ELSE notes || ' | ' || ? END WHERE id = ?")
          .run(broken.id, `Avería al devolver (${answers.join(", ")}). ${notes}`, `Avería al devolver. ${notes}`, machineId);
      } else {
        db.prepare("UPDATE machines SET notes = CASE WHEN TRIM(notes) = '' THEN ? ELSE notes || ' | ' || ? END WHERE id = ?")
          .run(`Avería al devolver. ${notes}`, `Avería al devolver. ${notes}`, machineId);
      }
    } else {
      const free = db.prepare("SELECT id FROM machine_states WHERE code = 'ACTIVA'").get() as { id: number } | undefined;
      if (free) db.prepare("UPDATE machines SET status_id = ? WHERE id = ?").run(free.id, machineId);
    }
  });
  run();
  const after = db.prepare("SELECT status_id FROM machines WHERE id = ?").get(machineId) as { status_id: number } | undefined;
  if (after) logStatus(machineId, machine.center_id, after.status_id, user.id, "Máquina devuelta");
  revalidateMachines();
  redirect(`/maquinas/${machineId}?ok=` + encodeURIComponent(hasDamage ? "Máquina devuelta. Queda marcada como averiada. Revisa el aviso." : "Máquina devuelta. Queda registrada en el histórico."));
}

export async function removeMachinePhotoAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/maquinas", "No tienes permiso para cambiar fotos.");
  const id = intValue(formData, "id", 0);
  const existing = getMachine(id);
  if (!existing) fail("/maquinas", "Máquina no encontrada.");
  if (!canAccessCenter(user, existing.center_id)) fail("/maquinas", "Esta máquina no pertenece a tu centro.");
  deleteMachinePhotoFile(existing.photo_path);
  db.prepare("UPDATE machines SET photo_path = '' WHERE id = ?").run(id);
  revalidateMachines();
  redirect(`/maquinas/${id}?ok=` + encodeURIComponent("Foto borrada."));
}

// ---------- Questionnaire of a machine ----------
export async function saveMachineQuestionsAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/control-maquinaria?tab=maquinaria", "No tienes permiso para cambiar cuestionarios.");
  const id = intValue(formData, "id", 0);
  const machine = getMachine(id);
  if (!machine) fail("/control-maquinaria?tab=maquinaria", "Máquina no encontrada.");
  if (!canAccessCenter(user, machine.center_id)) fail("/control-maquinaria?tab=maquinaria", "Esta máquina no pertenece a tu centro.");
  const errorPath = `/maquinas/${id}/cuestionario`;
  const checkout = readQuestionList(formData, "checkout", errorPath, "coger la máquina");
  const ret = readQuestionList(formData, "return", errorPath, "devolver la máquina");
  db.prepare("UPDATE machines SET checkout_questions = ?, return_questions = ? WHERE id = ?")
    .run(JSON.stringify(checkout), JSON.stringify(ret), id);
  revalidateMachines();
  redirect(`${errorPath}?ok=` + encodeURIComponent("Cuestionario guardado."));
}

/** Copy the questionnaire of another machine, e.g. a similar one. */
export async function copyMachineQuestionsAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/control-maquinaria?tab=maquinaria", "No tienes permiso para cambiar cuestionarios.");
  const id = intValue(formData, "id", 0);
  const sourceId = intValue(formData, "source_id", 0);
  const target = getMachine(id);
  if (!target) fail("/control-maquinaria?tab=maquinaria", "Máquina no encontrada.");
  if (!canAccessCenter(user, target.center_id)) fail("/control-maquinaria?tab=maquinaria", "Esta máquina no pertenece a tu centro.");
  const errorPath = `/maquinas/${id}/cuestionario`;
  if (!sourceId) fail(errorPath, "Elige la máquina de la que copiar el cuestionario.");
  if (sourceId === id) fail(errorPath, "Elige otra máquina. No puedes copiar el cuestionario de la misma máquina.");
  const source = getMachine(sourceId);
  if (!source) fail(errorPath, "La máquina de origen no existe.");
  if (!canAccessCenter(user, source.center_id)) fail(errorPath, "La máquina de origen no pertenece a tu centro.");

  const checkout = parseQuestions(source.checkout_questions);
  const ret = parseQuestions(source.return_questions);
  db.prepare("UPDATE machines SET checkout_questions = ?, return_questions = ? WHERE id = ?").run(
    JSON.stringify(checkout.length ? checkout : CHECKOUT_QUESTIONS),
    JSON.stringify(ret.length ? ret : RETURN_QUESTIONS),
    id
  );
  revalidateMachines();
  redirect(`${errorPath}?ok=` + encodeURIComponent(`Cuestionario copiado de la máquina ${source.code}.`));
}

/** Add one maintenance record. It can also set the next maintenance date. */
export async function addMaintenanceAction(formData: FormData) {
  const user = await requireUser();
  if (user.role === "user") fail("/maquinas", "No tienes permiso para apuntar mantenimientos.");
  const machineId = intValue(formData, "machine_id", 0);
  const machine = getMachine(machineId);
  const back = machine ? `/maquinas/${machineId}` : "/control-maquinaria?tab=maquinaria";
  if (!machine) fail(back, "Máquina no encontrada.");
  if (!canAccessCenter(user, machine!.center_id)) fail(back, "Esta máquina no pertenece a tu centro.");

  const today = new Date().toISOString().slice(0, 10);
  const performedRaw = text(formData, "performed_on");
  const performedOn = /^\d{4}-\d{2}-\d{2}$/.test(performedRaw) ? performedRaw : today;
  const nextRaw = text(formData, "next_date");
  const nextDate = /^\d{4}-\d{2}-\d{2}$/.test(nextRaw) ? nextRaw : "";
  const costRaw = text(formData, "cost").replace(",", ".");
  let cost: number | null = null;
  if (costRaw) {
    const parsed = Number(costRaw);
    if (!Number.isFinite(parsed) || parsed < 0) fail(back, "El coste debe ser un número mayor o igual que 0. Déjalo vacío si no lo sabes.");
    cost = Math.round(parsed * 100) / 100;
  }
  const notes = text(formData, "notes").slice(0, 500);

  const id = db.prepare(
    "INSERT INTO machine_maintenance (machine_id, center_id, performed_on, cost, next_date, notes, user_id) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(machineId, machine!.center_id, performedOn, cost, nextDate, notes, user.id).lastInsertRowid as number;
  if (nextDate) {
    db.prepare("UPDATE machines SET next_maintenance_date = ? WHERE id = ?").run(nextDate, machineId);
  }
  logActivity(user, "mantenimiento", "maquina", machineId, `Apuntó mantenimiento de ${machine!.code} el ${performedOn}${cost !== null ? ` (${cost} €)` : ""}${nextDate ? `. Próxima revisión: ${nextDate}` : ""}`);
  revalidateMachines();
  revalidatePath(`/maquinas/${machineId}`);
  void id;
  redirect(`${back}?ok=` + encodeURIComponent("Mantenimiento guardado."));
}

// Keep imports used for future photo cleanup by id.
void fs;
void path;
void MACHINE_PHOTO_DIR;
