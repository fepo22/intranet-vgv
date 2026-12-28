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

La administración de cuentas quedó restringida a `Administrador`, `Gerencia` y `Administrativo`.

Reglas aplicadas:

- `Administrador` es el rol más alto: supera cualquier verificación de rol.
- Solo `Administrador` puede asignar el rol `Administrador` o gestionar esas cuentas.
- Solo `Gerencia` o `Administrador` pueden asignar el rol `Gerencia`.
- Solo `Gerencia` o `Administrador` pueden modificar, restablecer o dar de baja cuentas `Gerencia`.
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

## Revisión adicional - 2026-12-23

### Resultado

No se encontraron vulnerabilidades explotables en el módulo revisado de login, sesiones y autorización por rol. El resultado confirma controles existentes, pero algunas pruebas reales siguen pendientes porque MySQL no está disponible en el entorno local actual.

### Tabla de hallazgos

| # | Severidad | Archivo | Líneas | Vulnerabilidad | Estado |
|---|-----------|---------|--------|----------------|--------|
| 1 | - | - | - | No se encontraron vulnerabilidades críticas, altas o medias en el alcance revisado | Sin hallazgos |

### Controles revisados

- Contraseñas almacenadas con hash seguro y comparación de longitud fija.
- Tokens de sesión y CSRF generados con entropía criptográfica.
- Sesiones almacenadas como hash SHA-256 del token presentado por el navegador.
- Cookies de sesión `HttpOnly`, `Secure` configurable y `SameSite=Lax`.
- Validación CSRF en rutas mutables.
- Bloqueo de rutas normales mientras exista una contraseña temporal pendiente.
- Restricción de rutas y operaciones por rol.
- Alta y baja de cuentas protegidas por autorización.
- CORS limitado a los orígenes configurados.

### Pruebas ejecutadas

| Prueba | Resultado |
|--------|-----------|
| Suite PHP | 50 pruebas aprobadas, 0 fallidas |
| Sintaxis PHP | Sin errores |
| Sintaxis JavaScript | Sin errores |
| Preflight CORS `OPTIONS /api/auth/login` | HTTP 204 |
| Login con credenciales de prueba | Bloqueado por ausencia de MySQL local; respondió error interno por la conexión rechazada |
| Sesión real con cuenta existente | Pendiente de MySQL local o staging |

### Puntos a seguir

1. Configurar `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` y `DB_PASSWORD` en el entorno local o de staging.
2. Ejecutar `php api/database/migrate.php` y crear una cuenta de pruebas con `php api/database/create-admin.php`.
3. Probar login correcto y registrar que el navegador recibe cookie de sesión y token CSRF.
4. Probar login incorrecto cinco veces y confirmar HTTP 429 a partir del quinto intento.
5. Confirmar que `/api/auth/session` devuelve sesión válida, expira correctamente y rechaza cookies modificadas.
6. Confirmar que logout elimina la sesión y obliga a iniciar sesión nuevamente.
7. Confirmar CSRF: operaciones mutables sin `X-CSRF-Token` deben responder 403.
8. Confirmar autorización por rol: `Comercial` no debe acceder a rutas de `Abastecimiento` ni administración.
9. Confirmar que una cuenta con `must_change_password = 1` solo puede usar sesión, logout y cambio de contraseña.
10. Forzar una cookie de sesión inválida, una cookie CSRF inválida y una expiración vencida.
11. Verificar en producción `APP_COOKIE_SECURE=true`, HTTPS activo y `CORS_ALLOWED_ORIGINS` limitado a dominios reales.
12. Revisar el servidor Node legado antes de cualquier despliegue; mantenerlo fuera de producción hasta retirar o endurecer sus rutas.

### Riesgos pendientes de validación

- El bloqueador por intentos de login está basado en IP y puede verse afectado por proxies o NAT compartidos.
- El endpoint de solicitud de restablecimiento no usa login ni CSRF, como corresponde a un flujo público, pero requiere pruebas de abuso y limitación adicional.
- Las cookies CSRF son legibles por JavaScript por diseño; CSRF sigue dependiendo de que el valor coincida con la cabecera y el hash almacenado.
- No fue posible validar MySQL, sesiones persistidas ni credenciales reales sin infraestructura local o staging disponible.
