# Despliegue de la Intranet en VPS

## Preparación del VPS

Instala Node.js 20, npm, systemd y Nginx. Crea una cuenta SSH sin permisos de base de datos adicionales y configura sudo sin contraseña únicamente para los comandos de despliegue que apliquen.

Ejemplo de ruta de aplicación:

```text
/var/www/intranet
```

Crea un servicio systemd `/etc/systemd/system/intranet.service`:

```ini
[Unit]
Description=Intranet VGV
After=network.target

[Service]
Type=simple
WorkingDirectory=/var/www/intranet/server
EnvironmentFile=/etc/intranet-vgv/intranet.env
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=5
User=www-data

[Install]
WantedBy=multi-user.target
```

Activa el servicio:

```sh
sudo systemctl daemon-reload
sudo systemctl enable intranet
sudo systemctl start intranet
```

Configura Nginx como reverse proxy hacia `127.0.0.1:8080` y HTTPS con Certbot. Expón el dominio `intranet.vgv.cl` o el dominio acordado.

## Secrets de GitHub

En GitHub, abre el repositorio y configura **Settings > Environments > keyIntra** con estos secrets:

| Secret | Uso |
| --- | --- |
| `VPS_HOST` | IP o host público del VPS |
| `VPS_USER` | Usuario SSH, por ejemplo `deploy` |
| `VPS_SSH_PRIVATE_KEY` | Clave privada SSH del usuario de despliegue |
| `VPS_DEPLOY_PATH` | Ruta absoluta, por ejemplo `/var/www/intranet` |
| `VPS_SERVICE` | Servicio systemd, normalmente `intranet` |
| `DB_HOST` | Host MySQL/MariaDB |
| `DB_PORT` | Puerto de la base |
| `DB_NAME` | Nombre de la base |
| `DB_USER` | Usuario de la base |
| `DB_PASSWORD` | Contraseña de la base |
| `ONWAY_CLIENTE_ID` | Client ID de Onway |
| `ONWAY_CLIENTE_SECRET` | Client Secret de Onway |
| `ONWAY_USERNAME` | Usuario habilitado de Onway |
| `ONWAY_PASSWORD` | Contraseña de ese usuario |
| `ONWAY_SUBDOMAIN` | Opcional; por defecto `entelfleet` |
| `ONWAY_DOMAIN` | Opcional; por defecto `fleet` |

`ONWAY_TOKEN_CACHE_PATH` se configura automáticamente en el VPS como `/var/lib/intranet-vgv/onway-token.json`. El servidor guarda allí el token con permisos `0600` y lo reutiliza hasta 5 minutos antes de vencer. No agregues una ejecución periódica ni manual que solicite otro token en menos de 24 horas. Para una renovación anticipada, primero elimina el archivo de caché y reinicia el servicio; si por política prefieres entregar un token ya emitido, usa `ONWAY_ACCESS_TOKEN` y `ONWAY_TOKEN_EXPIRES_AT` en el entorno.

Las credenciales se guardan en `/etc/intranet-vgv/intranet.env`, con permisos `0600`, y nunca se agregan al repositorio ni a los logs. El workflow las solicita como secrets en el momento del despliegue.

## Despliegue

Después de configurar los secrets y el VPS, ejecuta el workflow **Deploy a VPS** desde GitHub Actions o haz push a `main`. Antes de reemplazar el despliegue cPanel, verifica:

```sh
sudo systemctl status intranet
curl -I http://127.0.0.1:8080/
```
