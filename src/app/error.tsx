"use client";

import { useEffect } from "react";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    fetch("/api/errors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: error.message || "Error en la pantalla",
        path: typeof window !== "undefined" ? window.location.pathname : "",
        context: error.digest ? `Código: ${error.digest}` : ""
      })
    }).catch(() => {});
  }, [error]);

  return (
    <div className="login-wrap">
      <div className="login-card">
        <h1>Algo ha ido mal</h1>
        <p className="muted">La app ha tenido un problema. El error queda apuntado para tu administrador. Puedes intentarlo otra vez.</p>
        <button className="btn" type="button" onClick={() => reset()} style={{ marginTop: 16, minHeight: 48 }}>
          Intentar otra vez
        </button>
      </div>
    </div>
  );
}
