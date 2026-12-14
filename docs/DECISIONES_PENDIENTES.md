# Decisiones pendientes — Intranet VGV

## Propósito y precedencia

Este documento separa reglas confirmadas de decisiones que requieren validación de VGV. La actualización funcional integral más reciente prevalece sobre formulaciones anteriores cuando se contradicen. No autoriza desarrollo, migraciones ni conexiones con Compudata o proveedores GPS.

El demo actual ya tiene una cuenta de administrador autenticada en servidor; esto no resuelve las decisiones pendientes de identidad individual, roles operativos, recuperación de cuentas ni permisos de negocio.

## Decisiones confirmadas — vigentes

1. **Identidad y roles:** cada persona tiene una cuenta; un usuario puede tener múltiples roles. El conductor tiene una cuenta vinculada a su registro operativo. El RUT identifica al conductor y no es una contraseña.
2. **Autoridad comercial:** Compudata es la fuente oficial de NV, información comercial, saldos y emisión de guías. Intranet VGV no modifica NV, no calcula saldos oficiales, no reserva ni descuenta materiales.
3. **NV y solicitudes:** Comercial consulta NV abiertas. Una NV puede originar múltiples solicitudes independientes; cada solicitud pertenece a una NV y puede contener varios productos de esa NV.
4. **Disponibilidad:** Logística valida cada material. La cantidad no disponible queda fuera de la guía; cuando esté disponible, Comercial genera una nueva solicitud sobre la misma NV, con su propia validación y guía. No se crea automáticamente.
5. **Secuencia de planificación y guías:** Logística crea la planificación del recorrido y asigna camión/conductor a ella antes de que Facturación emita guías en Compudata. Logística incorpora después cada guía a la planificación correspondiente. Compudata registra en cada guía su identificador, NV, cliente, materiales/cantidades y camión/conductor/RUT; la recuperación automática queda para una etapa futura.
6. **Planificación como recorrido:** una planificación representa el recorrido y puede agrupar solicitudes y guías de distintas NV, vendedores, clientes y productos. No hay una entidad operativa separada que agrupe varias planificaciones.
7. **Asignación integral de recursos:** camión por patente y conductor por RUT se asignan a la planificación antes de emitir guías. Un cambio manual de recursos sustituye la asignación para la planificación completa y todas sus guías, no guía por guía. Se conserva camión anterior/nuevo y conductor anterior/nuevo si corresponde, actor, fecha/hora y motivo; las guías emitidas no se reescriben.
8. **Asociación de guías:** cada guía tiene una planificación vigente. Logística o Gerencia puede reasignarla a otra planificación; se conserva la asociación anterior/nueva, actor, fecha/hora y motivo, sin modificar los datos originales de Compudata. Esta asociación no asigna camiones individualmente a las guías.
9. **Retiro y entrega móvil:** el conductor registra por retiro estado completa/parcial y fotografía, sin cantidades. Por guía registra entrega completa, parcial/sujeta a revisión o **No recepcionada**. Para No recepcionada ingresa una observación obligatoria que explique el motivo; no requiere fotografía. El estado, observación, usuario y fecha/hora quedan registrados. No se ingresan cantidades entregadas ni comprobantes adicionales.
10. **Cierre y revisión:** una planificación puede cerrarse cuando todas sus guías tienen un resultado de entrega y el respaldo correspondiente: completa requiere fotografía; parcial requiere fotografía y genera un caso automático de revisión; No recepcionada requiere observación obligatoria, no requiere fotografía y genera un caso automático de revisión. La falta de fotografía no impide cerrar por No recepcionada si existe la observación. Los casos pueden seguir abiertos después del cierre.
11. **Reapertura de guías:** Administrativo puede reabrir una guía por disconformidad documental. Se registran motivo, usuario, fecha/hora y antecedentes originales; la reapertura no elimina ni altera el historial y conserva trazabilidad de correcciones y evidencia.
12. **Reapertura de planificación:** se mantiene la reapertura excepcional por error documental previamente confirmada, preservando evidencia original, corrección, motivo, actor y fechas; no autoriza cambios comerciales ni alteración de documentos originales. Esta acción no se atribuye a Administrativo; el actor y alcance de permisos requieren confirmación.
13. **GPS:** “en ruta” requiere detección de movimiento por GPS; la fecha programada no basta. GPS puede informar movimiento y ubicación; esa señal no crea planificaciones ni altera su recorrido o recursos, y no cierra recorridos. El proveedor y la relación entre Entel, Location World y VGV no están confirmados.
14. **Panel y permisos:** el dashboard muestra vistas por área sin KPI inventados ni notificaciones automáticas. Administrativo consulta, sigue y comenta; no modifica asignaciones/operación ni resuelve casos formalmente. La excepción operativa confirmada es reabrir una guía por disconformidad documental, sin extenderla a otras operaciones.
15. **Offline y arquitectura:** PostgreSQL es la base prevista; la operación móvil debe contemplar offline, sincronización e idempotencia. Operaciones permitidas sin conexión y resolución de conflictos siguen pendientes.
16. **Integraciones:** Compudata y proveedores GPS no se integran en esta etapa. La integración técnica con Compudata queda postergada hasta la etapa final autorizada.

### Antecedentes reemplazados — conservar solo como historial

- Etapas 05.2/06 permitían varios pedidos en una planificación; una decisión intermedia limitó la planificación a una solicitud y asignó la agrupación a una ruta. La definición vigente reemplaza ambas: la planificación es el recorrido y puede agrupar varias solicitudes/guías.
- Etapa 06.4 asignaba camión/conductor a nivel de ruta antes de emitir guías. La definición vigente sitúa la asignación temporal a nivel de planificación, conservando el orden de asignación previa a la emisión y los recursos registrados por Compudata en cada guía.
- La captura de cantidades de retiro/entrega y el modelo de rutas/movimientos separados pertenecen a propuestas anteriores y quedan reemplazados por registros móviles de estado y fotografía sin cantidades.
- El estado móvil anterior “no realizada” queda sustituido por “No recepcionada”, con observación obligatoria y sin exigencia de fotografía.

**Propuesta de modelado, no decisión de negocio:** la relación NV 1:N y los identificadores independientes de solicitud permiten identificar el origen común; no se impone una relación solicitud-solicitud. `PlanRequestLink` es una propuesta para reflejar solicitudes incluidas durante la preparación previa a las guías; su cardinalidad y comportamiento ante reasignación requieren validación.

## Decisiones pendientes

### A. Solicitudes, cantidades, disponibilidad y documentos

1. **Solicitud total:** cómo presentar/seleccionar una solicitud total cuando la NV pudiera tener solicitudes anteriores. Intranet VGV no puede inferir ni calcular el saldo comercial oficial.
2. **Campos obligatorios:** cuáles de NV, cliente, vendedor, líneas/productos, cantidades, destino, fecha y observaciones deben ser obligatorios al guardar y al enviar.
3. **Referencias externas y seguimiento:** claves estables/unívocas para NV/línea NV, cliente, vendedor, producto y guía; qué otras descripciones recibidas conservar como snapshot y sus formatos. La conservación informativa de la patente y RUT reportados por Compudata en cada guía ya está contemplada en Etapa 06.4. También queda por definir si Intranet VGV necesita una referencia de cotización a NV o un vínculo explícito entre solicitudes sucesivas; la trazabilidad base entre solicitudes se conserva por la NV compartida.
4. **Cantidad y unidad:** formato, precisión, tolerancias, designación de unidad de origen y futura política de normalización. No se propone catálogo de unidades en esta etapa.
5. **Conciliación de cantidades:** regla cuando una validación está incompleta o maquila pendiente; si al cerrar una línea disponible + no disponible debe equivaler a lo solicitado; conciliación entre solicitud, validación, guía, planificación y entrega. El flujo móvil solo registra estados/fotos, no cantidades entregadas; queda por definir si existe otra fuente o mecanismo autorizado para esa conciliación.
6. **Solicitud sin material confirmado:** qué hacer cuando ninguna cantidad de la solicitud está disponible y no hay materiales confirmados para emitir guía/plan.
7. **Maquila:** criterios de aplicabilidad, proceso de confirmación, actor/estado y relación con disponibilidad por línea.
8. **Guías incorporadas:** procedimiento transitorio de recuperación/incorporación de guías y sus datos externos a Intranet VGV; corrección, reemplazo, versionado y retención. La emisión es de Compudata y no se automatiza ahora.

**Estado elegible de NV:** aclarar la diferencia entre la consulta de NV abiertas confirmada en Etapa 05.2 y la referencia a NV cerradas descrita en documentación previa. No se asignará significado ni transición comercial desde Intranet VGV.

### B. Planificación (recorrido), recursos y ejecución

9. **Preparación del recorrido:** cardinalidad de solicitudes en `PlanRequestLink` y comportamiento al cambiar una solicitud de planificación. La planificación debe existir y tener recursos asignados antes de emitir las guías; esa secuencia está confirmada.
10. **Reasignación de guías:** impacto de mover una guía a otra planificación cuando ya existan eventos, paradas o evidencia asociados; preservar la historia y determinar qué contexto se mantiene.
11. **Asignación vigente:** cantidad de asignaciones activas por planificación, vigencia efectiva de un traspaso durante la ejecución, discrepancias entre recursos vigentes y recursos consignados individualmente en guías ya emitidas, y si esas guías requieren corrección o reemisión. El cambio operativo siempre abarca la planificación completa, no guías individuales.
12. **Vigencias:** inicio/fin, zona horaria, asignaciones abiertas y solapamientos de conductor/vehículo; decidir qué se bloquea, advierte o autoriza.
13. **Movimiento material:** si un mismo material puede provenir de varios proveedores, dividirse entre retiros o entregarse a diferentes destinos; definir qué ocurre cuando no hay retiro asociado.
14. **Puntos del recorrido:** datos mínimos de proveedor/cliente/dirección, secuencia, número de puntos y condiciones para modificar el recorrido durante ejecución.
15. **Retiros y visitas:** visitas repetidas, reintentos, puntos omitidos y tratamiento de un retiro parcial; no se registran cantidades retiradas.
16. **Incidencias y seguimiento de casos:** categorías, severidad, responsables, ciclo de vida y evidencia requerida para incidencias; estados y ciclo de seguimiento de los casos de revisión más allá de las resoluciones confirmadas.

**Reapertura excepcional de planificación:** confirmar actor/rol y alcance de permisos para la reapertura por error documental previamente confirmada. No atribuir esta acción a Administrativo ni ampliar sus permisos más allá de la reapertura de guía por disconformidad documental.

### C. Acceso, historial y operación offline

17. **Identidad/autenticación:** clave estable para garantizar una cuenta única por persona, mecanismo de acceso móvil y vínculo de identidad con el registro del conductor por RUT. RUT no se utilizará como contraseña.
18. **Permisos:** asignación solo por roles o también directa a usuarios; alcance por vendedor, cliente, área, vehículo y datos visibles al conductor.
19. **Ciclo de vida de cuenta/sesión:** altas/bajas, recuperación, expiración/revocación y tratamiento de dispositivo compartido o perdido.
20. **Offline:** operaciones sin conexión, duración máxima, tamaño/retención local, reintentos, expiración de asignación y política de conflictos concurrentes.
21. **Archivos/evidencias:** tipos, tamaño/cantidad, compresión, retención, descarga/eliminación y manejo de cargas interrumpidas; separar binario y metadatos.
22. **Auditoría:** eventos obligatorios, valores antes/después, acceso, corrección, exportación, retención y minimización de datos personales.
23. **Estados:** catálogos y transiciones no definidos para solicitud, validación, guía, planificación, asignación, incidencia y sincronización. Los resultados de retiro, completa, parcial y No recepcionada y sus requisitos de respaldo/cierre están confirmados.

### D. Alcance heredado y preparación de operación

24. **Módulos legados:** confirmar si proveedores, compras/asignaciones de compra, inspecciones, checklist y regla de revisión de lunes forman parte de Intranet VGV o quedan fuera del modelo central.
25. **Datos históricos/migración:** fuente activa, período, datos a conservar, relación con identificadores de origen y accesibilidad futura del sistema anterior. El snapshot no confirma hojas/Drive activos.
26. **Volumen y continuidad:** estimar usuarios, operaciones/archivos; definir respaldo, restauración, retención, objetivos de recuperación y ventana de mantenimiento.
27. **Ambiente operativo:** aprobar hosting, zona horaria de negocio, dominio, responsabilidades y despliegue en etapa posterior.

## Integraciones futuras

- **Compudata:** alcance/contrato técnico de consulta de NV y recuperación/asociación automática de guías se definirán en la etapa final autorizada. No conectar ni solicitar credenciales, tablas, APIs o datos técnicos antes de esa etapa.
- **GPS — antecedente técnico, no decisión de proveedor:** la documentación compartida identifica “LW Fleet & CarSync Customer API v1”, OpenAPI 3.0, base `https://customer-api.location-world.com` y especificación `/docs/v1/swagger.json`. Menciona autenticación mediante sesiones, consultas de usuarios/dispositivos, última ubicación, historial de posiciones, recorridos/detalles de viajes, odómetro, alertas e IMEI, y un límite informado de dos solicitudes por segundo. Este antecedente no confirma que Location World sea proveedor contratado directamente por VGV ni que sustituya a Entel. La relación Entel–Location World–VGV, el proveedor/servicio a utilizar y la autorización/acceso futuro siguen pendientes. No se infieren endpoints, parámetros ni esquemas de respuesta adicionales; no conectar, autenticar, almacenar credenciales ni realizar consultas.
- GPS podrá informar ubicación y movimiento; no crea ni modifica planificaciones ni cierra recorridos. El diseño/implementación de integración queda para una etapa futura autorizada. No medir tiempos de espera, permanencia, carga o descarga en esta etapa.

## Criterio de cierre

El modelo conceptual puede presentarse a aprobación una vez que documentos y cardinalidades sean consistentes. Antes de implementación, VGV debe resolver o aceptar explícitamente los pendientes que afectan conciliación de cantidades, solicitudes sin material confirmado, disponibilidad/maquila, referencias externas, planificación/recursos, identidad, permisos, offline e historial. También debe confirmar el proveedor/relación GPS futura y el actor/alcance para reabrir excepcionalmente una planificación. El cierre ante No recepcionada ya está resuelto y no se mantiene como pendiente. El tratamiento de materiales no disponibles mediante una nueva solicitud sobre la misma NV también está confirmado. La aprobación del modelo es previa a cualquier implementación y no inicia por sí sola la Etapa 07.
