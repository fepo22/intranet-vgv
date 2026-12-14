# Deploy GitHub → subdominio cPanel por FTPS

Flujo: push a `main` → GitHub Actions corre las pruebas → arma un paquete (`index.html`, `.htaccess`, `src/`, `server/*.js`, `package*.json`) → lo sube por FTPS a cPanel y actualiza `server/tmp/restart.txt`, lo que hace que Passenger reinicie la app Node. Solo se envían los archivos que cambiaron. La base de datos es la MySQL del hosting; sus credenciales viven únicamente en las variables de la app Node.js en cPanel.

## 1. cPanel (una sola vez)

1. **Subdominio** con **AutoSSL**.
2. **MySQL**: base y usuario con *All Privileges*.
3. **Node.js App**: application root `intranet_app/server`, URL = el subdominio, startup file `server.js`. Variables: `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `NODE_ENV=production`.
4. **FTP Accounts**: usa una cuenta FTP (idealmente dedicada al deploy y con directorio `intranet_app`). Datos en *Configuración manual*: servidor `ftp.<dominio>`, puerto **21** (FTPS explícito).
5. Tras el primer deploy, en la app Node.js pulsa **Run NPM Install** y **Restart**. Repite *Run NPM Install* solo cuando cambie `server/package.json`.
6. Crea el administrador inicial según [DESPLIEGUE_CPANEL.md](./DESPLIEGUE_CPANEL.md).

## 2. Secrets de GitHub

En Settings → Environments → **keyIntra** → Environment secrets:

| Secret | Valor |
| --- | --- |
| `FTP_SERVER` | `ftp.vgv.cl` |
| `FTP_USERNAME` | Usuario FTP completo (p. ej. `usuario@vgv.cl`) |
| `FTP_PASSWORD` | Contraseña de esa cuenta FTP |
| `FTP_SERVER_DIR` | Carpeta destino **relativa al inicio de la cuenta FTP**, con `/` final. Ej.: `intranet_app/` si la cuenta entra en `/home/vgv32`, o `/` si su inicio ya es `intranet_app` |

## Notas

- El nombre de la carpeta debe coincidir con el *application root* de la app Node.js (`intranet_app/server`).
- Si la conexión falla, prueba con un cliente FTP (FileZilla, FTPS explícito, puerto 21) y confirma el inicio de la cuenta para fijar `FTP_SERVER_DIR`.
- El primer deploy sube todo; los siguientes solo diferencias (estado en `.ftp-deploy-sync-state.json` en el servidor).
