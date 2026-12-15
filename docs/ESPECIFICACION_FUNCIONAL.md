# Especificación funcional — Intranet VGV

## 1. Propósito y alcance

Este documento consolida las decisiones funcionales confirmadas para Intranet VGV, incluyendo las Etapas 05.2, 06, 06.2, 06.3 y 06.4 y la actualización integral más reciente. Distingue las reglas vigentes de las decisiones históricas, propuestas y detalles aún pendientes. En caso de conflicto, prevalece la actualización integral más reciente.

Los comportamientos observados en el snapshot anterior no se consideran reglas vigentes salvo que se confirmen expresamente aquí. Los estados candidatos y decisiones marcados como pendientes no son reglas aprobadas.

### Dentro del alcance funcional

- Los catorce módulos definidos en esta especificación.
- Consulta informativa de notas de venta (NV) abiertas de Compudata y creación de solicitudes parciales de despacho, sin alterar los datos comerciales oficiales.
- El flujo operativo Comercial → Logística → Facturación → Conductor → Cierre.
- Trazabilidad de las operaciones y sus cambios.
- Planificaciones que representan recorridos logísticos reales y pueden agrupar guías de distintas solicitudes, NV, vendedores y clientes.
- Asignaciones históricas de camiones y conductores directamente a la planificación, con vigencia y registro de sustituciones.
- Validación logística por material de cantidades disponibles/no disponibles y maquila, sin afectar saldos comerciales oficiales.
- Experiencia móvil para conductores, captura sin conexión y sincronización posterior.
- Paneles funcionales para Comercial, Logística, Facturación y Supervisión, sin fórmulas KPI inventadas.

### Fuera del alcance de esta etapa

- Programación, tablas, migraciones, configuración de infraestructura y cambios en el código existente.
- Conexión o integración técnica con Compudata, asociación automática de guías y conexión con cualquier proveedor GPS.
- Medición de tiempos de carga/descarga y registro manual obligatorio de esos tiempos.
- Definición final del esquema de datos, campos obligatorios aún no confirmados, catálogo completo de estados, permisos efectivos y política de retención.
- Migración o extracción de datos del sistema anterior.

## 2. Base documental y criterio de interpretación

Se revisaron `MODELO_DATOS.md`, `PLAN_MIGRACION.md`, `ARQUITECTURA.md`, `DECISIONES_PENDIENTES.md`, `PLAN_DESARROLLO.md`, `RIESGOS.md` e `INVENTARIO.md`. En la carpeta revisada no se encontró otra especificación funcional consolidada.

La documentación previa describe un snapshot de Apps Script/Sheets/Drive y un prototipo independiente, pero no confirma cuál versión está desplegada ni los datos activos. Las decisiones funcionales se toman de los encargos aprobados, con precedencia de la actualización integral más reciente sobre las cardinalidades y reglas que modifica expresamente.

El estado de cada punto se expresa así:

- **Confirmado — etapa indicada:** regla expresamente aprobada por VGV en el encargo correspondiente.
- **Pendiente:** detalle que no quedó resuelto y debe decidirse antes de cerrar el diseño.
- **Observación del snapshot:** comportamiento legado no asumido como regla vigente.

### Registro de decisiones confirmadas — Etapa 05.2 (histórico)

1. Compudata es responsable de la información comercial oficial de las NV, sus saldos y la facturación; Intranet VGV es el sistema de planificación y control logístico previsto sobre PostgreSQL.
2. Comercial consulta NV abiertas y solicita despachos de productos/cantidades, incluso parciales. Intranet VGV no reserva, descuenta, suma a saldos ni modifica datos comerciales ni calcula el saldo oficial.
3. La definición original permitía agrupar varias solicitudes en un plan. Esta cardinalidad fue reemplazada por la decisión confirmada de Etapa 06.2: cada plan corresponde a una solicitud; una ruta puede agrupar varios planes.
4. La decisión histórica asignaba recursos al plan; Etapa 06.2 actualiza la asignación al nivel de ruta, con historial y vigencia por fecha/horario.
5. El flujo histórico generaba guías después de preparar/asignar el plan. Etapa 06.4 confirma que Logística asigna los recursos a la ruta antes de la emisión; Facturación emite después de la validación y la guía queda ligada a la solicitud/plan. La asociación automática queda para la integración futura.
6. La decisión histórica asociaba guías al plan y recursos; las Etapas 06.2/06.4 definieron después la asociación a nivel de ruta. La actualización integral más reciente reemplaza esa estructura por la planificación como recorrido y conserva en cada guía los recursos que Compudata emitió.
7. El conductor consulta desde móvil la asignación vigente, camión, ruta, secuencia, clientes/destinos, guías e información del despacho; registra el resultado de entrega, incidencias, fotografías y observaciones.
8. No se implementan mediciones de tiempos de carga/descarga ni se exige su registro manual. El estudio futuro de tiempos de espera/permanencia se mencionó en ese antecedente como GPS Entel; esa mención no confirma el proveedor ni la relación vigente entre Entel, Location World y VGV.
9. Los paneles requeridos por área se incluyen funcionalmente, sin prescribir fórmulas KPI.

Estos puntos mantienen su origen trazable en la decisión de negocio de la Etapa 05.2; no se extienden a campos, cálculos, permisos ni automatizaciones que no fueron aprobados.

### Registro complementario — decisiones confirmadas de Etapa 06

Las cardinalidades y referencias a una ruta separada en este registro son antecedentes históricos y quedan reemplazadas por la actualización integral vigente; las reglas de identidad y operación offline se conservan en lo que no contradigan decisiones posteriores.

1. Cada persona tiene una cuenta única; el conductor tiene una cuenta vinculada a su registro operativo. El RUT identifica al conductor y no es una contraseña; la autenticación es independiente de los datos operacionales.
2. Una solicitud de despacho corresponde a una única guía generada en Compudata y referenciada posteriormente en Intranet VGV. La antigua agrupación de solicitudes en una planificación fue reemplazada en Etapa 06.2.
3. Una solicitud puede atenderse parcialmente. Etapa 06.2 confirma una planificación por solicitud y prohíbe dividirla entre planificaciones; el número de ejecuciones/visitas bajo esa planificación aún requiere definición.
4. El modelo distingue planificación, asignación de recursos, ruta, puntos/destinos y entregas. La cantidad de puntos de retiro/entrega y su uso se precisa en Etapa 06.2.
5. La aplicación móvil contempla operaciones offline, claves idempotentes, intentos, confirmación y conflictos; la política de resolución permanece pendiente.

Estas decisiones son trazables al encargo de la Etapa 06. La interpretación de despachos parciales se complementa con las reglas posteriores de Etapa 06.2.

### Registro complementario — decisiones confirmadas de Etapa 06.2

Las cardinalidades de planificación/ruta descritas en este registro son históricas y quedan reemplazadas por la actualización integral más reciente; las reglas comerciales y de NV que no se contradigan se mantienen.

1. La formulación anterior indicaba que Intranet VGV opera a partir de referencias de NV cerradas de Compudata. La Etapa 05.2 requiere que Comercial consulte NV abiertas; queda por aclarar si “abierta” y “cerrada” describen estados distintos o etapas del mismo flujo. Compudata sigue siendo autoridad e Intranet VGV no administra cotizaciones, no modifica información comercial ni calcula, reserva, suma o descuenta saldos oficiales.
2. Una NV puede originar múltiples solicitudes. Cada solicitud pertenece a una sola NV, puede ser total o parcial y admite varios productos de esa NV.
3. Logística valida por línea las cantidades solicitadas, disponibles y no disponibles, el estado de disponibilidad, la maquila cuando aplique y las observaciones.
4. Facturación genera en Compudata una única guía por solicitud, después de la validación logística y la asignación previa de recursos a la ruta confirmada en Etapa 06.4. La guía cubre los materiales confirmados; Intranet VGV registra su referencia cuando se incorpore.
5. Cada solicitud tiene una planificación y una guía; cada planificación corresponde a una solicitud y a su guía. Una solicitud no se divide entre planificaciones.
6. Una ruta puede agrupar varias planificaciones y guías, y contener múltiples retiros en proveedores y entregas en clientes. Los materiales conservan su vínculo a solicitud, guía, planificación, retiro cuando corresponda y destino.
7. El conductor registra resultados de entrega, incidencias, fotografías y observaciones desde móvil; la captura de cantidades de entrega de esa decisión histórica queda reemplazada por la actualización integral vigente.
8. No se imponen catálogos de unidades. No se desarrollan integraciones Compudata/GPS ni mediciones de tiempos en esa etapa. La mención histórica de GPS Entel no confirma el proveedor actual ni su relación con Location World y VGV.

Estas reglas sustituyen expresamente la regla histórica de planes multi-solicitud. El tratamiento de materiales no disponibles quedó actualizado por la decisión posterior de Etapa 06.3.

### Registro complementario — decisiones confirmadas de Etapa 06.3

1. Logística valida disponibilidad por material. Si hay disponibilidad total o parcial, solo la cantidad disponible y confirmada puede continuar a guía y planificación; la cantidad no confirmada queda fuera de ambas.
2. No se genera automáticamente una solicitud adicional. Cuando el material pendiente esté disponible, Comercial debe generar una nueva solicitud vinculada a la misma NV original.
3. La solicitud posterior es un registro independiente con sus propios detalles, validación logística y guía. La decisión anterior que exigía una planificación individual por solicitud queda reemplazada: la guía puede incorporarse a una planificación compartida con otras guías.
4. Intranet VGV no calcula, descuenta, reserva ni modifica el saldo oficial de la NV; Compudata sigue siendo su fuente oficial.

**Propuesta de modelado, no decisión de negocio:** no se requiere una relación directa entre solicitud original y solicitud posterior para distinguirlas; ambas conservan la misma referencia NV y cada una tiene su propio identificador y guía. Si VGV necesita consultar explícitamente una cadena de solicitudes relacionadas, esa relación se evaluaría y aprobaría por separado.

### Registro complementario — decisiones confirmadas de Etapa 06.4 (histórico)

1. La decisión anterior asignaba camión por patente y conductor por RUT a nivel de ruta, después de validar materiales y antes de emitir la guía. La actualización integral más reciente reemplaza la ruta por la planificación como unidad operativa y de asignación.
2. Facturación recibe las solicitudes validadas y los recursos asignados, y emite las guías en Compudata. Compudata registra individualmente en cada guía su identificador, NV, cliente, materiales/cantidades, camión y conductor/RUT.
3. Posteriormente, Logística recupera o consulta la información de las guías emitidas para continuar la organización en Intranet VGV. El método de incorporación y la automatización futura siguen sin definirse.
4. Bajo el modelo de esa etapa, la ruta era la referencia operacional de recursos. La actualización integral más reciente reemplaza la ruta independiente por la planificación; los datos ya emitidos en cada guía siguen siendo referencias documentales inmutables.

### Decisiones confirmadas — actualización integral más reciente

1. **Planificación y recorrido:** una planificación es la unidad que representa el recorrido logístico real; no existe una entidad operativa separada de ruta que agrupe varias planificaciones. La planificación puede incluir múltiples guías, NV, vendedores, clientes, productos y destinos.
2. **Asignación integral e historial:** Logística asigna camión por patente y conductor por RUT a la planificación antes de emitir las guías. El cambio manual de camión traspasa la planificación completa y todas las guías que contiene al camión nuevo; el conductor también puede sustituirse. No se asignan guías individualmente a camiones distintos. Registrar camión anterior/nuevo, conductor anterior/nuevo si corresponde, usuario, fecha/hora y motivo. Los datos documentales ya emitidos por Compudata se conservan; su corrección o reemisión después de un traspaso queda pendiente.
3. **Guías y planificación:** una guía conserva su identidad documental y se asocia a una sola planificación vigente. Logística puede reasignarla a otra planificación; solo Logística o Gerencia puede efectuarlo y se registra planificación anterior/nueva, responsable, fecha/hora y motivo. La reasignación no modifica datos originales de la guía.
4. **Retiros y entregas móviles:** el conductor registra en cada retiro fotografía y estado completa/parcial, sin cantidades retiradas. Por guía registra completa, parcial/sujeta a revisión o **No recepcionada**. Para No recepcionada debe ingresar una observación obligatoria que explique el motivo; no se exige foto. Se guardan estado, observación, usuario y fecha/hora. No ingresa cantidades entregadas ni comprobantes adicionales.
5. **Cierre y revisión:** una planificación cierra cuando todas sus guías tienen resultado y el respaldo correspondiente. Completa requiere fotografía; parcial requiere fotografía y genera automáticamente un caso de revisión; No recepcionada requiere observación obligatoria, no requiere fotografía y genera automáticamente un caso de revisión. La falta de fotografía no impide cerrar una planificación con resultado No recepcionada si existe la observación. Los casos pueden continuar abiertos después del cierre.
6. **Reapertura documental:** Administrativo puede reabrir una guía por disconformidad documental, registrando motivo, usuario, fecha/hora y antecedentes originales. Se preserva el historial y la trazabilidad de correcciones/evidencias. Se mantiene además la reapertura excepcional de planificación por error documental previamente confirmada, sin atribuirla a Administrativo; el actor y alcance de esa acción requieren confirmación.
7. **GPS y estados:** la fecha programada por sí sola no marca una planificación como “en ruta”; el estado requiere detección de movimiento por GPS. GPS puede proporcionar ubicación y movimiento; esa señal no crea planificaciones ni altera su recorrido o recursos, y no cierra recorridos. Se recibió documentación de Location World como antecedente técnico, pero no se confirma proveedor ni relación entre Entel, Location World y VGV.
8. **Panel y permisos:** el dashboard muestra los paneles operativos definidos en la actualización integral, sin KPI inventados ni notificaciones automáticas independientes. Administrativo tiene consulta/seguimiento y comentarios; no altera asignaciones ni operación. La única acción operativa adicional confirmada para Administrativo es reabrir una guía por disconformidad documental, sin extender el permiso a otras operaciones.

## 3. Principios funcionales transversales

1. **Roles múltiples:** una cuenta podrá tener más de un rol. Las autorizaciones efectivas deben considerar los roles vigentes de la persona; la prioridad, combinación y alcance de permisos requieren definición.
2. **Trazabilidad:** conservar una historia consultable de operaciones relevantes, cambios de estado, reasignaciones, documentos, evidencias y sincronizaciones. La política de corrección, conservación y acceso a esa historia está pendiente.
3. **Planificación como recorrido:** la planificación es la unidad operativa que contiene las guías, paradas, fecha, recursos y estado del recorrido. No se modela una ruta separada que agrupe planificaciones.
4. **Asignaciones temporales:** camión y conductor se asignan a la planificación; una sustitución afecta la planificación completa y todas sus guías, no guías individualmente. Se conserva quién, cuándo, motivo y recursos anterior/nuevo. Las reglas de vigencia/solapamiento y el tratamiento de guías Compudata ya emitidas siguen pendientes.
5. **Guías y trazabilidad:** una guía mantiene su identidad y una asociación vigente a una planificación; las reasignaciones conservan historial. Las NV, clientes y productos de la planificación se obtienen mediante las guías asociadas, sin fusionar documentos.
6. **Datos de recursos por guía:** Compudata registra patente y conductor/RUT por guía. Intranet VGV conserva lo emitido como referencia documental e historial; una sustitución plan-wide no se modela como asignación individual por guía. Si una guía emitida requiere corrección/reemisión tras el traspaso, está pendiente.
7. **Separación entre captura y confirmación:** una acción móvil pendiente de sincronización no se presenta como registrada en el servidor. El dispositivo debe mostrar explícitamente su estado local, el resultado de sincronización y los errores.
8. **Autorización y validación:** las operaciones protegidas se deben validar en el servidor. La interfaz móvil o de escritorio no constituye por sí sola una autorización.
9. **Separación de responsabilidades:** Compudata mantiene el registro comercial oficial de NV/saldos y la generación de guías; Intranet VGV mantiene la planificación y el control logístico. Intranet VGV solo consume la información comercial necesaria para informar a Comercial, sin alterar ni calcular los datos oficiales.
10. **Integraciones futuras:** la lectura de NV desde Compudata, la recuperación automática/asociación de guías y cualquier integración GPS requieren etapas futuras autorizadas. La documentación de Location World descrita en esta especificación es solo antecedente; no confirma proveedor contratado ni reemplazo de Entel. GPS informa movimiento/ubicación; esa señal no crea planificaciones ni altera su recorrido o recursos, y no cierra recorridos. No se solicitan ni definen credenciales, conexiones, endpoints, parámetros o esquemas de respuesta.
11. **Sin medición de tiempos en esta etapa:** no se capturan tiempos de carga/descarga; se conserva únicamente la posibilidad arquitectónica de incorporar en el futuro medición y análisis GPS.
12. **Sin supuestos silenciosos:** los campos obligatorios definitivos, estados, plazos, decisiones automáticas y excepciones no especificadas quedan pendientes.

## 4. Actores y permisos conceptuales

Actores funcionales confirmados o considerados para la solución:

- **Comercial / vendedor:** consulta NV abiertas para identificar necesidades y crea solicitudes vinculadas a la NV, cliente, productos y cantidades.
- **Logística / planificador:** valida disponibilidad y maquila, crea y administra planificaciones/recorridos, asigna y sustituye camiones/conductores, incorpora y reasigna guías, gestiona pendientes y conserva el historial.
- **Facturación:** recibe la planificación y los recursos vigentes; emite las guías en Compudata, que registra esos recursos en cada documento.
- **Conductor:** consulta desde móvil la planificación vigente, camión, guías, clientes y destinos; registra estado/fotografía de retiros y entregas, sin cantidades.
- **Gerencia:** supervisa las operaciones, reasigna guías, gestiona pendientes y resoluciones, y realiza modificaciones operativas autorizadas.
- **Administrativo:** consulta planificaciones, guías, NV, clientes, evidencias, incidencias y casos; agrega comentarios y puede reabrir una guía por disconformidad documental. No modifica otras operaciones ni resuelve formalmente casos. La reapertura excepcional de planificación por error documental se conserva como decisión, pero su actor y alcance de permisos deben confirmarse y no se atribuyen a Administrativo.
- **Supervisión:** consulta ejecución, resultados, incidencias e historial.
- **Administrador de acceso y auditor/consulta:** administra identidades o consulta historial según permisos aprobados; su alcance de acceso general sigue pendiente.

Los permisos por acción, alcance de consulta/edición y segmentación por vendedor, cliente, sucursal, equipo o vehículo siguen pendientes. Los arquetipos no determinan por sí solos acceso irrestricto.

## 5. Módulos funcionales

Los estados de cada módulo son **candidatos de análisis**, no estados aprobados. Se deben acordar transiciones, actores autorizados y efectos antes del desarrollo.

### A. Gestión de usuarios, roles y permisos

- **Objetivo:** administrar identidades de acceso y los permisos aplicables a las funciones del sistema.
- **Usuarios involucrados:** administrador de acceso; usuarios de Comercial, Logística, Facturación, conductores, supervisión y consulta.
- **Permisos:** administrar cuentas, asignar o retirar roles, definir/consultar permisos y suspender o reactivar acceso. El usuario podrá consultar su propia información según política. La administración de permisos debe quedar restringida a actores autorizados.
- **Información de entrada:** datos identificatorios y de acceso aprobados, estado de cuenta, roles, permisos y, si se decide, ámbito organizacional.
- **Información de salida:** cuenta y asignaciones vigentes; resultado de autorización para cada acción; historial de cambios de acceso.
- **Acciones disponibles:** alta, consulta, actualización, activación/suspensión, asignación múltiple de roles, retiro de roles y revisión de historial. Recuperación de acceso y administración de sesiones requieren definición.
- **Estados candidatos:** pendiente de activación, activo, suspendido, deshabilitado. No se fija el ciclo de vida final.
- **Validaciones:** identidad requerida y reglas de unicidad por definir; mecanismo de acceso conforme a la política que se apruebe; roles/permisos válidos; impedir que cambios no autorizados amplíen privilegios. No se define el método de autenticación en esta especificación.
- **Relaciones:** habilita las acciones de todos los módulos; relaciona a los actores con solicitudes, validaciones, operaciones, evidencias y eventos de auditoría.
- **Casos excepcionales:** usuario con varios roles; retiro de un rol sin bloquear otros roles vigentes; cuenta suspendida con operaciones pendientes; baja de una persona con historial asociado; recuperación o revocación en dispositivo perdido. El tratamiento concreto queda pendiente.

### B. Gestión de vehículos

- **Objetivo:** mantener el registro operativo de vehículos disponibles para asignación.
- **Usuarios involucrados:** logística, administración de flota y supervisión; conductor para consulta limitada, si se aprueba.
- **Permisos:** consultar vehículos; crear/editar datos; activar, inactivar o bloquear disponibilidad; consultar historial. La asignación a operaciones se gestiona en F.
- **Información de entrada:** identificador del vehículo (por ejemplo, patente), datos descriptivos y condición/disponibilidad aprobada.
- **Información de salida:** ficha del vehículo, disponibilidad informada e historial de asignaciones y cambios.
- **Acciones disponibles:** alta, consulta, actualización, cambio de disponibilidad y consulta de historial. No se presupone gestión de mantenimiento, inspecciones, vencimientos ni costos.
- **Estados candidatos:** activo, inactivo, no disponible. Causas y transiciones por definir.
- **Validaciones:** formato y unicidad del identificador por decidir; no asignar un vehículo no habilitado según las reglas aprobadas; preservar referencias históricas.
- **Relaciones:** asignaciones temporales de F; rutas/planes de E y G; operaciones y entregas de D/K; incidencias y auditoría de L/N.
- **Casos excepcionales:** identificador duplicado; cambio de datos del vehículo después de operaciones registradas; inactivación con plan futuro o despacho en curso; vehículo temporalmente no disponible. No se define si estos casos bloquean, advierten o requieren reasignación.

### C. Gestión de conductores

- **Objetivo:** mantener el registro operativo de conductores y habilitar su acceso móvil a las asignaciones correspondientes.
- **Usuarios involucrados:** administración de conductores, logística, supervisión y conductores con acceso móvil.
- **Permisos:** consultar y mantener el registro; cambiar condición operativa; mantener la cuenta de usuario vinculada al conductor; consultar historial de asignaciones. Alcance de los datos personales pendiente.
- **Información de entrada:** RUT como identificador de asignación, datos operativos mínimos aprobados, condición vigente e identidad de acceso móvil.
- **Información de salida:** ficha operativa y disponibilidad/condición para asignaciones; historial de operaciones.
- **Acciones disponibles:** alta, actualización, consulta, activación/inactivación y administración de la cuenta vinculada.
- **Estados candidatos:** activo, inactivo, no disponible. No se fijan estados de habilitación/licencia ni sus verificaciones.
- **Validaciones:** identidad/unicidad y datos requeridos por definir; evitar asignaciones no permitidas conforme a reglas aprobadas; preservar el historial al inactivar.
- **Relaciones:** cuenta y roles (A); asignaciones temporales (F); despachos, rutas y entregas (D/G/K); incidencias/evidencias (L); auditoría (N).
- **Casos excepcionales:** cuenta vinculada al conductor incorrecto; conductor con roles adicionales; inactivación mientras tiene operaciones abiertas; cambio de RUT/datos identificatorios. El mecanismo de autenticación y la clave estable para garantizar una cuenta única por persona siguen pendientes.

### D. Solicitudes de despacho

- **Objetivo:** registrar y dar seguimiento a una necesidad comercial vinculada a una sola NV hasta su atención mediante una guía asociada a una planificación operativa.
- **Usuarios involucrados:** Comercial/vendedor; Logística; consulta autorizada.
- **Permisos:** Comercial consulta las NV abiertas que se le presenten y crea solicitudes; Logística valida solicitudes y organiza las guías en planificaciones. Edición, devolución y cancelación quedan sujetas a permisos y reglas aún por definir.
- **Información de entrada:** referencia a una NV de Compudata que Comercial puede consultar, cliente, uno o varios productos/líneas de esa NV, cantidades solicitadas, destino, vendedor responsable, fecha requerida y observaciones. La condición exacta de NV elegible para solicitar queda pendiente de aclarar; la obligatoriedad definitiva de los demás campos sigue sujeta a validación.
- **Información de salida:** solicitud identificable con referencia persistente a una NV, cliente, vendedor y líneas/cantidades; estado e historial; una guía emitida por Compudata y la planificación vigente de esa guía, cuando corresponda. Una NV puede originar múltiples solicitudes.
- **Acciones disponibles:** consultar NV abiertas de forma informativa; seleccionar una NV; crear solicitud parcial o total según la información disponible y reglas aprobadas; consultar y dar seguimiento. La definición de “total” no habilita a Intranet VGV a calcular el saldo comercial.
- **Estados candidatos:** borrador, enviada, en revisión, aceptada para planificación, devuelta, planificada, cancelada. Son ejemplos para validar; no constituyen flujo aprobado.
- **Validaciones:** cada solicitud pertenece a una NV y todas sus líneas deben corresponder a productos de esa NV; mantener cliente, vendedor y cantidades solicitadas. Intranet VGV no descuenta, suma, reserva ni modifica cantidades/saldos comerciales, y no calcula el saldo oficial de la NV.
- **Relaciones:** vendedor y usuario (A); NV consultada como fuente comercial externa; validación (E); planificación/recorrido (E/G); asignación de recursos (F); guía/documentos (H/I); entrega y revisión (J/K); auditoría (N).
- **Casos excepcionales:** NV con múltiples solicitudes, solicitud incompleta/duplicada, cambios posteriores a validación o planificación, o cancelación con recursos asignados. Si una línea está parcial o totalmente no disponible, la parte no confirmada queda fuera de la guía. Si luego está disponible, Comercial crea una solicitud nueva sobre la misma NV, con validación y guía propias; esa guía puede incorporarse a una planificación compartida con otras guías.

### E. Planificación logística

- **Objetivo:** crear y administrar el recorrido logístico real; la planificación es la unidad operativa que contiene guías, clientes, NV, productos, puntos de retiro/entrega, recursos y estado.
- **Usuarios involucrados:** Logística/planificador, Gerencia y supervisión; Administrativo en consulta y seguimiento.
- **Permisos:** Logística crea y gestiona planificaciones, asigna recursos, incorpora y reasigna guías, y gestiona pendientes. Gerencia puede supervisar, reasignar guías y realizar resoluciones. Los permisos de publicación, cancelación y demás acciones siguen sujetos a las reglas aquí definidas y a las pendientes aplicables.
- **Información de entrada:** una o varias solicitudes validadas y sus líneas; NV, clientes, productos/destinos; fecha programada; camión por patente, conductor por RUT; puntos de retiro y entrega. Las guías emitidas se incorporan después.
- **Información de salida:** planificación/recorrido con identificador, solicitudes y una o varias guías asociadas cuando sean emitidas, NV/clientes/destinos, fecha, recursos vigentes, paradas, estado e historial de ejecución.
- **Acciones disponibles:** crear la planificación antes de emitir guías; agregar guías emitidas posteriormente; consultar solicitudes, NV, clientes y destinos relacionados; asignar o sustituir camión/conductor para la planificación completa y todas sus guías; administrar paradas; consultar historial y estado; cerrar según los requisitos documentales vigentes; reabrir excepcionalmente ante error documental autorizado.
- **Estados funcionales:** la fecha programada permite identificar una planificación “programada para hoy”; la fecha por sí sola no la marca “en ruta”. Ese estado requiere detección de movimiento por GPS, que también puede informar ubicación. Esa señal no crea planificaciones ni altera su recorrido o recursos, y no cierra recorridos. La planificación puede cerrarse cuando cada guía tiene resultado y el respaldo correspondiente: completa y parcial requieren fotografía; No recepcionada requiere observación obligatoria y no requiere fotografía. Parcial y No recepcionada generan casos automáticos de revisión que pueden seguir abiertos después del cierre. Los demás estados y transiciones quedan sujetos a definición.
- **Validaciones:** una planificación puede contener una o varias guías de distintas solicitudes, NV, vendedores y clientes. Cada guía tiene una única planificación vigente; toda reasignación conserva la asociación anterior/nueva, actor, fecha/hora y motivo. Mantener patente y RUT vigentes e historial de recursos. El GPS no cierra la planificación.
- **Relaciones:** solicitudes (D); validación (E); guías/documentos (H/I); recursos (F); puntos de retiro/entrega (G); móvil, entregas y pendientes (J/K); incidencias/evidencias (L); auditoría (N).
- **Casos excepcionales:** guía sin planificación, reprogramación o reasignación de guía, sustitución de vehículo/conductor para toda la planificación, planificación cerrada con caso aún abierto, No recepcionada sin observación obligatoria, error documental y reapertura excepcional. El tratamiento de solapamientos, repetición de visitas y errores GPS sigue pendiente.

### F. Asignación de vehículos y conductores

- **Objetivo:** asignar camión y conductor a cada planificación y conservar la vigencia e historial de sustituciones.
- **Usuarios involucrados:** Logística, Gerencia y conductor en consulta móvil.
- **Permisos:** Logística asigna y cambia recursos; Gerencia puede autorizar/realizar modificaciones operativas. Administrativo no modifica asignaciones.
- **Información de entrada:** planificación; camión identificado mediante patente; conductor identificado mediante RUT; fecha/hora de asignación y actor responsable.
- **Información de salida:** camión/conductor vigentes de la planificación y el historial de recursos anteriores y sustituciones.
- **Acciones disponibles:** asignar, cambiar y consultar camión/conductor de la planificación completa; registrar camión anterior/nuevo y conductor anterior/nuevo si corresponde, usuario, fecha/hora y motivo. El cambio afecta todas las guías de esa planificación y no permite distribuirlas en camiones distintos mediante asignaciones individuales. Las guías ya emitidas conservan el registro documental original de Compudata; el tratamiento documental posterior al traspaso sigue pendiente.
- **Estados candidatos:** propuesta, confirmada, sustituida, cancelada, completada. Deben definirse.
- **Validaciones:** la asignación vigente de la planificación aplica a todas las guías que contiene. Cada cambio conserva la asignación anterior/nueva, actor, fecha/hora y motivo. Un vehículo puede tener distintos conductores en diferentes planificaciones o períodos.
- **Relaciones:** planificación (E); vehículo/conductor (B/C); emisión documental (H/I); tareas móviles y entregas (J/K); historial (N).
- **Casos excepcionales:** falla, sustitución de camión o conductor durante la planificación, solapamiento con otra planificación y operación offline con recursos desactualizados. Las reglas de solapamiento y conectividad siguen pendientes.

### G. Gestión de rutas y paradas

- **Objetivo:** administrar los puntos y secuencia del recorrido dentro de la planificación; no se crea una entidad Ruta independiente.
- **Usuarios involucrados:** Logística, conductor, Gerencia y supervisión.
- **Permisos:** Logística gestiona paradas y recorrido; Gerencia supervisa y autoriza modificaciones según las reglas vigentes. El conductor consulta la planificación asignada.
- **Información de entrada:** planificación, guías asociadas, referencias de proveedores/clientes, destinos y secuencias de retiro/entrega.
- **Información de salida:** puntos de retiro y entrega de la planificación, secuencia y referencias a las guías correspondientes.
- **Acciones disponibles:** registrar/consultar puntos de retiro y entrega; consultar secuencia; cambiar el recorrido según permisos aprobados; registrar en cada retiro fotografía y estado completa/parcial, sin cantidades.
- **Estados candidatos:** en preparación, publicada, en curso, completada, modificada, cancelada. Reglas de transición pendientes.
- **Validaciones:** retiro referencia proveedor y entrega cliente/destino; el registro de retiro contiene foto y estado, no cantidades. No se presume geocodificación ni optimización automática. El movimiento “en ruta” requiere detección GPS y no solo la fecha programada.
- **Relaciones:** planificación (E); recursos (F); guías (H/I); aplicación móvil y registros de retiro/entrega (J/K); evidencia (L); auditoría (N).
- **Casos excepcionales:** proveedor/destino sin referencia estable, parada no accesible, secuencia alterada, parada omitida o cambio recibido offline. Repeticiones de visita, GPS sin señal y correcciones de secuencia siguen pendientes. Ningún proveedor GPS se integra en esta etapa.

### H. Validación de facturación

- **Objetivo:** recibir una planificación ya creada y con recursos asignados antes de emitir las guías en Compudata.
- **Usuarios involucrados:** Facturación; Logística para recuperación, consulta y asociación posterior.
- **Permisos:** Facturación recibe la planificación ya creada y sus recursos vigentes, y emite guías en Compudata. Logística incorpora guías y gestiona su asociación/reasignación a planificaciones; Gerencia puede reasignarlas. Administrativo consulta y no modifica las operaciones de Facturación; la reapertura documental de guías por disconformidad se gestiona según I.
- **Información de entrada:** planificación preexistente; solicitud(es) y líneas validadas; NV, cliente, vendedor y materiales/cantidades confirmados; camión/conductor vigentes por patente/RUT.
- **Información de salida:** una guía por solicitud, emitida en Compudata, con NV, cliente, materiales/cantidades, camión y conductor/RUT registrados individualmente; asociación vigente de cada guía a una planificación e historial de reasignaciones.
- **Acciones disponibles:** revisar validación y recursos; emitir en Compudata; recuperar/incorporar guías; asignar o reasignar una guía a una planificación según permisos; conservar los datos documentales originales. La recuperación automática requiere integración futura.
- **Estados candidatos:** pendiente, en revisión, validado, observado, rechazado. Estados internos y si una observación bloquea la planificación o ejecución quedan pendientes.
- **Validaciones:** cada guía pertenece a una solicitud; al emitirse, Compudata registra los recursos vigentes. Un cambio operativo posterior aplica a toda la planificación y todas sus guías, sin editar ese antecedente documental; si requiere corrección/reemisión queda pendiente. Cada guía tiene una sola planificación vigente; cualquier reasignación conserva datos anteriores/nuevos, actor, fecha/hora y motivo.
- **Relaciones:** solicitud/validación logística (D/E); planificación y asociación vigente/histórica (E); documentos/evidencias (I/L); entrega y revisión (J/K); auditoría (N).
- **Casos excepcionales:** guía corregida/reemplazada, no incorporada, asignación ambigua o discrepancia de datos; reasignación de guía a otra planificación. Se conserva la referencia externa original y el procedimiento técnico de incorporación sigue pendiente.

### I. Gestión documental

- **Objetivo:** asociar documentos y archivos a los objetos y etapas operativas sin perder su contexto ni su historial; permitir la reapertura administrativa de guías por disconformidad documental.
- **Usuarios involucrados:** Facturación, Logística, conductor y supervisión, con permisos diferenciados.
- **Permisos:** cargar, consultar, descargar, sustituir o marcar como no vigente conforme a autorización y política documental. La acción operativa confirmada de Administrativo es reabrir una guía por disconformidad documental; no se amplía a otras operaciones.
- **Información de entrada:** guía de Compudata con NV, cliente, líneas y snapshot de patente/RUT; asociación vigente e historial de planificaciones; fotografías de retiro y evidencia de entrega.
- **Información de salida:** guía consultable desde su planificación y documentos con referencias inmutables e historial de asociaciones; metadatos de fotos almacenadas fuera de PostgreSQL.
- **Acciones disponibles:** incorporar/consultar guías; reasignarlas a otra planificación bajo permisos definidos; preservar la asociación anterior y nueva; reabrir administrativamente una guía por disconformidad registrando motivo, usuario, fecha/hora y antecedentes; conservar evidencia original y añadir evidencia corregida sin sobrescribirla.
- **Estados candidatos:** cargado, pendiente de revisión, vigente, reemplazado, rechazado, no disponible. Deben definirse y no sustituyen los estados de validación de H.
- **Validaciones:** preservar la identidad, NV/cliente y datos de recursos por guía que emitió Compudata; toda guía debe tener una única planificación vigente. Los archivos se guardan fuera de PostgreSQL y sus referencias/metadatos mantienen asociación e historial. Tipos, tamaño, formato y retención siguen pendientes.
- **Relaciones:** solicitud y NV (D); planificación vigente/histórica (E); Facturación (H); eventos de retiro/entrega y pendientes (J/K); auditoría (N).
- **Casos excepcionales:** guía no incorporada, asociación ambigua, documento duplicado/corregido, reapertura por disconformidad o evidencia que falla al cargar. La evidencia original no se sobrescribe ni se elimina.

### J. Aplicación móvil del conductor

- **Objetivo:** ofrecer al conductor una experiencia usable en dispositivos móviles para consultar su trabajo y registrar avances operativos, incluso con conectividad intermitente.
- **Usuarios involucrados:** conductores; soporte/administración únicamente para funciones autorizadas.
- **Permisos:** consultar la asignación vigente del conductor autenticado y las operaciones relacionadas; registrar resultados, incidencias, fotografías y observaciones de esas operaciones. El acceso a otras asignaciones depende de permisos pendientes.
- **Información de entrada:** identidad/conductor, planificación vigente, camión/patente, secuencia de retiros y entregas, guías, clientes/destinos y recursos asociados.
- **Información de salida:** planificación actual y registros de retiros/entregas, evidencia y estado de sincronización (pendiente, enviando, sincronizada o con error/conflicto).
- **Acciones disponibles:** consultar planificación, camión/patente, guías y destinos; en cada retiro registrar estado completa/parcial y fotografía, sin cantidades; por guía registrar entrega completa, parcial/sujeta a revisión o No recepcionada. No recepcionada requiere una observación obligatoria que explique el motivo y no requiere foto; los demás requisitos de evidencia se mantienen según el resultado. No ingresar cantidades entregadas ni números adicionales de comprobantes.
- **Estados candidatos:** sincronizado, pendiente local, en sincronización, requiere atención/error. No se confirma que todas las acciones funcionen offline.
- **Validaciones:** cada evento se asocia a planificación y guía aplicable; no registrar cantidades de retiro/entrega ni comprobantes adicionales. No recepcionada requiere observación y se registra con usuario/fecha-hora, sin foto. Una observación obligatoria permite cerrar la planificación sin foto para ese resultado; completa y parcial requieren fotografía. Validar autorización al sincronizar y distinguir lo local de lo confirmado por servidor.
- **Relaciones:** cuenta/conductor (A/C); asignación (F); planificación/paradas (E/G); guías (H/I); entregas y revisión (K); incidencias/evidencias (L); sincronización/auditoría (N).
- **Casos excepcionales:** pérdida de conectividad, reintento duplicado, dispositivo compartido/perdido, sesión vencida, foto que no carga o asignación modificada offline. Reglas de captura fotográfica offline, almacenamiento local y resolución de conflictos siguen pendientes. No se exigen tiempos de carga/descarga ni se integra GPS en esta etapa.

### K. Control de entregas

- **Objetivo:** registrar el estado y evidencia aplicable de cada entrega por guía, cerrar la planificación al completar los requisitos documentales y gestionar revisiones de entregas parciales/No recepcionadas.
- **Usuarios involucrados:** conductor, Logística, Gerencia y Administrativo en consulta/seguimiento.
- **Permisos:** conductor registra resultado/evidencia; Logística/Gerencia resuelven casos; Administrativo consulta, comenta, detecta disconformidades documentales y puede reabrir la guía afectada. No se amplía su permiso a otras operaciones.
- **Información de entrada:** planificación, guía seleccionada, conductor, estado de entrega, fecha/hora, fotografía y observaciones.
- **Información de salida:** estado, observación y respaldo aplicable por guía; caso automático de revisión por resultado parcial/No recepcionada; cierre de planificación cuando todas las guías tienen resultado y el respaldo correspondiente.
- **Acciones disponibles:** registrar completa, parcial/sujeta a revisión o No recepcionada; esta última exige observación y no exige foto. Consultar pendientes y registrar resoluciones: reprogramar, coordinar con cliente, devolver material a bodega, cerrar sin nueva entrega u otra con observaciones obligatorias.
- **Estados funcionales confirmados:** completa; parcial/sujeta a revisión; No recepcionada. No recepcionada es distinta de completa y parcial; se registra con observación obligatoria que explique el motivo, usuario y fecha/hora, sin fotografía. No se capturan cantidades entregadas ni comprobantes adicionales.
- **Validaciones:** cada entrega corresponde a guía, NV, cliente, planificación y conductor. Completa requiere estado y fotografía; parcial requiere estado y fotografía y genera automáticamente un caso de revisión; No recepcionada requiere estado y observación obligatoria que explique el motivo, no requiere fotografía y genera automáticamente un caso de revisión. La planificación puede cerrarse si todas sus guías cumplen el requisito correspondiente; la falta de foto en No recepcionada no impide el cierre cuando existe la observación. Los casos pueden permanecer abiertos después del cierre. Toda resolución conserva responsable, fecha/hora y observaciones.
- **Relaciones:** guía y planificación (E/H/I); conductor/recursos (F); móvil (J); evidencias (L); dashboard (M); historial (N).
- **Casos excepcionales:** foto faltante/carga fallida en entregas completas o parciales, guía equivocada, No recepcionada sin observación obligatoria, caso parcial/No recepcionada abierto después del cierre o corrección documental. La planificación solo se reabre excepcionalmente por error documental; no se alteran NV ni registros históricos.

### L. Incidencias y evidencias fotográficas

- **Objetivo:** registrar situaciones que requieren seguimiento y vincular evidencias a la operación correspondiente.
- **Usuarios involucrados:** conductor, Logística, Gerencia y Administrativo en consulta.
- **Permisos:** el conductor informa incidencias; Logística/Gerencia gestionan casos y resoluciones; Administrativo consulta, comenta y detecta problemas documentales, sin resolver formalmente pendientes.
- **Información de entrada:** guía/planificación relacionada, descripción/categoría si se aprueba, momento, actor, evidencia fotográfica u otro adjunto permitido.
- **Información de salida:** incidencias, casos pendientes de revisión y evidencia asociada con historial.
- **Acciones disponibles:** reportar, añadir evidencia, consultar, asignar seguimiento y resolver conforme a las alternativas aprobadas; comentarios administrativos son informativos, no resoluciones.
- **Estados candidatos:** nueva, en revisión, en seguimiento, resuelta, cerrada. Categorías, severidad y SLA no están definidos.
- **Validaciones:** vínculo con operación existente; actor autorizado; captura de fecha/actor; validación de adjuntos y resultado de carga; mantener evidencia y cambios históricos.
- **Relaciones:** vehículos/conductores (B/C); asignaciones y planificaciones/paradas (E/F/G); móvil (J); entregas y revisión (K); archivos (I); auditoría (N).
- **Casos excepcionales:** reporte sin conectividad, evidencia que no pudo cargarse, incidencia sin responsable, duplicada, asociada a más de una entidad o reportada después del cierre. Se debe decidir si bloquea el cierre y cómo se corrige sin perder el reporte original.

### M. Dashboard e informes

- **Objetivo:** ofrecer vistas de seguimiento y reportes coherentes con los datos y permisos del usuario.
- **Usuarios involucrados:** Comercial, Logística, Facturación, Gerencia y Administrativo; Supervisión según permisos.
- **Permisos:** consultar métricas, filtrar y exportar solo cuando se autorice. El alcance por vendedor, cliente, equipo, fechas y demás dimensiones debe definirse.
- **Información de entrada:** operaciones, estados, documentos, asignaciones, entregas, incidencias y filtros de consulta.
- **Información de salida:** paneles independientes:
  - **Comercial:** NV abiertas consultadas, solicitudes generadas, pendientes y seguimiento.
  - **Logística:** solicitudes pendientes de planificación, planificaciones preparadas, recursos asignados y planificaciones programadas.
  - **Facturación:** guías pendientes de emisión y documentos asociados.
  - **Operación:** planificaciones programadas y en ruta, entregas parciales y No recepcionadas, pendientes de resolución y casos resueltos.
  - **Paneles operativos específicos:** 1) solicitudes pendientes de planificación; 2) guías pendientes de emisión; 3) recorridos programados; 4) planificaciones en ruta; 5) entregas parciales; 6) entregas No recepcionadas; 7) pendientes de resolución; 8) casos resueltos.
- **Acciones disponibles:** consultar paneles y detalle según permisos. Los pendientes se informan en el dashboard; no se implementan notificaciones automáticas separadas por correo/mensajes. No se establecen KPI o fórmulas no aprobadas.
- **Estados candidatos:** no aplica como estado de negocio; una vista puede indicar fecha de actualización o disponibilidad de datos si se define.
- **Validaciones:** respetar los límites de datos de cada área; indicar origen y estado de la información consultada; aplicar autorización; diferenciar datos pendientes de sincronización. No calcular saldos comerciales oficiales ni inventar fórmulas de KPI.
- **Relaciones:** consulta transversal a los módulos A–L y N.
- **Casos excepcionales:** NV no disponible en la consulta, filtros sin resultados, registros tardíos/offline, datos incompletos o cambios históricos. La disponibilidad de NV depende de una integración futura; las vistas no reemplazan a Compudata como fuente oficial de saldos.

### N. Auditoría e historial de operaciones

- **Objetivo:** conservar y permitir consultar la trazabilidad funcional de operaciones y cambios relevantes.
- **Usuarios involucrados:** usuarios operativos como origen; Logística, Gerencia y Administrativo en consulta histórica.
- **Permisos:** registrar eventos; Logística/Gerencia consultan y gestionan; Administrativo consulta y agrega comentarios sin modificar la operación ni resolver casos.
- **Información de entrada:** actor autenticado, operación/entidad, acción, momento, resultado, cambios relevantes y contexto de sincronización, minimizando datos sensibles.
- **Información de salida:** secuencia histórica de planificaciones abiertas/cerradas, guías, NV, clientes, patentes, conductores, sustituciones, fotos, resultados, incidencias, comentarios, resoluciones, correcciones documentales, actores y fechas.
- **Acciones disponibles:** registrar eventos; consultar por planificación/guía/actor/periodo según permisos; conservar valores anteriores y posteriores de correcciones documentales. No se permiten modificaciones ordinarias de historial cerrado.
- **Estados candidatos:** no aplica al historial en sí; las operaciones referenciadas mantienen sus propios estados.
- **Validaciones:** identidad del actor; asociación a entidad/acción; orden y contexto temporal; diferenciar evento local informado de confirmación persistida por servidor; excluir credenciales y secretos.
- **Relaciones:** transversal a planificaciones, guías/asociaciones, recursos, retiros, entregas, casos de revisión, evidencias y sincronización.
- **Casos excepcionales:** evento generado offline y recibido tarde, usuario desactivado, reintento duplicado, operación fallida o corrección. Debe preservarse la secuencia conocida e indicar origen/resultado sin convertir un fallo en éxito.

## 6. Flujo funcional de referencia

El orden **Comercial → Logística → Facturación → Conductor → Cierre** queda confirmado funcionalmente. Las responsabilidades de Compudata e Intranet VGV permanecen separadas: la integración técnica no se implementa en esta etapa.

1. **Comercial — consulta y solicitud (D):** consulta informativamente las NV abiertas disponibles, selecciona una NV y solicita productos/cantidades de esa misma NV. La solicitud puede ser parcial o total según la información disponible; una NV puede originar múltiples solicitudes. Intranet VGV no altera, reserva ni calcula cantidades/saldos oficiales.
2. **Logística — validación de materiales/maquila (E):** para cada línea de la solicitud registra cantidades solicitadas, disponibles y no disponibles, estado de disponibilidad, confirmación de maquila cuando aplique y observaciones. Solo la cantidad disponible y confirmada continúa. La cantidad no disponible queda fuera de la guía y la planificación; esto no representa ni actualiza el saldo comercial de Compudata.
3. **Logística — planificación del recorrido (E/G):** crea la planificación antes de que Facturación emita guías. La planificación representa el recorrido, con fecha programada, puntos de retiro/entrega y solicitudes previstas; puede reunir guías de distintas solicitudes, NV, vendedores, clientes y productos.
4. **Logística — asignación de recursos (F):** antes de la emisión, asigna un camión por patente y un conductor por RUT a la planificación. Un traspaso de camión aplica a la planificación completa y a todas las guías que contiene; el conductor también puede sustituirse. Se registra camión anterior/nuevo, conductor anterior/nuevo si corresponde, usuario, fecha/hora y motivo. No se asignan guías individualmente a camiones distintos.
5. **Facturación — emisión (H):** recibe la planificación preparada y sus recursos vigentes, y emite las guías correspondientes en Compudata. Compudata registra por guía identificador, NV, cliente, materiales/cantidades, patente y conductor/RUT.
6. **Logística — incorporación y asociación (H/I/E):** recupera o consulta las guías emitidas e incorpora cada una a la planificación preexistente correspondiente. Puede reasignar la asociación guía-plan bajo permisos, con historial; esta operación no es una asignación individual de camión.
7. **Conductor — ejecución móvil (J/K/L):** consulta su planificación vigente, camión, guías, clientes/destinos y secuencia. En cada retiro registra estado completa/parcial y fotografía, sin cantidades. Por guía registra completa, parcial/sujeta a revisión o No recepcionada. No recepcionada requiere observación obligatoria y no requiere foto; se guarda estado, observación, usuario y fecha/hora. No ingresa cantidades entregadas ni comprobantes adicionales.
8. **Cierre automático y revisión (K/M/N):** la planificación cierra cuando cada guía tiene resultado y el respaldo correspondiente: completa requiere fotografía; parcial requiere fotografía y genera automáticamente un caso de revisión; No recepcionada requiere observación obligatoria, no requiere fotografía y genera automáticamente un caso de revisión. La falta de foto en No recepcionada no impide el cierre si existe la observación. Los casos pueden seguir abiertos después del cierre. Logística/Gerencia registran resoluciones auditadas. Administrativo consulta, comenta y puede reabrir una guía por disconformidad documental, sin alterar historial; no se le atribuyen otras operaciones.
9. **GPS y seguimiento:** la fecha programada por sí sola no cambia la planificación a “en ruta”; ese estado requiere detección de movimiento por GPS, que puede informar también ubicación. La señal no crea planificaciones ni altera su recorrido o recursos, y no cierra recorridos. El proveedor y la relación entre Entel, Location World y VGV están pendientes; Intranet VGV no implementa ni simula la integración.

**Antecedente técnico GPS compartido:** “LW Fleet & CarSync Customer API v1”, OpenAPI 3.0, base `https://customer-api.location-world.com`, especificación `/docs/v1/swagger.json`. La documentación compartida menciona autenticación mediante sesiones; consulta de usuarios y dispositivos; última ubicación e historial de posiciones; recorridos y detalles de viajes; odómetro; alertas; e identificadores IMEI. Informa un límite de dos solicitudes por segundo. Esto no confirma que Location World sea proveedor contratado directamente por VGV ni que reemplace a Entel. No se infieren endpoints, parámetros ni esquemas de respuesta adicionales y no se realizan conexión, autenticación ni consultas.

Cuando cantidades antes no disponibles pasan a estar disponibles, Comercial crea una nueva solicitud vinculada a la misma NV. Esa solicitud obtiene su propia validación y guía; su guía puede incorporarse a una planificación que también agrupe otras guías. No se genera automáticamente una solicitud ni se incorpora el material pendiente a la guía original.

La consulta de NV y la recuperación/asociación automática de guías requieren integración técnica en etapas futuras autorizadas. La presente especificación define la necesidad funcional, no habilita una conexión actual. El procedimiento transitorio de incorporación manual de guías sigue pendiente.

### Excepciones transversales al flujo

- Solicitud devuelta o modificada cuando ya está incluida en una planificación con varias guías.
- Sustitución de recursos sin sincronización móvil o con solapamiento de vigencias.
- Guía asignada a la planificación incorrecta o reasignada mientras existe una captura offline.
- Parcial/No recepcionada con caso de revisión aún abierto después del cierre de la planificación.
- Traspaso de planificación completa a otro camión/conductor cuando las guías ya fueron emitidas y contienen la asignación documental anterior.
- Error documental, reapertura autorizada y corrección de evidencia sin perder el original.
- Foto sin conexión, carga fallida o reintento que pudiera duplicar la evidencia.

En cada caso deben definirse actor autorizado, estado resultante, efecto en operaciones relacionadas, avisos visibles dentro del sistema que se requieran y mecanismo de corrección conservando historia. No se implementan notificaciones automáticas separadas por correo o mensajes.

## 7. Decisiones pendientes y alternativas

Las decisiones confirmadas en el registro de la sección 2 no se repiten como pendientes. Las alternativas de esta tabla son opciones para discusión, no decisiones adoptadas.

| Tema | Decisión pendiente | Alternativas a evaluar |
|---|---|---|
| Campos y validaciones | Cuáles de los datos de solicitud son obligatorios y sus reglas de formato/completitud | Aprobar campos mínimos por etapa; requerirlos todos al crear; permitir borrador incompleto y validar al enviar |
| Ciclo de solicitud | Estados, transiciones, devolución, cancelación y edición posterior a planificación | Flujo con estados mínimos; aprobación explícita; otro proceso validado con Comercial y Logística |
| NV y cantidades | Cómo mostrar/referenciar datos consultados y qué validaciones operativas aplicar sin administrar el saldo oficial | Validación de referencia y datos capturados; advertencia informativa; definir otro comportamiento sin reservar ni calcular saldo oficial |
| Estado de NV | Aclarar la diferencia entre la consulta de NV abiertas confirmada en Etapa 05.2 y la referencia a NV cerradas descrita en documentación previa | Confirmar términos y transición con VGV/Compudata; Intranet VGV no define ni altera estados comerciales |
| Disponibilidad/maquila | Fuente y momento de disponibilidad, maquila incompleta y conciliación entre solicitado/disponible/no disponible; qué ocurre si ninguna cantidad está disponible | Registrar revisión por línea; admitir estados incompletos; aprobar regla de conciliación y tratamiento sin material confirmado |
| Solicitudes posteriores | Si se necesita una relación explícita entre una solicitud original y la nueva solicitud por material antes no disponible | No agregar relación directa por defecto: la NV común y los identificadores independientes conservan trazabilidad; aprobar una relación opcional solo si se requiere seguimiento de esa cadena |
| Planificación y recorrido | Secuencia de paradas, programación/publicación, capacidad, edición del recorrido y tratamiento de visitas repetidas | Mantener una planificación como recorrido; definir criterios operativos y permisos antes del desarrollo |
| Asignación temporal | Granularidad exacta de vigencia y reglas de solapamiento de camiones/conductores entre planificaciones | Bloquear solapamientos; advertir y exigir autorización; permitirlos con condiciones explícitas |
| Conductor y cuenta | Clave estable para garantizar una cuenta por persona y mecanismo de autenticación móvil; la cuenta del conductor debe estar vinculada a su registro por RUT | Definir un identificador de persona distinto de la credencial; aprobar el proveedor/mecanismo de acceso sin usar el RUT como contraseña |
| Guías/documentos | Procedimiento transitorio de recuperación/incorporación, retención y reglas detalladas de reasignación/corrección documental | Aprobar el mecanismo temporal de incorporación; conservar vínculo anterior/nuevo, actor, fecha/hora y motivo |
| Entregas y revisión | Reglas de visitas repetidas, correcciones no documentales y seguimiento de casos más allá del estado/resolución confirmados | Mantener estado y evidencia por guía; acordar cómo reintentos actualizan o complementan el historial |
| Evidencia | Retención, tamaños/formatos, carga interrumpida, respaldo y política de evidencia offline | Definir límites y operación local antes de habilitar captura offline |
| Incidencias | Categorías, severidad, responsables, tiempos y efecto de incidencias distintas a los casos automáticos de entrega | Catálogo y ciclo de vida aprobados; no inferir que toda incidencia abre o bloquea un caso |
| GPS y estados | Relación entre Entel, Location World y VGV; proveedor/servicio a utilizar; tratamiento de señal ausente/atrasada, umbral/detección de movimiento y conciliación con estados de planificación | Confirmar relación y fuente autorizada en etapa futura; no asumir que Location World reemplaza a Entel. La documentación compartida de LW Fleet & CarSync Customer API v1 (OpenAPI 3.0) identifica `https://customer-api.location-world.com`, `/docs/v1/swagger.json`, las capacidades generales descritas en esta sección y dos solicitudes por segundo; no implica integración ni permite inferir endpoints/esquemas. GPS informa movimiento/ubicación; su señal no crea planificaciones ni altera su recorrido o recursos, y no cierra recorridos |
| Permisos | Ciclo de vida de sesiones y alcance detallado por usuario/área; separación de comentarios administrativos y permisos generales | Aplicar los permisos confirmados; completar matriz de acceso antes de implementar |
| Auditoría e historial | Eventos, acceso, retención, corrección y exportación | Historial de cambios relevantes; eventos por dominio; retención diferenciada |
| Unidades y cantidades | Designación/unidad recibida, precisión y futura política de normalización; no se aprobará un catálogo de unidades en esta etapa | Conservar designación de origen y cantidades; posponer normalización hasta validar materiales y sistemas fuente |
| Dashboard | Semántica de cada vista, filtros, actualización, permisos y si se requieren indicadores derivados | Listados/estados sin KPI; fichas de indicador aprobadas antes de calcular KPI |
| Reglas heredadas | Vigencia del checklist y regla de lunes observados en el snapshot | Confirmar; reemplazar por flujo vigente; excluir si el proceso actual así lo determina |
| Integración futura | Contrato y alcance técnico de lectura de NV y recuperación/asociación automática de guías con Compudata | Definir en etapa final con insumos y autorización de VGV; no solicitar ahora credenciales ni detalles técnicos |
| GPS futuro | Relación entre Entel, Location World y VGV; proveedor/servicio contratado, acceso autorizado; tratamiento de señal y detección de movimiento; eventual estudio de tiempos de espera/permanencia | Confirmado: Entel Onway entrega acceso mediante la Customer API de Location World. Existe integración de solo lectura en el servidor (`/api/gps/*`, credenciales por variables `ONWAY_*`); no medir tiempos de espera/permanencia ahora |

## 8. Contradicciones, brechas y puntos por reconciliar

Se detectó una contradicción entre las cardinalidades de Etapa 06.2 (una planificación por solicitud y una ruta que agrupa planificaciones) y la actualización integral vigente (la planificación es el recorrido y puede agrupar guías). Prevalece la definición más reciente: no se mantiene una entidad separada de ruta que agrupe planificaciones. Persisten estas brechas de detalle:

1. **Estado de NV e integración posterior:** Comercial consulta NV abiertas, mientras documentación previa describe NV cerradas como origen de solicitud. Debe aclararse la diferencia; no habilita conexión técnica ahora.
2. **Planificación y recorrido:** la interpretación anterior de una ruta que agrupa varias planificaciones queda reemplazada. La planificación es el recorrido y puede agrupar guías de distintas solicitudes/NV/clientes.
3. **Asignación y guías:** los recursos pertenecen a la planificación; las sustituciones no alteran guías emitidas. Una guía tiene una sola planificación vigente, aunque puede reasignarse con historial y permisos. El mecanismo técnico de incorporación sigue pendiente.
4. **Material no disponible:** la parte no confirmada se excluye de la guía; Comercial genera una nueva solicitud sobre la misma NV y obtiene su propia validación y guía. Esa guía puede agruparse con otras en una planificación compartida.
5. **Cierre, revisión y evidencia:** se confirma el cierre cuando cada guía tiene resultado y el respaldo correspondiente: completa/parcial requieren fotografía; No recepcionada requiere observación obligatoria y no requiere fotografía. Parcial y No recepcionada abren automáticamente un caso de revisión. Una No recepcionada con observación permite cerrar sin foto; el caso puede seguir abierto. Retención, tamaños/formato, carga offline de fotos y detalles de visitas repetidas siguen pendientes.
6. **GPS y estado de planificación:** “en ruta” requiere detección de movimiento por GPS, no basta la fecha programada; GPS también puede informar ubicación. Esa señal no crea planificaciones ni altera su recorrido o recursos, y no cierra recorridos. La relación entre Entel, Location World y VGV, el proveedor y el tratamiento de señal quedan para definición futura. La documentación de Location World y su límite de dos solicitudes por segundo se conservan solo como antecedente técnico.
7. **Identidad del conductor:** cuenta única y RUT como identificador (no contraseña) confirmados; clave estable y autenticación siguen pendientes.
8. **Offline:** la arquitectura previa propone sincronización, pero las operaciones disponibles sin conexión, límites, retención local y resolución de conflictos aún no se especificaron.
9. **GPS y tiempos:** la información GPS y cualquier integración corresponden a una etapa futura; no se presume que Location World reemplace a Entel ni que sea proveedor directo de VGV. GPS informa movimiento/ubicación; “en ruta” requiere detección de movimiento. Esa señal no crea planificaciones ni altera su recorrido o recursos, y no cierra recorridos. No debe confundirse la posibilidad futura con una capacidad incluida ahora; no se medirán tiempos de carga/descarga en esta etapa.
10. **Fases y fuente operativa:** “Etapa 05.2” es esta actualización funcional; `PLAN_DESARROLLO.md` usa “Fase 5” para historial, indicadores y migración de ensayo. Además, `INVENTARIO.md` registra copias divergentes y versión activa no verificada; el snapshot no sustituye las reglas aprobadas aquí.

## 9. Recomendaciones para la siguiente etapa

La siguiente etapa es la **validación final del modelo de datos de Intranet VGV**, previa aprobación del usuario:

1. Contrastar el modelo con las reglas confirmadas: NV externa de solo consulta; solicitud de una NV con varias líneas; validación disponible/no disponible/maquila; una guía por solicitud; planificación como recorrido que puede agrupar múltiples guías y sus solicitudes/NV/clientes; asignación por patente/RUT; retiro-proveedor, entrega-cliente y trazabilidad.
2. Mantener Compudata como sistema comercial/de facturación y PostgreSQL como base prevista de Intranet VGV; representar referencias y trazabilidad sin trasladar a Intranet VGV la autoridad sobre saldos comerciales.
3. Validar las nuevas cardinalidades: planificación como recorrido, una o varias guías por planificación y asociación vigente única por guía con historial de reasignación. Resolver conciliación de cantidades, mecanismo de recuperación de guías, campos obligatorios, vigencias/solapamientos, GPS y datos/offline de evidencia antes de aprobar el modelo.
4. Verificar que la información consultada de NV no cree reservas ni cambios de saldo y que los límites de responsabilidad entre sistemas sean explícitos.
5. Mantener la posibilidad futura de integraciones con Compudata y GPS sin diseñar ni implementar ahora conexiones, APIs o migraciones; confirmar previamente la relación Entel–Location World–VGV.
6. Alinear el historial para conservar cambios de planificación/recorrido, asignaciones, guías y reasignaciones, retiros, entregas, pendientes, resoluciones, evidencia y eventos offline.
7. Presentar el modelo ajustado al usuario para aprobación antes de programar, crear tablas o migraciones.

## 10. Criterio de aceptación de esta especificación

Esta actualización refleja las decisiones confirmadas de las Etapas 05.2, 06, 06.2, 06.3, 06.4 y la actualización integral más reciente, y deja explícitos los temas aún no resueltos. El cierre de la siguiente etapa requerirá que:

- el modelo de datos se contraste con las reglas de esta especificación;
- los pendientes que afectan cardinalidades, campos, permisos, estados, sincronización e historial se resuelvan o se dejen explícitamente aceptados;
- el usuario apruebe el modelo de datos antes de iniciar desarrollo.

La aprobación de este documento no autoriza por sí sola desarrollo, migración, despliegue ni conexión con Compudata o proveedores GPS.
