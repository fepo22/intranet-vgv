# Despliegue cPanel - versión PHP

Este documento reemplaza las instrucciones anteriores basadas en Node.js/Passenger.
La guía vigente es [DESPLIEGUE_CPANEL_PHP.md](DESPLIEGUE_CPANEL_PHP.md).

Resumen:

- Servidor: PHP 8.2+.
- Base: MySQL/MariaDB mediante PDO.
- Document Root: `api/public`.
- Código privado: `api/app`, `api/config`, `api/routes`, `api/database`.
- Frontend preview: GitHub Pages desde `public/`.
- Producción PHP: no requiere procesos persistentes ni Node.js.
