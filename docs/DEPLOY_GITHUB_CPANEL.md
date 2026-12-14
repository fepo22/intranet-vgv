# Deploy GitHub → subdominio cPanel (sin SSH)

Flujo: push a `main` → GitHub Actions corre las pruebas → llama a la API de cPanel (token HTTPS) → cPanel hace `git pull` del repo y ejecuta [`.cpanel.yml`](../.cpanel.yml), que copia los archivos a `~/intranet_app`, instala dependencias y reinicia la app Node. La base es la MySQL del hosting; las credenciales viven solo en cPanel.

## 1. cPanel (una sola vez)

1. **Subdominio**: Domains → crear `intranet.tudominio.cl` y activar **AutoSSL**.
2. **MySQL**: MySQL® Databases → crear base y usuario con *All Privileges* (nombres con prefijo de cuenta).
3. **Node.js App** (Setup Node.js App): application root `intranet_app/server`, URL = el subdominio, startup file `server.js`. Variables: `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `NODE_ENV=production`. Si la versión de Node no es la 20, ajusta la ruta `nodevenv/.../20` en `.cpanel.yml`.
   Tras el primer deploy, pulsa *Run NPM Install* / Restart.
4. **Git Version Control**: Create → *Clone a Repository*.
   - Repo privado: cPanel muestra una llave pública (deploy key). Agrégala en GitHub → Repo → Settings → Deploy keys (solo lectura) y usa la URL `git@github.com:USUARIO/REPO.git`. Repo público: URL https.
   - Repository path: `/home/USUARIO/repositories/intranet`.
5. **API Token**: Security → Manage API Tokens → Create. Cópialo una vez.
6. Crea el administrador inicial según [DESPLIEGUE_CPANEL.md](./DESPLIEGUE_CPANEL.md).

## 2. GitHub

```powershell
git init -b main
git add .
git commit -m "Intranet VGV"
gh repo create intranet-vgv --private --source . --push
```

Secrets (Settings → Secrets and variables → Actions, environment `production`):

| Secret | Valor |
| --- | --- |
| `CPANEL_URL` | `https://tudominio.cl:2083` (o el host cPanel de tu proveedor) |
| `CPANEL_USER` | Usuario cPanel |
| `CPANEL_API_TOKEN` | Token del paso 1.5 |
| `CPANEL_REPO_ROOT` | `/home/USUARIO/repositories/intranet` |

## Notas

- `.cpanel.yml` exige árbol de trabajo limpio en el repo de cPanel; no edites archivos allí.
- Algunos hosts bloquean el puerto 2083 desde IPs externas; si el workflow falla por conexión, usa manualmente *Update from Remote* + *Deploy HEAD Commit* en cPanel (el resto del flujo no cambia).
- Revisa el resultado en Git Version Control → Manage → *Pull or Deploy* y en el log de la app Node.
