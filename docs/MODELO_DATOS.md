# Modelo de datos conceptual — Intranet VGV

## 1. Objetivo y estado

Este documento consolida el modelo conceptual tras las Etapas 06.2, 06.3 y 06.4 y la actualización integral más reciente. Esta última reemplaza las cardinalidades incompatibles anteriores. El documento se limita a revisión y aprobación; no es un esquema aprobado ni ejecutable.

La propuesta distingue las referencias NV de Compudata, solicitudes y validación logística, planificaciones que representan recorridos y agrupan guías, asignaciones temporales de recursos, eventos de retiro/entrega, revisión de entregas y evidencia. PostgreSQL es la base prevista de Intranet VGV. No se conectó con Compudata ni con proveedores GPS y no se crearon tablas, SQL, archivos Prisma, migraciones o código.

## 2. Fuentes y precedencia

Se revisaron `ESPECIFICACION_FUNCIONAL.md`, la propuesta previa de `MODELO_DATOS.md`, `DECISIONES_PENDIENTES.md`, `INFORME_VALIDACION_MODELO.md`, `ARQUITECTURA.md`, `PLAN_DESARROLLO.md`, `PLAN_MIGRACION.md`, `INVENTARIO.md` y `RIESGOS.md`, junto con las decisiones adjuntas de las Etapas 06, 06.2, 06.3, 06.4 y la actualización integral más reciente.

La actualización integral más reciente prevalece sobre decisiones anteriores en conflicto:

- La planificación es el recorrido logístico real; no hay una entidad operativa separada de ruta que agrupe planificaciones.
- Una planificación puede agrupar una o varias guías, incluidas guías de distintas solicitudes, NV, vendedores, clientes y productos.
- Cada solicitud conserva una guía emitida por Compudata; cada guía tiene una única planificación vigente, con historial si Logística la reasigna.
- La asignación temporal de camión/conductor pertenece a la planificación y aplica a todas sus guías. Las sustituciones conservan historial; no cambian retroactivamente los datos por guía emitidos por Compudata.
- El conductor registra estados y fotografías de retiro/entrega, sin cantidades. “No recepcionada” es distinta de completa/parcial, requiere observación obligatoria que explique el motivo, no requiere fotografía y conserva usuario/fecha-hora.
- La planificación puede cerrarse cuando cada guía tiene un resultado y el respaldo correspondiente: completa/parcial requieren fotografía; No recepcionada requiere observación obligatoria y no requiere fotografía. Parcial y No recepcionada generan automáticamente casos de revisión que pueden seguir abiertos después del cierre.
- La parte no disponible se excluye de la guía; Comercial crea otra solicitud independiente sobre la misma NV y su guía puede agruparse con otras en una planificación.
- El estado “en ruta” requiere detección de movimiento por GPS; la fecha programada por sí sola no lo establece. GPS también puede informar ubicación; esa señal no crea planificaciones ni altera su recorrido o recursos, y no cierra recorridos. La integración y el proveedor quedan para una etapa futura.

Las observaciones del snapshot se conservan como antecedentes, no como reglas de Intranet VGV.

## 3. Reglas de diseño funcional

1. **Compudata es autoridad comercial:** administra cotizaciones, NV, información comercial, saldos y emisión de guías. Intranet VGV conserva la referencia a la NV elegible; documentación previa alterna entre NV abiertas y cerradas, por lo que su estado habilitante queda pendiente de aclaración.
2. **Referencias externas de solo lectura:** Intranet VGV conserva las referencias y los datos operativos necesarios, pero no modifica NV, calcula saldos oficiales, reserva cantidades ni suma/descuenta materiales.
3. **Solicitud de una NV:** cada solicitud pertenece a una única NV y sus líneas contienen productos de esa misma NV. Una NV puede originar muchas solicitudes independientes.
4. **Solicitud y guía 1:1:** cada solicitud tiene una única guía una vez emitida. La guía se genera en Compudata para los materiales confirmados; Intranet VGV conserva su referencia cuando se incorpore.
5. **Planificación como recorrido:** `LogisticPlan` representa el recorrido y puede contener múltiples guías de solicitudes, NV, vendedores y clientes distintos; no se modela una entidad `Route` separada que agrupe planificaciones.
6. **Asociación de guías:** cada guía tiene una sola planificación vigente. Reasignaciones permitidas por Logística/Gerencia conservan asociación anterior/nueva, responsable, fecha/hora y motivo; no cambian datos originales de la guía.
7. **Validación logística por material:** registrar solicitado, disponible, no disponible, estado de disponibilidad, confirmación de maquila y observaciones. Son datos operativos, no el saldo comercial de la NV.
8. **Material no disponible:** solo la cantidad disponible y confirmada puede pasar a guía. La no disponible queda fuera y no se genera solicitud automáticamente. Cuando esté disponible, Comercial crea una nueva solicitud para la misma NV, con validación y guía propias; esa guía puede incorporarse a una planificación compartida.
9. **Solicitudes independientes:** la NV compartida permite identificar el origen común; cada solicitud tiene identificador, detalles, validación y guía propios. No se impone relación directa entre solicitud original y posterior.
10. **Retiros y destinos:** una planificación admite varios puntos de retiro en proveedores y varios puntos de entrega en clientes. No se define el reparto de una línea de material entre distintos puntos.
11. **Unidades:** no crear catálogo ni imponer normalización de unidades en esta etapa. Conservar la cantidad y, cuando exista, la designación de unidad recibida; definición posterior queda pendiente.
12. **Asignación temporal:** camión y conductor se asignan a la planificación completa y afectan todas sus guías. Cada cambio manual conserva vehículo/conductor anterior y nuevo, actor, fecha/hora y motivo. La información de recursos ya emitida por guía no se modifica retroactivamente.
13. **Ejecución móvil:** el conductor registra estado y fotografía por retiro; por entrega registra estado, usuario y fecha/hora, sin cantidades ni comprobantes adicionales. Completa y parcial requieren fotografía; No recepcionada requiere observación obligatoria que explique el motivo y no requiere foto.
14. **Cierre y revisión:** la planificación puede cerrarse cuando todas sus guías tienen resultado y el respaldo correspondiente. Parcial requiere fotografía y No recepcionada requiere observación sin fotografía; ambos generan automáticamente un caso de revisión que puede permanecer abierto después del cierre. Una No recepcionada con observación permite cerrar sin foto.
15. **Reapertura documental:** Administrativo puede reabrir una guía por disconformidad, registrando motivo, usuario, fecha/hora y antecedentes originales; se preservan evidencia y correcciones en historial y no se sobrescribe el original. Se conserva además la reapertura excepcional de planificación previamente confirmada, sin atribuirla a Administrativo; el actor y alcance de permisos requieren confirmación. GPS no cierra una planificación.
16. **Historial:** conservar quién, cuándo y qué cambió en validaciones, asignaciones, ejecuciones, entregas, incidencias y sincronización.
17. **Identidad:** una cuenta por persona; el conductor tiene cuenta vinculada a su registro. El RUT identifica al conductor y no es una credencial.
18. **Offline y archivos:** registrar operaciones idempotentes, intentos, confirmaciones, conflictos y metadatos de evidencia; los binarios no se guardan en PostgreSQL.
19. **Sin sobreingeniería:** las entidades descritas pueden ajustarse manteniendo las cardinalidades confirmadas y la trazabilidad; las dudas se muestran expresamente.

## 4. Dominios funcionales

- **Acceso y flota:** usuarios, roles, permisos, conductores, vehículos y asignación temporal de una planificación.
- **Referencias comerciales:** NV/líneas, clientes y productos referenciados externamente; Compudata es fuente oficial.
- **Solicitudes y validación logística:** solicitudes multi-producto de una NV, cantidades, disponibilidad, no disponibilidad y maquila.
- **Guías y planificación:** guía única por solicitud; una planificación representa el recorrido y agrupa una o varias guías con sus solicitudes/NV/clientes.
- **Recorrido y transporte:** paradas de retiro/entrega, asociación vigente e histórica de guías y asignación temporal de recursos a la planificación.
- **Ejecución y revisión:** sustituciones de recursos, eventos de retiro/entrega por estado y evidencia, cierres automáticos y casos de revisión.
- **Auditoría y sincronización:** historial de eventos, operaciones offline, intentos y conflictos.

Cotizaciones permanecen en Compudata. Intranet VGV no requiere una entidad propia de cotización para operar a partir de una referencia NV; si se necesita conservar la relación cotización-NV en Intranet VGV, deberá aprobarse como referencia externa. La discrepancia entre NV abiertas consultables y NV cerradas de origen está pendiente de aclaración funcional.

## 5. Entidades conceptuales propuestas

Los nombres son etiquetas conceptuales, no nombres definitivos de tablas/campos.

### 5.1 Identidad, permisos y flota

| Entidad | Atributos relevantes | Uso/relación |
|---|---|---|
| **User (Usuario)** | Identificador interno; identificador estable de persona pendiente de definir; identidad de acceso; estado; fechas | Una cuenta por persona. La clave personal debe permitir evitar duplicados, sin ser una contraseña. |
| **Role (Rol)** | Identificador; nombre/código; estado | M:N con User mediante `UserRole`; M:N con Permission mediante `RolePermission`. |
| **Permission (Permiso)** | Identificador; recurso/acción conceptual; descripción | Catálogo y alcance por aprobar. |
| **UserRole (UsuarioRol)** | User, Role, vigencia si se requiere | Mantiene múltiples roles e historial si se aprueba. |
| **RolePermission (RolPermiso)** | Role, Permission | Permisos directos a User no se presuponen. |
| **Driver (Conductor)** | Identificador; RUT; datos operativos mínimos; condición; `user_id` único | Vincula el registro del conductor con su cuenta. RUT no se usa como credencial. |
| **Vehicle (Vehículo/Camión)** | Identificador; patente; datos descriptivos aprobados; condición | Patente identifica el camión; normalización pendiente. |
| **OperationalAssignment (AsignaciónOperativa)** | LogisticPlan; Vehicle; Driver; vigencia; actor; fecha/hora; motivo; vehículo anterior/nuevo; conductor anterior/nuevo si corresponde | Asigna vehículo y conductor a la planificación completa y a todas las guías que contiene. Logística puede sustituirlos, conservando el historial. No existe asignación de camión independiente por guía ni se reescriben los snapshots de Compudata ya emitidos. |

### 5.2 Referencias comerciales y solicitud

| Entidad | Atributos relevantes | Uso/relación |
|---|---|---|
| **SalesNoteReference (ReferenciaNV)** | Sistema de origen; clave/número externo; referencias a cliente/vendedor | NV de origen en Compudata; de una NV nacen muchas solicitudes. Estado elegible para solicitar pendiente de aclaración. Sin saldo comercial oficial. |
| **SalesNoteLineReference (ReferenciaLineaNV)** | Clave externa si existe; código/material/producto externo; descripción recibida si se requiere | Referencia opcional de producto a la línea de NV; no inventar una clave de Compudata no confirmada. |
| **CustomerReference (ReferenciaCliente)** | Clave externa; datos descriptivos mínimos si se requieren | Referencia al cliente oficial asociado a la NV y a los puntos de entrega. |
| **SupplierReference (ReferenciaProveedor)** | Identificador; nombre/datos logísticos de ubicación aprobados | Proveedor operativo de un punto de retiro. Fuente, responsable de mantenimiento e identificadores están pendientes. |
| **DispatchRequest (SolicitudEntrega)** | Identificador; NV; cliente/vendedor externos; fecha requerida; destino; tipo total/parcial; estado; observaciones; creador/fechas | Pertenece a una sola NV. Una NV puede originar varias solicitudes. No determina ni altera saldo oficial. |
| **DispatchRequestLine (DetalleSolicitud)** | Solicitud; referencia a producto/material; cantidad solicitada; designación de unidad recibida, si existe | Una solicitud contiene uno o varios productos; todas sus líneas pertenecen a la misma NV. No se crea catálogo de unidades en esta etapa. |

**Solicitudes por material antes no disponible:** la nueva solicitud se representa como otro `DispatchRequest` con su propio identificador y líneas, enlazado a la misma `SalesNoteReference` que la solicitud original. Esa referencia compartida, junto con los identificadores independientes, basta para reconocer la NV de origen y mantener separadas ambas validaciones, guías y planificaciones. No se agrega una relación solicitud-solicitud ni una entidad de seguimiento adicional. Como opción futura no aprobada, podría evaluarse una referencia de seguimiento explícita solo si VGV requiere navegar esa relación directamente.

### 5.3 Validación logística, guía y planificación

| Entidad | Atributos relevantes | Uso/relación |
|---|---|---|
| **LogisticsValidation (ValidacionLogistica)** | Solicitud; versión/fecha; responsable; estado de revisión; observaciones generales | Registra una validación logística y permite preservar revisiones posteriores sin sobrescribir la anterior. |
| **LogisticsValidationLine (DetalleValidacionLogistica)** | Validación; detalle de solicitud; cantidades solicitada, disponible y no disponible; estado de disponibilidad; confirmación/estado de maquila cuando aplique; observaciones | Registra por material la situación operativa. No equivale al saldo comercial de la NV. |
| **DispatchGuide (GuiaDespacho)** | Identificador interno; solicitud única; identificador/número externo de Compudata; NV/cliente/materiales asociados; patente y RUT/conductor reportados en la emisión; historial de reaperturas documentales | Una guía por solicitud, emitida por Compudata con los recursos vigentes de la planificación. Administrativo puede reabrirla por disconformidad, conservando antecedentes originales, motivo, usuario y fecha/hora mediante historial/auditoría, sin borrar ni alterar registros previos. |
| **DispatchGuideLine (DetalleGuia)** | Guía; detalle de validación logística; producto/material; cantidad confirmada para despacho | Representa los materiales confirmados incluidos en la guía. No incluye una cantidad no disponible como si estuviera despachada. |
| **LogisticPlan (Planificacion/Recorrido)** | Identificador; fecha programada; estado operativo; actor/fechas; historial de ejecución | Es la unidad operativa que representa el recorrido. Agrupa múltiples solicitudes y una o varias guías; sus NV, clientes y productos se obtienen mediante las guías/solicitudes asociadas. No existe una entidad Route separada. |
| **PlanRequestLink (VinculoSolicitudPlan)** | LogisticPlan; DispatchRequest; estado/fechas; actor si aplica | Propuesta conceptual para relacionar solicitudes validadas al preparar una planificación antes de que Facturación emita y Logística incorpore las guías. La cardinalidad exacta y su comportamiento al reasignar una guía deben validarse; no añade una regla de negocio. |
| **PlanGuideAssignment (AsignacionGuiaPlan)** | LogisticPlan; DispatchGuide; vigencia; actor; fecha/hora; motivo | Conserva la asociación vigente de cada guía con una planificación y el historial de reasignaciones; requiere que cada guía tenga una sola planificación vigente. |

**Alcance del snapshot por guía:** Compudata registra patente y conductor/RUT individualmente en cada guía. Intranet VGV conserva esos valores como parte de la referencia documental inmutable de `DispatchGuide`; una sustitución posterior no los reescribe. La asignación operacional vigente se conserva por separado en `OperationalAssignment`, asociada a la planificación. El tratamiento de una diferencia entre ambos registros sigue pendiente.

### 5.4 Puntos, ejecución, retiro y entrega

| Entidad | Atributos relevantes | Uso/relación |
|---|---|---|
| **PlanStop (ParadaPlanificacion)** | LogisticPlan; secuencia; tipo retiro/entrega; referencia de Supplier o Customer; destino/dirección; observaciones | Registra los puntos del recorrido. Un retiro refiere a proveedor; una entrega refiere a cliente/destino. |
| **PlanExecution (EjecucionPlanificacion)** | LogisticPlan; OperationalAssignment; inicio/fin; resultado y fechas | Conserva historial de ejecución y recursos efectivos, sin introducir una ruta independiente. |
| **PickupRecord (RegistroRetiro)** | PlanStop; LogisticPlan; conductor; fecha/hora; estado completa/parcial; observaciones | Registra estado y fotografía del retiro. No contiene cantidades retiradas; las reglas de visitas repetidas quedan pendientes. |
| **DeliveryEvent (EventoEntrega)** | PlanGuideAssignment; DispatchGuide; usuario/conductor; fecha/hora; estado completa/parcial/No recepcionada; observaciones | Registra un estado diferenciado por guía, sin cantidades entregadas ni comprobantes adicionales. Completa/parcial requieren fotografía; No recepcionada exige observación que explique el motivo y no requiere foto. La evidencia fotográfica se asocia mediante EvidenceLink cuando corresponda. |
| **DeliveryReviewCase (CasoRevisionEntrega)** | DeliveryEvent; guía; planificación; estado de revisión; resolución (reprogramar, coordinar con cliente, devolver a bodega, cerrar sin nueva entrega u otra con observaciones); responsable/fecha/hora/observaciones | Se genera automáticamente para entrega parcial/No recepcionada; su seguimiento puede continuar después del cierre de la planificación. |

### 5.5 Incidencias, evidencia, auditoría y offline

| Entidad | Atributos relevantes | Uso/relación |
|---|---|---|
| **Incident (Incidencia)** | LogisticPlan/PickupRecord/DeliveryEvent; reportante; descripción; categoría/estado si se definen; fechas | Registra incidencias del recorrido. Categorías y ciclo de vida pendientes. |
| **FileMetadata (MetadatoArchivo)** | Referencia de almacenamiento; tipo/tamaño/hash si se aprueban; actor/fechas | Metadatos de fotografía/archivo. El binario permanece fuera de PostgreSQL. |
| **EvidenceLink (VinculoEvidencia)** | Archivo; PickupRecord, DeliveryEvent, DeliveryReviewCase o incidencia; actor/fecha; versión/origen de corrección | Asocia fotos con el retiro, entrega o caso sin sobrescribir evidencia anterior. |
| **AuditEvent (EventoAuditoria)** | Actor o sistema; acción; entidad/identificador; tiempo ocurrido/recibido; resultado | Historial append-only de cambios y eventos importantes, sin credenciales ni secretos. |
| **SyncOperation (OperacionSincronizacion)** | ID idempotente; User/Driver; dispositivo; tipo/estado; tiempo local/recepción servidor | Una operación offline y su resultado de sincronización. |
| **SyncAttempt (IntentoSincronizacion)** | Operación; intento; fecha; resultado/error | Historial de reintentos. |
| **SyncConflict (ConflictoSincronizacion)** | Operación; entidades/versiones afectadas; estado/resolución | Registra conflictos sin imponer una política de resolución no aprobada. |

### 5.6 Referencia histórica del snapshot

Se conservan como antecedentes no normativos los conceptos de `suppliers`, `purchase_assignments`, `purchases`, `inspections`, `inspection_items`, entregas, fotos y revisiones/checklists observados en el sistema anterior. La correspondencia previa observó usuarios con usuario/contraseña/nombre/rol; camiones con patente/modelo; entregas con fecha/hora/usuario/patente/documento/estado/URL; planificación de compras con proveedor/fechas/guía/foto; revisiones con conductor/patente/odómetro/checklist; fotos en Drive; y un prototipo Appweb 3.0 con esquema de demostración no usado por las rutas.

No se asume que compras, proveedores o inspecciones formen parte del modelo central de v3. No importar credenciales en texto claro ni tratar el prototipo como persistencia real.

## 6. Relaciones y cardinalidades

| Relación | Cardinalidad propuesta | Observación |
|---|---|---|
| User — Driver | Un Driver tiene exactamente un User; un User puede vincularse con cero o un Driver | Cuenta del conductor vinculada confirmada; clave única de persona pendiente. |
| User — Role — Permission | User↔Role M:N; Role↔Permission M:N | Múltiples roles/permisos confirmados. Asignación directa de permiso a usuario pendiente. |
| SalesNoteReference — DispatchRequest | NV 1:N solicitudes; cada solicitud 1 NV | Confirmado; cada solicitud mantiene identidad independiente, incluso las posteriores por faltantes. No se modela saldo ni relación directa solicitud-solicitud. |
| DispatchRequest — DispatchRequestLine | Una solicitud enviada tiene 1:N detalles; cada detalle pertenece a 1 solicitud | Cada línea refiere a producto de la misma NV que su solicitud. Un borrador sin líneas, si se permite, debe estar sujeto al ciclo de estados pendiente. |
| DispatchRequest — LogisticsValidation | Solicitud 1:N validaciones históricas | Una validación registra el estado operativo en un momento dado. |
| LogisticsValidation — LogisticsValidationLine | Validación 1:N líneas; cada línea corresponde a un detalle solicitado | Disponibilidad/maquila deben preservarse por material. |
| DispatchRequest — DispatchGuide | Solicitud 1 guía una vez emitida; guía 1 solicitud | Cardinalidad confirmada. La guía puede faltar antes de emisión/incorporación. |
| DispatchGuide — DispatchGuideLine | Guía 1:N líneas materiales | Líneas corresponden a materiales confirmados y a la validación. |
| LogisticPlan — PlanRequestLink — DispatchRequest | Una planificación puede agrupar solicitudes; asociación previa a guía propuesta | La cardinalidad exacta y si una solicitud puede moverse entre planificaciones requieren validación; es necesaria para el paso de preparación anterior a la emisión. |
| LogisticPlan — PlanGuideAssignment — DispatchGuide | Planificación 1:N guías; guía 1 planificación vigente | La asociación es histórica; cada guía debe tener una única planificación activa. Reasignación permitida a Logística/Gerencia con anterior/nueva, actor, fecha/hora y motivo. No asigna recursos individualmente por guía. |
| LogisticPlan — OperationalAssignment | Planificación 1:N asignaciones históricas | La asignación vigente afecta a la planificación completa y todas sus guías. El cambio registra camión/conductor anterior y nuevo, actor, fecha/hora y motivo. Reglas de vigencia/solapamiento y consistencia con snapshots de guías emitidas pendientes. |
| LogisticPlan — PlanStop | Planificación 1:N puntos | Tipos confirmados: retiro y entrega. Cantidad de puntos y secuencia final quedan por detallar. |
| PlanStop — Supplier/Customer | Retiro refiere proveedor; entrega refiere cliente/destino | Usar referencias tipadas. Fuente/identificador del proveedor y normalización de destinos pendientes. |
| OperationalAssignment — PlanExecution | Asignación 1:N ejecuciones; ejecución refiere a la asignación efectiva | Preserva patente/conductor usados en la ejecución. |
| LogisticPlan/PlanStop — PickupRecord | Planificación/parada 1:N registros | Cada retiro registra estado completa/parcial y fotografía; no contiene cantidad retirada. Reglas de visitas repetidas pendientes. |
| PlanGuideAssignment — DeliveryEvent | Asociación vigente de guía 1:N eventos | El evento registra estado por guía, sin cantidades entregadas ni comprobantes adicionales. No recepcionada requiere observación, no fotografía. |
| DeliveryEvent — DeliveryReviewCase | Evento parcial/No recepcionada 1 caso de revisión | Creación automática para resultados parcial/No recepcionada; el caso puede continuar abierto después del cierre de planificación. |
| PickupRecord/DeliveryEvent/DeliveryReviewCase/Incident — FileMetadata | Evidencia referenciada mediante EvidenceLink | Guardar binario fuera de PostgreSQL; formatos, tamaño, retención y uso offline pendientes. |
| User — AuditEvent/SyncOperation | Usuario 1:N eventos/operaciones | Puede haber eventos originados por el sistema; preservar actor y tiempos. |
| SyncOperation — SyncAttempt/SyncConflict | Operación 1:N intentos; 0:N conflictos | Reintentos/idempotencia requeridos; resolución pendiente. |

### 6.1 Trazabilidad de un material

La cadena conceptual es:

`NV / linea NV → solicitud / detalle → validacion logistica → planificacion previa / asignacion temporal → guia Compudata / lineas y snapshot de recursos → asociacion vigente de guia a planificacion → paradas y registros de retiro → evento de entrega / evidencia aplicable → caso de revision cuando corresponda`

La planificación se crea y recibe sus recursos antes de emitir las guías; Facturación emite una guía por solicitud y Logística incorpora después cada guía a la planificación correspondiente. El cambio de camión/conductor actualiza la asignación de la planificación completa y aplica a todas sus guías, sin asignaciones individuales por guía. Las asociaciones guía-plan pueden conservar su historial independientemente de los recursos asignados. Los datos de recursos ya emitidos en Compudata no se reescriben; si deben corregirse o reemitirse tras un traspaso, está pendiente. El conductor registra estados y fotos, no cantidades. La planificación cierra cuando cada guía tiene un resultado y el respaldo correspondiente: completa/parcial requieren fotografía; No recepcionada requiere observación obligatoria, no requiere fotografía y abre un caso automático de revisión. La falta de foto en No recepcionada no impide cerrar si existe la observación; el caso puede permanecer abierto.

## 7. Diagrama entidad-relación conceptual

La planificación es el recorrido y la unidad de asignación de recursos. Debe existir y tener recursos asignados antes de emitir guías; Logística las incorpora después mediante un vínculo vigente con historial de asociación. Ese vínculo no es una asignación de recursos por guía. El cambio de recursos afecta la planificación completa y todas las guías contenidas. Los valores emitidos en Compudata se conservan como antecedentes documentales; corrección/reemisión tras el traspaso queda pendiente. No existe una entidad `Route` separada.

```mermaid
erDiagram
    APP_USER ||--o| DRIVER : vincula
    APP_USER ||--o{ USER_ROLE : recibe
    ROLE ||--o{ USER_ROLE : asigna
    ROLE ||--o{ ROLE_PERMISSION : concede
    PERMISSION ||--o{ ROLE_PERMISSION : define

    SALES_NOTE_REF ||--o{ DISPATCH_REQUEST : origina
    SALES_NOTE_REF ||--o{ SALES_NOTE_LINE_REF : contiene
    CUSTOMER_REF ||--o{ SALES_NOTE_REF : identifica
    DISPATCH_REQUEST ||--o{ REQUEST_LINE : incluye
    SALES_NOTE_LINE_REF o|--o{ REQUEST_LINE : referencia
    DISPATCH_REQUEST ||--o{ LOGISTICS_VALIDATION : valida
    LOGISTICS_VALIDATION ||--|{ VALIDATION_LINE : detalla
    REQUEST_LINE ||--o{ VALIDATION_LINE : evalua
    DISPATCH_REQUEST ||--o| DISPATCH_GUIDE : documenta
    DISPATCH_GUIDE ||--|{ GUIDE_LINE : contiene
    VALIDATION_LINE ||--o| GUIDE_LINE : confirma
    LOGISTIC_PLAN ||--o{ PLAN_REQUEST_LINK : prepara
    DISPATCH_REQUEST ||--o{ PLAN_REQUEST_LINK : participa
    LOGISTIC_PLAN ||--o{ PLAN_GUIDE_ASSIGNMENT : organiza
    DISPATCH_GUIDE ||--o{ PLAN_GUIDE_ASSIGNMENT : historial_plan
    LOGISTIC_PLAN ||--o{ OPERATIONAL_ASSIGNMENT : asigna
    VEHICLE ||--o{ OPERATIONAL_ASSIGNMENT : utiliza
    DRIVER ||--o{ OPERATIONAL_ASSIGNMENT : conduce
    LOGISTIC_PLAN ||--o{ PLAN_STOP : contiene
    SUPPLIER_REF o|--o{ PLAN_STOP : retiro
    CUSTOMER_REF o|--o{ PLAN_STOP : entrega
    OPERATIONAL_ASSIGNMENT ||--o{ PLAN_EXECUTION : participa
    PLAN_STOP ||--o{ PICKUP_RECORD : registra_retiro
    DRIVER ||--o{ PICKUP_RECORD : registra
    PLAN_GUIDE_ASSIGNMENT ||--o{ DELIVERY_EVENT : registra_entrega
    DISPATCH_GUIDE ||--o{ DELIVERY_EVENT : evidencia_estado
    DRIVER ||--o{ DELIVERY_EVENT : registra
    DELIVERY_EVENT ||--o| DELIVERY_REVIEW_CASE : abre_parcial_o_no_recepcionada
    LOGISTIC_PLAN ||--o{ INCIDENT : origina
    DELIVERY_EVENT o|--o{ INCIDENT : contextualiza
    APP_USER ||--o{ INCIDENT : reporta
    FILE_METADATA ||--o{ EVIDENCE_LINK : adjunta
    PICKUP_RECORD o|--o{ EVIDENCE_LINK : evidencia_retiro
    DELIVERY_EVENT o|--o{ EVIDENCE_LINK : evidencia_entrega
    DELIVERY_REVIEW_CASE o|--o{ EVIDENCE_LINK : evidencia_revision
    INCIDENT o|--o{ EVIDENCE_LINK : evidencia_incidencia

    APP_USER o|--o{ AUDIT_EVENT : actua
    APP_USER ||--o{ SYNC_OPERATION : inicia
    SYNC_OPERATION ||--o{ SYNC_ATTEMPT : reintenta
    SYNC_OPERATION ||--o{ SYNC_CONFLICT : reporta
```

Una guía debe tener una única asociación vigente con una planificación; las asociaciones anteriores se conservan. La asociación de guía a planificación no distribuye guías entre camiones: los recursos aplican a toda la planificación. Una entrega parcial o No recepcionada genera automáticamente un caso de revisión. La planificación puede cerrarse cuando cada guía tiene un resultado y el respaldo correspondiente: completa/parcial requieren fotografía; No recepcionada requiere observación obligatoria y no requiere foto. La ausencia de foto en No recepcionada no impide el cierre si existe la observación. La cardinalidad de preparación, visitas repetidas y resolución se concretarán al validar el modelo.

## 8. Reglas de integridad propuestas

1. **Claves internas:** considerar UUID como identificador interno; generación offline debe aprobarse antes de implementar.
2. **Referencias externas:** identificar origen y clave externa de NV, línea, cliente, vendedor y producto. No crear FK hacia Compudata ni almacenar el saldo oficial.
3. **Misma NV por solicitud:** todas las líneas de una solicitud deben proceder de la NV asociada al encabezado.
4. **Guía y planificación vigente:** cada solicitud corresponde a una guía una vez emitida. Cada guía debe tener una única asociación vigente a una planificación; reasignaciones conservan la asociación anterior/nueva, actor, fecha/hora y motivo. Reaperturas por disconformidad se registran en auditoría sin sobrescribir la guía ni su historial.
5. **Planificación agrupadora:** `LogisticPlan` representa el recorrido y puede agrupar varias solicitudes y guías. `PlanRequestLink` representa la preparación previa a las guías; su cardinalidad y comportamiento ante movimientos posteriores siguen sujetos a validación.
6. **Guía/materiales:** las líneas de cada guía corresponden a materiales confirmados, nunca a cantidades no disponibles. Asociar o reasignar una guía no modifica sus datos originales de Compudata.
7. **Disponibilidad:** preservar cantidades solicitadas, disponibles y no disponibles por línea. Si la validación se cierra, evaluar que disponible + no disponible concilie con lo solicitado en la unidad recibida; esta regla necesita aprobación para estados incompletos/maquila.
8. **Material no disponible:** la cantidad no confirmada no se copia a la guía. Cuando esté disponible, Comercial crea una nueva solicitud asociada a la misma NV, con validación y guía propias; puede agruparse con otras solicitudes en una planificación. No se genera automáticamente.
9. **Solicitudes posteriores:** distinguir cada solicitud mediante su propio identificador y la NV común. No se requiere relación directa entre solicitudes para cumplir la trazabilidad; una referencia explícita solo se incorporará si VGV la aprueba.
10. **Maquila:** conservar confirmación por material cuando aplique. Catálogo/estados de maquila no están definidos.
11. **Paradas y puntos:** cada retiro de una planificación refiere a proveedor; cada entrega a cliente/destino. Aplicar referencias tipadas para impedir asociaciones incompatibles.
12. **Trazabilidad documental:** conservar NV/solicitud/cliente/productos a través de la guía y sus asociaciones vigentes e históricas con la planificación. No generar cantidades efectivamente retiradas/entregadas desde los registros móviles.
13. **Cantidad y unidad:** no usar punto flotante binario para cantidades; precisión y unidad sin catálogo quedan pendientes. No sumar cantidades logísticas al saldo NV.
14. **Recursos y tiempos:** camión/conductor se asignan a nivel de planificación. Un cambio manual afecta la planificación completa y todas las guías contenidas; registra vehículo anterior/nuevo y conductor anterior/nuevo si corresponde, actor, fecha/hora y motivo, no crea asignaciones por guía.
15. **Retiro y entrega:** cada retiro registra estado completa/parcial y foto, sin cantidad. Cada entrega registra estado por guía, usuario y fecha/hora; completa y parcial requieren fotografía; No recepcionada es distinta de completa/parcial, requiere observación obligatoria que explique el motivo y no requiere foto. No se capturan cantidades entregadas ni comprobantes adicionales.
16. **Cierre y revisión:** la planificación puede cerrarse cuando todas sus guías tienen resultado y el respaldo correspondiente. La falta de foto en No recepcionada no impide cerrar si existe la observación obligatoria. Parcial y No recepcionada generan automáticamente un caso que puede permanecer abierto después del cierre.
17. **Reapertura de planificación:** mantener la reapertura excepcional previamente confirmada por error documental, preservando evidencia original, corrección, motivo, actor y fechas.
18. **Reapertura de guía:** Administrativo puede reabrir por disconformidad documental. Registrar motivo, usuario, fecha/hora y antecedentes originales; conservar correcciones y evidencia original sin eliminar ni alterar el historial. Representar el evento mediante historial/auditoría, sin imponer una entidad nueva.
19. **Historial:** evitar borrado físico de solicitud, guía, planificación, asignación, parada, evento, caso de revisión o evidencia con referencias operativas.
20. **Offline:** clave de operación idempotente con ámbito definido; registrar intentos y conflictos; una operación local no se considera confirmada hasta persistencia en servidor.
21. **Seguridad:** no guardar contraseñas, tokens ni secretos en tablas de auditoría o sincronización.
22. **Estados GPS:** la fecha programada por sí sola no establece el estado “en ruta”; el movimiento detectado por GPS participa en ese estado. La señal GPS no crea planificaciones ni altera su recorrido o recursos, y nunca cierra la planificación. Tratamiento de señal y umbrales queda pendiente.
23. **Orden conceptual:** crear la planificación, asignarle camión/conductor, emitir guías en Compudata e incorporarlas a la planificación; registrar eventos/evidencia y evaluar el cierre. La validación de materiales se mantiene según el proceso funcional previamente aprobado. Las reglas transaccionales, el método de incorporación y el comportamiento offline se definirán después de aprobar el modelo.

## 9. Caso de validación

| Paso | Registro conceptual esperado | Resultado |
|---|---|---|
| NV en Compudata | NV externa con 100 válvulas, 50 medidores y 200 conexiones | Intranet VGV conserva la referencia; no calcula ni modifica saldos. |
| Solicitud parcial | Una solicitud para 40 válvulas y 30 medidores, ambas líneas de la misma NV | Cumple solicitud multi-producto de una NV; las 200 conexiones no se solicitan. |
| Validación de Logística | Válvulas: solicitado 40, disponible 40, no disponible 0. Medidores: solicitado 30, disponible 20, no disponible 10. Registrar maquila por línea cuando corresponda | Las 10 unidades no disponibles quedan registradas operativamente, separadas del saldo NV. |
| Planificación y asignación | Logística prepara el recorrido con la solicitud validada y asigna camión por patente y conductor por RUT, con vigencia e historial | La planificación representa el recorrido; la asignación de recursos corresponde a ella y precede a la emisión de guías. |
| Facturación/guía | Una guía de Compudata por la solicitud; sus líneas representan 40 válvulas y 20 medidores confirmados. Compudata registra en ella la NV, cliente, materiales/cantidades, patente y conductor/RUT | No se emite una segunda guía por la misma solicitud; no se incluye como despachado el material no disponible. La referencia de recursos de la guía es un snapshot informativo, no otra asignación. |
| Asociación de guía | Logística incorpora la referencia emitida y asocia la guía a la planificación preparada; otras guías de distintas solicitudes pueden asociarse a esa planificación | Una guía tiene una única planificación vigente; cualquier reasignación posterior conserva historial. La recuperación automática sigue fuera de alcance. |
| Disponibilidad posterior | Cuando las 10 unidades de medidor antes no disponibles estén disponibles, Comercial crea otra solicitud con 10 unidades y referencia la misma NV | La solicitud nueva conserva su identidad, validación y guía; su guía puede agruparse con otras solicitudes en una planificación. No se genera automáticamente. |
| Retiro | En las paradas de retiro el conductor registra estado completa/parcial y fotografía | No se registra cantidad retirada; repetición de visitas requiere definición. |
| Traspaso de recursos | Logística cambia manualmente el camión y, si corresponde, el conductor de la planificación | La nueva asignación aplica a todas las guías de la planificación. Se conserva camión anterior/nuevo y conductor anterior/nuevo si corresponde, actor, fecha/hora y motivo; no se asignan guías individualmente a camiones distintos. El tratamiento de snapshots ya emitidos queda pendiente. |
| Entrega y cierre | Para cada guía, el conductor registra completa, parcial o No recepcionada | Completa/parcial requieren fotografía; No recepcionada requiere observación obligatoria, no requiere foto y se registra con usuario/fecha-hora. Parcial/No recepcionada generan automáticamente caso de revisión. La planificación cierra cuando todas las guías tienen resultado y respaldo correspondiente; No recepcionada con observación permite cerrar sin foto. Los casos pueden seguir abiertos después del cierre. |

**Resultado:** el modelo conceptual representa el escenario y no afecta el saldo oficial de la NV. Las 10 unidades no disponibles quedan fuera de la guía; si se solicitan posteriormente, la solicitud independiente conserva la misma NV y su guía puede agruparse con otras en una planificación. La planificación es el recorrido y la referencia de asignación de recursos; Compudata conserva los recursos individualmente por guía. No se presume creación automática de solicitudes ni recuperación automática de guías.

## 10. Trazabilidad e historial

- NV, línea, cliente, vendedor y producto se conservan como referencias externas; cotización permanece en Compudata salvo decisión de registrar su referencia.
- Solicitud mantiene su NV y líneas; validación conserva disponibilidad/maquila por línea; guía y plan contienen solo los materiales confirmados.
- `PlanRequestLink` permite identificar solicitudes que preparan una planificación antes de la emisión; `PlanGuideAssignment` mantiene la asociación vigente e histórica de las guías incorporadas.
- `OperationalAssignment` conserva la patente y RUT vigentes/históricos a nivel de planificación antes de la emisión; `DispatchGuide` conserva como referencia documental los recursos reportados individualmente por Compudata. No hay asignaciones independientes por guía.
- `PlanStop`, `PickupRecord` y `DeliveryEvent` conservan recorrido, estado de retiro, estado de entrega, actores, fechas y evidencia; no se modelan cantidades reales de retiro/entrega.
- Asignaciones de planificación y ejecuciones conservan los recursos utilizados, sin reescribir los datos de las guías ya emitidas.
- `Incident`, `EvidenceLink`, `AuditEvent` y entidades de sincronización conservan contexto y resultado.
- Retención, anonimización, corrección y política de archivos requieren aprobación.

## 11. PostgreSQL y Prisma: consideraciones conceptuales

- PostgreSQL puede representar las FK, la referencia NV-solicitud-guía, asociaciones históricas solicitud/plan y guía/plan, y asignaciones temporales de planificación; Prisma puede reflejarlas conceptualmente, sujeto a validar restricciones condicionales específicas.
- Usar UUID como candidato para IDs internos y tipo decimal exacto para cantidades, sin fijar precisión ni unidades.
- Manejar tiempos con semántica uniforme y zona horaria acordada; no diseñar mediciones GPS ni tiempos de carga/descarga en este modelo.
- Índices a evaluar: FK, NV/cliente, RUT, patente, estados/fechas de solicitudes y planificaciones, guías e historial. Definir los índices finales con consultas representativas.
- Reglas de exclusividad/solapamiento temporal y conciliación entre cantidades pueden requerir restricciones o validación transaccional; aprobar primero las reglas funcionales.
- Tratar de forma transaccional la creación de validación, planificación, asignaciones, referencias de guía, asociación vigente e historial cuando corresponda.
- Mantener archivos binarios fuera de PostgreSQL y dominios separados en el monolito modular.

No se incluyen archivos Prisma, SQL, migraciones, conexiones, endpoints ni contratos técnicos.

## 12. Integraciones futuras

### Compudata

- Compudata mantiene cotizaciones, NV, datos comerciales, saldos y emisión de guías.
- Intranet VGV conserva referencias externas y responsabilidades logísticas; no modifica ni calcula el saldo oficial.
- La consulta/transferencia automática de referencias y recuperación/asociación automática de guías quedan para la etapa final aprobada. El procedimiento transitorio de recuperación/incorporación manual de guías sigue pendiente. No conectar ni solicitar credenciales o información técnica ahora.

### GPS y ubicación — antecedente técnico futuro

- La documentación compartida identifica “LW Fleet & CarSync Customer API v1”, OpenAPI 3.0, base `https://customer-api.location-world.com` y especificación `/docs/v1/swagger.json`. Menciona autenticación mediante sesiones; consulta de usuarios/dispositivos, última ubicación, historial de posiciones, recorridos/detalles de viajes, odómetro, alertas e IMEI; e informa un límite de dos solicitudes por segundo.
- Este antecedente no confirma que Location World sea proveedor contratado directamente por VGV ni que reemplace a Entel. La relación Entel–Location World–VGV y el proveedor/servicio a utilizar quedan pendientes.
- GPS puede informar movimiento/ubicación; no crea ni modifica planificaciones y no cierra recorridos. No se infieren endpoints, parámetros ni esquemas de respuesta adicionales.
- No conectar, autenticar, almacenar credenciales ni realizar consultas en esta etapa. El estudio futuro de tiempos de espera/permanencia y APIs se mantiene pendiente; no crear telemetría ni medición obligatoria de carga/descarga en el modelo actual.

## 13. Decisiones pendientes

Se mantienen abiertas, entre otras, las siguientes decisiones:

1. Significado operativo de una solicitud total cuando la NV ya originó solicitudes anteriores; Intranet VGV no puede inferir el saldo oficial.
2. Reglas de conciliación de cantidades entre solicitud, validación, guía, planificación y entrega, especialmente ante validación incompleta o maquila. El flujo móvil registra estados/fotos, no cantidades entregadas; queda por definir si existe otra fuente o mecanismo autorizado.
3. Qué hacer si ninguna cantidad de la solicitud está disponible y no hay materiales confirmados para emitir guía/plan.
4. Si se requiere un vínculo explícito entre solicitudes sucesivas para consulta de seguimiento. No es necesario para la trazabilidad base, que se obtiene por la NV compartida y los identificadores independientes.
5. Si Intranet VGV recibe/acepta NV abiertas, cerradas u otro estado en los distintos momentos de consulta y solicitud; no se debe inferir el ciclo comercial.
6. Identificadores externos estables de líneas NV, productos, clientes, proveedores y guías; eventual referencia de cotización a NV en Intranet VGV.
7. El impacto de reasignar una guía entre planificaciones sobre eventos ya registrados y la cardinalidad de `PlanRequestLink`.
8. Reglas temporales de asignación de camión/conductor por planificación, solapamientos, vigencia efectiva de traspasos durante la ejecución, y tratamiento/reemisión de snapshots de Compudata ya emitidos.
9. Si un mismo material puede provenir de varios proveedores, dividirse entre varios retiros o entregarse a destinos diferentes; visitas repetidas o puntos omitidos.
10. Procedimiento transitorio de recuperación/incorporación manual de guías y método futuro de recuperación automática desde Compudata.
11. Detalle de campos obligatorios, unidades (sin catálogo en esta etapa), precisión, validación RUT/patente y tratamiento de datos históricos.
12. Siguen pendientes estados y políticas no definidos para solicitudes, validaciones, incidencias, sesiones, operación offline, evidencias, auditoría, retención y resolución de conflictos. El cierre ante No recepcionada con observación obligatoria está confirmado.
13. Alcance v3 de compras, proveedores, inspecciones y checklists del snapshot; fuentes y datos históricos a migrar. Para GPS, relación Entel–Location World–VGV, proveedor/servicio y condiciones autorizadas de integración futura.

El listado completo y priorizado se mantiene en `DECISIONES_PENDIENTES.md`.
