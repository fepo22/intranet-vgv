# Despliegue de Intranet VGV en cPanel

## Requisitos

- cPanel con soporte de aplicaciones Node.js.
- MySQL/MariaDB creado y su usuario asignado a esa base con permisos `CREATE`, `SELECT`, `INSERT`, `UPDATE` y `DELETE`.
- Node.js 20 LTS o una versión compatible ofrecida por el hosting.

El servidor usa MySQL/MariaDB para persistir el estado operativo, las cuentas administradoras y sus sesiones. Crea automáticamente las tablas `apptms_state`, `apptms_admins` y `apptms_admin_sessions` al iniciar; esos nombres son identificadores internos conservados para no requerir una migración. No guarda credenciales en el código. `apptms_state` contiene una fila con el snapshot completo del demo en una columna `LONGTEXT`; no es todavía un modelo relacional de producción.

## Archivos

Sube el proyecto conservando la estructura:

```text
intranet/
  index.html
  src/
  server/
    package.json
    package-lock.json
    server.js
    database.js
    auth.js
    passwords.js
    create-admin-hash.js
    parse-nv.js
    parse-stock.js
```

No es necesario subir `server/node_modules`. Mantén la aplicación fuera de `public_html` si el hosting permite elegir una raíz de aplicación privada.

## Configuración en cPanel

1. En **Setup Node.js App** (o la opción de aplicaciones Node.js), crea una aplicación.
2. Selecciona una versión Node.js compatible y define la raíz de la aplicación como la carpeta `intranet/server`. La carpeta `src/` y `index.html` deben permanecer en el nivel superior `intranet/`, que es el directorio padre de `server/`.
3. Usa `server.js` como archivo de inicio y asigna el dominio o subdominio para servir esta aplicación.
4. Añade estas variables de entorno en la configuración de la aplicación:

   | Variable | Valor |
   | --- | --- |
   | `DB_HOST` | Host MySQL indicado por el proveedor (a menudo `localhost`; confírmalo) |
   | `DB_PORT` | Puerto indicado por el proveedor (normalmente `3306`) |
   | `DB_NAME` | Nombre completo de la base, incluido el prefijo de cuenta cPanel |
   | `DB_USER` | Usuario completo, incluido el prefijo de cuenta cPanel |
   | `DB_PASSWORD` | Contraseña de ese usuario |
   | `NODE_ENV` | `production` para habilitar la cookie de sesión `Secure` |
   | `PORT` | Déjala a cargo de cPanel si el panel la proporciona |
   | `ONWAY_CLIENT_ID` | Client ID de la Customer API de Entel Onway (Location World) |
   | `ONWAY_CLIENT_SECRET` | Client Secret de esa API |
   | `ONWAY_USERNAME` | Usuario de la plataforma Onway habilitado para la API |
   | `ONWAY_PASSWORD` | Contraseña de ese usuario |
   | `ONWAY_SUBDOMAIN` / `ONWAY_DOMAIN` | Opcionales; por defecto `entelfleet` y `fleet` |

   Define las variables en el panel, no en archivos versionados ni en el navegador. No publiques capturas donde se vean contraseñas. Activa HTTPS/AutoSSL antes de usar `NODE_ENV=production`, ya que la cookie segura no se envía por HTTP.

   Si faltan las variables `ONWAY_*`, la intranet funciona igual y las rutas `/api/gps/*` responden `503` indicando qué variable falta (sin mostrar valores). Esas rutas requieren sesión de administrador, consultan Onway solo desde el servidor (el navegador nunca recibe el token), respetan el límite de 2 consultas por segundo y aceptan rangos de máximo 1 día (`?fecha=AAAA-MM-DD` en hora de Chile o `from`/`to` en UTC). Endpoints principales: `estado`, `vehiculos`, `vehiculos/buscar`, `dispositivos`, `dispositivos/:id/ultima-ubicacion`, `odometro`, `historial`, `alertas`, `viajes`, `dispositivos/indicadores` y `unidades`.

5. Ejecuta la instalación de dependencias desde el panel o en Terminal dentro de `intranet/server`:

   ```sh
   npm install --omit=dev
   ```

6. Guarda y reinicia la aplicación desde cPanel. Al primer inicio el servidor comprobará la conexión y creará las tablas `apptms_state`, `apptms_admins` y `apptms_admin_sessions`. Si falla, revisa el log de la aplicación y confirma el host, los nombres con prefijo y los permisos del usuario de base de datos.

## Crear el administrador inicial

1. En tu equipo, desde `intranet/server`, ejecuta `node create-admin-hash.js` en una terminal interactiva. Escribe y confirma una contraseña de al menos 12 caracteres; no se mostrará en pantalla. El comando imprime únicamente el hash.
2. En **phpMyAdmin**, selecciona la base creada y ejecuta la siguiente consulta. Reemplaza el nombre de ejemplo y pega el hash generado:

   ```sql
   INSERT INTO apptms_admins (username, password_hash)
   VALUES ('admin', 'PEGA_AQUI_EL_HASH_GENERADO');
   ```

3. Abre la URL de la aplicación e inicia sesión con ese nombre y contraseña.

El hash se almacena en MySQL; la contraseña no se guarda en el código ni en texto plano. La sesión se guarda en MySQL, dura 8 horas y usa una cookie `HttpOnly`, `SameSite=Lax` y `Secure` en producción. Si no existe una fila en `apptms_admins`, nadie podrá entrar hasta crear el administrador.

## Archivos de NV, stock y OC

### Prueba local independiente de stock (11 de diciembre de 2026)

Se autorizó probar la importación del informe **Informes > Inventario > Artículos
en bodega > Todas las bodegas** en XAMPP, usando una base separada
`compudata_staging_local`. El importador Python se encuentra en
[`extractor/stock_import.py`](../extractor/stock_import.py); no modifica Compudata,
`intranet_vgv_local`, el snapshot del demo ni producción. Esta prueba no activa
la integración directa MySQL con Compudata.

El informe exportado a `C:\Exporta\Articulos_por_Bodegas_*.xls` es XLS binario
antiguo, con título en la primera fila y encabezados en la segunda. Requiere
Node.js y las dependencias ya instaladas de `server/`: Python utiliza el lector
`xlsx` existente mediante un proceso local, sin enviar datos por red. El archivo
real supera el límite de filas que `xlrd` admite para esta variante antigua de
BIFF; por eso se reutiliza el lector del proyecto en lugar de alterar ese límite.
Se importan
`BODEGA`, `CODIGO`, `ARTICULO`, `STOCK` y `UMED`. Se preservan cantidades negativas
y códigos de texto, incluidos ceros iniciales. Fechas de movimiento, códigos de
barras, SKU y lote no se importan en esta primera prueba.

Desde PowerShell, en la raíz del proyecto:

```powershell
python -m venv .\extractor\.venv
.\extractor\.venv\Scripts\python.exe -m pip install -r .\extractor\requirements.txt
$env:STAGING_DB_HOST = '127.0.0.1'
$env:STAGING_DB_NAME = 'compudata_staging_local'
$env:STAGING_DB_USER = 'root'
# Solo para el XAMPP local sin contraseña; no usar esta cuenta en producción.
Remove-Item Env:STAGING_DB_PASSWORD -ErrorAction SilentlyContinue
.\extractor\.venv\Scripts\python.exe .\extractor\stock_import.py --init-db
```

`--init-db` crea únicamente la base destino configurada y las tablas
`stock_imports` (historial de cargas confirmadas) y `stock_current` (inventario
actual). Después de la inicialización, omite esa opción y utiliza una cuenta
con permisos limitados a la base staging. Las variables `STAGING_DB_*` son
independientes de las `DB_*` del servidor Node; puerto predeterminado: 3306.
Las credenciales deben inyectarse en el entorno, nunca guardarse en el código.

Para revisar nuevos archivos cada 15 minutos mientras el proceso esté activo:

```powershell
.\extractor\.venv\Scripts\python.exe .\extractor\stock_import.py --watch
```

**Este monitor no abre Compudata ni genera/exporta informes**: solo importa el
archivo coincidente de modificación más reciente. El stock sigue teniendo la
antigüedad de esa exportación; consultar un archivo cada 15 minutos no actualiza
los datos de origen. La automatización de la aplicación Windows sigue pendiente
de validar y no puede ejecutarse en cPanel. El monitor no se registra al inicio
de Windows y requiere el equipo y proceso encendidos.

En la prueba de escritorio se pudo seleccionar y exportar el informe cuando el
usuario dejó abierto **Informes > Inventario > Artículos en Bodega > Artículos
en Todas las Bodega**. La carga del informe tardó varios minutos. La exportación
confirmó un nuevo archivo de las 13:04, importado y visible en el frontend a las
13:05. Esta ejecución asistida no constituye una automatización desatendida:
no se dejó ningún proceso que abra el menú o genere informes periódicamente.

El archivo se valida completo antes de modificar el stock: claves repetidas,
cantidades inválidas, informes vacíos o cambios durante la lectura abortan la
carga. Se esperan al menos 10 segundos desde la última modificación. SHA-256
evita duplicar la carga del mismo contenido y fecha de modificación. Una nueva
exportación más reciente se confirma incluso si las cantidades no cambiaron,
para que la fecha del informe no quede congelada. Archivos distintos con fecha de
modificación anterior o igual a la última carga se rechazan. La sustitución del
inventario y sus metadatos se confirma en una transacción InnoDB, con bloqueo
MySQL para impedir cargas simultáneas. Un fallo preserva la última carga
confirmada y se registra como error; en modo puntual el proceso sale con código
1, y en modo monitor reintenta en el siguiente intervalo. `source_modified_at`
se guarda en UTC y no demuestra cuándo se actualizó Compudata.

Pruebas enfocadas:

```powershell
.\extractor\.venv\Scripts\python.exe -m unittest discover -s .\extractor -p "test_*.py" -v
```

La conexión a producción, su transporte seguro y los extractores NV/OC requieren
una implementación y validación posteriores. El robot de inventario descrito a
continuación está implementado, pero aún requiere su primera validación real de UI.

### Robot Windows independiente de VS Code — primera prueba pendiente

[`extractor/stock_robot.py`](../extractor/stock_robot.py) orquesta el informe y la
carga; [`extractor/compudata_desktop.py`](../extractor/compudata_desktop.py) controla
Compudata con pywinauto. No depende de VS Code ni utiliza sus programaciones.
Sí requiere Python, Node.js, las dependencias del proyecto, XAMPP y una sesión
de Windows **iniciada y desbloqueada**. No funciona como servicio sin escritorio
ni en cPanel; no evita bloqueos, suspensiones o desconexiones de la sesión.

**La prueba real llegó al login, pero no completó la autenticación.** Se comprobó
el arranque y el avance con **Actual / Año 2026**; el intento se detuvo al buscar
el usuario, antes de enviar la clave. La lectura se cambió al listado nativo
completo del ComboBox y está pendiente de un nuevo ensayo real.
Las pruebas con escritorio simulado no demuestran compatibilidad real de los
controles. No hay tarea de Windows registrada ni generación periódica activada.
El monitor de importación anterior se detuvo para no competir durante esa prueba;
Express conserva la lectura del último inventario confirmado.

Preparación:

1. XAMPP debe estar activo y la base staging inicializada como se indicó arriba.
2. Para reutilizar una sesión, dejar una sola instancia de **Gestion CRM7** iniciada, sin
   diálogos, submenús ni otros documentos abiertos. Puede quedar abierto únicamente
   el informe de todas las bodegas: el robot intentará cerrarlo y generarlo de nuevo.
   Para probar arranque e inicio de sesión desde cero, usa la opción siguiente.
3. Cerrar manualmente cualquier aviso `ATENCION` de la exportación anterior.
4. No mantener también `stock_import.py --watch` ni otros exportadores automáticos.
5. Iniciar el comando desde PowerShell en la raíz y dejar teclado/ratón libres.
   El robot espera hasta 90 segundos para encontrar 30 segundos sin actividad.
   No usar el desktop durante el ciclo; el informe puede tardar varios minutos.

```powershell
$env:STAGING_DB_HOST = '127.0.0.1'
$env:STAGING_DB_PORT = '3306'
$env:STAGING_DB_NAME = 'compudata_staging_local'
$env:STAGING_DB_USER = 'root'
Remove-Item Env:STAGING_DB_PASSWORD -ErrorAction SilentlyContinue
.\extractor\.venv\Scripts\python.exe .\extractor\stock_robot.py --allow-desktop-control
```

**Arranque e inicio de sesión automáticos (optativos):** en la misma cuenta Windows
que ejecutará el robot, abre **Administrador de credenciales > Credenciales de
Windows > Agregar una credencial genérica**. Usa `APPTMS.Compudata` como dirección,
el nombre exacto de la lista **Usuario** de Compudata y la clave de esa cuenta.
Configúrala directamente en Windows, no en PowerShell, archivos, código ni chat.
Para el servidor conviene una cuenta dedicada de Compudata con acceso al informe.
Si ya se guardó como credencial genérica bajo la dirección
`Z:\CRM7_Ventas\MENU7_FE`, el robot también detecta ese destino.

Para verificar un arranque real, cierra Compudata y sus avisos cuando no esté en
uso. Tras configurar el mismo entorno XAMPP, ejecuta desde la raíz:

```powershell
.\extractor\.venv\Scripts\python.exe .\extractor\stock_robot.py --allow-desktop-control --compudata-exe 'Z:\CRM7_Ventas\MENU7_FE.exe'
```

La ruta del ejecutable es independiente de las rutas de datos: no cambia el
destino XAMPP ni vuelve a leer exportaciones desde `Z:`. El robot inicia el
ejecutable desde su propia carpeta de trabajo, para que pueda encontrar el INI.
Si ya hay una sesión activa, la reutiliza sin leer la credencial. Si no,
usa la opción **Actual / Año 2026** del selector cuando aparece y la ventana
**ACCESO AL SISTEMA** del proceso que inició. Solo envía la clave a un campo
de contraseña identificado, mediante mensajes WM_CHAR sin registrar su texto.
Selecciona el usuario con teclado después de comprobar una coincidencia única
en el listado nativo completo; solo ignora espacios exteriores de las etiquetas.
Antes de escribir la clave, sale del selector y comprueba tanto el índice nativo
como el nombre visible. Si cualquiera no coincide, se detiene sin enviar la clave.
No repite un intento fallido ni cierra avisos. Aún no se ha confirmado un acceso
automático exitoso contra la aplicación real. En el servidor, usa la ruta accesible desde la cuenta de ejecución;
las unidades mapeadas dependen de la sesión de Windows.

La prueba se restringe a ese host local, puerto y nombre de base; no habilita
producción. La cuenta root sin contraseña es exclusiva de este XAMPP de prueba.
Primero comprueba carpeta y conexión. Se adjunta al ejecutable `MENU7_FE.exe`
ya abierto, busca de forma única el comando de menú 20154 y comprueba el título
`INVENTARIO FISICO EN TODAS LA BODEGAS` antes de exportar. No utiliza coordenadas
fijas ni IDs variables del control Exportar. Si la interfaz no expone esos
elementos, falla y requiere revisar el adaptador; no intenta otra ruta a ciegas.

Espera hasta 10 minutos por el informe y hasta 3 minutos por un archivo nuevo o
modificado, no vacío y estable al menos 10 segundos. Exige una sola exportación
candidata y un mensaje de éxito que nombre ese archivo antes de importar
**ese archivo exacto**. Si no aparece, no reutiliza una exportación vieja.
El nombre del archivo debe conservar el patrón `Articulos_por_Bodegas_*.xls`.
La verificación del diálogo tiene un límite adicional de 20 segundos.

Un mutex Windows impide dos robots a la vez en el equipo; el bloqueo MySQL
existente protege la carga transaccional. Se comprueba el escritorio desbloqueado
y la actividad de entrada entre acciones y durante las esperas. Esta protección
es de mejor esfuerzo: no convierte un desktop compartido en un puesto dedicado
ni garantiza detectar una intervención simultánea dentro de una acción de la
librería. En producción conviene una sesión interactiva dedicada.

Éxito: código de salida 0, mensaje `Ciclo confirmado en XAMPP` y nueva fecha en
**Abastecimiento > Inventario por bodega** al siguiente refresco del frontend
(hasta 60 segundos). Error: código 1 y motivo explícito; se conserva la última
carga confirmada. Revisar la consola o `extractor/stock_robot.log` (rotación de
1 MB con tres respaldos). No contiene contraseñas. Detener con Ctrl+C.

Solo después de validar la prueba puntual se podrá ejecutar:

```powershell
.\extractor\.venv\Scripts\python.exe .\extractor\stock_robot.py --allow-desktop-control --watch
```

Ese modo permanece en primer plano y programa inicios cada 900 segundos; omite
intervalos vencidos si una ejecución tarda más y nunca acumula ciclos. Un error
se registra y se vuelve a intentar en el siguiente intervalo. Cerrar PowerShell,
reiniciar Windows o apagar el equipo detiene el robot.

#### Programación vigente: cada 2 horas en horario laboral

La exportación controlada usa el Programador de tareas de Windows, no `--watch`.
La tarea `APPTMS Inventario Compudata` ejecuta `extractor\run_stock_robot.ps1`
(un solo ciclo contra la staging local) de lunes a viernes a las 08:00, 10:00,
12:00, 14:00, 16:00 y 18:00. Corre solo con la sesión Windows del usuario
iniciada y desbloqueada (`LogonType Interactive`), no inicia una segunda
instancia si la anterior sigue activa y se detiene a los 45 minutos. Los
horarios perdidos (equipo apagado o bloqueado) no se recuperan.

Registrar o actualizar la tarea:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\extractor\register_stock_task.ps1
```

Eliminarla: `Unregister-ScheduledTask -TaskName 'APPTMS Inventario Compudata'`.
El frontend marca la exportación como desactualizada a partir de 2 h 30 min.
En el servidor local se repetirá este registro con su usuario interactivo.

### Consulta del inventario desde el frontend (XAMPP)

El backend consulta `stock_current` y la última carga de `stock_imports` mediante
una conexión independiente configurada con `STAGING_DB_HOST`, `STAGING_DB_PORT`,
`STAGING_DB_NAME`, `STAGING_DB_USER` y `STAGING_DB_PASSWORD`. Son las mismas
variables destino del importador. El servidor web solo necesita `SELECT` sobre
estas tablas; no crea la base staging ni sus tablas al iniciar.

Los endpoints autenticados `GET /api/stock` y
`POST /api/stock/refrescar` leen una transacción consistente del inventario
importado, sin consultar archivos ni volver a Compudata. Si la base falla o no
hay una carga completa, responden 503; no inventan stock vacío ni recuperan una
copia de carpetas de red.

La pantalla **Abastecimiento > Inventario por bodega** (`#/inventory`) muestra
la procedencia, fecha del archivo, importación y consulta, búsqueda por
código/nombre y filtro de bodega, con 100 filas por página. Conserva valores
negativos. La sesión revisa XAMPP cada minuto; el botón **Actualizar desde XAMPP**
realiza una nueva lectura, no una exportación. Un archivo con al menos 2 h 30 min
de antigüedad se marca como desactualizado. No representa stock en tiempo real.
Los cruces de inventario existentes usan esta misma respuesta de MySQL.

Después de configurar estas variables, reinicia el proceso Node.js y recarga el
navegador para incorporar la nueva vista. Las variables `DB_*` y la base
operativa de la aplicación no cambian.

### Lectura de archivos desde el servidor web

Se eliminaron las rutas predeterminadas a la unidad `Z:`. Stock se lee
exclusivamente de MySQL staging y `STOCK_PATH` ya no se utiliza. Las NV
pendientes y las OC en tránsito se leen primero de las tablas `sales_pending_*`
y `purchase_pending_*` del mismo staging (conexión `STAGING_DB_*`); `NVP_PATH` y
`OC_PATH` quedan solo como respaldo. Si no hay carga ni ruta configurada, sus
endpoints responden 503 con un mensaje explícito, sin intentar acceder a
carpetas de red. NV conserva la carga manual desde la interfaz. La lectura
opcional de NV/OC por archivo solo se habilita mediante rutas configuradas
explícitamente; no se configuraron para esta prueba.

Esto no afecta al guardado del estado operativo en MySQL ni a la consulta de
inventario importado.

## Comprobación y límites del demo

- Abre el dominio y verifica que la interfaz cargue.
- Crea un registro de demostración, recarga la página y verifica que se restaure.
- Todo el sitio de datos y las rutas `/api` requieren una sesión de administrador; la pantalla y los recursos estáticos se sirven antes del login, pero no incluyen datos guardados.
- Las cuentas de administrador se agregan manualmente en MySQL; no hay una pantalla de gestión ni recuperación de contraseña. No implementa usuarios operativos ni permisos por persona; las reglas de rol existentes siguen siendo de interfaz.
- Úsala solo como demo restringida y no cargues información real, personal ni confidencial.
- `npm audit` reporta una vulnerabilidad alta conocida en la dependencia existente `xlsx` y no ofrece una actualización correctiva para esa versión desde el registro usado. La dependencia procesa archivos subidos o configurados; no habilites cargas públicas de planillas hasta reemplazarla o limitar el acceso a usuarios de confianza.
- El contenido de `server/data/estado.json` no se importa automáticamente a MySQL. La primera sesión conectada parte sin snapshot guardado; los datos iniciales definidos en el frontend siguen disponibles.
