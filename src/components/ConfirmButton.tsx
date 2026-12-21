"use client";

export default function ConfirmButton({
  message,
  label = "Borrar",
  className = "btn-link danger"
}: {
  message: string;
  label?: string;
  className?: string;
}) {
  return (
    <button
      type="submit"
      className={className}
      onClick={(event) => {
        if (!window.confirm(message)) event.preventDefault();
      }}
    >
      {label}
    </button>
  );
}
