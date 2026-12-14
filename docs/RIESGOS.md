# Riesgos técnicos, operacionales y de seguridad

Los riesgos siguientes son preliminares. Algunos provienen de los requisitos; otros son riesgos a comprobar, no hallazgos del sistema anterior.

| Riesgo | Impacto | Mitigación propuesta | Estado |
|---|---|---|---|
| No se conocen la fuente de verdad publicada ni los datos actuales | El frontend raíz y `.github-publish` difieren; Sheets/Drive activos no fueron accesibles | Confirmar versión desplegada y revisar esquemas/exportaciones anonimizadas; bloquear diseño definitivo y migración hasta validar | Confirmado parcialmente |
| Reglas operacionales no validadas | Pérdida de trazabilidad o rechazo de la solución | Modelar flujos con usuarios; documentar preguntas y conseguir aprobación | Pendiente |
| Datos de Sheets inconsistentes o duplicados | Relaciones inválidas y reportes incorrectos | Perfilado, mapeos aprobados, conciliación y cuarentena de filas inválidas | Por evaluar |
| Dependencia de Apps Script/Google/Drive | Límites, permisos o cambios de integración pueden interrumpir procesos | Inventariar triggers, cuentas, cuotas y permisos; planear transición controlada | No evaluado |
| Conflictos al sincronizar offline | Duplicados o sobrescritura de cambios | Idempotencia, reglas de conflicto por operación, pruebas de reconexión y estados transparentes | Diseño pendiente |
| Exposición de datos en dispositivos compartidos | Acceso indebido a datos locales | Minimizar caché, no persistir secretos, definir cierre de sesión/limpieza y políticas de dispositivo | Requiere decisión |
| Robo o carga de archivos maliciosos | Ejecución, exposición o agotamiento de almacenamiento | Lista permitida de tipos, límites, inspección de contenido, nombres opacos, autorización y almacenamiento fuera del webroot | Requiere diseño/pruebas |
| Falta de validación de archivos en servidor | Tipo o tamaño no confiable si se invoca directamente la API | Validar tipo real, tamaño y contenido en backend; no confiar en `accept` ni en la compresión del cliente | No se observó validación backend completa |
| Robo o abuso de sesiones | Acceso no autorizado | Token opaco guardado como hash, cookie HttpOnly/SameSite, Secure en producción, expiración y límite de intentos; validar HTTPS y controles antes de producción | Implementación básica en demo; falta validación productiva |
| Credenciales heredadas en texto plano y datos demo en código | Compromiso de cuentas si se reutilizan/importan o publican | No reutilizar claves demo; migración con cambio/restablecimiento de credenciales; retirar secretos y credenciales de muestra antes de publicar | Confirmado en el snapshot |
| Sin identidad individual ni permisos operativos por usuario | Suplantación de rol/actor dentro de la lógica del demo | Mantener el acceso restringido al administrador; implementar cuentas/roles de negocio y autorización de cada operación antes de usar datos reales | Mitigación parcial: sesión admin protege API, roles siguen en cliente |
| Prototipo backend devuelve éxito sin persistir | El cliente podría mostrar una operación como guardada cuando no se almacenó | No conectar usuarios/datos reales hasta sustituir placeholders por persistencia transaccional y pruebas | Confirmado en Appweb 3.0 |
| Guardado de foto y registro tabular no atómicos | Fotos huérfanas o registros incompletos ante fallos parciales | Identificadores de operación, compensación/reconciliación y estados de carga explícitos | Riesgo del flujo actual |
| Exposición de catálogos de usuarios/vehículos | Enumeración de datos si los endpoints se despliegan con acceso público | Revisar permisos reales del Web App y proteger endpoints según necesidad | Código observado; despliegue no verificado |
| Pérdida de fotografías o base de datos | Pérdida de evidencia e interrupción operacional | Respaldos separados, retención aprobada y pruebas periódicas de restauración | Requiere definir operación |
| Revisiones obligatorias de lunes calculadas en zona horaria incorrecta | Incumplimiento o bloqueos indebidos | Definir zona horaria, calendario, excepción y enforcement backend; probar límites de fecha | Regla por aclarar |
| Indicadores no conciliados | Decisiones gerenciales basadas en datos erróneos | Definir semántica de cada KPI y compararla con datos fuente | Pendiente |
| Secretos o datos personales en repositorio/logs | Compromiso de cuentas y exposición | Secretos por entorno, sanitización de logs y revisión antes de publicar | Control obligatorio |

## Límites de la evaluación

Se identificaron debilidades de diseño en el código entregado, pero no se comprobó su explotabilidad ni la configuración de despliegue. No se verificó el acceso real a Apps Script, Sheets o Drive, ni se ejecutaron pruebas dinámicas. El prototipo Appweb 3.0 no debe exponerse con datos reales. Se requiere revisión de seguridad y configuración antes de producción.
