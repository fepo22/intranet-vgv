# Arquitectura propuesta para Intranet VGV

## Estado y alcance

Propuesta inicial basada en los requisitos y contrastada parcialmente con el snapshot entregado. No está validada contra los procesos reales ni contra los datos activos; requiere revisión del responsable antes de implementar. No contempla contratar infraestructura ni desplegar a producción.

La auditoría del snapshot en `Descargas/App-Vgv-2.1.3-main/` confirmó un frontend estático que llama directamente a Apps Script/Sheets/Drive, más un prototipo independiente `Appweb-3.0`. Este último usa un store de demostración y no debe considerarse arquitectura ya aprobada ni persistencia real. Los archivos de frontend de la raíz y `.github-publish` son distintos; se debe seleccionar una fuente de verdad antes de cualquier transición.

## Principios

- Separar frontend, API, persistencia y almacenamiento de archivos.
- Usar un backend modular como autoridad para permisos, reglas, estados y auditoría.
- Mantener una fuente de verdad transaccional en PostgreSQL.
- Diseñar el modo offline como captura local pendiente, nunca como confirmación del servidor.
- Mantener trazabilidad de operaciones, cambios y sincronización.
- Evitar microservicios en la primera etapa; iniciar con un monolito modular que pueda evolucionar.

## Componentes

1. **Frontend PWA:** HTML, CSS y JavaScript modular; interfaz adaptable a escritorio y móvil. Service Worker para recursos de aplicación e IndexedDB para borradores/operaciones pendientes y metadatos de sincronización. Esto reemplaza la caché actual del shell, que no permite enviar operaciones offline.
2. **API REST:** Node.js LTS y Express. Validación de entrada con Zod; rutas versionadas; capa de módulos de dominio, servicios y acceso a datos con Prisma.
3. **PostgreSQL:** datos relacionales normalizados, claves foráneas, restricciones e índices definidos según consultas y reglas confirmadas.
4. **Archivos:** almacenamiento persistente externo a PostgreSQL, inicialmente en volumen local controlado; guardar metadatos y referencia al objeto en la base. Diseñar una abstracción de almacenamiento para permitir un destino compatible con S3 posteriormente.
5. **Proxy e infraestructura local:** Docker Compose para desarrollo y Nginx como proxy en un entorno de despliegue futuro. HTTPS y endurecimiento del servidor se definirán en una fase de infraestructura, sin aprovisionar producción ahora.

## Organización lógica del backend

- `config`: configuración validada desde variables de entorno.
- `middleware`: autenticación, autorización, límites de solicitudes y manejo consistente de errores.
- `modules`: casos de uso agrupados por dominio (usuarios, entregas, compras, flota, inspecciones, historial).
- `services`: servicios transversales como archivos, sincronización y auditoría cuando no pertenezcan a un solo dominio.
- `utils`: utilidades pequeñas y compartidas.
- Prisma: esquema, migraciones y cliente de persistencia.

Los nombres y límites de módulos son preliminares. La auditoría y el modelado de procesos pueden cambiar esta organización.

## Identidad, autorización y sesión

El demo desplegable implementa una cuenta administradora con hash scrypt, sesión opaca persistida en MySQL y cookie `HttpOnly`/`SameSite` de 8 horas (`Secure` en producción). Esto protege las API del demo, pero no resuelve identidad individual de usuarios operativos ni autorización de negocio; tampoco sustituye la arquitectura de producción propuesta abajo.

- Hash de contraseñas con Argon2id.
- Autorización aplicada en backend en cada operación protegida; roles/permisos se administran en servidor.
- JWT de corta duración y refresh tokens rotatorios, con revocación y almacenamiento seguro de credenciales de sesión.
- Cookies `HttpOnly`, `Secure` y `SameSite` en despliegues HTTPS; definir protección CSRF según el flujo final de cookies.
- Rate limiting en autenticación y endpoints sensibles; Helmet y validación de entradas.
- No guardar contraseñas, tokens ni secretos en texto plano, IndexedDB, logs o repositorio.
- Definir política de expiración, revocación, recuperación de cuenta y auditoría antes de cerrar autenticación.

## Sincronización offline

1. Asignar un identificador idempotente a cada operación creada en el dispositivo.
2. Persistir localmente estado, carga y adjuntos en cola; indicar claramente que siguen pendientes.
3. Enviar por API al recuperar conexión; validar y autorizar de nuevo en el servidor.
4. Registrar el identificador de operación en servidor y procesar de forma idempotente para evitar duplicados.
5. Marcar como sincronizada solo tras respuesta satisfactoria persistida por el servidor; representar conflictos y errores sin ocultarlos.
6. Definir políticas de reintento, tamaño/cantidad de datos locales, retención, limpieza del dispositivo y resolución de conflictos antes de producción.

IndexedDB no es un almacén seguro para secretos. La estrategia de fotografías offline y sus límites deben definirse tras conocer dispositivos y volúmenes.

## Observabilidad y operación

Registrar errores y eventos de auditoría con identificadores de correlación, actor y entidad cuando corresponda; excluir secretos y minimizar datos personales. Incorporar copias de seguridad y restauración probada antes de producción. Métricas, retención y alertas quedan por especificar.

## Brechas confirmadas respecto del snapshot

- El snapshot legado depende de Apps Script/Sheets; el demo de Intranet VGV ahora tiene autenticación de administrador y persistencia MySQL, pero sus roles operativos siguen siendo reglas del cliente y no autorizaciones por usuario.
- La política semanal se aplica visualmente en el cliente y debe trasladarse a una regla backend con fecha/zona horaria aprobadas.
- Las fotos se envían como Base64 y se guardan en Drive; v3 debe usar carga validada y almacenamiento persistente externo a PostgreSQL.
- Appweb 3.0 no implementa aún PostgreSQL ni almacenamiento en sus rutas de escritura; utilizarlo como referencia de compatibilidad únicamente después de sustituir la demo por casos de uso persistentes y protegidos.

## Decisiones arquitectónicas pendientes

- Política definitiva de autenticación/sesiones y recuperación de cuenta.
- Proveedor y topología de almacenamiento de fotografías, límites y retención.
- Alcance offline por operación y resolución de conflictos.
- Política de conservación de registros y datos personales.
- Hosting, dominios y configuración productiva (no se aprovisiona en esta fase).
