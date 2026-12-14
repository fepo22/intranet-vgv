# Inventario y auditoría del sistema anterior

## Estado y alcance

Se revisó el snapshot indicado por el responsable en `Descargas/App-Vgv-2.1.3-main/App-Vgv-2.1.3-main/`. Los archivos originales permanecen intactos fuera del workspace `intranet`. El workspace de `intranet` no tiene `.git`; tampoco se recibió historial Git, acceso a las hojas/Drive activos ni configuración de despliegue. La auditoría describe el código entregado, no certifica qué versión está actualmente publicada o en uso.

El nombre de la carpeta dice `2.1.3`, pero el pie de la interfaz dice `v1.2`. No se encontró metadato de versión que resuelva la discrepancia, por lo que la versión efectiva no queda verificada.

## Inventario de archivos y componentes

| Ruta relativa al snapshot | Contenido observado |
|---|---|
| `index.html`, `style.css`, `script_v2.js` | PWA cliente de una sola página; pantallas de login, menú, entregas, compras, revisión y confirmación; JavaScript concentrado en un archivo con funciones globales y manejadores inline |
| `manifest.json`, `service-worker-v4.js` | Manifiesto instalable y caché del shell de la aplicación |
| `.github-publish/` | Segunda copia de HTML, CSS, JS, manifiesto y Service Worker; sus cinco archivos difieren de los de la raíz, así que son snapshots distintos y no se determinó cuál es fuente de verdad |
| `.github-publish/backend/apps-script-revision-ruta.gs` | Backend Google Apps Script para login, operaciones y consultas de usuarios, camiones y proveedores |
| `.github-publish/Appweb-3.0/` | Prototipo separado TypeScript/Express/Zod/Prisma, store en memoria, esquema Prisma y configuración de ejemplo |
| `VgvApp2.1.1-main/` y `.github-publish/VgvApp2.1.1-main/` | Recursos gráficos/instructivo asociados a una carpeta de versión anterior; no se inspeccionaron como lógica de aplicación |

No hay un repositorio Git ni una bitácora que permita reconstruir cuándo o por qué divergieron las copias de publicación.

El frontend legado no incluye manifiesto de paquetes ni proceso de build propio; usa APIs del navegador y carga tipografías de Google Fonts. Appweb 3.0 sí incluye `package.json`/lockfile y scripts TypeScript/Prisma; no se ejecutaron esos scripts ni se validó el prototipo.

## Funcionalidades comprobadas en el código

- **Acceso:** lista de usuarios y patentes cargada desde Apps Script; el formulario exige usuario, contraseña y patente. Apps Script busca las credenciales en una hoja `Usuarios`.
- **Entregas:** captura tipo de documento (guía/factura), número, foto y estado (conforme, sujeto a revisión o falta material), más usuario, rol, patente y fecha/hora del cliente.
- **Proveedores/compras:** módulo habilitado para administrador o cuando hay asignación; las asignaciones se buscan por patente en la planificación y pueden mostrarse varias. Al registrar se guarda el documento y se actualizan celdas de la asignación.
- **Revisión previa de ruta:** checklist con ocho categorías y 27 ítems marcables, foto del tablero, odómetro y observaciones. El cliente exige marcar todos los ítems para enviar.
- **Regla de lunes:** el cliente muestra bloqueo/recordatorio los lunes a quien no sea administrador. El backend consulta si ya hay una revisión para chofer, patente y fecha al iniciar sesión, y valida que el checklist enviado esté completo; no se encontró una regla backend que haga cumplir el lunes.
- **Fotografías:** el cliente redimensiona a un ancho máximo de 1024 px y genera JPEG antes de enviar en Base64. Apps Script guarda el archivo en Drive y registra una URL.
- **PWA:** manifiesto con modo standalone y Service Worker que cachea recursos GET del shell. Los POST de registro requieren red; no existe cola de escritura offline ni uso de IndexedDB.
- **Auditoría técnica:** Apps Script crea hojas `LOGS` y `ERRORES`, pero los errores del propio registro de logs se silencian.

## Integraciones y persistencia actuales según el código

- Google Sheets contiene usuarios, camiones, proveedores, entregas, planificación de compras, revisiones y hojas de log/errores.
- Google Drive almacena fotos de entregas y de revisión.
- El frontend apunta directamente a una URL de Apps Script. El código incluye identificadores fijos de hojas/carpetas; los valores no se reproducen aquí.
- No se verificó que los documentos o carpetas referenciados existan, que el script esté desplegado ni cuáles sean sus permisos efectivos.

## Funcionalidad no encontrada en el snapshot

No se encontraron pantallas/consultas de historial logístico ni dashboard; gestión completa de flota, incidencias, usuarios/roles o permisos; recuperación de contraseña; sesiones con refresh tokens; estados de sincronización; IndexedDB; ni validación de lunes obligatoria en servidor. La hoja de logs es escritura técnica, no un historial consultable de operaciones.

## Prototipo Appweb 3.0

La carpeta `Appweb-3.0` contiene un backend de demostración, no una migración lista para producción: los endpoints consultan datos hardcodeados en `demoStore.ts`; las rutas de entrega/revisión devuelven una respuesta placeholder en vez de persistir; no se observó uso del cliente Prisma, emisión/validación JWT ni middleware de autorización. El esquema sí bosqueja usuarios, camiones, proveedores, rutas, entregas y revisiones, pero usa `cuid` y no incluye todavía el modelo requerido por Intranet VGV. No asumir ni reutilizar sus respuestas de éxito como evidencia de persistencia real.

## Reutilización y reconstrucción

- **Conservar como referencia funcional:** estructura de formularios, vocabulario, ocho categorías y detalles de rutas asignadas, después de validación operacional.
- **Reutilización directa de código:** no recomendada todavía; el cliente está acoplado a Apps Script, concentra funciones globales y confía en estado del navegador. La copia `.github-publish` tampoco coincide byte a byte con la raíz.
- **Reconstruir para v3:** API, autorización, persistencia, auditoría de negocio, sincronización offline y experiencia modular; validar primero las reglas y el mapeo de datos.
- No se modificó ni se movió el snapshot anterior.

## Pendientes para cerrar la auditoría operacional

1. Identificar con el responsable cuál copia de frontend está publicada y compartir la revisión efectiva del Apps Script.
2. Confirmar esquemas/encabezados reales y exportaciones anonimizadas de Sheets.
3. Confirmar permisos y estructura de Drive, políticas de fotos y funcionamiento real de los triggers/procesos.
4. Validar los flujos y excepciones con usuarios de terreno, logística y administración.

No compartir credenciales, contraseñas ni datos personales reales para completar estos pasos.
