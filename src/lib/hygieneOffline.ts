"use client";

import { useCallback, useEffect, useState } from "react";

export type HygieneQueuedOp = {
  id: string;
  kind: "registro" | "dia";
  payload: Record<string, unknown>;
  label: string;
};

const STORAGE_KEY = "insumos_hygiene_offline_v1";
const CHANGE_EVENT = "hygiene-queue-change";

function hasWindow(): boolean {
  return typeof window !== "undefined";
}

export function readQueue(): HygieneQueuedOp[] {
  if (!hasWindow()) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HygieneQueuedOp[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(queue: HygieneQueuedOp[]) {
  if (!hasWindow()) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
  } catch {
    // Storage full: keep the old queue.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function enqueue(op: Omit<HygieneQueuedOp, "id">): boolean {
  if (!hasWindow()) return false;
  const queue = readQueue();
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  queue.push({ ...op, id });
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
  return true;
}

export type PostResult =
  | { ok: true; queued: true; data: { ok: true; message: string } }
  | { ok: true; queued: false; data: Record<string, unknown> & { message?: string } }
  | { ok: false; queued: false; data: { error?: string } };

/** Send one change to the API. If the network fails, keep it in the offline queue. */
export async function postHygieneJson(
  url: string,
  payload: Record<string, unknown>,
  label: string
): Promise<PostResult> {
  const kind: "registro" | "dia" = url.includes("/dia") ? "dia" : "registro";
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
  } catch {
    const queued = enqueue({ kind, payload, label });
    if (!queued) {
      return {
        ok: false,
        queued: false,
        data: { error: "Sin conexión y no se pudo guardar el cambio en este dispositivo." }
      };
    }
    return {
      ok: true,
      queued: true,
      data: { ok: true, message: "Sin conexión: guardado en cola. Se enviará al recuperar cobertura." }
    };
  }
  let data: Record<string, unknown>;
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    return { ok: false, queued: false, data: { error: "El servidor no respondió bien. Inténtalo de nuevo." } };
  }
  if (!res.ok || data.ok === false) {
    return { ok: false, queued: false, data: { error: String(data.error ?? "No se pudo guardar el cambio.") } };
  }
  return { ok: true, queued: false, data: data as Record<string, unknown> & { message?: string } };
}

/** Send every queued change. Stops at the first network error so the order is kept. */
export async function flushHygieneQueue(): Promise<{ sent: number; left: number }> {
  if (!hasWindow()) return { sent: 0, left: 0 };
  let queue = readQueue();
  if (queue.length === 0) return { sent: 0, left: 0 };
  let sent = 0;
  while (queue.length > 0) {
    const op = queue[0];
    const url = op.kind === "dia" ? "/api/higiene/dia" : "/api/higiene/registro";
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(op.payload)
      });
      // 4xx means the change is invalid now (for example a future day). Drop it so it does not block the queue.
      if (res.ok || (res.status >= 400 && res.status < 500)) {
        queue = queue.slice(1);
        sent += 1;
        writeQueue(queue);
        continue;
      }
      break;
    } catch {
      break;
    }
  }
  return { sent, left: queue.length };
}

export function useHygieneOffline() {
  const [pending, setPending] = useState(0);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncedTick, setSyncedTick] = useState(0);

  const refreshPending = useCallback(() => {
    setPending(readQueue().length);
  }, []);

  const syncNow = useCallback(async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setOnline(false);
      return { sent: 0, left: readQueue().length };
    }
    setSyncing(true);
    try {
      const result = await flushHygieneQueue();
      refreshPending();
      if (result.sent > 0) setSyncedTick((value) => value + 1);
      return result;
    } finally {
      setSyncing(false);
    }
  }, [refreshPending]);

  useEffect(() => {
    setOnline(typeof navigator === "undefined" ? true : navigator.onLine);
    refreshPending();
    const onChange = () => refreshPending();
    const onOnline = () => {
      setOnline(true);
      void syncNow();
    };
    const onOffline = () => setOnline(false);
    window.addEventListener(CHANGE_EVENT, onChange);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    if (typeof navigator === "undefined" || navigator.onLine !== false) {
      if (readQueue().length > 0) void syncNow();
    }
    return () => {
      window.removeEventListener(CHANGE_EVENT, onChange);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [refreshPending, syncNow]);

  return { pending, online, syncing, syncedTick, syncNow };
}
