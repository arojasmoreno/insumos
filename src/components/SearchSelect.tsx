"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export type SearchOption = {
  value: string;
  label: string;
  /** Extra text shown on the right of the option. */
  hint?: string;
  /** Small tags, for example "Bajo mínimo" or "Fábrica · Empresa". */
  tags?: string[];
  /** Words used by the search that are not shown. */
  search?: string;
  /** Extra data from the catalog API (for example the providers of a material). */
  providers?: { id: number; name: string; price?: number | null }[];
  unit?: string;
  provider_id?: number | null;
  provider_name?: string | null;
};

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Searchable selector for long lists of products.
 * It works inside a normal form: it keeps a hidden input with the chosen value.
 */
export default function SearchSelect({
  id,
  name,
  options,
  value,
  onChange,
  defaultValue,
  placeholder = "Buscar y elegir…",
  emptyText = "Ningún producto coincide.",
  required = false,
  maxVisible = 60,
  ariaLabel,
  remoteUrl,
  onPickOption
}: {
  id?: string;
  name: string;
  options: SearchOption[];
  value?: string;
  onChange?: (value: string) => void;
  defaultValue?: string;
  placeholder?: string;
  emptyText?: string;
  required?: boolean;
  maxVisible?: number;
  ariaLabel?: string;
  /** API URL that searches on the server. Example: /api/catalogo/opciones?tipo=pedido&centro=5 */
  remoteUrl?: string;
  onPickOption?: (option: SearchOption) => void;
}) {
  const isControlled = value !== undefined;
  const [inner, setInner] = useState(String(defaultValue ?? ""));
  const current = isControlled ? String(value) : inner;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [remoteOptions, setRemoteOptions] = useState<SearchOption[]>([]);
  const [remoteTotal, setRemoteTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<SearchOption | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = options.find((option) => option.value === current) ?? remoteOptions.find((option) => option.value === current) ?? (picked && picked.value === current ? picked : undefined);

  const filtered = useMemo(() => {
    if (remoteUrl) return remoteOptions;
    const q = normalize(query);
    if (!q) return options;
    const words = q.split(/\s+/).filter(Boolean);
    return options.filter((option) => {
      const haystack = normalize(`${option.label} ${option.hint ?? ""} ${option.search ?? ""}`);
      return words.every((word) => haystack.includes(word));
    });
  }, [options, remoteOptions, query, remoteUrl]);

  const visible = filtered.slice(0, maxVisible);

  // Remote search: ask the server after a short pause.
  useEffect(() => {
    if (!remoteUrl || !open) return;
    let cancelled = false;
    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      const sep = remoteUrl.includes("?") ? "&" : "?";
      fetch(`${remoteUrl}${sep}q=${encodeURIComponent(query)}`, { signal: controller.signal })
        .then((response) => (response.ok ? response.json() : { options: [] }))
        .then((data: { options?: SearchOption[]; total?: number }) => {
          if (cancelled) return;
          setRemoteOptions(Array.isArray(data.options) ? data.options : []);
          setRemoteTotal(typeof data.total === "number" ? data.total : null);
          setActive(0);
        })
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [remoteUrl, open, query]);

  useEffect(() => {
    function onDocClick(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    if (!open) return;
    const node = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    node?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function choose(next: string, option?: SearchOption) {
    if (option) setPicked(option);
    if (!isControlled) setInner(next);
    onChange?.(next);
    if (option) onPickOption?.(option);
    setQuery("");
    setOpen(false);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, Math.max(0, visible.length - 1)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (event.key === "Enter") {
      if (open && visible[active]) {
        event.preventDefault();
        choose(visible[active].value, visible[active]);
      }
    } else if (event.key === "Escape") {
      setOpen(false);
      setQuery("");
    }
  }

  return (
    <div className="search-select" ref={rootRef}>
      <input type="hidden" name={name} value={current} />
      {selected ? (
        <div className="search-select-value">
          <span className="search-select-label">
            {selected.label}
            {selected.hint ? <span className="muted"> · {selected.hint}</span> : null}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => choose("")} aria-label="Quitar selección">
            ✕
          </button>
        </div>
      ) : null}
      <input
        id={id}
        type="search"
        role="combobox"
        aria-expanded={open}
        aria-controls={id ? `${id}-list` : undefined}
        aria-label={ariaLabel}
        aria-required={required}
        autoComplete="off"
        className="search-select-input"
        placeholder={selected ? "Cambiar: escribe para buscar…" : placeholder}
        value={query}
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      {required && !current ? <span className="hint">Obligatorio: elige una opción.</span> : null}
      {open ? (
        <ul className="search-select-list" id={id ? `${id}-list` : undefined} role="listbox" ref={listRef}>
          {loading ? <li className="search-select-empty">Buscando…</li> : null}
          {!loading && visible.length === 0 ? (
            <li className="search-select-empty">{emptyText}</li>
          ) : (
            visible.map((option, index) => (
              <li
                key={option.value}
                role="option"
                aria-selected={option.value === current}
                data-index={index}
                className={`search-select-option${index === active ? " active" : ""}${option.value === current ? " selected" : ""}`}
                onMouseDown={(event) => {
                  event.preventDefault();
                  choose(option.value, option);
                }}
                onMouseEnter={() => setActive(index)}
              >
                <span>{option.label}</span>
                {option.hint ? <span className="search-select-hint">{option.hint}</span> : null}
                {option.tags && option.tags.length > 0 ? (
                  <span className="search-select-tags">
                    {option.tags.map((tag) => (
                      <span className="search-tag" key={tag}>
                        {tag}
                      </span>
                    ))}
                  </span>
                ) : null}
              </li>
            ))
          )}
          {remoteUrl && !loading && remoteTotal !== null && remoteTotal > visible.length ? (
            <li className="search-select-empty">Hay {remoteTotal} resultados. Escribe más para acotar.</li>
          ) : !remoteUrl && filtered.length > visible.length ? (
            <li className="search-select-empty">
              Hay {filtered.length} resultados. Escribe más para acotar.
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
