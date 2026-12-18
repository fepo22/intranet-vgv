# Security Review

Fecha: 2026-12-18

## Hallazgos

| # | Severidad | Archivo | Líneas | Vulnerabilidad | Estado |
|---|-----------|---------|--------|----------------|--------|
| 1 | Alta | `api/app/Controllers/UserAdminController.php` | 16, 28, 54, 84, 104, 123, 131 | Administrativo podía asignar o gestionar cuentas Gerencia | Corregido |
| 2 | Alta | `legacy/node-server/server/server.js` | 143 y rutas mutables | El servidor legado carece de autorización por rol y CSRF | Pendiente |
| 3 | Media | `api/app/Controllers/UserAdminController.php` | Actualización de `active` | La baja propia podía desactivar la cuenta actual | Corregido |
| 4 | Media | `api/app/Controllers/AuthController.php` y `api/app/Middleware/Auth.php` | Cambio de contraseña temporal | Las cuentas temporales podían seguir accediendo a rutas normales | Corregido |
| 5 | Media | `.github/workflows/deploy-cpanel.yml` | Acción FTP mutable | La acción de despliegue usa una etiqueta mutable | Pendiente |

## Hallazgo 1: administración de cuentas

La administración de cuentas quedó restringida a `Gerencia` y `Administrativo`.

Reglas aplicadas:

- Solo `Gerencia` puede asignar el rol `Gerencia`.
- Solo `Gerencia` puede modificar, restablecer o dar de baja cuentas `Gerencia`.
- Ningún usuario puede darse de baja a sí mismo.
- `Administrativo` puede gestionar cuentas de otros roles operativos.
- Las operaciones siguen protegidas por sesión y CSRF.

## Hallazgo 2: servidor Node legado

El servidor legado no aplica el mismo modelo de autorización y CSRF que la API PHP.

Riesgo:

- Puede aceptar operaciones mutables con una sesión válida sin verificar el rol.
- Puede quedar expuesto si se usa como fallback o si se inicia accidentalmente.

Acción recomendada:

1. Retirar el servidor Node legado de despliegues y scripts.
2. Mantener PHP como única API autenticada.
3. Si se conserva temporalmente, replicar autorización por rol, CSRF, sesiones activas y validar todas las rutas mutables.

## Validación

- PHP: 47 pruebas aprobadas en `api/tests/run.php`.
- Frontend: módulos JavaScript validados con `node --check`.
- No se modificó el servidor legado ni se realizó despliegue backend.
