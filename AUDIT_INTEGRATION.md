# Auditoría de integración — Extractor Python ↔ API VGV ↔ Intranet

**Fecha:** 16-12-2026 · **Alcance:** `extractor/`, `api/`, `src/`, `index.html`, `.github/workflows/`.
La auditoría se hizo antes de modificar código. La sección 8 resume lo que se implementó después.

## 1. Arquitectura encontrada

```
Compudata (MENU7_FE.exe, escritorio Windows)
  └─ stock_robot.py ── compudata_desktop.py / compudata_login.py  (pywinauto, control de UI)
        └─ C:\Exporta\*.xls  (exportación nativa de Compudata, formato BIFF)
              └─ stock_import.py / pending_import.py / oc_import.py
                    └─ read-stock-xls.js (Node + SheetJS) → filas → validación Python
                          └─ PyMySQL ──► MySQL LOCAL XAMPP `compudata_staging_local`
                                           stock_imports / stock_current
                                           sales_pending_imports / sales_pending_current
                                           purchase_pending_imports / purchase_pending_current
API PHP 8.2 (api/public/index.php → routes/api.php)
  ├─ DB_*         → MySQL principal (apptms_state, apptms_admins, apptms_admin_sessions, apptms_audit, apptms_login_attempts)
  └─ STAGING_DB_* → StagingRepository lee las tablas *_imports / *_current (solo lectura)
Intranet (index.html + src/, SPA estática) → https://api.vgv.cl/api/* con cookie HttpOnly + X-CSRF-Token
```

**Hallazgo central:** el extractor escribe *directamente* en un MySQL local (XAMPP) y la API lee ese
mismo esquema por `STAGING_DB_*`. En producción (`api.vgv.cl`, cPanel) no existe ningún camino
para que los datos del PC Windows lleguen a `vgv32_api`: no hay endpoints de escritura ni
autenticación máquina-a-máquina.

### Modelo de datos real (definido en `ensure_tables()` de los importadores)

| Reporte | Archivo Compudata | Tabla cabecera | Tabla detalle | Clave lógica |
|---|---|---|---|---|
| Inventario | `Articulos_por_Bodegas_*.xls` (BODEGA, CODIGO, ARTICULO, STOCK, UMED) | `stock_imports` | `stock_current` | PK (warehouse, product_code) |
| NV pendientes | `Articulos_Pendientes_con_Notas_de_Ventas_*.xls` (18 columnas, RUT/RAZÓN SOCIAL cruzados) | `sales_pending_imports` | `sales_pending_current` | sin PK natural (un artículo puede repetirse en una NV) |
| OC pendientes | `Articulos_PENDientes_de_Ordenes_Compras_a_Proveedores_*.xls` (12 columnas + cliente y bodega sin encabezado) | `purchase_pending_imports` | `purchase_pending_current` | sin PK natural |

Semántica: cada importación es una **foto completa** (DELETE + INSERT en transacción); la cabecera
guarda `source_sha256`, `source_modified_at`, `row_count` y conteos que el lector PHP verifica.

## 2. Componentes funcionales (verificados)

- Parsers Python de los tres informes: validan encabezados, tipos, límites de texto, decimales
  (≤ 6), duplicados de stock y fechas. **Probados con los archivos reales del 14-12-2026**:
  30.441 filas de stock, 1.792 líneas de NV y 1.532 de OC (tras corregir el lector XLS, ver §4).
- Detección de exportación completa en `stock_robot.export_and_import`: archivo nuevo, tamaño > 0,
  sin cambios en dos sondeos y con 10 s de antigüedad; `read_xls` vuelve a comprobar estabilidad.
- Exclusión mutua del robot (mutex global de Windows `DesktopLease`) y bloqueo `GET_LOCK` por importador.
- Credencial de Compudata en el Administrador de credenciales de Windows (`win32cred`), sin secretos en código.
- API: sesión de administrador por cookie HttpOnly (8 h), CSRF en mutaciones, CORS por lista blanca,
  HTTPS obligatorio en producción, auditoría en `apptms_audit`, bloqueo de login por IP.
- Lectura transaccional (`REPEATABLE READ`) y verificación de conteos en `StagingRepository`.
- Frontend: vistas de inventario, NV (Comercial) y OC (Abastecimiento) ya consumen `/api/stock`,
  `/api/notas-pendientes` y `/api/oc`; el dashboard muestra la frescura de cada fuente.
- Pruebas existentes: 31 Python (`python -m unittest`) y 22 PHP (`php api/tests/run.php`) pasan.

## 3. Componentes incompletos

- No existen endpoints de recepción de datos desde el extractor ni autenticación de integración.
- No existe historial de importaciones (intentos, rechazos, duplicados, errores).
- El extractor no tiene cliente HTTP, cola de envíos pendientes ni recuperación de envíos.
- `validate_destination()` impide cualquier destino que no sea XAMPP local (correcto para la
  prueba, pero bloquea la integración productiva si se reutiliza el importador directo).
- `/api/stock/refrescar` y `/api/oc/refrescar` solo releen la base; no hay forma de forzar una extracción
  (es correcto: la API no debe controlar el escritorio Windows).
- Migraciones: `migrate.php` solo ejecuta `001_initial.sql`; las tablas de reportes solo existen
  si el importador Python las creó en XAMPP.
- El workflow de cPanel no ejecuta migraciones.

## 4. Errores detectados

| # | Severidad | Archivo | Error |
|---|---|---|---|
| E1 | **Crítico** | `extractor/read-stock-xls.js` | `require("../server/node_modules/xlsx")` apunta a una ruta que dejó de existir al mover el backend Node a `legacy/`. Ningún XLS puede leerse: el robot falla en cada importación. |
| E2 | Alta | `extractor/` | No hay entorno `.venv` ni `node_modules` en el equipo; `run_stock_robot.ps1` falla al iniciar. |
| E3 | Media | `api/app/Controllers/AuthController.php` | Primer mensaje `Usuario o contraseña incorrectos.` con bytes UTF-8 inválidos (`8F AB D0`). |
| E4 | Media | `extractor/register_stock_task.ps1` | Programa cada 2 h (8–18 h) mientras el robot y el aviso de la Intranet hablan de 15 min; la tarea quedó **deshabilitada** porque el robot toma teclado y ratón. |
| E5 | Media | `api/public/.htaccess` | Apache/PHP-FPM en cPanel suele descartar la cabecera `Authorization`; no hay paso explícito. |
| E6 | Media | `.github/workflows/deploy-cpanel.yml` | `local-dir: ./dist/` contiene `api/` y el destino por defecto ya termina en `/api/` → los archivos quedarían en `.../intranet/api/api/` salvo que `FTP_SERVER_DIR` lo corrija. Tampoco ejecuta migraciones. (No se modificó: depende del layout real del hosting.) |
| E7 | Baja | `extractor/requirements.txt` | `pywin32` y `comtypes` se usan directamente y solo llegan como dependencias transitivas de `pywinauto`. |
| E8 | Baja | `src/views/*.js` | Textos "Compudata vía XAMPP" / "Actualizar desde XAMPP" ya no corresponden a producción. |
| E9 | Baja | `run_stock_robot.ps1` | Conecta a XAMPP como `root` sin contraseña. |

## 5. Cambios necesarios

1. Autenticación de integración separada de la sesión de usuarios: token Bearer revocable,
   con alcances por reporte, hash SHA-256 en base, expiración opcional, lista de IP opcional,
   bloqueo por intentos fallidos y herramienta CLI para emitir/revocar.
2. Endpoints `POST /api/integraciones/extractor/{stock,notas-venta,ordenes-compra}` que escriban
   en **las mismas tablas** `*_imports` / `*_current` (sin duplicarlas), en transacción, con
   validación equivalente a la de Python, límites de tamaño, idempotencia y auditoría.
3. Tabla de historial `apptms_integration_imports` y endpoint de consulta para la Intranet.
4. Cliente Python (`vgv_api_client.py`) y bandeja de salida local (`report_sync.py`) con
   reintentos, estado de última extracción/envío/importación, bloqueo y recuperación.
5. El robot debe enviar por API por defecto y conservar el modo XAMPP solo como opción explícita.
6. Corregir E1–E5, E7–E8.

## 6. Riesgos de compatibilidad

- **Contratos de lectura:** `/api/stock`, `/api/notas-pendientes` y `/api/oc` deben devolver el
  mismo JSON. Se reutiliza `StagingRepository` sin cambios de forma.
- **Ubicación de las tablas:** si `STAGING_DB_NAME` está vacío, las tablas de reportes viven en la
  base principal (`vgv32_api`); si está definido se mantiene la base separada actual.
- **Tamaño de solicitud:** el stock real ocupa 3,7 MB en JSON; se envía con gzip (≈ 0,3 MB) para no
  depender de `post_max_size` del hosting. Límites configurables en el servidor.
- **Memoria PHP:** decodificar ~30.000 filas requiere ~40–60 MB; `memory_limit` de cPanel debe ser ≥ 128 MB.
- **Reloj:** las fechas de archivo se envían en UTC; el servidor rechaza fechas futuras (> 5 min).
- **SheetJS 0.18.5** (npm) tiene avisos de seguridad conocidos para archivos maliciosos; aquí
  solo procesa exportaciones locales de Compudata. Conviene migrar a la distribución oficial ≥ 0.20.
- **Control de escritorio:** la extracción cada 15 min exige un Windows dedicado y desbloqueado.

## 7. Plan de implementación

1. Migración `002_integration.sql` (clientes, fallos de autenticación, historial) y
   `003_compudata_reports.sql` (mismas definiciones de tablas que los importadores Python).
2. `IntegrationAuth`, `ReportPayloadValidator`, `ReportImportRepository`, `ExtractorController`
   y rutas; herramienta `database/integration-token.php`.
3. Cliente Python, bandeja de salida, integración en `stock_robot.py`, CLI `report_sync.py`.
4. Historial en la Intranet (Auditoría) y textos de estado.
5. Pruebas unitarias (PHP/Python) y prueba de extremo a extremo con MariaDB temporal.

## 8. Resultado de la implementación

| Ítem | Estado |
|---|---|
| E1 lector XLS | Corregido: `extractor/package.json` propio (`npm ci`). |
| E2 entorno | Documentado (`.venv`, `npm ci`); `requirements.txt` completo. |
| E3 codificación | Corregida. |
| E4 programación | `register_stock_task.ps1`: L-V cada 15 min 8–19 h, `IgnoreNew`; **no se registró ni habilitó**. |
| E5 Authorization | `.htaccess` reenvía la cabecera. |
| E6 deploy | Pendiente (documentado). |
| E7 dependencias | `pywin32`, `comtypes` explícitos. |
| E8 textos | Vistas actualizadas a "MySQL VGV"; umbral de desactualización 1 h. |
| E9 XAMPP root | El robot usa la API por defecto; XAMPP solo con `--sink local-mysql`. |

Nuevos componentes: `IntegrationAuth`, `ReportPayloadValidator`, `ReportImportRepository`,
`ExtractorController`, migraciones 002/003, `database/integration-token.php`, `vgv_api_client.py`,
`report_sync.py`, modo API en `stock_robot.py` y panel "Importaciones Compudata" en Historial y auditoría.
Pruebas: 34 PHP, 46 Python y prueba de extremo a extremo con MariaDB temporal y los archivos reales.

Ver [docs/INTEGRACION_EXTRACTOR.md](docs/INTEGRACION_EXTRACTOR.md) para operación, instalación,
emisión de tokens y formato de las solicitudes.
