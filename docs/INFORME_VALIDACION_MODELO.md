# Informe de validación del modelo de datos — Intranet VGV

## 1. Resultado ejecutivo

Se actualizó el modelo conceptual con las nuevas decisiones. Logística crea la planificación y asigna camión/conductor antes de la emisión; Facturación emite en Compudata y Logística incorpora después cada guía a la planificación existente. Un traspaso de camión o conductor afecta la planificación completa y todas las guías que contiene, con historial de recursos anteriores/nuevos, usuario, fecha/hora y motivo; no se asignan camiones guía por guía. Una guía puede tener asociación histórica a una planificación, que es un vínculo distinto de la asignación de recursos.

La planificación puede cerrarse cuando cada guía tiene un resultado y el respaldo correspondiente: completa y parcial requieren fotografía; No recepcionada requiere observación obligatoria y no requiere fotografía. Parcial y No recepcionada generan automáticamente un caso de revisión, que puede permanecer abierto después del cierre. La ausencia de foto en No recepcionada no impide cerrar si existe la observación. Administrativo puede reabrir una guía por disconformidad documental registrando motivo, usuario, fecha/hora y antecedentes originales; no se alteran ni sobrescriben antecedentes, historial o evidencia. Esta autorización no se extiende a otras operaciones. Compudata sigue siendo autoridad comercial y de facturación.

**Estado:** propuesta conceptual para revisión; **no está aprobada para implementación**. La secuencia planificación-asignación-emisión-incorporación, el alcance plan-wide del traspaso y el cierre con respaldo según el resultado están confirmados. Siguen pendientes el tratamiento/corrección de datos de guías Compudata ya emitidas tras un traspaso, conciliación de cantidades, solicitudes sin material confirmado, referencias, reglas temporales/solapamientos, operación offline, políticas de evidencia, relación/proveedor GPS y el actor/alcance para reabrir excepcionalmente una planificación. No se generaron tablas, SQL, Prisma, migraciones, código ni integraciones.

`PLAN_DESARROLLO.md` también fue ajustado: los módulos heredados de compras/inspecciones no son entregables obligatorios sin aprobación funcional, y sus puertas de aprobación previas a desarrollo, base de datos, migración y despliegue se mantienen.

## 2. Documentos revisados

- `ESPECIFICACION_FUNCIONAL.md` — reglas de Etapas 05.2, 06, 06.2, 06.3, 06.4 y la actualización funcional integral vigente, módulos y flujo.
- `MODELO_DATOS.md` — modelo conceptual, cardinalidades, trazabilidad y caso de validación.
- `DECISIONES_PENDIENTES.md` — decisiones vigentes y abiertas, con cardinalidades anteriores identificadas como reemplazadas.
- `ARQUITECTURA.md` — PostgreSQL, Prisma, monolito modular, PWA y principios offline.
- `INVENTARIO.md`, `PLAN_DESARROLLO.md`, `PLAN_MIGRACION.md` y `RIESGOS.md` — contexto histórico, fases y riesgos del snapshot.
- Decisiones de negocio de la actualización integral vigente y de Etapas 06.3/06.4, además de antecedentes de Etapas 05.2/06/06.2.

La actualización funcional integral vigente prevalece donde contradice reglas de etapas anteriores.

## 3. Modelo conceptual actualizado

### Entidades y conceptos

- **Identidad/flota:** `User`, `Role`, `Permission`, `Driver`, `Vehicle` y asignación temporal a planificación.
- **Referencias comerciales:** NV, línea de NV, cliente, vendedor y producto externos, sin gestionar saldo oficial. No se agrega una entidad de cotización propia; el estado de NV habilitante queda pendiente de aclaración.
- **Solicitud/validación:** `DispatchRequest`, `DispatchRequestLine`, `LogisticsValidation` y `LogisticsValidationLine`, con disponibilidad, no disponibilidad, maquila y observaciones por material.
- **Documento/plan:** una `DispatchGuide` por solicitud, con líneas de materiales confirmados; `LogisticPlan` debe existir antes de la emisión, representa el recorrido y puede agrupar solicitudes y guías. `PlanGuideAssignment` conserva la asociación vigente e histórica; `OperationalAssignment` afecta toda la planificación y sus guías.
- **Recorrido/ejecución:** `PlanStop` de retiro/entrega, historial de transferencias plan-wide, `PlanExecution` y registros de retiro.
- **Referencia de recursos por guía:** Compudata registra patente y conductor/RUT en cada guía; Intranet VGV puede preservar estos valores como referencia documental inmutable de `DispatchGuide`, sin crear otra asignación operacional.
- **Entrega/evidencia:** `DeliveryEvent` por guía sin cantidades; completa/parcial requieren fotografía, y No recepcionada requiere observación sin foto. Parcial/No recepcionada generan automáticamente `DeliveryReviewCase`. Se conservan reaperturas documentales auditadas, `Incident`, `FileMetadata` y asociaciones de evidencia.
- **Trazabilidad/offline:** auditoría, operaciones de sincronización, intentos y conflictos.

Proveedores del retiro se modelan como referencias operativas; fuente y responsable del catálogo deben acordarse. No se impone catálogo de unidades.

### Cardinalidades confirmadas

- Una NV puede originar muchas solicitudes; cada solicitud pertenece a una NV y puede tener varias líneas de esa misma NV.
- Una solicitud corresponde a una guía única una vez emitida; la guía tiene una única planificación vigente, con historia de reasignaciones.
- Una planificación representa el recorrido y puede agrupar varias solicitudes y guías sin fusionar sus identidades. `PlanRequestLink` representa preparación previa y queda sujeto a validación conceptual.
- La planificación existe antes de la emisión; camión por patente y conductor por RUT se asignan a ese nivel antes de emitir guías.
- El cambio manual de recursos afecta la planificación completa y todas sus guías; registra camión anterior/nuevo, conductor anterior/nuevo si corresponde, usuario, fecha/hora y motivo. No hay asignaciones individuales de camión por guía.
- Compudata registra los recursos individualmente por guía. Intranet VGV puede conservar esos datos como referencia documental; la asignación vigente/histórica de la planificación es la referencia operacional.
- Logística recupera o consulta las guías emitidas y las asocia a la planificación correspondiente. El procedimiento transitorio de incorporación sigue pendiente; no hay recuperación automática en esta etapa.
- Una solicitud posterior de materiales antes no disponibles comparte la referencia a la NV original, pero conserva identificador, validación y guía propios. Su guía puede agruparse con otras en una planificación.
- Se propone no agregar una relación solicitud-solicitud ni otra entidad de seguimiento: la NV común y los identificadores independientes conservan el origen. Una relación explícita queda como opción pendiente únicamente si VGV requiere navegación directa entre solicitudes.
- Los puntos de planificación incluyen retiros en proveedores y entregas en clientes.
- La trazabilidad enlaza NV/línea, solicitud, validación, guía, planificación y eventos/evidencia; no se registran cantidades efectivamente retiradas ni entregadas desde el móvil.

El diagrama, relaciones y restricciones propuestas están en [MODELO_DATOS.md](./MODELO_DATOS.md).

## 4. Validación con el escenario cuantitativo

| Etapa | Representación | Validación |
|---|---|---|
| NV en Compudata | NV externa con 100 válvulas, 50 medidores y 200 conexiones | Se conserva referencia; Intranet VGV no altera ni calcula saldo comercial. |
| Solicitud | Una solicitud con 40 válvulas y 30 medidores de esa NV | Es una solicitud parcial de una sola NV; las conexiones no se solicitan. |
| Validación de Logística | Válvulas: 40 disponibles/0 no disponibles. Medidores: 20 disponibles/10 no disponibles. Maquila se registra por línea cuando corresponda. | Las cantidades no disponibles se mantienen como información operativa. |
| Preparación y asignación | Logística prepara una planificación que representa el recorrido y asigna camión por patente/conductor por RUT antes de emitir las guías | La planificación es la unidad del recorrido y de asignación de recursos. |
| Guía | Una guía de Compudata para la solicitud, con 40 válvulas y 20 medidores confirmados; Compudata registra en ella NV, cliente, materiales/cantidades, patente y conductor/RUT | No se representa como despachado el material no disponible; no se crea una segunda guía por inferencia. La información de recursos por guía es un snapshot informativo, no otra asignación. |
| Asociación de guía | Logística recupera/consulta la guía emitida, incorpora su referencia y la asocia a la planificación preparada; otras guías de distintas solicitudes pueden agruparse con ella | Cada guía tiene una planificación vigente y las reasignaciones posteriores conservan historial. No se presume integración automática. |
| Traspaso de recursos | Logística cambia manualmente el camión y, si corresponde, el conductor de la planificación | La nueva asignación se aplica a todas las guías contenidas y se conserva camión anterior/nuevo, conductor anterior/nuevo si corresponde, usuario, fecha/hora y motivo; no hay cambio individual de guías. La corrección/reemisión de snapshots de Compudata queda pendiente. |
| Disponibilidad posterior | Cuando las 10 unidades de medidor antes no disponibles estén disponibles, Comercial crea una nueva solicitud para esas unidades y referencia la misma NV | La solicitud posterior tiene su propia validación y guía; su guía puede integrarse a una planificación con otras solicitudes. No se genera automáticamente. |
| Retiro | En las paradas de retiro el conductor registra estado completa/parcial y fotografía | No se registran cantidades retiradas; las visitas repetidas siguen pendientes de definición. |
| Entrega/cierre | Por guía el conductor registra completa, parcial o No recepcionada | Completa/parcial requieren fotografía; No recepcionada requiere observación obligatoria que explique el motivo y usuario/fecha-hora, sin foto. Parcial/No recepcionada genera automáticamente un caso de revisión. La planificación cierra cuando todas las guías tienen resultado y respaldo correspondiente; No recepcionada con observación permite cerrar sin foto. Los casos pueden seguir abiertos después del cierre. |

**Resultado:** el modelo representa el escenario y mantiene intacto el saldo oficial de la NV. Las 10 unidades no disponibles quedan fuera de la guía; si se solicitan después, la solicitud independiente conserva la misma NV y su guía puede agruparse con otras en una planificación. La secuencia de preparación, asignación a planificación y emisión de guía está resuelta funcionalmente, sin habilitar la integración técnica.

## 5. Reconciliación de decisiones anteriores

1. **Planificación como recorrido:** las definiciones históricas que limitaban el plan a una solicitud y asignaban la agrupación a una ruta separada quedan reemplazadas. La planificación representa el recorrido y puede agrupar múltiples solicitudes y guías.
2. **Planificación previa a guías:** se confirma el orden creación de planificación, asignación de camión/conductor, emisión en Compudata e incorporación posterior de guías. La cardinalidad exacta de `PlanRequestLink` sigue sujeta a validación.
3. **Material no disponible:** la parte no confirmada queda fuera de la guía; Comercial crea después una solicitud independiente sobre la misma NV. Sigue pendiente cómo tratar una solicitud sin ninguna cantidad confirmada.
4. **Asociación de guía:** cada guía tiene una planificación vigente y las reasignaciones conservan historial. Es una relación guía-plan, no una asignación de vehículo por guía; sus efectos sobre eventos/evidencia existentes requieren validación.
5. **Traspaso de recursos:** cambio de camión/conductor es una sustitución plan-wide que afecta todas las guías contenidas y deja rastro de camión anterior/nuevo, conductor anterior/nuevo si corresponde, actor, fecha/hora y motivo. Cantidad de asignaciones activas, vigencias/solapamientos y momento efectivo siguen pendientes.
6. **Guías:** Compudata registra recursos por guía al emitir. Intranet VGV conserva ese antecedente documental; si el plan se traspasa después, queda pendiente determinar si las guías requieren corrección/reemisión en Compudata. No se crean asignaciones de camión individuales por guía ni se modifica el snapshot automáticamente.
7. **Saldos comerciales:** las validaciones de disponibilidad y estados logísticos son operativos; no se suman, descuentan ni convierten en saldo oficial de Compudata.

## 6. Decisiones que continúan pendientes

El detalle completo está en [DECISIONES_PENDIENTES.md](./DECISIONES_PENDIENTES.md). Las que más afectan el modelo son:

- Significado operativo de una solicitud total, sin que Intranet VGV calcule saldo oficial.
- Estado de NV elegible: documentos previos refieren a NV abiertas para consulta y a NV cerradas como referencia de solicitud; debe aclararse si son estados distintos o momentos del flujo.
- Regla de conciliación de cantidades entre solicitud, validación, guía, planificación y entrega, y fuente autorizada para cantidades de entrega si se requieren.
- Qué hacer si ninguna cantidad está disponible y no se puede formar una guía/plan con materiales confirmados.
- Si se requiere un vínculo explícito entre solicitudes sucesivas; la propuesta base usa NV común e identificadores independientes.
- Campos obligatorios, unidades/designaciones, precisión y futura normalización, sin catálogo en esta etapa.
- Identificadores externos estables de NV/línea, cliente, vendedor, producto y proveedor; formato exacto de las referencias externas; posible referencia cotización-NV.
- Procedimiento transitorio de recuperación/incorporación manual de la referencia y datos de guía; método futuro de recuperación automática desde Compudata.
- Cardinalidad de solicitudes en planificación previa, y efecto de reasignar una guía sobre eventos/evidencias ya existentes.
- Si las guías Compudata ya emitidas requieren corrección/reemisión después de un traspaso plan-wide; conservar su snapshot e historial.
- Relación Entel–Location World–VGV, proveedor/servicio GPS a utilizar y actor/alcance para reapertura excepcional de planificación.
- Vigencia efectiva de sustituciones de camión/conductor durante la ejecución, cantidad de asignaciones activas, vigencias y solapamientos.
- Tratamiento de discrepancias entre la asignación vigente/histórica de una planificación y la patente/RUT reportados individualmente en una guía.
- División de material entre proveedores/retiros o destinos, visitas repetidas y tratamiento de un retiro parcial.
- Ciclo de vida de incidencias y de casos más allá de las resoluciones confirmadas, almacenamiento/offline de evidencia y política de conflictos.
- Estados de solicitud/validación/asignación/incidencias, permisos, autenticación, datos históricos, auditoría y política offline.
- Alcance v3 de compras, proveedores, inspecciones y checklists del snapshot.

## 7. Contradicciones, riesgos y brechas

- **Contradicción histórica resuelta:** las versiones anteriores de plan por solicitud y ruta separada quedan reemplazadas. Los documentos actualizados definen la planificación como recorrido que agrupa varias solicitudes y guías.
- **Cierre y fotografía:** la excepción de No recepcionada ya está resuelta: observación obligatoria sin foto permite cerrar; completa y parcial requieren fotografía. Los casos automáticos de parcial/No recepcionada pueden seguir abiertos después del cierre.
- **Traspaso versus snapshot:** el recurso vigente cambia para toda la planificación y todas sus guías, mientras los datos emitidos por Compudata son antecedentes documentales. No está definida la corrección/reemisión de guías cuando el traspaso ocurre después de emitirlas.
- **No se define saldo comercial:** disponible/no disponible exige una regla operacional clara para no confundirse con el saldo oficial de NV.
- **Estado de NV:** se detectó una discrepancia documental entre NV abiertas consultadas por Comercial y NV cerradas descritas como origen de solicitud. Compudata debe definir el estado elegible; Intranet VGV no debe inferirlo ni modificarlo.
- **Solicitudes sucesivas:** el flujo ya está definido; permanece abierta solo la conveniencia de un vínculo explícito adicional entre solicitudes, no requerido para rastrear la NV común.
- **Referencias de recorrido:** falta confirmar fuentes y claves de proveedores/clientes/destinos y cómo distribuir material entre múltiples puntos.
- **Secuencia planificación-asignación-emisión resuelta:** Logística prepara y asigna recursos a la planificación antes de la emisión. Compudata registra patente/RUT por guía y Logística incorpora/consulta las guías después; el método de incorporación y las reglas de discrepancia siguen pendientes.
- **Cantidades/unidades:** sin precisión, unidad y conciliación acordadas pueden producir diferencias de interpretación; no se creó un catálogo por defecto.
- **Asignaciones y referencias documentales:** reglas no definidas de vigencia/solapamiento y sustitución pueden mostrar al conductor una planificación incorrecta; aún no está definido cómo tratar una discrepancia entre los recursos vigentes de la planificación y los reportados por Compudata en una guía.
- **Offline/evidencia:** reintentos sin política aprobada pueden duplicar entregas/archivos; límites y resolución siguen pendientes.
- **GPS futuro:** GPS puede informar movimiento/ubicación; la detección de movimiento sirve para el estado “en ruta”, sin crear planificaciones ni alterar su recorrido o recursos, y no cierra recorridos. La documentación compartida de “LW Fleet & CarSync Customer API v1” (OpenAPI 3.0) identifica `https://customer-api.location-world.com`, `/docs/v1/swagger.json`, sesiones, consultas generales de usuarios/dispositivos, ubicación/posiciones, viajes, odómetro, alertas e IMEI, y un límite de dos solicitudes por segundo. Es solo antecedente técnico; no confirma proveedor contratado por VGV ni reemplazo de Entel. No se infieren endpoints, parámetros o esquemas ni se conecta el sistema.
- **Datos históricos:** el snapshot no verifica la fuente activa ni permite inferir reglas actuales.

## 8. Recomendación y siguiente paso

Revisar el modelo conceptual actualizado con VGV y resolver, como mínimo, el tratamiento de guías emitidas tras un traspaso plan-wide, conciliación de cantidades, el caso sin material confirmado, referencias de proveedores/destinos, cardinalidad de solicitudes, reglas temporales, impacto de reasignaciones, operación offline/evidencia y la relación/proveedor GPS futuro. Confirmar también el actor/alcance de la reapertura excepcional de planificación sin extender permisos de Administrativo. Confirmar si basta la NV común para relacionar solicitudes sucesivas; la propuesta no crea una relación nueva por defecto. Luego obtener aprobación explícita del modelo antes de iniciar cualquier etapa de implementación.

La siguiente etapa puede continuar con la validación final del modelo de datos **solo después de la aprobación del usuario**. Mantener fuera de alcance en este trabajo la creación de tablas/migraciones, programación y conexión con Compudata o cualquier proveedor GPS.
