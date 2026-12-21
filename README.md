# Insumos

App web para gestionar centros de trabajo, operarios y formularios.

## Arrancar

```bash
npm install
npm run dev
```

La base de datos SQLite se crea sola en `data/app.db` con datos de ejemplo.

## Roles

- **Administrador**: CRUD de centros, operarios, usuarios y formularios. Ve todo.
- **Administrador de centro**: CRUD de los operarios y formularios de su centro. Edita los datos de su centro y ve sus respuestas.
- **Usuario**: ve su centro y rellena los formularios asignados.

## Cuentas de ejemplo

| Rol | Correo | Contraseña |
| --- | --- | --- |
| Administrador | admin@insumos.app | admin1234 |
| Administrador de centro | centro@insumos.app | centro1234 |
| Usuario | usuario@insumos.app | usuario1234 |

Cambia estas cuentas antes de usar la app en producción.
