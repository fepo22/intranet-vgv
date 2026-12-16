# Integración Extractor Compudata → API VGV → Intranet

Guía de operación de la integración. El diagnóstico previo está en
[AUDIT_INTEGRATION.md](../AUDIT_INTEGRATION.md).

## 1. Arquitectura

```
Compudata (MENU7_FE.exe)
  └─ stock_robot.py (Windows, tarea programada cada 15 min, L-V 8:00–19:00)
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

## 2. Servidor (una vez por despliegue)

1. Subir `api/` y verificar `api/.env` (ver `api/.env.example`). `STAGING_DB_NAME` vacío = tablas de
   reportes en la base principal `vgv32_api` (recomendado en cPanel).
2. Ejecutar migraciones (idempotentes): `php database/migrate.php` desde `api/`.
   Crea `apptms_integration_clients`, `apptms_integration_auth_failures`, `apptms_integration_imports`
   y las tablas `stock_*`, `sales_pending_*`, `purchase_pending_*` si no existen.
3. `memory_limit` de PHP ≥ 128 MB (el inventario tiene ~30.000 filas).
4. `api/public/.htaccess` ya reenvía la cabecera `Authorization` a PHP.

### Tokens de integración (CLI, solo por SSH/terminal de cPanel)

```bash
cd api
php database/integration-token.php create "PC Compudata bodega" --days=365 [--scopes=stock,notas-venta,ordenes-compra] [--ips=200.1.2.3]
php database/integration-token.php list
php database/integration-token.php revoke <id>
```

- El token (`vgvx_<id>.<secreto>`) se muestra **una sola vez**; en la base solo queda su SHA-256.
- Alcances por reporte, expiración, lista opcional de IP y revocación inmediata.
- 10 fallos de autenticación desde una IP en 15 min → HTTP 429 durante el resto de la ventana
  (afecta también a un token válido desde esa IP).
- Es independiente de la sesión de administradores: no usa cookies, no requiere CSRF y CORS no lo
  habilita para navegadores (la lista de cabeceras permitidas no incluye `Authorization`).

## 3. Equipo Windows del extractor

```powershell
cd extractor
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm.cmd ci                                         # SheetJS para read-stock-xls.js
.\.venv\Scripts\python.exe vgv_api_client.py set-token   # pega el token; se guarda en el Administrador de credenciales
.\.venv\Scripts\python.exe vgv_api_client.py check       # verifica HTTPS, token y alcances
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

`register_stock_task.ps1 [-IntervalMinutes 15] [-StartHour 8] [-EndHour 19]` registra la tarea
"APPTMS Inventario Compudata" (L-V, cada 15 min, sin solapamiento `IgnoreNew`, límite 45 min).
Cada ejecución llama a `run_stock_robot.ps1`, que corre **un ciclo**:

1. Toma el bloqueo `extractor.lock` (y el mutex de escritorio existente); si otro ciclo corre, sale.
2. Reenvía los pendientes del outbox.
3. Por cada reporte: si hay un pendiente de menos de 15 min, no vuelve a extraer; si el robot generó
   un archivo hace menos de 15 min que no se procesó, lo reutiliza; si no, extrae desde Compudata.
4. Solo procesa archivos con tamaño estable y ≥ 10 s sin modificaciones (no lee Excel incompletos).
5. Valida, encola (gzip) y envía. Sin conexión: el archivo y el payload se conservan, se registra el
   error y queda pendiente para el siguiente ciclo.

El robot controla teclado y ratón: requiere sesión de Windows iniciada y desbloqueada. La tarea se
registra pero conviene habilitarla solo en un equipo dedicado.

### Estado local y comandos

```
%LOCALAPPDATA%\VGV\extractor\
  state.json                 última extracción / envío / importación y último error por reporte
  outbox\<tipo>\<clave>.json.gz   pendientes de envío
  sent\  rejected\  superseded\   archivo de resultados (.result.json), con rotación
  extractor.lock
```

```powershell
.\.venv\Scripts\python.exe report_sync.py status                 # estado por reporte
.\.venv\Scripts\python.exe report_sync.py flush                  # reenviar pendientes
.\.venv\Scripts\python.exe report_sync.py send --type stock [--file X.xls] [--directory C:\Exporta]
.\.venv\Scripts\python.exe report_sync.py send --type notas-venta --issued-from 2026-01-01 --issued-to 2026-12-31
```

Un pendiente nuevo de un tipo reemplaza a los anteriores del mismo tipo (se mueven a `superseded\`):
solo tiene sentido enviar la foto más reciente.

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
  `/api/notas-pendientes` y `/api/oc`. Un informe se marca desactualizado con más de 1 hora de antigüedad.
- Si un usuario sube manualmente un archivo de NV ("Cargar archivo"), ese archivo tiene prioridad sobre
  la base hasta que se pulse "Actualizar" (comportamiento existente).

## 7. Pruebas

```powershell
php api/tests/run.php                                        # PHP (autenticación, validación, rutas)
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
