"use client";

import { useState } from "react";

type CenterOption = {
  id: number;
  label: string;
};

export default function RoleCentersFields({
  centers,
  initialRole,
  initialCenterIds
}: {
  centers: CenterOption[];
  initialRole: string;
  initialCenterIds: number[];
}) {
  const [role, setRole] = useState(initialRole);
  const isAdmin = role === "admin";

  return (
    <>
      <div className="field">
        <label htmlFor="role">Rol *</label>
        <select id="role" name="role" value={role} onChange={(event) => setRole(event.target.value)} required>
          <option value="user">Usuario</option>
          <option value="center_admin">Administrador de centro</option>
          <option value="admin">Administrador</option>
        </select>
        <span className="hint">
          {isAdmin
            ? "El administrador puede ver y gestionar todos los centros. No necesita centros asignados."
            : "Asigna uno o varios centros. El usuario solo verá los datos de esos centros."}
        </span>
      </div>

      <div className="field full">
        <span className="field-label">Centros asignados {isAdmin ? "" : " *"}</span>
        {isAdmin ? (
          <p className="hint" style={{ margin: 0 }}>
            Todos los centros. No es necesario marcar ninguno.
          </p>
        ) : centers.length === 0 ? (
          <p className="hint" style={{ margin: 0 }}>
            Todavía no hay centros. Crea primero un centro de trabajo.
          </p>
        ) : (
          <div className="checks-grid" aria-disabled={isAdmin}>
            {centers.map((center) => (
              <label className="check center-check" key={center.id}>
                <input
                  type="checkbox"
                  name="center_ids"
                  value={center.id}
                  defaultChecked={initialCenterIds.includes(center.id)}
                />
                <span>{center.label}</span>
              </label>
            ))}
          </div>
        )}
        <span className="hint">Marca uno o varios centros para usuarios y administradores de centro.</span>
      </div>
    </>
  );
}
