# Ciclo 1 — Auditoría del extractor local y diseño de la programación

Fecha: 16-12-2026. Alcance: solo lectura. No se modificó código, base de datos, tareas programadas ni producción.

## 1. Estado actual del extractor

| Componente | Archivo | Estado |
|---|---|---|
| Arranque y login de Compudata (MENU7_FE.exe, credencial genérica `APPTMS.Compudata`) | `compudata_login.py` | Funcional. Ante un aviso o fallo de acceso lanza `LoginError` y **no reintenta** (protege la cuenta). |
| Automatización de escritorio (menú nativo, filtros de fecha, Exportar, diálogo ATENCION) | `compudata_desktop.py` | Funcional. Ver restricciones §2. |
| Lectura/validación de XLS | `stock_import.py`, `pending_import.py`, `oc_import.py` | Funcional. El `.xls` se lee con **Node.js** (`read-stock-xls.js` + SheetJS); Node es dependencia obligatoria. |
| Detección de archivo nuevo y estable | `stock_robot.export_and_import` | Funcional: exige un único archivo nuevo, tamaño > 0, 10 s sin cambios y confirmación de Compudata con la ruta exacta. |
| Outbox / reintentos / deduplicación | `report_sync.py` | Funcional (probado E2E): `outbox/`, `sent/`, `rejected/`, `state.json`, clave de idempotencia sha256+fecha. |
| Cliente HTTPS | `vgv_api_client.py` | Funcional: token en Credential Manager (`VGV.Extractor.API`), timeout, reintentos, sin redirecciones, sin tokens en logs. |
| Orquestación | `stock_robot.py` (`run_api_cycle`, `--watch`, `--only-pending`, `--only-oc`) | Funcional pero pensada para **un ciclo único con los tres reportes**, cada 15 min. |
| Programación Windows | `register_stock_task.ps1`, `run_stock_robot.ps1` | Incompleta para el nuevo requisito (ver §3). |

Tiempos reales observados en `C:\Exporta` (14-12-2026): stock 11:51:20 → NV 11:52:07 → OC 11:52:33. Los tres informes se generan en ~1,5 min en serie (stock ≈ 9,9 MB, NV ≈ 0,9 MB, OC ≈ 0,8 MB). La ejecución secuencial es viable con holgura.

## 2. Restricciones de Compudata (determinan el diseño)

1. **Una sola sesión de escritorio.** El robot exige exactamente una ventana "Gestion CRM7" y cierra los informes abiertos antes de empezar. Dos extracciones simultáneas se interferirían. Ya existe un mutex global `Global\APPTMS.CompudataStockRobot` (`DesktopLease`), pero **falla de inmediato** si está tomado en vez de esperar turno.
2. **Requiere escritorio interactivo desbloqueado** (`_check_desktop`): no funciona con Windows bloqueado, sin sesión iniciada, ni como servicio/SYSTEM. Las tareas deben ser "solo cuando el usuario haya iniciado sesión".
3. **Requiere 30 s sin teclado/ratón** para tomar el control y **cancela el ciclo si detecta intervención** del usuario. Si el equipo se usa a la vez, la extracción se aborta (correctamente) y debe reintentarse más tarde.
4. **Depende de la unidad de red `Z:`** (`\\192.168.1.253\sistemas`, `Z:\CRM7_Ventas\MENU7_FE.exe`), mapeada en la sesión del usuario. Si no está disponible → "error de conexión con Compudata".
5. **La carpeta de exportación (`C:\Exporta`) la define Compudata**, no el robot; la configuración solo debe coincidir con ella.
6. Las fechas iniciales de NV y OC están fijas en código (`PENDING_FROM = 2026-01-01`), configurables solo por argumento.

## 3. Problemas detectados frente a los nuevos requisitos

| # | Hallazgo | Impacto | Corrección propuesta (ciclo) |
|---|---|---|---|
| P1 | La tarea existente **"APPTMS Inventario Compudata"** está *Disabled* y apunta a `...\TMS\APPTMS\extractor\run_stock_robot.ps1`, **ruta que ya no existe**. Tiene 6 disparadores diarios (8:00–18:00 cada 2 h) y `StartWhenAvailable = False`. | No hay programación operativa. | `install.ps1` la detecta y la reemplaza por las nuevas tareas (C2). |
| P2 | `run_api_cycle` toma **un único bloqueo global** (`extractor.lock`) durante todo el ciclo y procesa los tres reportes juntos. | Tres tareas independientes se omitirían entre sí ("se omite este ciclo"). Falla de una afecta el registro de las otras. | Un bloqueo **por reporte** + coordinador de escritorio que **espera turno** (C2). |
| P3 | `DesktopLease` lanza error si el mutex está ocupado. | A las 00:00, 04:00… coinciden los tres procesos: dos fallarían. | Espera con timeout configurable (cola FIFO aproximada) (C2). |
| P4 | `state.json` es compartido y se reescribe completo (lectura‑modificación‑escritura). | Con procesos concurrentes se **pierden actualizaciones** de estado. | Estado separado por reporte (`state/<reporte>.json`) + escritura bajo bloqueo (C2/C3). |
| P5 | `INTERVAL_SECONDS = 900` fijo: lo usan `--watch`, "pendiente reciente" y "exportación recuperable". | Con 120/240 min se repetirían extracciones o se descartarían exportaciones válidas. | Usar el intervalo de cada reporte desde la configuración (C2). |
| P6 | No hay planificación por **hora de referencia**; `--watch` depende del proceso vivo. | No cumple "slots fijos" ni sobrevive reinicios. | Cálculo de *slots* desde la referencia (§4) (C2). |
| P7 | No existe archivo de configuración; todo es argumento/variable de entorno. | Cambiar frecuencias exige editar scripts. | `config.example.json` → `config.json` fuera de git (C2). |
| P8 | Un único log `stock_robot.log` (1 MB × 3) en la carpeta del código. | No hay logs por proceso ni `system.log`. | `logs/stock.log`, `pending_sales.log`, `purchase_orders.log`, `system.log` con rotación (C3). |
| P9 | `LoginError` detiene el robot; con disparos periódicos se reintentaría el login en cada disparo. | Riesgo de bloquear la cuenta de Compudata. | Tras `LoginError`, bloquear nuevos intentos de login hasta el siguiente *slot* o reset manual (C3). |
| P10 | La Intranet marca "Desactualizado" a los **60 min** (`audit.js FRESH_MINUTES`, `inventory.js`, `dashboard.js`, `StagingRepository.php` línea 75) y el texto dice "cada 15 minutos, L‑V 8:00–19:00". | Con stock cada 4 h, la Intranet mostraría el stock como desactualizado 3 de cada 4 horas. | Umbral por tipo (stock 4 h + margen, NV/OC 2 h + margen) y textos actualizados (C3, requiere despliegue — se coordinará). |
| P11 | Python: venv con 3.11.4. También hay 3.15 (uv). El código requiere ≥ 3.10 (`X | None`); pywin32 312 / comtypes no garantizan 3.15. | Instalación con versión incorrecta. | `install.ps1` exige 3.10–3.13, preferencia 3.11 vía `py -3.11` (C2). |
| P12 | Node.js (v24 presente) y `npm ci` no se validan en ninguna instalación. | Fallo de lectura de XLS. | Validar Node ≥ 18 y ejecutar `npm ci` en `install.ps1` (C2). |
| P13 | Equipo: **Windows 11 Home**, `AutoAdminLogon = 0`, suspensión en batería a los 3 min (en corriente: nunca). | Tras un reinicio no hay sesión → no hay extracción hasta que alguien inicie sesión. Con batería se suspende. | Ver decisiones D1–D3. |

## 4. Diseño propuesto para las tres programaciones

### 4.1 Planificación por *slots* (independiente de la duración)

```
slot(t) = referencia + floor((t − referencia) / intervalo) × intervalo
```

- Con referencia `00:00` → stock: 00, 04, 08, 12, 16, 20 h; NV y OC: cada 2 h en horas pares.
- Un reporte **está vencido** si su último *slot* completado (extracción confirmada) es anterior a `slot(ahora)`.
- La duración de una ejecución no desplaza los siguientes *slots*.
- **Recuperación**: si el equipo estuvo apagado, todos los *slots* perdidos colapsan en el actual → se ejecuta **una sola vez el reporte más reciente** por tipo, nunca la cola acumulada.
- Reintentos dentro del mismo *slot*: máximo configurable (p. ej. 3), con separación mínima (p. ej. 15 min). Si se agotan, se espera al siguiente *slot*.
- Los intervalos y la referencia se leen de `config.json`: cambiarlos **no requiere reinstalar ni editar Python**.

### 4.2 Tareas de Windows (Task Scheduler)

Tres tareas independientes en la carpeta `\VGV Extractor\`:

| Tarea | Script | Disparadores |
|---|---|---|
| `Inventario` | `run_stock.ps1` | Cada 15 min (alineado a la referencia) + al iniciar sesión (+2 min) |
| `Notas de venta` | `run_pending_sales.ps1` | Ídem |
| `Ordenes de compra` | `run_purchase_orders.ps1` | Ídem |

- El disparo cada 15 min es solo un **"tic"**: Python decide si el reporte está vencido y, si no, termina en < 1 s sin tocar Compudata. Así los intervalos 240/120 viven en la configuración.
- Configuración: `LogonType Interactive`, `MultipleInstances IgnoreNew`, `StartWhenAvailable`, límite de ejecución 60 min, permitido con batería.
- Al iniciar sesión tras un reinicio, el disparador de inicio de sesión ejecuta la recuperación controlada (§4.1).

### 4.3 Independencia y coordinación

```
 tarea Inventario ─┐     bloqueo propio      ┌─► ¿vencido? no → salir
 tarea NV ─────────┼──►  locks/<rep>.lock ──►┤
 tarea OC ─────────┘   (evita duplicados)    └─► sí → reenviar pendientes del reporte
                                                     → ¿exportación recuperable/pendiente reciente? → enviar sin extraer
                                                     → esperar turno de escritorio (mutex global, timeout)
                                                     → extraer en Compudata → validar XLS → outbox → API
                                                     → liberar escritorio → registrar resultado
```

- **Bloqueo por reporte**: impide dos ejecuciones del mismo proceso.
- **Coordinador de escritorio** = el mutex global existente, ahora con espera: las extracciones se serializan (Compudata no admite sesiones simultáneas) sin perder el *slot*.
- El **envío a la API no requiere el escritorio**: un reporte puede enviarse mientras otro se extrae.
- Un fallo (Compudata, XLS, API) solo afecta al reporte que lo sufre; las otras tareas siguen su programación.

### 4.4 Archivos a crear/modificar (ciclos 2–3)

- Nuevos: `extractor_config.py` (carga/validación de config), `scheduler.py` (slots, estado por reporte), `extractor.py` (CLI única: `run`, `status`, `history`, `flush`), `config.example.json`, `install.ps1`, `uninstall.ps1`, `start_extractor.ps1` (menú de administración sin VS Code), `run_stock.ps1`, `run_pending_sales.ps1`, `run_purchase_orders.ps1`, `status.ps1`, pruebas unitarias.
- Modificados (cambios mínimos, sin alterar reglas de extracción): `stock_robot.py` (ciclo por reporte, intervalo parametrizable), `compudata_desktop.py` (`DesktopLease` con espera), `report_sync.py` (estado por reporte, directorios configurables).
- Se conservan: `register_stock_task.ps1` / `run_stock_robot.ps1` quedarán como obsoletos (documentados) o se eliminarán — a confirmar.
- `requirements.txt`: sin dependencias nuevas previstas (todo con biblioteca estándar + pywin32 ya presente).

## 5. Pruebas ejecutadas en este ciclo

| Verificación | Resultado |
|---|---|
| Inventario de módulos, funciones y scripts | Completado |
| Estado de la tarea programada existente | Disabled; ruta de destino inexistente (P1) |
| Python / Node / unidad Z: / MENU7_FE.exe | Python 3.11.4 (venv), Node v24.15.0, `Z:` → `\\192.168.1.253\sistemas`, ejecutable presente |
| Tiempos reales de exportación | ~1,5 min para los tres en serie |
| Configuración de energía / inicio de sesión | AutoAdminLogon = 0; suspensión en batería 3 min |
| Pruebas automatizadas existentes (de la entrega anterior) | PHP 34/34, Python 46/46 |

No se ejecutó Compudata ni se envió información a producción.

## 6. Decisiones (respondidas el 16-12-2026)

| # | Decisión | Consecuencia para el ciclo 2 |
|---|---|---|
| D1 | **Horario laboral** | Ventana configurable (por defecto L‑V 08:00–20:00). Con referencia 08:00: stock 08, 12, 16 h; NV/OC 08, 10, 12, 14, 16, 18 h. Fuera de la ventana no se extrae (sí se reenvían pendientes). |
| D2 | **Documentar inicio de sesión automático** (Sysinternals Autologon) | Se documenta en README_LOCAL_INSTALL.md; `install.ps1` no lo configura automáticamente (requiere decisión y credenciales del administrador). |
| D3 | **Equipo no dedicado** | Se prevén cancelaciones por uso del teclado/ratón: reintento dentro del *slot* con separación mínima y aviso en logs/estado. Recomendado programar los *slots* cuando el equipo esté menos en uso. |
| D4 | **Reemplazar la tarea antigua** | `install.ps1` elimina "APPTMS Inventario Compudata"; `register_stock_task.ps1` y `run_stock_robot.ps1` se retiran. |
| D5 | **Ajustar el umbral de la Intranet** | Ciclo 3: umbral por tipo de reporte en PHP y frontend (requiere despliegue). |

Texto original de las preguntas:

- **D1. Horario**: ¿24 h (como el ejemplo 00:00, 02:00…) o restringido a horario laboral? En 24 h el equipo debe quedar encendido, con sesión iniciada y **desbloqueado** toda la noche.
- **D2. Inicio tras reinicio**: sin inicio de sesión automático no hay extracción hasta que alguien inicie sesión. Opción: inicio de sesión automático (Sysinternals Autologon, contraseña cifrada por LSA) en una cuenta local dedicada. Tiene implicancias de seguridad física del equipo.
- **D3. Equipo dedicado**: si el equipo lo usa una persona, las extracciones se cancelarán al detectar teclado/ratón y se reintentarán dentro del *slot*.
- **D4. Tarea antigua**: reemplazar/eliminar "APPTMS Inventario Compudata" y los scripts `register_stock_task.ps1` / `run_stock_robot.ps1`.
- **D5. Umbral de "Desactualizado" en la Intranet (P10)**: requiere desplegar PHP y frontend.

## 7. Ciclo 2 — Programación y configuración local

### Implementado

- `config.example.json`: rutas de Compudata/exportación, procesamiento, pendientes, enviados, estado y logs; API HTTPS; intervalos 240/120/120 min; referencia y ventana laboral; política de reintentos.
- `extractor_config.py` valida el JSON y las rutas configurables. El archivo activo se instala fuera del repositorio en `%LOCALAPPDATA%\\VGV\\extractor\\config.json`; los secretos siguen en Credential Manager.
- `extractor_schedule.py` calcula turnos anclados a `reference_time`. Si hubo apagado, solo queda vigente el último turno actual por reporte; no se ejecutan turnos acumulados. Limita intentos a 3 por turno, con separación configurable.
- `extractor_runner.py` ejecuta un tipo de reporte de forma independiente, presenta estado/historial y reintenta pendientes.
- `Outbox` ahora admite locks por reporte y envío filtrado por tipo. Las actualizaciones al `state.json` se protegen con un lock aparte y recargan el estado actual antes de escribir para no pisar datos de otro proceso.
- `DesktopLease` espera hasta el tiempo configurado por el mutex global de Windows y serializa el control de Compudata. El bloqueo individual por reporte evita duplicar ese tipo mientras espera.
- El XLS validado queda archivado en `processing/<reporte>` (se conservan los cinco últimos por reporte); el payload pendiente/enviado conserva su propio directorio.
- PowerShell: instalador, desinstalador, menú de operación, estado y tres wrappers manuales/por tarea. La instalación crea tres tareas independientes cada 15 min como “tic” de evaluación y al iniciar sesión; el planificador Python decide si toca extraer según config. Usa `StartWhenAvailable`, `IgnoreNew`, usuario interactivo y escritorio desbloqueado.
- La instalación valida Python 3.10–3.13 (prioriza 3.11), Node.js 20+ (requisito real del paquete XLS), `requirements.txt`, `npm ci`, rutas y locks. La autoprueba no inicia Compudata ni contacta la API. Se eliminó el modo `--watch` de 15 minutos para evitar una programación alternativa incompatible.
- `install.ps1` reemplaza la tarea antigua solo después de registrar y verificar las tres nuevas. `uninstall.ps1` elimina tareas pero conserva config, pendientes, historial, logs y entorno virtual.

### Archivos de ciclo 2

`extractor_config.py`, `extractor_schedule.py`, `extractor_runner.py`, `config.example.json`, `install.ps1`, `uninstall.ps1`, `start_extractor.ps1`, `run_stock.ps1`, `run_pending_sales.ps1`, `run_purchase_orders.ps1`, `status.ps1`; cambios en `report_sync.py`, `stock_robot.py`, `compudata_desktop.py`, `.gitignore` y pruebas; retiro de `register_stock_task.ps1` y `run_stock_robot.ps1`.

### Verificaciones

- Python: 53 pruebas pasan.
- Python: compilación de módulos modificados pasa.
- PowerShell: parser de Windows valida todos los `.ps1`; objetos de repetición semanal + inicio de sesión + settings se crearon y revisaron sin registrar tareas.
- JSON de ejemplo: válido; carga Python confirma intervalos 240/120/120 y ruta `C:\\Exporta`.
- No se ejecutó `install.ps1`, no se modificó el Programador de tareas y no se inició Compudata. La tarea antigua sigue deshabilitada hasta que se decida ejecutar el instalador.

### Pendiente para ciclos 3 y 4

- Ciclo 3: logs rotativos por reporte, estado de recuperación/reintentos, monitoreo y umbrales de frescura por reporte en Intranet/API.
- Ciclo 4: pruebas controladas de las tres extracciones, recuperación tras reinicio, fallo de Compudata/API, concurrencia real y verificación MySQL/Intranet; guías `README_LOCAL_INSTALL.md`, `README_OPERATIONS.md`, `TEST_REPORT.md` y diagrama.
- La instalación de tareas es interactiva: no se automatiza Autologon. Tras reiniciar Windows se recupera al iniciar sesión; el escritorio debe permanecer desbloqueado durante la extracción.

## 8. Ciclo 3 — Recuperación, monitoreo y frescura

- Se corrigió el paso de la configuración completa al planificador en la ruta real de las tareas. Se vuelve a leer el estado del turno bajo el bloqueo del reporte y se serializan con espera breve las escrituras a `state.json`.
- Una interrupción después de validar el Excel se recupera sin abrir Compudata de nuevo. El reenvío manual procesa los tipos disponibles aunque otro esté ocupado. Los fallos de acceso ponen en pausa el inicio de sesión de Compudata durante dos horas, compartidas por los tres tipos; no bloquean los envíos.
- El escritorio queda libre durante la validación del Excel y el envío. El estado muestra turno, intentos, último resultado y pendientes; los logs rotativos separan los tres reportes y la autoprueba del sistema.
- PHP publica la frescura por reporte (240/120 min más 30 min) y la Intranet la usa en lugar del umbral anterior de 60 min. No requiere migraciones.
- Validación local: pruebas Python y PHP, sintaxis JS y comprobación del límite de frescura. No se registraron tareas, no se inició Compudata y no se desplegó. La ejecución real en Windows, la recuperación tras reinicio y la comprobación integral de MySQL/Intranet quedan para el ciclo 4.
