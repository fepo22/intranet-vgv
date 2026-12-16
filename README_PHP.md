# Backend PHP/MySQL - Intranet VGV

## Requisitos

- PHP 8.2 o superior.
- Extensiones `pdo_mysql`, `curl`, `json` y `mbstring`.
- MySQL 8 o MariaDB compatible.
- Composer para instalar PhpSpreadsheet.
- HTTPS y un subdominio cPanel.

## Instalación

1. Sube el directorio `api/` fuera de `public_html` cuando sea posible.
2. Ejecuta Composer desde cPanel:

   ```sh
   cd api
   composer install --no-dev --prefer-dist --no-interaction
   ```

3. Configura variables de entorno en la aplicación PHP o en `api/.env` con permisos `0600`.
4. Ejecuta la migración desde el Terminal de cPanel:

   ```sh
   php api/database/migrate.php
   ```

5. Crea o migra el administrador:

   ```sh
   php api/database/create-admin.php
   ```

6. Define el Document Root del subdominio como `api/public`.
7. Configura las variables `DB_*` y `STAGING_DB_*`. Nunca publiques contraseñas.
8. Ejecuta `php api/database/migrate.php` y emite el token del extractor con
   `php api/database/integration-token.php create "<nombre>"` (ver `docs/INTEGRACION_EXTRACTOR.md`).

## Variables principales

Consulta `api/.env.example`. Las variables obligatorias son `DB_HOST`, `DB_PORT`,
`DB_NAME`, `DB_USER` y `DB_PASSWORD`. Para staging se usan `STAGING_DB_*`.
`CORS_ALLOWED_ORIGINS` debe contener el origen exacto de GitHub Pages o el dominio
operativo. `APP_URL` debe ser el dominio HTTPS de la intranet.

## Compatibilidad

Mantiene las rutas `/api/auth/*`, `/api/estado`, `/api/notas-pendientes`,
`/api/stock`, `/api/oc` y `/api/gps/*`. Las respuestas se mantienen en JSON.
Agrega `/api/integraciones/extractor/*` (token Bearer de integración, sin cookies)
y `/api/integraciones/importaciones` (historial, sesión de administrador).
Las sesiones duran ocho horas, usan cookie `HttpOnly`, `SameSite=None/Secure`
cuando se opera desde otro dominio y validan CSRF en operaciones mutantes.

Los hashes existentes creados por Node con el formato `scrypt$` no pueden
importarse de forma segura sin recrear la cuenta. Ejecuta `create-admin.php`
para generar un hash `password_hash()` compatible con PHP.

## Pruebas

```sh
php api/tests/run.php
```

El proyecto también conserva el backend Express anterior en `legacy/node-server/`
solo como referencia de migración. No debe instalarse ni ejecutarse en producción
cPanel.
