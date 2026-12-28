# Integración Extractor Compudata → API VGV → Intranet

Guía de operación de la integración. El diagnóstico previo está en
[AUDIT_INTEGRATION.md](../AUDIT_INTEGRATION.md).

## 1. Arquitectura

```
Compudata (MENU7_FE.exe)
  └─ extractor_runner.py / stock_robot.py (tres tareas de Windows)
       ├─ compudata_desktop.py / compudata_login.py      automatización de escritorio (sin cambios)
       ├─ C:\Exporta\*.xls                               exportación nativa
       ├─ stock_import / pending_import / oc_import      lectura y validación (read-stock-xls.js)
       └─ report_sync.py ── outbox local (gzip JSON) ── vgv_api_client.py
                                   │ HTTPS + Authorization: Bearer <token de integración>
                                   ▼
API PHP (https://api.vgv.cl)
  POST /api/integraciones/extractor/{stock|notas-venta|ordenes-compra}
       IntegrationAuth → ReportPayloadValidator → ReportImportRepository (transacción)
                                   ▼
MySQL vgv32_api: stock_* / sales_pending_* / purchase_pending_*  +  apptms_integration_imports
                                   ▼
Intranet (https://intranet.vgv.cl): Inventario, Comercial (NV), Abastecimiento (OC), Historial y auditoría
```

Python **nunca** se conecta a MySQL de producción. El modo directo a MySQL local (XAMPP) queda solo
como opción explícita de desarrollo: `stock_robot.py --sink local-mysql`.

### Carga manual de reportes desde la Intranet

1. Con la sesión administradora activa, elige **Cargar archivo** en **Inventario por bodega** o en
   **Comercial → Notas de Venta**. Para OC, usa **Abastecimiento → Cargar archivo de OC**.
2. Selecciona el reporte **completo** que corresponda, exportado de Compudata en XLS, XLSX o
   CSV UTF-8 separado por `;`. Conserva los encabezados originales y no uses un archivo parcial
   o filtrado. El límite de subida es 25 MB, sujeto a `upload_max_filesize` y `post_max_size` de PHP.
   También se rechazan hojas de más de 200.000 celdas (350.000 para inventario) y XLSX de
   más de 64 MiB sin comprimir.
   Si el XLS original de Compudata no es compatible con el lector web, ábrelo en Excel y
   usa **Guardar como → Libro de Excel (.xlsx)**. Renombrar la extensión no convierte el archivo.
   Para importar inventario en XLSX, configura `memory_limit` de PHP en 256 MB o más.
3. Confirma la carga. Si se valida, reemplaza **solo** el snapshot vigente del reporte elegido en MySQL.
   La fecha de modificación que informa el navegador se usa para comprobar la antigüedad y evitar
   reemplazar un reporte más reciente; por defecto no se admiten archivos de más de 168 horas.
   Los archivos vacíos, inválidos o duplicados no reemplazan nada.
4. Comprueba el resultado en **Historial de importaciones**. Puedes recargar la página para
   verificar que los datos vienen de MySQL. Un archivo cargado con la antigua vista temporal no se
   migra automáticamente.

Esta ruta requiere la sesión y el CSRF existentes, no un token del extractor. Necesita las tablas de
las migraciones 002 y 003 en la base de `reportsPdo()` (`STAGING_DB_NAME`, si está configurado; si no,
`DB_NAME`), y las dependencias de Composer para Excel. Registra el intento en el historial y el
administrador en auditoría, cuando está habilitada, sin conservar una copia del archivo en el servidor.
El envío automático del extractor sigue disponible sin cambios.

## 2. Servidor (una vez por despliegue)

1. Subir `api/` y verificar `api/.env` (ver `api/.env.example`). `STAGING_DB_NAME` vacío = tablas de
   reportes en la base principal `vgv32_api` (recomendado en cPanel).
2. Ejecutar migraciones (idempotentes): `php database/migrate.php` desde `api/`.
   Crea `apptms_integration_clients`, `apptms_integration_auth_failures`, `apptms_integration_imports`
   y las tablas `stock_*`, `sales_pending_*`, `purchase_pending_*` si no existen.
3. `memory_limit` de PHP ≥ 128 MB (el inventario tiene ~30.000 filas).
4. `api/public/.htaccess` ya reenvía la cabecera `Authorization` a PHP.

### Crear el token desde cPanel, sin SSH

1. En **Administrador de archivos**, ubica la carpeta desplegada que contiene `database/integration-token.php`
   y `config/database.php`. Usa esa ruta real (no el Document Root `public`).
2. Desde **cPanel → Avanzado → Terminal**, entra a esa carpeta. Verifica PHP CLI 8.2 o superior y `pdo_mysql`
   antes de operar. Si `php` apunta a otra versión, usa el binario CLI que indique el proveedor; en EasyApache
   4 suele ser `/opt/cpanel/ea-php82/root/usr/bin/php`.
3. Ejecuta `list` primero. Si falla porque no existe la tabla, detente y coordina las migraciones
   en la base que usa `reportsPdo()` (principal o staging, según `STAGING_DB_NAME`). No crees
   un usuario de la Intranet para resolverlo.

```bash
cd /ruta/real/del/backend
php -v
php -m | grep -Fx pdo_mysql
php database/integration-token.php list
php database/integration-token.php create "VGV.Extractor" --days=365 --scopes=stock,notas-venta,ordenes-compra
```

- El token (`vgvx_<prefijo>.<secreto>`) se muestra **una sola vez**; MySQL guarda su SHA-256,
  el prefijo público y los metadatos de la credencial. No redirijas la salida a archivos, correo, logs o
  transcripciones de terminal. Copia el token directamente al prompt de Windows y limpia el portapapeles.
- En Windows, usa `set-token` con la misma cuenta que ejecutará las tareas. `check` debe indicar
  `success: true`, `client: "VGV.Extractor"` y los tres alcances. La consulta no importa reportes, pero
  actualiza el último uso de la credencial. No definas `VGV_EXTRACTOR_TOKEN` si quieres comprobar
  la credencial guardada en Windows: esa variable tiene prioridad.
- Para rotar sin interrumpir el extractor, anota el ID anterior con `list`, crea otra credencial con el
  mismo nombre, sustituye el token en Windows y ejecuta `check`. Después revoca el ID **anterior** con
  `php database/integration-token.php revoke ID_ANTERIOR`. Si el token se expuso, revócalo de inmediato.
- Alcances por reporte, expiración, lista opcional de IP y revocación inmediata.
- 10 fallos de autenticación desde una IP en 15 min → HTTP 429 durante el resto de la ventana
  (afecta también a un token válido desde esa IP).
- Es independiente de la sesión de administradores: no usa cookies, no requiere CSRF y CORS no lo
  habilita para navegadores (la lista de cabeceras permitidas no incluye `Authorization`).
- Si **Terminal** no está disponible, pide al proveedor que lo habilite o ejecute el CLI mediante un
  procedimiento seguro. No publiques un generador web ni utilices un cron que envíe el token por correo.

## 3. Equipo Windows del extractor

```powershell
cd extractor
.\install.ps1 -SkipTaskRegistration                    # prepara dependencias y verifica rutas sin activar las tareas
.\.venv\Scripts\python.exe vgv_api_client.py set-token   # pega el token; se guarda en el Administrador de credenciales
.\.venv\Scripts\python.exe vgv_api_client.py check       # verifica HTTPS, token y alcances
.\install.ps1                                          # registra las tareas cuando el equipo esté listo
```

El token se guarda como credencial genérica de Windows `VGV.Extractor.API` (protegida por DPAPI con el
usuario de Windows). Alternativa: variable de entorno `VGV_EXTRACTOR_TOKEN` (no recomendada en archivos).
`vgv_api_client.py delete-token` lo elimina. Nunca se escribe en logs ni en archivos del repositorio.

| Variable | Valor por defecto | Uso |
|---|---|---|
| `VGV_API_URL` | `https://api.vgv.cl` | Solo HTTPS (HTTP permitido únicamente para `localhost` en pruebas). |
| `VGV_EXTRACTOR_TOKEN` | — | Opcional; si falta se usa la credencial de Windows. |
| `VGV_REQUEST_TIMEOUT` | `60` | Segundos por solicitud (5–600). |
| `VGV_RETRY_ATTEMPTS` | `3` | Intentos por envío (1–10) con espera exponencial y `Retry-After`. |
| `VGV_EXTRACTOR_STATE_DIR` | `%LOCALAPPDATA%\VGV\extractor` | Outbox, estado y bloqueo. |
| `VGV_EXTRACTOR_SINK` | `api` | `local-mysql` solo para desarrollo con XAMPP. |

### Automatización

`install.ps1` registra tres tareas. Con la configuración inicial (`config.example.json`), de lunes a
viernes entre 08:00 y 20:00, stock se programa cada 4 horas y notas de venta y órdenes de compra
cada 2 horas. El disparo de 15 minutos solo evalúa si corresponde extraer o reintentar un envío.
Al iniciar sesión se evalúa el turno vigente de cada reporte, sin acumular los anteriores.

Cada tarea bloquea solo su tipo de reporte, reintenta su pendiente y recupera un Excel ya confirmado
cuando corresponde. El mutex de Windows serializa la exportación desde Compudata; después, el proceso
libera el escritorio, verifica el Excel y lo encola para enviarlo por HTTPS. La extracción requiere
la sesión de Windows iniciada y desbloqueada. Si falla el inicio de sesión de Compudata, los tres
procesos pausan nuevos accesos durante dos horas, sin detener el reenvío de pendientes.

Los intervalos y la referencia se leen de `%LOCALAPPDATA%\VGV\extractor\config.json` en cada ejecución.
Si se modifican los días de la semana, los límites del horario laboral o el intervalo del disparador
(`run_tick_minutes`), volver a ejecutar el instalador para actualizar las tareas de Windows.

### Estado local y comandos

```
%LOCALAPPDATA%\VGV\extractor\
  state.json                 última extracción / envío / importación y último error por reporte
  outbox\<tipo>\<clave>.json.gz   pendientes de envío
  sent\  rejected\  superseded\   archivo de resultados (.result.json), con rotación
  schedule\<tipo>.json       turno, intentos y última ejecución por reporte
  locks\<tipo>.lock          exclusión por reporte
  logs\                      stock.log, pending_sales.log, purchase_orders.log, system.log
```

```powershell
.\status.ps1                                                     # tareas, turnos y pendientes
.\start_extractor.ps1                                            # menú de operación
.\.venv\Scripts\python.exe extractor_runner.py flush               # reenviar pendientes, sin extraer
.\.venv\Scripts\python.exe extractor_runner.py history --limit 30  # consultar resultados
```

Un pendiente nuevo de un tipo reemplaza a los anteriores del mismo tipo (se mueven a `superseded\`).
Los logs registran duración, validación, reintentos y resultado HTTP sin volcar el token ni las filas.
Cada archivo rota a 1 MB y conserva tres copias anteriores. `system.log` registra la autoprueba.

## 4. Contrato de la API

`POST /api/integraciones/extractor/{tipo}` con:

- `Authorization: Bearer <token>`
- `Content-Type: application/json` (si no → 415)
- `Idempotency-Key: [A-Za-z0-9_-]{16,64}` (si no → 400). El extractor usa
  `sha256("tipo|sha256 del archivo|modified_at")`, por lo que reenviar el mismo archivo es idempotente.
- `Content-Encoding: gzip` opcional. Límites: `INTEGRATION_MAX_REQUEST_BYTES` (8 MB comprimido → 413),
  `INTEGRATION_MAX_DECODED_BYTES` (64 MB), `INTEGRATION_MAX_ROWS` (200.000),
  `INTEGRATION_MAX_REPORT_AGE_HOURS` (168 h; fechas futuras > 5 min se rechazan).

```json
{
  "schema_version": 1,
  "report_type": "stock",
  "extraction_id": "32 hex",
  "source": { "file_name": "Articulos_por_Bodegas_14-12-2026_11_51.xls", "sha256": "64 hex",
              "modified_at": "2026-12-14T14:51:20.123456Z", "size_bytes": 9959749 },
  "extracted_at": "2026-12-16T16:41:08.000000Z",
  "issued_from": "2026-01-01", "issued_to": "2026-12-16",
  "row_count": 30441,
  "rows": [ { "warehouse": "BODEGA", "product_code": "10000", "product_name": "…", "unit": "UNI", "quantity": "12.5" } ]
}
```

`issued_from`/`issued_to` solo aplican a `notas-venta` y `ordenes-compra`. El nombre del archivo debe
empezar con el prefijo del informe. Campos por fila (iguales a las columnas MySQL; decimales como texto,
máx. 6 decimales):

| Tipo | Campos |
|---|---|
| `stock` | `warehouse`, `product_code`, `product_name`, `unit`, `quantity` (par bodega/código único) |
| `notas-venta` | `sale_note` (entero), `issued_on` (fecha), `product_code`, `product_name`, `unit`, `quantity`, `delivered`, `pending`, `unit_price`, `pending_amount`, `customer_rut`, `customer_name`, `project_code`, `project_name`, `seller_code`, `purchase_order`, `warehouse`, `delivery_text` |
| `ordenes-compra` | `purchase_order` (entero), `issued_on`, `product_code`, `product_name`, `unit`, `ordered`, `received`, `pending`, `subtotal`, `supplier`, `phone`, `contact`, `customer_name`, `warehouse` |

Respuesta (200):

```json
{ "success": true, "report_type": "stock", "status": "imported", "duplicate": false,
  "received": 30441, "inserted": 6, "updated": 30, "removed": 0, "rejected": 0,
  "import_id": "uuid", "data_import_id": 2, "timestamp": "2026-12-16T16:41:12Z" }
```

| Caso | HTTP | `status` en la respuesta |
|---|---|---|
| Importado (foto completa reemplazada en una transacción) | 200 | `imported` |
| Mismo archivo ya importado (otra clave) | 200 | `duplicate` (`duplicate: true`, sin cambios) |
| Reintento con la misma `Idempotency-Key` | 200 | resultado original, `duplicate: true` |
| Archivo no más reciente que el vigente | 409 | `stale` (no se modifican datos) |
| Misma clave aún en proceso | 409 | — (`Retry-After: 60`; el cliente reintenta) |
| Validación fallida | 422 | `rejected` + `errors` (máx. 50) |
| Token inválido / sin alcance / IP no permitida | 401 / 403 | — |
| Error interno | 500 | — (historial `failed`, datos anteriores intactos; el cliente reintenta) |

`inserted`/`updated`/`removed` comparan la foto nueva con la vigente por clave natural del registro.

Otras rutas:

- `GET /api/integraciones/extractor/estado` (token): alcances y último intento/éxito por reporte.
- `GET /api/integraciones/importaciones?tipo=&limite=` (sesión de administrador): historial para la Intranet.

## 5. Trazabilidad

`apptms_integration_imports` guarda por envío: identificador, tipo, archivo, sha256, fecha del archivo,
fecha de extracción, fecha de recepción y término, recibidos/insertados/actualizados/eliminados/rechazados,
resultado, mensaje de error, cliente e IP. Además cada envío queda en `apptms_audit`
(`integration.extractor.import`, sin token).

Se distinguen tres hitos:

| Hito | Dónde se ve |
|---|---|
| **Extracción exitosa** (Excel generado y validado en el PC) | `report_sync.py status` → `last_extraction_success`; en la Intranet, columna "Última extracción". |
| **Envío exitoso** (la API recibió y respondió) | `last_send_success`; columna "Último envío recibido". |
| **Importación exitosa** (datos reemplazados en MySQL) | `last_import_success`; columna "Última importación con cambios" y resultado `Importado`. |

Los errores registran la etapa (`extraccion`, `envio`, `importacion`) en `state.json → last_error`.

## 6. Intranet

- **Historial y auditoría** muestra el estado por reporte (extracción, envío, importación, último intento,
  "Al día"/"Desactualizado") y el historial de los últimos 50 envíos.
- **Inventario**, **Comercial** (NV) y **Abastecimiento** (OC) leen las mismas tablas vía `/api/stock`,
  `/api/notas-pendientes` y `/api/oc`. El backend publica `freshUntil`: fecha del Excel más 4 h 30 min
  para stock o 2 h 30 min para NV/OC (intervalo estándar más 30 min de margen). Es edad real,
  incluso de noche o en fines de semana. Cambiar los intervalos locales no cambia esta política del servidor.
- El dashboard general y el de Abastecimiento muestran el mismo monto pendiente de recibir para
  una misma carga de OC. El total y el desglose por proveedor se calculan por línea como
  `subtotal × cantidad pendiente ÷ cantidad pedida`.
- Si un usuario sube manualmente un archivo de NV ("Cargar archivo"), ese archivo tiene prioridad sobre
  la base hasta que se pulse "Actualizar" (comportamiento existente).

## 7. Pruebas

```powershell
php api/tests/run.php                                        # PHP (autenticación, validación, rutas)
node --test .\tests\oc-dashboard.test.mjs                    # JavaScript (saldo por recibir de OC)
cd extractor; .\.venv\Scripts\python.exe -m unittest         # Python (cliente, outbox, robot)
```

Prueba de extremo a extremo realizada con MariaDB 10.4 temporal, `php -S` y los archivos reales del
14-12-2026 (30.441 filas de stock, 1.792 de NV, 1.532 de OC): importación, diferencias, reintento
idempotente, duplicado, archivo antiguo (409), payload inválido (422), token inválido (401), bloqueo por
intentos (429), envío sin conexión y recuperación con `flush`, y lectura desde la Intranet.

## 8. Pendientes de despliegue

- El workflow `.github/workflows/deploy-cpanel.yml` no ejecuta migraciones y puede anidar `api/api`
  según `FTP_SERVER_DIR`; revisar antes de desplegar (no se modificó).
- SheetJS 0.18.5 tiene avisos de seguridad conocidos; aceptable para archivos locales de Compudata,
  conviene migrar a la distribución oficial ≥ 0.20.
