# Intranet VGV — Continuidad del desarrollo

**Actualizado:** 11 de diciembre de 2026  
**Estado:** backend PHP/MySQL implementado y separado; migración Node archivada. Pendiente crear la base real, ejecutar migraciones y validar integración HTTPS desde cPanel.

## Arquitectura vigente

- `public/`: frontend estático para GitHub Pages como preview o para despliegue estático directo.
- `api/`: backend PHP 8.2+, PDO/MySQL, rutas REST y migraciones.
- `legacy/node-server/`: backend Express anterior conservado únicamente como referencia histórica.
- GitHub Actions despliega `public/` a Pages y `api/` por FTPS a cPanel.
- La API mantiene contratos `/api/auth/*`, `/api/estado`, `/api/notas-pendientes`, `/api/stock`, `/api/oc` y `/api/gps/*`.
- La autenticación usa cookies HttpOnly, sesión MySQL de ocho horas y CSRF en mutaciones.
- Las credenciales reales no deben existir en repositorio, frontend, workflow ni archivos compartidos.

## Separación frontend/backend - PHP

- `public/` contiene exclusivamente el frontend listo para GitHub Pages.
- `api/` contiene el backend PHP/MySQL; `api/public` es el Document Root público.
- `legacy/node-server/` conserva el backend Express anterior para auditoría y migración,
  pero no forma parte del despliegue PHP ni debe instalarse en producción.
- GitHub Pages permanece como preview/conexión hacia el backend cPanel mediante
  `https://intranet.vgv.cl` y `CORS_ALLOWED_ORIGINS`.
- El despliegue cPanel de GitHub Actions instala Composer y publica únicamente `api/`.

## Integración extractor → API VGV — 16 de diciembre de 2026

El extractor ya no escribe en MySQL: valida los XLS de Compudata y los envía por HTTPS a
`POST /api/integraciones/extractor/{stock,notas-venta,ordenes-compra}` con un token de integración
revocable (credencial de Windows `VGV.Extractor.API`). Si la API no responde, los reportes quedan en
un outbox local y se reenvían. El historial se ve en **Historial y auditoría**. Operación, despliegue y
contrato: `docs/INTEGRACION_EXTRACTOR.md`; diagnóstico: `AUDIT_INTEGRATION.md`. Las secciones
siguientes sobre XAMPP describen la prueba anterior (modo `--sink local-mysql`).

## Alcance actual

El proyecto es una SPA frontend de demostración. Mantener el trabajo incremental sobre la aplicación existente: no rehacer el diseño, la navegación ni los módulos ya implementados.

El servidor Express implementa login para una cuenta administradora y persiste el snapshot del demo en MySQL. No hay usuarios operativos autenticados por rol ni conexión a Compudata, GPS o integración externa.

## Prueba de importación de inventario — 11 de diciembre de 2026

Se autorizó desarrollar un extractor independiente y probar primero en XAMPP,
sin escribir en producción. La fuente confirmada para esta prueba no es una
consulta MySQL: es el informe de la aplicación Windows **Informes > Inventario >
Artículos en bodega > Todas las bodegas**, exportado a
`C:\Exporta\Articulos_por_Bodegas_*.xls`.

- `extractor/stock_import.py` valida e importa a la base separada
  `compudata_staging_local`, tablas `stock_current` y `stock_imports`.
- La primera carga real contiene 30.428 pares producto/bodega: 15.397 en B-1 y
  15.031 en B-2. Conserva los 786 registros con stock negativo del origen.
- Se verificó igualdad de todos los registros importados con el archivo,
  repetición sin duplicados y rollback real ante un fallo de inserción.
- Veintiséis pruebas automatizadas Python cubren el importador y la orquestación
  del robot con escritorio simulado, sin controlar Compudata durante las pruebas.
- `stock_import.py --watch` revisa nuevas exportaciones cada 15 minutos. No genera informes en
  Compudata ni actualiza la fuente por sí mismo; no es una tarea de inicio de
  Windows. Su proceso anterior se detuvo antes de la primera prueba del nuevo robot.
- No se modificaron el estado operativo del demo ni sus credenciales. El backend
  Express consulta el inventario staging mediante `STAGING_DB_*`, con lectura
  transaccional consistente y sesión de administrador.
- La pantalla **Abastecimiento > Inventario por bodega** (`#/inventory`) incluye
  búsqueda por código/nombre, filtro de bodega, 100 registros por página,
  fechas de procedencia/importación y aviso de antigüedad a partir de 2 h 30 min.
  La sesión revisa XAMPP cada minuto; actualizar no genera un informe nuevo.
- Se eliminaron los valores predeterminados de rutas a `Z:`. Stock ya no lee
  archivos desde Express. NV/OC sin rutas explícitas responden como integración
  pendiente; NV conserva carga manual. Sus extractores, conexión productiva y
  consulta directa a Compudata siguen pendientes.
- Se probó una segunda generación y exportación del informe mediante control
  de escritorio, después de que el usuario desplegara el submenú. El archivo
  exportado a las 13:04 se importó a las 13:05 y el frontend mostró sus nuevas
  fechas automáticamente. Se compararon todos sus 30.428 registros contra
  XAMPP. Esa prueba asistida no valida el nuevo robot Python.
- `extractor/stock_robot.py` y `extractor/compudata_desktop.py` implementan un
  robot Windows independiente de VS Code: sesión existente de Compudata,
  informe 20154, exportación nueva/estable, confirmación del archivo exacto y
  carga transaccional a XAMPP. Incluyen exclusión entre procesos, comprobaciones
  de actividad del usuario, tiempos límite y logs rotativos.
- La prueba real del robot llegó al login al elegir **Actual / Año 2026**, pero
  se detuvo al localizar el usuario, antes de enviar la clave. El listado se cambió
  a ComboBox nativo completo y requiere un nuevo ensayo real; todavía no se
  habilitó `stock_robot.py --watch`, ninguna tarea Windows ni producción.
  Requiere Windows desbloqueado; las protecciones de actividad son de mejor
  esfuerzo y no reemplazan una sesión dedicada. La programación persistente en
  el servidor local queda para después de validar el flujo en este desktop.
- La opción `--compudata-exe` arranca Compudata desde su carpeta de trabajo y
  permite autenticar con la credencial genérica `APPTMS.Compudata` del usuario
  Windows. No lee la credencial si ya existe una sesión activa.
- Validado en este desktop el 11-12-2026: el robot inició sesión como
  MAURO OLEA, generó y exportó `Articulos_por_Bodegas_11-12-2026_15_01.xls`,
  y la carga #4 (30.428 filas, 2 bodegas) quedó en XAMPP. Compudata escribe el
  usuario elegido sobre el texto anterior; el robot vacía el campo, elige por
  clic real y escribe la clave con pulsaciones. El aviso `ATENCION` aparece
  como ventana hija de Compudata. Falta un ciclo completo sin intervención
  manual tras estas correcciones.
- Programación: tarea de Windows `APPTMS Inventario Compudata`
  (`extractor\register_stock_task.ps1`), lunes a viernes a las 08, 10, 12, 14,
  16 y 18 h, solo con sesión interactiva. Aviso de antigüedad: 2 h 30 min.
- 11-12-2026: tarea **deshabilitada** en el desktop del usuario porque toma
  teclado y pantalla. Este PC es Windows 11 Home (una sola sesión, sin RDP
  entrante). Pendiente: máquina dedicada (servidor o PC/VM Windows Pro/Server)
  con sesión del robot abierta. Alternativa sin UI: consulta SQL de solo lectura
  al MySQL de Compudata (`192.168.1.253:3306`, bases `ferreteria_vgv_emp1` y
  `ferreteria_vgv_general`), requiere un usuario SELECT dedicado.
- 11-12-2026: el ciclo del robot incluye **Artículos Pendientes de Notas de
  Ventas** (menú Notas de Venta, comando 20023, filtro de fecha de emisión desde
  `--pending-from`, por defecto 2026-01-01, hasta hoy). Importador
  `extractor\pending_import.py` → tablas `sales_pending_imports` y
  `sales_pending_current` (reemplazo completo transaccional). Compudata exporta
  RUT y RAZON SOCIAL con encabezados cruzados; el importador los corrige.
  `--only-pending` ejecuta solo este informe. Validado: carga #2, 1.672 líneas,
  576 notas. El módulo comercial (`/api/notas-pendientes`) lee la última carga
  confirmada desde XAMPP (`server\sales-pending-database.js`, mismas
  `STAGING_DB_*` que stock); si no hay carga usa `NVP_PATH`. La carga manual de
  archivo sigue teniendo prioridad hasta pulsar «Actualizar».
- 11-12-2026: el ciclo del robot incluye **Artículos Pendientes por Orden de
  Compra** (OC en tránsito; menú Ordenes de Compras, comando 20058, filtro de
  fecha de emisión desde `--oc-from`, por defecto 2026-01-01, hasta hoy; las OC
  anteriores sin cerrar quedan fuera). Importador `extractor\oc_import.py` →
  tablas `purchase_pending_imports` y `purchase_pending_current`. Las dos
  últimas columnas del XLS no tienen encabezado (cliente y bodega); se rechazan
  exportaciones sin ellas. `--only-oc` ejecuta solo este informe. Validado:
  carga #1, 1.500 líneas, 589 OC. `/api/oc` lee la última carga desde XAMPP
  (`server\oc-database.js`); si no hay carga usa `OC_PATH`.
- La vista `#/inventory` muestra una fila por producto y una columna por bodega.
- Pasaron nueve pruebas Node enfocadas en API de inventario, transacciones,
  vista, filtros, paginación y regresión de autenticación. La vista se verificó
  en el navegador integrado con sesión existente, búsqueda por código y filtro
  B-2. No se creó ninguna cuenta ni sesión de prueba en la base operativa.

Instalación, variables de entorno y límites en
[Despliegue cPanel — prueba local de stock](docs/DESPLIEGUE_CPANEL.md).

## Decisiones funcionales vigentes

### Despliegue backend

- El frontend y el backend deben desplegarse juntos en el subdominio cPanel,
  manteniendo las llamadas relativas `/api/*` y una única aplicación HTTP.
- GitHub Pages conserva una preview estática del frontend. No se debe presentar
  como entorno operativo persistente mientras esté aislado del backend cPanel.
- cPanel ejecuta el backend Express mediante Passenger. La base operativa es
  MySQL/MariaDB del hosting y las credenciales se configuran en las variables
  de entorno de la aplicación Node.js, nunca en el repositorio.
- La integración directa con Compudata es una fase posterior y solo deberá
  ejecutarse mediante una cuenta de base de datos dedicada de solo lectura.

- Compudata es la fuente oficial. Los cuatro Excel revisados son antecedentes para identificar campos y estructuras, no fuentes operativas.
- La integración futura será mediante una capa backend de solo lectura al servidor MySQL de Compudata. No hay credenciales, consultas ni conexiones implementadas.
- Las cotizaciones no se relacionan automáticamente con Notas de Venta.
- Las solicitudes comerciales se originan en Notas de Venta. Las solicitudes de abastecimiento pueden ser independientes; una OC se conserva solo si se selecciona explícitamente.
- No inferir desde una OC productos, cantidades, origen, destino ni que la operación sea un retiro. Los datos operativos de abastecimiento se capturan explícitamente.
- Logística utiliza una bandeja unificada. Una planificación puede agrupar solicitudes comerciales y de abastecimiento; camión y conductor corresponden a la planificación completa.
- Las guías se emiten en Compudata. Su incorporación manual en el frontend es una simulación, no el procedimiento operativo definitivo. Se permite probar una guía sin solicitud asociada.
- El GPS es solo una posibilidad futura; no hay conexión real ni se debe presentar como fuente que crea o cierra planificaciones.
- Los datos iniciales son ficticios; el estado operativo se guarda en MySQL y se restaura al iniciar sesión.
- El seguimiento comercial por NV (comentario + fecha próxima de entrega) se registra en la columna «Seguimiento» de Comercial y se guarda en el estado de la intranet (`noteFollowUps`, historial por NV con usuario y fecha), no en Compudata ni en staging; sobrevive a las reimportaciones. El último registro aparece en el detalle de antigüedad del dashboard y en su exportación CSV.
- El acceso de administrador usa una sesión de servidor de ocho horas. Los roles del prototipo siguen siendo reglas de interfaz, no permisos individuales.

## Corrección funcional más reciente

Se aclaró la procedencia de datos y se redujeron las inferencias en los formularios:

- Se eliminó el catálogo ficticio de productos de abastecimiento y se dejó la captura de productos y cantidades explícita.
- Se hizo opcional la referencia a OC y se evitaron valores operativos precargados desde ella.
- Se identificaron NV, cotizaciones, OC y guías como información de demostración, sin conexión con Compudata.
- Se aclaró que la incorporación de guías es simulada y se mantuvo el caso sin solicitud asociada.
- Se añadieron avisos sobre Compudata como fuente oficial, el carácter estructural de los Excel y la futura integración de solo lectura.

Archivos ajustados en esta corrección:

- `src/data/store.js`
- `src/app.js`
- `src/views/procurement.js`
- `src/views/requests.js`
- `src/views/planning-inbox.js`
- `src/views/plans-guides.js`
- `src/views/audit.js`
- `src/views/dashboard.js`
- `src/components/layout.js`

## Módulo Control de Mantenciones y Reparaciones

Ruta `#/maintenance` (menú Control). Archivos: `src/views/maintenance.js`, y ajustes en `store.js` (colección `maintenance`, `brand` y `mileage` en vehículos), `app.js`, `layout.js` y `styles.css`. Los registros se vinculan al vehículo por `vehicleId` sin duplicar sus datos. Estado: Atrasada (plazo o km superado), Próxima (≤ 30 días o ≤ 1.500 km), Vigente, Sin programar. Registran Logística, Administrativo y Gerencia; el resto consulta. Datos ficticios en memoria, fecha de referencia 20-nov-2026. Marca y kilometraje son datos de demostración pendientes de confirmar contra la fuente real.

## Observaciones sobre las fuentes

- El archivo llamado histórico de Notas de Venta presenta encabezados `N° COTI`; no confirma por sí solo el esquema operativo de Notas de Venta. Confirmar la fuente real antes de implementar consultas.
- El Excel de Órdenes de Compra no respalda detalles de productos ni destinos. No asignar significado semántico a encabezados ambiguos como `E`, `CTO CTO`, `CTO.CTO`, `RUT REF` u `OBS REF` sin confirmación.
- No implementar vínculos automáticos basados en referencias textuales de cotizaciones, NV, OC o guías.
- La relación entre Entel, Location World y VGV permanece pendiente. La documentación GPS compartida no autoriza asumir proveedor contratado ni conectar servicios.

## Validación realizada

**Exitoso:**

- `node --check` pasó en los 16 archivos JavaScript.
- Las 17 rutas del prototipo se renderizaron sin excepciones JavaScript.
- Se probaron creación de solicitudes comerciales desde NV y solicitudes de abastecimiento independientes o con OC seleccionada explícitamente.
- Se probó una planificación mixta con solicitudes de ambos orígenes.
- Se probó la incorporación y consulta de una guía sin solicitud asociada.
- El servidor local respondió HTTP 200 cuando estuvo iniciado.

**Pendiente o no concluyente:**

- La comprobación de responsive móvil no fue concluyente: el viewport reportó 390 px, pero la página/captura continuó mostrando un ancho cercano a escritorio.
- Algunos primeros intentos de automatización fallaron por servidor detenido, una ventana modal abierta o un selector ambiguo; las pruebas funcionales correspondientes se repitieron y pasaron.
- Las operaciones de demostración no persisten al recargar la página.

## Estado al dejar esta nota

- El servidor local de validación está detenido; no había un listener en el puerto `8765`.
- Los cambios de archivos están guardados localmente.
- La pestaña de vista previa embebida en VS Code quedó abierta; el intento de cerrarla fue interrumpido por actividad del usuario.
- El nombre previsto del directorio de trabajo es `Intranet\intranet`. El renombrado queda pendiente si Windows mantiene abierta la carpeta original. No se creó commit.

## Siguientes pasos sugeridos

1. Retomar desde el frontend existente y releer las decisiones documentales antes de añadir reglas o formularios.
2. Confirmar con el responsable de Compudata el esquema operativo de NV y el significado de columnas ambiguas antes de diseñar consultas.
3. Si se necesita cerrar la validación visual, repetir la prueba responsive con un viewport móvil verificable.
4. Mantener fuera de alcance la conexión MySQL, backend, credenciales, emisión tributaria y GPS hasta contar con aprobación y definición técnica.
