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
- `ONWAY_*`: integración GPS opcional, desactivada por defecto (ver sección 6).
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

## 6. Activación de Entel Onway

1. Deja `ONWAY_ENABLED=0` mientras actualizas el backend, ejecutas las migraciones
   `009_gps_odometer_cache.sql` y `011_gps_sync_state.sql` mediante `database/migrate.php`
   y publicas el frontend. Verifica que PHP tenga `curl`.
2. Configura las credenciales Onway exclusivamente en el servidor. El token se reutiliza
   hasta su vencimiento y se guarda en `api/storage/onway-token.json` por defecto.
   Si defines `ONWAY_TOKEN_CACHE_PATH`, usa una ruta privada y escribible por PHP, fuera
   del Document Root. No compartas ese archivo ni publiques su contenido.
3. Antes de activar `ONWAY_ENABLED=1`, coordina el consumo por IP de salida: Entel cuenta
   hasta dos solicitudes por segundo en total por IP. Todos los procesos de esta intranet
   deben usar la misma base operativa para compartir el bloqueo y la pausa. Si hay otro
   conector Onway en la misma IP (incluidos el sistema legado y Mantención de Flota),
   no lo actives en paralelo sin coordinar el presupuesto con Entel o centralizar las consultas.
4. Con una sesión de Gerencia o Administrativo, abre **Control → GPS** y compara el
   odómetro, las coordenadas y la hora del último reporte de una patente conocida.
   La actualización se solicita desde GPS o el Dashboard de control, no mientras se
   navega por otros módulos. **Consultar Onway** no fuerza una segunda sincronización:
   la caché se comparte y se reserva como máximo un intento por hora, incluso ante errores
   o una flota vacía. Las solicitudes salientes se espacian al menos 1,1 segundos
   y cada página admite hasta 50 vehículos.
   Si Entel devuelve `429`, se conservan los datos anteriores y se pausa el tráfico,
   respetando `Retry-After` cuando lo envía. No uses consultas en paralelo para probarlo.

Esta pantalla muestra la última ubicación informada, no un mapa ni seguimiento en vivo.
Para detener las solicitudes, cambia `ONWAY_ENABLED=0`; las lecturas guardadas seguirán
disponibles y la pantalla indicará que la integración está desactivada.
