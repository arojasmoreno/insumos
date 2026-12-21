"use client";

import { useState } from "react";

type ImportExcelProps = {
  action: (formData: FormData) => void | Promise<void>;
  title: string;
  description: string;
  submitLabel: string;
  centerValue?: number;
  showCenter?: boolean;
  centers?: { id: number; code: string; name: string }[];
  back?: string;
};

export default function ImportExcel({
  action,
  title,
  description,
  submitLabel,
  centerValue,
  showCenter = false,
  centers = [],
  back
}: ImportExcelProps) {
  const [open, setOpen] = useState(false);
  const [centerId, setCenterId] = useState(centerValue ?? centers[0]?.id ?? 0);

  return (
    <div className="import-box">
      <button type="button" className="btn btn-secondary" onClick={() => setOpen((value) => !value)}>
        {open ? "Cerrar subida" : title}
      </button>
      {open ? (
        <form action={action} className="import-form">
          {back ? <input type="hidden" name="back" value={back} /> : null}
          <p className="hint">{description}</p>
          {showCenter ? (
            <div className="field">
              <label htmlFor="import-center-field">Centro *</label>
              {centers.length === 1 ? (
                <>
                  <input type="hidden" name="center_id" value={centers[0].id} />
                  <input type="text" value={`${centers[0].code} · ${centers[0].name}`} readOnly disabled />
                </>
              ) : (
                <select
                  id="import-center-field"
                  name="center_id"
                  value={centerId}
                  onChange={(event) => setCenterId(Number(event.target.value))}
                  required
                >
                  <option value="0">Elige un centro</option>
                  {centers.map((center) => (
                    <option key={center.id} value={center.id}>
                      {center.code} · {center.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          ) : null}
          <div className="field">
            <label htmlFor="import-file-field">Archivo Excel (.xlsx) *</label>
            <input id="import-file-field" name="file" type="file" accept=".xlsx" required />
          </div>
          <button type="submit" className="btn primary">{submitLabel}</button>
        </form>
      ) : null}
    </div>
  );
}
