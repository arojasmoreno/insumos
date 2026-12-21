"use client";

export default function PrintButton({ label = "🖨 Imprimir" }: { label?: string }) {
  return (
    <button className="btn btn-secondary" type="button" onClick={() => window.print()}>
      {label}
    </button>
  );
}
