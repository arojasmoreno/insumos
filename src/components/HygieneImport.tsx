"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { ChangeEvent } from "react";

type CenterOption = { id: number; code: string; name: string };
type PreviewRow = {
  line: number;
  title: string;
  zone: string;
  subzone: string;
  element: string;
  taskType: string;
  turno: string;
  frequencyInfo: string;
  frequencyDays: number;
  minutes: number;
  factor: number;
  auditable: string;
  startDate: string;
  lastDate: string;
};
type PreviewState = {
  ok?: boolean;
  centro?: string;
  totalRows?: number;
  count?: number;
  errors?: { line: number; message: string }[];
  warnings?: string[];
  insights?: string[];
  preview?: PreviewRow[];
  error?: string;
  imported?: number;
  message?: string;
};

export default function HygieneImport({ centers, centerId }: { centers: CenterOption[]; centerId: number }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedCenter, setSelectedCenter] = useState(centerId || centers[0]?.id || 0);
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<PreviewState | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState<"preview" | "import" | null>(null);

  function pickFile(event: ChangeEvent<HTMLInputElement>) {
    setFile(event.target.files?.[0] ?? null);
    setState(null);
    setError("");
  }

  async function send(accion: "preview" | "import") {
    if (!file) {
      setError("Elige un archivo Excel (.xlsx).");
      return;
    }
    if (!selectedCenter) {
      setError("Elige un centro.");
      return;
    }
    setLoading(accion);
    setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("center_id", String(selectedCenter));
      form.set("accion", accion);
      const res = await fetch("/api/higiene/importar", { method: "POST", body: form });
      const data = (await res.json()) as PreviewState;
      setState(data);
      if (!res.ok || data.ok === false) {
        setError(data.error || "No se pudo procesar el archivo.");
      } else if (accion === "import") {
        if (inputRef.current) inputRef.current.value = "";
        setFile(null);
        router.refresh();
      }
    } catch {
      setError("Sin conexión con el servidor.");
    } finally {
      setLoading(null);
    }
  }

  const errors = state?.errors ?? [];
  const warnings = state?.warnings ?? [];
  const insights = state?.insights ?? [];
  const preview = state?.preview ?? [];
  const canImport = Boolean(state && !state.imported && (state.count ?? 0) > 0 && errors.length === 0);

  return (
    <div className="lint-import">
      <div className="lint-import-fields">
        {centers.length > 1 ? (
          <div className="field">
            <label htmlFor="hygiene-import-center">Centro *</label>
            <select
              id="hygiene-import-center"
              value={selectedCenter}
              onChange={(event) => {
                setSelectedCenter(Number(event.target.value));
                setState(null);
                setError("");
              }}
            >
              <option value="0">Elige un centro</option>
              {centers.map((center) => (
                <option key={center.id} value={center.id}>
                  {center.code} · {center.name}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <input type="hidden" value={selectedCenter} />
        )}
        <div className="field">
          <label htmlFor="hygiene-import-file">Archivo Excel (.xlsx) *</label>
          <input ref={inputRef} id="hygiene-import-file" type="file" accept=".xlsx" onChange={pickFile} />
        </div>
        <div className="inline" style={{ gap: 8 }}>
          <button type="button" className="btn btn-secondary" disabled={!file || loading !== null} onClick={() => send("preview")}>
            {loading === "preview" ? "Analizando…" : "🔍 Analizar archivo"}
          </button>
          <a className="btn btn-secondary" href="/api/plantilla/higiene">
            ⬇ Descargar plantilla
          </a>
        </div>
      </div>

      {error ? (
        <div className="alert error" role="alert" style={{ marginTop: 12 }}>
          {error}
        </div>
      ) : null}

      {state?.imported ? (
        <div className="alert ok" role="status" style={{ marginTop: 12 }}>
          {state.message || `Se importaron ${state.imported} tareas.`}
        </div>
      ) : null}

      {state && (state.totalRows !== undefined || errors.length > 0 || warnings.length > 0 || insights.length > 0) ? (
        <div className="lint-import-result">
          <div className="lint-import-summary">
            <span className="badge">{state.centro ? `Centro: ${state.centro}` : "Centro"}</span>
            <span className="badge">{state.totalRows ?? 0} filas leídas</span>
            <span className={`badge ${errors.length ? "off" : "on"}`}>{errors.length} errores</span>
            <span className={`badge ${warnings.length ? "warn" : ""}`}>{warnings.length} avisos</span>
            <span className={`badge ${insights.length ? "warn" : "on"}`}>🤖 {insights.length} sugerencias</span>
            {state.count !== undefined ? <span className="badge on">{state.count} tareas listas</span> : null}
          </div>

          {errors.length > 0 ? (
            <div className="lint-import-errors">
              <strong>Errores (corrígelos en el Excel antes de importar)</strong>
              <ul>
                {errors.slice(0, 30).map((item) => (
                  <li key={`e-${item.line}-${item.message}`}>
                    Fila {item.line}: {item.message}
                  </li>
                ))}
                {errors.length > 30 ? <li>Y {errors.length - 30} errores más…</li> : null}
              </ul>
            </div>
          ) : null}

          {warnings.length > 0 ? (
            <div className="lint-import-warnings">
              <strong>Avisos</strong>
              <ul>
                {warnings.slice(0, 12).map((item) => (
                  <li key={item}>{item}</li>
                ))}
                {warnings.length > 12 ? <li>Y {warnings.length - 12} avisos más…</li> : null}
              </ul>
            </div>
          ) : null}

          {preview.length > 0 ? (
            <div className="lint-import-insights">
              <strong>🤖 Revisión del asistente</strong>
              {insights.length > 0 ? (
                <ul>
                  {insights.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p>Sin rarezas: frecuencia, tiempo y tareas parecen correctos.</p>
              )}
            </div>
          ) : null}

          {preview.length > 0 ? (
            <div className="table-wrap lint-import-table">
              <table>
                <thead>
                  <tr>
                    <th>Fila</th>
                    <th>Zona</th>
                    <th>Subzona</th>
                    <th>Tarea</th>
                    <th>Elemento</th>
                    <th>Tipo</th>
                    <th>Turno</th>
                    <th>Frec. info</th>
                    <th>Días</th>
                    <th>Tiempo</th>
                    <th>Factor</th>
                    <th>Auditable</th>
                    <th>Inicio</th>
                    <th>Última</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.map((row) => (
                    <tr key={`p-${row.line}`}>
                      <td>{row.line}</td>
                      <td>{row.zone || "—"}</td>
                      <td>{row.subzone || "—"}</td>
                      <td><strong>{row.title}</strong></td>
                      <td>{row.element || "—"}</td>
                      <td>{row.taskType || "—"}</td>
                      <td>{row.turno}</td>
                      <td>{row.frequencyInfo || "—"}</td>
                      <td>{row.frequencyDays || "—"}</td>
                      <td>{row.minutes ? `${row.minutes} min` : "—"}</td>
                      <td>{row.factor}</td>
                      <td>{row.auditable}</td>
                      <td>{row.startDate || "—"}</td>
                      <td>{row.lastDate || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {errors.length === 0 && (state.count ?? 0) > 0 && !state.imported ? (
            <div style={{ marginTop: 12 }}>
              <button type="button" className="btn primary" disabled={!canImport || loading !== null} onClick={() => send("import")}>
                {loading === "import" ? "Importando…" : `⬆ Importar ${state.count} tareas`}
              </button>
              <p className="muted" style={{ marginTop: 6 }}>
                Al importar se sustituyen las tareas actuales de este centro. Los registros de faenas hechas se conservan solo si la tarea
                sigue existiendo; el calendario se calcula con la frecuencia y la fecha de inicio.
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
