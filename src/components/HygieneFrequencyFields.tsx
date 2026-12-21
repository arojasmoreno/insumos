"use client";

import { useState } from "react";

export type FrequencyOption = { id: number; code: string; name: string; days: number };

/** Frecuencia info is chosen from the frequencies table. Frecuencia cálculo is automatic and read-only. */
export default function HygieneFrequencyFields({
  frequencies,
  defaultFrequencyId
}: {
  frequencies: FrequencyOption[];
  defaultFrequencyId?: number | string | null;
}) {
  const [value, setValue] = useState(defaultFrequencyId ? String(defaultFrequencyId) : "");
  const selected = frequencies.find((f) => String(f.id) === value);
  const days = selected?.days ?? 0;

  return (
    <>
      <div className="field">
        <label htmlFor="frequency_id">Frecuencia info *</label>
        <select id="frequency_id" name="frequency_id" required value={value} onChange={(event) => setValue(event.target.value)}>
          <option value="">Elige una frecuencia</option>
          {frequencies.map((f) => (
            <option key={f.id} value={f.id}>
              {f.code} · {f.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="frequency_days_display">Frecuencia cálculo (días)</label>
        <input
          id="frequency_days_display"
          type="text"
          value={days > 0 ? String(days) : "0"}
          readOnly
          disabled
          title="Se calcula sola con la frecuencia info."
        />
        <input type="hidden" name="frequency_days" value={days} />
        <input type="hidden" name="frequency_info" value={selected ? selected.code.toUpperCase() : ""} />
      </div>
    </>
  );
}
