# Plan de transición desde Google Apps Script

## Estado

Plan condicional. El snapshot sí incluye un Apps Script que referencia hojas de usuarios, camiones, proveedores, entregas, rutas de compra, revisiones y carpetas Drive; también describe cómo lee/escribe esos recursos. No se obtuvo acceso a las hojas/Drive reales ni se verificaron sus IDs, permisos, datos o el despliegue activo. Por tanto, aún no se puede estimar volumen, calidad ni correspondencia efectiva.

## Etapas propuestas

1. **Descubrimiento:** confirmar que el Apps Script del snapshot corresponde al desplegado; obtener configuración de despliegue y acceso de lectura autorizado; identificar triggers, APIs, permisos, hojas, fórmulas, referencias cruzadas, carpetas de Drive y flujos manuales. Registrar dependencias y responsables.
2. **Mapa funcional y de datos:** contrastar los encabezados que el código presupone con las hojas reales; documentar cada flujo actual, campos, catálogos, identificadores, duplicados, excepciones y reglas. Distinguir datos vigentes, históricos y descartables con aprobación explícita.
3. **Diseño de correspondencias:** mapear cada fuente a entidades nuevas; definir normalización, claves externas de referencia, transformaciones, tratamiento de datos inválidos y asociación de fotografías. No inferir reglas ausentes.
4. **Herramientas de extracción controlada:** preparar exportación repetible y de solo lectura; usar muestras anonimizadas para desarrollar transformaciones. Mantener secretos fuera de archivos y logs.
5. **Carga de prueba:** ejecutar sobre una base de ensayo aislada; preservar identificadores de origen como referencia si se aprueba; registrar filas rechazadas y motivos, sin descartarlas silenciosamente.
6. **Reconciliación:** comparar conteos, claves, relaciones y muestras representativas con el origen; validar documentos y fotografías con responsables del proceso. Definir criterios numéricos de aceptación antes de cargar datos reales.
7. **Ensayo de transición:** medir duración, ventana de solo lectura, estrategia de delta/cambios recientes, respaldo y procedimiento de reversa. No hacer doble escritura sin un diseño consistente aprobado.
8. **Aprobación y corte:** obtener aprobación funcional y técnica; realizar respaldo verificable; ejecutar migración en ventana autorizada; comprobar integridad y disponibilidad antes de habilitar usuarios.
9. **Estabilización:** monitorear errores, conciliaciones y soporte; mantener el sistema anterior preservado y de solo lectura según política aprobada. No eliminar datos ni accesos del sistema anterior sin autorización.

## Criterios de salida mínimos

- Fuentes y propietarios inventariados.
- Mapeo de campos y reglas aprobado.
- Conteos y relaciones conciliados con tolerancias explícitas.
- Rechazos explicados y resueltos o aceptados por escrito.
- Prueba de respaldo/restauración y reversa ejecutada.
- Fotografías vinculadas y accesibles sin exponer URLs o credenciales.
- Aprobación del responsable para el corte.

## Riesgos específicos

- Sheets puede contener reglas implícitas en fórmulas, formatos, Apps Script o prácticas manuales.
- Apps Script puede depender de triggers, cuentas personales y cuotas del proveedor.
- Drive puede contener referencias rotas, permisos heredados o fotos sin relación inequívoca.
- Identificadores humanos pueden no ser únicos ni estables.
- Una migración parcial puede generar discrepancias entre el sistema antiguo y el nuevo.
- El snapshot contiene dos copias diferentes de los archivos frontend y un prototipo Appweb 3.0 con datos demo; migrar desde una copia incorrecta o usar datos demo como origen produciría pérdida o contaminación de datos.
- El guardado de foto y la escritura en Sheets son pasos separados; una falla intermedia puede dejar archivos huérfanos o filas sin referencia. Definir conciliación para ambos tipos de recurso.

No se ejecutará extracción, migración ni despliegue productivo como parte de esta fase de planificación.
