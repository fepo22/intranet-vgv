# Despliegue cPanel del backend PHP/MySQL

## 1. Base de datos

En cPanel crea una base MySQL y un usuario con permisos limitados:
`SELECT`, `INSERT`, `UPDATE`, `DELETE`, `CREATE`, `ALTER`, `INDEX`, `REFERENCES`.
No asignes permisos de administración global.

Ejecuta `api/database/migrate.php` desde Terminal o importa
`api/database/migrations/001_initial.sql` desde phpMyAdmin. La migración conserva
las tablas existentes `apptms_state`, `apptms_admins` y `apptms_admin_sessions`.

## 2. Aplicación

Define el Document Root del subdominio en `api/public`. Los directorios `app`,
`config`, `database`, `routes` y `storage` deben permanecer fuera de ese Document Root.
Si cPanel exige una ubicación dentro de `public_html`, agrega reglas de denegación
HTTP para esos directorios y no publiques `api/.env`.

Activa PHP 8.2+ y `pdo_mysql`. Instala Composer desde cPanel o Terminal y ejecuta:

```sh
cd api
composer install --no-dev --prefer-dist --no-interaction
php database/migrate.php
php database/create-admin.php
```

## 3. Variables

Copia `api/.env.example` a `api/.env`, restringe permisos a `0600` y configura:

- `DB_*`: base operativa.
- `STAGING_DB_*`: base de los reportes de Compudata. Vacío (`STAGING_DB_NAME=`) = base principal.
  La API escribe en estas tablas al recibir los envíos del extractor, por lo que la cuenta necesita
  `SELECT`, `INSERT`, `UPDATE` y `DELETE`.
- `INTEGRATION_*`: límites de la integración con el extractor (ver `docs/INTEGRACION_EXTRACTOR.md`).
- `ONWAY_*`: integración GPS opcional.
- `APP_URL`: dominio HTTPS exacto.
- `CORS_ALLOWED_ORIGINS`: dominio del frontend GitHub Pages.

No coloques credenciales en GitHub Actions, archivos versionados ni JavaScript.

## 4. Respaldo y restauración

Respalda desde cPanel:

1. Exporta la base operativa con phpMyAdmin o Backup Wizard.
2. Guarda una copia cifrada fuera del hosting.
3. Respaldar el directorio `api/storage` y `api/.env` por separado.
4. Antes de actualizar, conserva una copia de la versión anterior.

Para restaurar: crea la base, importa el respaldo SQL, restaura `api/.env`,
los archivos de `storage` y reinicia la aplicación. No ejecutes la migración sobre
una base de datos activa sin antes verificar que las tablas no serán truncadas.

## 5. Actualización

Sube primero el backend, ejecuta migraciones y luego actualiza el frontend.
Reinicia/recarga el subdominio desde cPanel. Verifica `/api/auth/session`,
`/api/estado`, `/api/stock`, `/api/notas-pendientes` y `/api/oc`.
