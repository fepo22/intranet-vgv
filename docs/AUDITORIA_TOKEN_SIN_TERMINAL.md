# Auditoría: alta del token VGV.Extractor sin Terminal de cPanel

## Evidencia del repositorio

| Componente | Evidencia y conclusión |
|---|---|
| Alta y revocación | [`integration-token.php`](../api/database/integration-token.php) ofrece `create`, `list` y `revoke`. Fuera de PHP CLI responde 404. `create` guarda los datos de la credencial y muestra el token completo solo al terminar el INSERT. |
| Almacenamiento | [`002_integration.sql`](../api/database/migrations/002_integration.sql) define `apptms_integration_clients`, `apptms_integration_auth_failures` y `apptms_integration_imports`. En la tabla de clientes hay índices únicos por prefijo y hash, además de nombre, alcances, expiración, revocación y datos de último uso. |
| Formato y validación | [`IntegrationAuth.php`](../api/app/Auth/IntegrationAuth.php) genera un prefijo hexadecimal de 12 caracteres y 32 bytes aleatorios codificados en Base64URL sin relleno. El hash es SHA-256 del **token completo** `vgvx_<prefijo>.<secreto>`, no solo del sufijo. Valida expiración, revocación, restricciones de IP y alcance de cada reporte. El límite de fallos de Bearer no es un límite para un eventual endpoint de alta. |
| Administradores | [`AuthController.php`](../api/app/Controllers/AuthController.php) verifica la contraseña de `apptms_admins`. [`SessionAuth.php`](../api/app/Auth/SessionAuth.php) usa sesiones con hash y vencimiento, y cookie de sesión `HttpOnly`, `SameSite=Lax` y `Secure` por defecto. [`Auth.php`](../api/app/Middleware/Auth.php) comprueba sesión y, donde se exige, header CSRF, cookie CSRF y hash asociado a la sesión. |
| Autorización | El esquema y la consulta de sesión no exponen un permiso de administración de credenciales diferenciado. Los roles del frontend no sustituyen una autorización del servidor. Proteger un endpoint nuevo solo con `Auth::require` lo dejaría al alcance de todos los administradores autenticados, no únicamente del operador designado. |
| Rutas | [`api.php`](../api/routes/api.php) tiene importación y estado para el Bearer del extractor e historial de importaciones para administradores. No se encontró una ruta de alta, listado o revocación de credenciales. CORS permite los orígenes configurados; no es una capa de autorización. |

## Estado de la migración en producción: no verificado

El repositorio contiene la migración, pero el [workflow de cPanel](../.github/workflows/deploy-cpanel.yml) no la ejecuta. No se comprobó el esquema de producción desde esta sesión. En cPanel → **phpMyAdmin → SQL**, selecciona primero la base que usa `reportsPdo()`: `vgv32_api` si `STAGING_DB_NAME` está vacío, o la base de staging configurada. Ejecuta solo esta consulta de lectura:

```sql
SELECT TABLE_NAME
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN (
    'apptms_integration_clients',
    'apptms_integration_auth_failures',
    'apptms_integration_imports'
  )
ORDER BY TABLE_NAME;
```

Si devuelve las tres tablas, contrasta la estructura en phpMyAdmin con la migración 002. Para comprobar luego que el estado y los envíos del extractor tienen las tablas de reportes, verifica también la migración 003. Si falta alguna tabla o los permisos no permiten confirmarla, detén el alta y coordina la revisión; no ejecutes migraciones en esta etapa.

## Alternativa recomendada: generar en Windows y registrar solo el hash en phpMyAdmin

1. Generar el token localmente con el generador existente (`IntegrationAuth::generateToken()`, que no requiere conexión MySQL) o con un auxiliar local que produzca exactamente el mismo formato y hash. No requiere Terminal ni SSH **en cPanel**.
2. Guardar el token con [`vgv_api_client.py set-token`](../extractor/vgv_api_client.py) bajo la cuenta Windows que ejecutará el robot. No pegar el token completo en phpMyAdmin, archivos SQL o transcripciones. En phpMyAdmin, tras autorización de escritura, registrar únicamente `name = VGV.Extractor`, `token_prefix`, `token_hash`, los alcances necesarios, fecha de creación UTC, vencimiento y, si corresponde, IP pública fija. Conservar el ID de la fila.
3. Ejecutar `vgv_api_client.py check` y confirmar el nombre y los alcances. El chequeo actualiza el último uso, pero no envía snapshots. Para rotar, registrar el reemplazo y comprobarlo antes de revocar por ID con `revoked_at`; si hubo exposición, revocar de inmediato.

Esta alternativa usa la cuenta ya autorizada de cPanel/phpMyAdmin y no abre rutas al público. Si se autoriza, el cambio mínimo de código sería un auxiliar **local**, sin acceso a MySQL, con pruebas de compatibilidad PHP/Python y una guía de alta y rotación. Si se utiliza directamente el generador PHP local, no es necesario modificar el código de la aplicación.

## Alternativa evaluada: generador web temporal

Técnicamente viable, pero no recomendada para un alta puntual. Antes de aprobarla debe existir autorización específica por **ID de administrador en servidor**, no por rol del frontend. La implementación tendría que:

- Añadir solo `POST` de alta y revocación en las rutas de administración, usando `Auth::require`, `Auth::requireCsrf`, origen permitido y HTTPS efectivo con la configuración de proxy verificada; sin relajar CORS o CSRF ni modificar el login.
- Mantener la función apagada por defecto, con vencimiento UTC corto y un permiso de emisión de un solo uso, consumido **atómicamente** con el INSERT. Los reintentos o solicitudes simultáneas no devuelven el token emitido. Limitar intentos y auditar únicamente ID de operador, ID/prefijo de credencial, fecha y resultado. Revocar por ID, sin revelar el secreto.
- Mostrar el token en memoria en una vista sin scripts externos ni analítica, con `Cache-Control: no-store`, botón Copiar y un aviso de que no volverá a mostrarse. No usar parámetros de URL, sesión, almacenamiento del navegador ni archivos temporales. Antes de activarla, comprobar que el hosting, proxy o APM no captura cuerpos de respuestas.
- Cerrar la ventana tras el alta, retirar ruta, controlador y vista, y validar externamente que no responden por alias ni por acceso directo. Si no se puede verificar el cierre y el retiro, usar la alternativa local.

Cambios que requeriría, **solo tras autorización**: [`api/routes/api.php`](../api/routes/api.php), un controlador administrativo temporal, lógica de persistencia compartida con el CLI, configuración privada y estado persistente de emisión (con migración separada si hace falta), una vista aislada y pruebas de autorización, CSRF, expiración, concurrencia, revocación y retiro. No requiere cambiar ni resetear credenciales de administradores.

**Alcance realizado:** revisión estática. No se generaron tokens, no se registraron credenciales, no se ejecutaron migraciones y no se cambió código de la API.
