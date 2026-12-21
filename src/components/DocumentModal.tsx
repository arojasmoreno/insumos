"use client";

import { useEffect, useState } from "react";
import DocumentForm from "./DocumentForm";
import type { DocumentCenterOption, DocumentTypeOption, DocumentValues } from "./DocumentForm";

export default function DocumentModal({
  label,
  buttonClassName,
  title,
  subtitle,
  submitLabel,
  action,
  types,
  centers,
  values
}: {
  label: string;
  buttonClassName: string;
  title: string;
  subtitle?: string;
  submitLabel: string;
  action: (formData: FormData) => void | Promise<void>;
  types: DocumentTypeOption[];
  centers: DocumentCenterOption[];
  values: DocumentValues;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button type="button" className={buttonClassName} onClick={() => setOpen(true)}>
        {label}
      </button>

      {open ? (
        <div
          className="doc-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div className="doc-modal" role="dialog" aria-modal="true" aria-label={title}>
            <div className="doc-modal-head">
              <div>
                <h2>{title}</h2>
                {subtitle ? <p>{subtitle}</p> : null}
              </div>
              <button type="button" className="doc-modal-close" aria-label="Cerrar" onClick={() => setOpen(false)}>
                ✕
              </button>
            </div>
            <DocumentForm
              action={action}
              types={types}
              centers={centers}
              values={values}
              submitLabel={submitLabel}
              onCancel={() => setOpen(false)}
            />
          </div>
        </div>
      ) : null}
    </>
  );
}
