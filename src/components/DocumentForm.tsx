"use client";

import { useState } from "react";

export type DocumentValues = {
  id?: number;
  title: string;
  description: string;
  type_id: number | null;
  url: string;
  product: string;
  manufacturer: string;
  centerIds: number[];
};

export type DocumentCenterOption = { id: number; code: string; name: string };
export type DocumentTypeOption = { id: number; name: string };

export default function DocumentForm({
  action,
  types,
  centers,
  values,
  submitLabel,
  onCancel
}: {
  action: (formData: FormData) => void | Promise<void>;
  types: DocumentTypeOption[];
  centers: DocumentCenterOption[];
  values: DocumentValues;
  submitLabel: string;
  onCancel: () => void;
}) {
  const [showNewType, setShowNewType] = useState(false);

  return (
    <form action={action} className="doc-form">
      {values.id ? <input type="hidden" name="id" value={values.id} /> : null}

      <div className="doc-field">
        <label htmlFor="doc-title">NOMBRE DE LA FICHA *</label>
        <input
          id="doc-title"
          name="title"
          required
          maxLength={160}
          defaultValue={values.title}
          placeholder="Hidrolimpiadora industrial — revisión 2"
        />
      </div>

      <div className="doc-field">
        <label htmlFor="doc-type">TIPO DE FICHA *</label>
        <div className="doc-type-row">
          <select id="doc-type" name="type_id" defaultValue={values.type_id ? String(values.type_id) : ""}>
            <option value="">— Elige un tipo —</option>
            {types.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="doc-type-new"
            aria-expanded={showNewType}
            onClick={() => setShowNewType((open) => !open)}
          >
            + Nuevo tipo
          </button>
        </div>
        {showNewType ? (
          <input name="new_type" maxLength={80} placeholder="Nombre del tipo nuevo" autoFocus />
        ) : null}
      </div>

      <fieldset className="doc-field doc-centers">
        <legend>CENTRO AL QUE PERTENECE *</legend>
        <div className="doc-chips">
          {centers.map((center) => (
            <label key={center.id} className="doc-chip">
              <input
                type="checkbox"
                name="centers"
                value={center.id}
                defaultChecked={values.centerIds.includes(center.id)}
              />
              <span>{center.name}</span>
            </label>
          ))}
        </div>
        <p className="doc-hint">Cada persona verá esta ficha si su centro está marcado aquí.</p>
      </fieldset>

      <div className="doc-field">
        <label htmlFor="doc-url">DOCUMENTO *</label>
        <input
          id="doc-url"
          name="url"
          type="url"
          required
          maxLength={2000}
          defaultValue={values.url}
          placeholder="https://... enlace a la ficha"
        />
        <p className="doc-hint">Pega la URL donde consultar el documento (PDF del fabricante, intranet, etc.).</p>
      </div>

      <div className="doc-two">
        <div className="doc-field">
          <label htmlFor="doc-product">PRODUCTO O EQUIPO (OPCIONAL)</label>
          <input
            id="doc-product"
            name="product"
            maxLength={160}
            defaultValue={values.product}
            placeholder="Tornillo de bancada 400 V"
          />
        </div>
        <div className="doc-field">
          <label htmlFor="doc-manufacturer">FABRICANTE (OPCIONAL)</label>
          <input
            id="doc-manufacturer"
            name="manufacturer"
            maxLength={160}
            defaultValue={values.manufacturer}
            placeholder="Nombre del fabricante"
          />
        </div>
      </div>

      <div className="doc-field">
        <label htmlFor="doc-description">DESCRIPCIÓN (OPCIONAL)</label>
        <textarea
          id="doc-description"
          name="description"
          rows={2}
          maxLength={500}
          defaultValue={values.description}
          placeholder="Para qué sirve el documento o cuándo hay que usarlo"
        />
      </div>

      <div className="doc-form-actions">
        <button type="button" className="doc-cancel" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className="doc-submit">
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
