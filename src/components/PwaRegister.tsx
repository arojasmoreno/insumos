"use client";

import { useEffect } from "react";

/** Registers the service worker so the app can work offline. */
export default function PwaRegister() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator)) return;
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Without service worker the app still works online.
      });
    });
  }, []);
  return null;
}
