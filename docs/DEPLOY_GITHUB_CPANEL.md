# Frontend GitHub Pages y backend PHP en cPanel

## Distribución

- GitHub Pages publica `public/` como preview estático.
- cPanel recibe `api/` como backend PHP.
- El backend conserva las rutas `/api/*` usadas por el frontend.
- Node.js no participa en el despliegue ni en producción.

## GitHub Actions

El workflow `deploy-pages.yml` copia `public/index.html` y `public/src/`.
El workflow `deploy-cpanel.yml` instala dependencias PHP, ejecuta pruebas y sube
`api/` por FTPS.

Secrets requeridos:

| Secret | Uso |
| --- | --- |
| `FTP_HOST` | Host FTPS de cPanel |
| `FTP_USER` | Usuario FTP dedicado |
| `FTP_PASSWORD` | Contraseña FTP |
| `FTP_SERVER_DIR` | Carpeta destino del backend, por ejemplo `public_html/vgv.cl/intranet/api/` |
| `FTP_FRONTEND_DIR` | Opcional. Raíz del documento de `intranet.vgv.cl` relativa al directorio de la cuenta FTP; por defecto `./` (la cuenta FTP apunta a `public_html/intranet.vgv.cl`) |

El workflow de cPanel también publica el frontend (`index.html` y `src/`, sin fixtures `simulated-*.json`) en `FTP_FRONTEND_DIR`, con un archivo de estado FTP propio para no tocar los archivos de la API.

## cPanel

1. Crea la base y usuario MySQL.
2. Define el Document Root del subdominio como `api/public`.
3. Configura PHP 8.2+ y las variables de entorno.
4. Ejecuta `composer install --no-dev`.
5. Ejecuta `php database/migrate.php`.
6. Ejecuta `php database/create-admin.php`.
7. Activa HTTPS y configura `APP_URL` y `CORS_ALLOWED_ORIGINS`.

Consulta [DESPLIEGUE_CPANEL_PHP.md](DESPLIEGUE_CPANEL_PHP.md).
