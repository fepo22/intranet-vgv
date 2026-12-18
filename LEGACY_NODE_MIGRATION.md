# Migración futura del backend PHP al Node.js

## Objetivo

Migrar la API PHP a Node.js sin perder autenticación, autorización, CSRF, integración del extractor, reportes de Compudata ni operaciones administrativas.

El servidor legado de `legacy/node-server/server/server.js` no debe desplegarse hasta completar esta guía.

## Estado actual

El backend operativo usa PHP con:

- Sesiones administradoras almacenadas en MySQL.
- Contraseñas con `password_hash()` y `password_verify()`.
- Cookies `HttpOnly`, `Secure` y `SameSite=Lax`.
- Token CSRF separado.
- Roles únicos por cuenta.
- Integración Bearer para el extractor.
- Importaciones idempotentes en MySQL.

## Funciones que debe mantener el backend Node

### Autenticación

- Inicio de sesión con correo electrónico.
- Cierre de sesión.
- Consulta de sesión activa.
- Cambio de contraseña propio.
- Solicitud de restablecimiento.
- Restablecimiento temporal por Gerencia o Administrativo.
- Límite de intentos fallidos.
- Expiración de sesiones.
- Revocación de todas las sesiones al cambiar contraseña.

### Usuarios

- Listar cuentas.
- Crear cuentas.
- Editar correo, nombre, rol y estado.
- Dar de baja cuentas.
- Impedir que un usuario se dé de baja a sí mismo.
- Impedir que Administrativo gestione cuentas Gerencia.
- Permitir que solo Gerencia asigna o modifica el rol Gerencia.
- Ocultar y nunca retornar hashes o contraseñas.

### Roles

Roles únicos:

| Rol | Acceso |
|---|---|
| Gerencia | Completo |
| Comercial | Dashboard comercial y solicitudes comerciales |
| Abastecimiento | Dashboard, inventario, solicitudes y OC |
| Logística | Planificación, recursos, puntos y entregas |
| Facturación | Guías y planificaciones |
| Conductor | Vista móvil y entregas |
| Administrativo | Usuarios, vehículos, conductores, mantenimiento y auditoría |

El backend debe validar el rol en cada ruta. El menú frontend no reemplaza la autorización del servidor.

### Estado operativo

Mantener:

- `GET /api/estado`
- `PUT /api/estado`
- Persistencia de estado en `apptms_state`.
- Validación CSRF en escritura.
- Auditoría de cambios.

### Compudata

Mantener las rutas:

- `GET /api/stock`
- `POST /api/stock/refrescar`
- `GET /api/notas-pendientes`
- `POST /api/notas-pendientes/refrescar`
- `GET /api/oc`
- `POST /api/oc/refrescar`

Endpoints manuales:

- `POST /api/stock/archivo`
- `POST /api/notas-pendientes/archivo`
- `POST /api/oc/archivo`

El Node debe conservar:

- Validación de archivo completo.
- Lectura segura de XLS/XLSX/CSV.
- Validación de cabeceras y tipos.
- Límites de filas y tamaño.
- Idempotencia por contenido.
- Reemplazo snapshot solo después de validación.
- Transacciones MySQL.
- Recuento final del staging.

### Integración extractor

Mantener:

- `POST /api/integraciones/extractor/stock`
- `POST /api/integraciones/extractor/notas-venta`
- `POST /api/integraciones/extractor/ordenes-compra`
- `GET /api/integraciones/extractor/estado`
- `GET /api/integraciones/importaciones`

Requisitos:

- Token Bearer de integración.
- Alcances por tipo de reporte.
- Clave de idempotencia.
- Límite de solicitud.
- Decodificación gzip opcional.
- Reintentos y estados 409/422/503 según corresponda.
- Auditoría sin registrar el token.
- Replay seguro de solicitudes ya importadas.
- Protección contra reportes antiguos o congelados.

## Esquema MySQL obligatorio

Tablas existentes:

- `apptms_admins`
- `apptms_admin_sessions`
- `apptms_audit`
- `apptms_login_attempts`
- `apptms_password_reset_requests`
- `apptms_drivers`
- `apptms_state`
- `apptms_integration_clients`
- `apptms_integration_auth_failures`
- `apptms_integration_imports`
- `stock_imports`
- `stock_current`
- `sales_pending_imports`
- `sales_pending_current`
- `purchase_pending_imports`
- `purchase_pending_current`

La migración Node debe migrar, no recrear, tablas existentes.

## Seguridad obligatoria

- No usar contraseñas o sesiones en texto plano.
- Hash de contraseña con algoritmo fuerte.
- Cookies `HttpOnly`, `Secure`, `SameSite=Lax`.
- CSRF en todas las operaciones mutables de sesión.
- Tokens de sesión aleatorios y almacenados como hash.
- Validación de rol en servidor.
- Validación de entrada en todos los endpoints.
- Consultas parametrizadas.
- Límites de tamaño y timeout.
- Protección contra CSRF, XSS, SQL injection, SSRF y traversal.
- Sin credenciales en logs, respuestas o repositorio.
- Rotación y revocación de sesiones.
- Auditoría con IP y usuario sin secretos.
- Retiro inmediato del servidor Node legado.

## Variables de entorno

Base de datos:

- `DB_HOST`
- `DB_PORT`
- `DB_NAME`
- `DB_USER`
- `DB_PASSWORD`

Reportes:

- `STAGING_DB_HOST`
- `STAGING_DB_PORT`
- `STAGING_DB_NAME`
- `STAGING_DB_USER`
- `STAGING_DB_PASSWORD`

Aplicación:

- `APP_ENV`
- `APP_COOKIE_SECURE`
- `APP_URL`
- `CORS_ALLOWED_ORIGINS`

Integración:

- `INTEGRATION_MAX_REQUEST_BYTES`
- `INTEGRATION_MAX_DECODED_BYTES`
- `INTEGRATION_MAX_ROWS`
- `INTEGRATION_MAX_REPORT_AGE_HOURS`

## Migración recomendada

1. Congelar el servidor PHP.
2. Crear el esquema Node con MySQL existente.
3. Implementar autenticación y sesiones.
4. Implementar autorización por rol.
5. Implementar CSRF.
6. Implementar usuarios y restablecimientos.
7. Implementar staging NV/OC/stock.
8. Implementar carga manual.
9. Implementar integración Bearer e idempotencia.
10. Ejecutar pruebas de paridad PHP/Node.
11. Migrar tráfico en una etapa controlada.
12. Revisar auditoría e importaciones.
13. Retirar el servidor legado.

## Pruebas mínimas

- Usuario Comercial no puede leer rutas Abastecimiento.
- Usuario Abastecimiento no puede leer rutas Comercial.
- Administrativo no puede crear ni promover Gerencia.
- Gerencia puede gestionar todas las cuentas.
- Usuario desactivado no mantiene sesión.
- Contraseña temporal obliga cambio o revoca sesiones.
- CSRF ausente o inválido devuelve 403.
- Replay con misma idempotencia no duplica datos.
- Payload grande rechazado por límite.
- PDF/XLS inválido rechazado sin reemplazar datos.
- Migración no elimina tablas existentes.
- Legacy server no acepta rutas mutables.

## No migrar

No conservar como autoridad:

- `legacy/node-server/server/server.js`
- Roles o usuarios ficticios del frontend.
- Login por nombre de usuario sin correo.
- Datos sin hash de contraseña.
- Estado administrativo global en memoria.
- Cargas manuales sin transacción.
- Rutas sin autorización.
