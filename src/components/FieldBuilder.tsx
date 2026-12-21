"use client";

import { useState } from "react";
import type { FormField } from "@/lib/types";

const TYPES: { value: FormField["type"]; label: string }[] = [
  { value: "text", label: "Texto" },
  { value: "textarea", label: "Texto largo" },
  { value: "number", label: "Número" },
  { value: "date", label: "Fecha" },
  { value: "email", label: "Correo" },
  { value: "tel", label: "Teléfono" },
  { value: "checkbox", label: "Sí / No" },
  { value: "foto", label: "Foto" },
  { value: "firma", label: "Firma" }
];

export default function FieldBuilder({ initial }: { initial: FormField[] }) {
  const [fields, setFields] = useState<FormField[]>(
    initial.length > 0 ? initial : [{ label: "", type: "text", required: true }]
  );

  function update(index: number, patch: Partial<FormField>) {
    setFields((current) => current.map((field, i) => (i === index ? { ...field, ...patch } : field)));
  }

  function add() {
    setFields((current) => [...current, { label: "", type: "text", required: false }]);
  }

  function remove(index: number) {
    setFields((current) => current.filter((_, i) => i !== index));
  }

  return (
    <div className="stack">
      <input type="hidden" name="fields" value={JSON.stringify(fields)} />

      {fields.length === 0 ? <p className="muted">No hay campos. Añade al menos uno.</p> : null}

      {fields.map((field, index) => (
        <div className="field-row" key={index}>
          <div className="field">
            <label htmlFor={`flabel_${index}`}>Etiqueta</label>
            <input
              id={`flabel_${index}`}
              type="text"
              value={field.label}
              placeholder="Ej. Fecha de la incidencia"
              onChange={(event) => update(index, { label: event.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor={`ftype_${index}`}>Tipo</label>
            <select
              id={`ftype_${index}`}
              value={field.type}
              onChange={(event) => update(index, { type: event.target.value as FormField["type"] })}
            >
              {TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </div>

          <label className="check">
            <input
              type="checkbox"
              checked={field.required}
              onChange={(event) => update(index, { required: event.target.checked })}
            />
            Obligatorio
          </label>

          <button type="button" className="btn btn-danger btn-sm" onClick={() => remove(index)}>
            Quitar
          </button>
        </div>
      ))}

      <div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={add}>
          + Añadir campo
        </button>
      </div>
    </div>
  );
}
