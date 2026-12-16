# Plan de desarrollo por fases

## Estado PHP actualizado

Completado: auditoría Express, migración de estructuras PHP/MySQL, separación de
`public/` y `api/`, autenticación/sesión/CSRF, migraciones, staging, endpoints GPS
y suite PHP inicial.

Pendiente condicionado por cPanel: crear MySQL, ejecutar migraciones, crear
administrador con `password_hash()`, configurar dominios/CORS/HTTPS y validar
integración extremo a extremo.

## Principio de avance

Construir en entregas pequeñas con criterios de aceptación, pruebas y documentación. Cada fase tiene una puerta de aprobación; no avanzar con defectos críticos ni convertir propuestas o requisitos no confirmados en reglas de negocio. Este documento es planificación: la actualización funcional integral vigente no autoriza comenzar desarrollo.

## Fase 0 — Auditoría y definición (snapshot inspeccionado; validación pendiente)

- **Objetivo:** comprender VGV App 2.1.3, procesos, integraciones y datos.
- **Entregables:** inventario del snapshot como antecedente, arquitectura propuesta, especificación funcional, modelo conceptual, plan de migración, riesgos, decisiones pendientes e informe de validación.
- **Pruebas/aceptación:** se inspeccionó el snapshot fuente y la copia de publicación; falta validar cuál está activa y confirmar los flujos con responsables. Incorporar la actualización funcional integral vigente (planificación como recorrido, agrupación de guías, asignación previa a la emisión, estados/fotos móviles y cierre/revisión), resolver o aceptar explícitamente los pendientes que condicionan el modelo y obtener aprobación del usuario antes de iniciar fases técnicas.
- **Estado:** auditoría estática del snapshot realizada y documentada; validación operacional/de datos pendiente de acceso y aprobación. No se ejecutó ni modificó el sistema anterior.

## Fase 1 — Fundaciones técnicas

- **Objetivo:** crear estructura modular, configuración local y automatización base sin lógica de negocio no aprobada.
- **Entregables:** frontend web modular/PWA y backend Node.js/Express; configuración de desarrollo con Docker; validación de entorno, convenciones de errores y pruebas. La topología y configuración de despliegue Docker se detallarán en la fase de preparación de infraestructura.
- **Pruebas/aceptación:** instalación reproducible, chequeos estáticos y pruebas automatizadas; sin secretos versionados.
- **Puerta:** aprobación explícita de arquitectura, alcance funcional inicial y herramientas antes de comenzar desarrollo.

## Fase 2 — Persistencia y seguridad base

- **Objetivo:** implementar el modelo de datos aprobado en PostgreSQL mediante Prisma y controles de identidad/autorización.
- **Entregables:** migraciones revisables, acceso, roles/permisos, gestión de sesión, auditoría y validación de API.
- **Pruebas/aceptación:** migraciones aplicables en base vacía, permisos denegados por defecto, pruebas de autorización y flujo de sesión.
- **Puerta:** aprobación explícita del modelo conceptual/físico y política de seguridad antes de crear esquemas, migraciones o datos persistentes.

## Fase 3 — Operaciones centrales

- **Objetivo:** implementar, solo tras aprobación funcional, los procesos centrales de Intranet VGV.
- **Entregables:** NV como referencia comercial externa; solicitudes y detalles de una NV; validación de disponibilidad/maquila; exclusión de cantidades no confirmadas; nueva solicitud comercial sobre la misma NV para material antes no disponible, con validación y guía propias. Secuencia obligatoria: Logística crea la planificación, asigna camión/conductor a la planificación, Facturación emite en Compudata y Logística incorpora las guías emitidas. Una planificación puede agrupar varias solicitudes y guías. El traspaso de camión/conductor afecta la planificación completa y todas sus guías, conservando camión anterior/nuevo y conductor anterior/nuevo si corresponde, usuario, fecha/hora y motivo; no hay asignación individual de guías a camiones distintos. El conductor registra estado por resultado y evidencia aplicable por guía, sin cantidades: completa/parcial requieren fotografía; No recepcionada requiere observación obligatoria que explique el motivo, usuario y fecha/hora, sin fotografía. La planificación cierra cuando todas las guías tienen resultado y el respaldo correspondiente; una No recepcionada con observación permite cerrar sin foto. Parcial y No recepcionada generan automáticamente casos de revisión auditables que pueden seguir abiertos después del cierre. Administrativo puede reabrir una guía por disconformidad documental sin alterar historial, preservando antecedentes y evidencia; no se amplía su permiso a otras operaciones. Incluir incidencias, sincronización e interfaces funcionales aprobadas.
- **Límite de integración:** no conectar con Compudata en estas fases. El procedimiento transitorio de recuperación/incorporación de guías queda por definir; no se presume asociación automática. La integración con Compudata queda postergada hasta su etapa final autorizada. GPS: con la guía “Customer API · Entel Onway” y credenciales entregadas por VGV, el servidor expone consultas de solo lectura en `/api/gps/*` (`server/onway.js`, `server/gps-routes.js`; ver `DESPLIEGUE_CPANEL.md`), con límite de dos solicitudes por segundo y rangos de un día. Pendiente: conectar la vista GPS y vincular vehículos/dispositivos con la planificación. GPS informa movimiento/ubicación y la detección de movimiento puede servir al estado “en ruta”; la señal no crea planificaciones ni altera su recorrido o recursos, y no cierra recorridos.
- **Pruebas/aceptación:** pruebas de reglas de negocio y autorización, integridad relacional y adjuntos inválidos.
- **Fuera de alcance salvo aprobación funcional explícita:** compras, asignaciones de compra, inspecciones, checklists y otros procesos heredados del snapshot. Se conservan como antecedentes y temas de evaluación; no son entregables obligatorios de Intranet VGV.
- **Puerta:** alcance de cada módulo y reglas de negocio aprobados por responsables antes de implementarlo; validación en entorno de ensayo antes de ampliar alcance.

## Fase 4 — PWA y operación offline

- **Objetivo:** habilitar captura offline únicamente para las operaciones priorizadas y aprobadas.
- **Entregables:** manifiesto, Service Worker, almacenamiento IndexedDB, cola, sincronización idempotente y UX de estados.
- **Pruebas/aceptación:** reconexiones, reintentos, duplicados, conflictos, carga de fotos y que ninguna operación quede confirmada antes de confirmación de servidor.
- **Puerta:** límites offline y estrategia de conflicto aprobados.

## Fase 5 — Historial, indicadores y migración de ensayo

- **Objetivo:** habilitar historial y vistas aprobadas, y evaluar migración solo si se autoriza expresamente.
- **Entregables:** filtros de historial, dashboard según definiciones funcionales aprobadas; si se aprueba migración, pruebas de importación y reportes de conciliación.
- **Pruebas/aceptación:** no inventar fórmulas KPI; contrastar vistas con datos representativos. Ejecutar migración de ensayo solo tras aprobar fuente, alcance, retención y plan de reversa.
- **Puerta:** indicadores/vistas aceptados por responsables; autorización específica de migración antes de acceder, transformar o importar datos.

## Fase 6 — Preparación de despliegue

- **Objetivo:** preparar operación en infraestructura aprobada, sin desplegar hasta autorización explícita.
- **Entregables:** Docker para empaquetado y despliegue (topología/configuración por definir), configuración de proxy/HTTPS, respaldos, monitoreo, procedimientos de operación, recuperación y seguridad.
- **Pruebas/aceptación:** restauración comprobada, revisión de configuración y pruebas de aceptación.
- **Puerta:** aprobación formal de producción y de ventana de puesta en marcha.

## Fuera de alcance de esta ejecución

No se desarrollan módulos funcionales como parte de esta etapa documental, no se crea una base de datos definitiva, no se generan migraciones ni se migran datos, no se cambian fuentes existentes y no se configura infraestructura productiva. Los módulos de compras, inspecciones, checklists y otros procesos heredados permanecen fuera del alcance de implementación hasta una aprobación funcional explícita.
