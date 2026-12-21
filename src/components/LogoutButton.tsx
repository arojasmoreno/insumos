"use client";

import { logoutAction } from "@/app/actions/auth";

/** Logs out and removes the offline page cache of this browser. */
export default function LogoutButton() {
  function onClick() {
    if (typeof window !== "undefined" && "caches" in window) {
      caches.keys().then((keys) => keys.forEach((key) => caches.delete(key))).catch(() => {});
    }
  }
  return (
    <form action={logoutAction}>
      <button className="btn btn-ghost btn-sm" type="submit" onClick={onClick}>
        Cerrar sesión
      </button>
    </form>
  );
}
