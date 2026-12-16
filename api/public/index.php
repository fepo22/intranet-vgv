<?php
declare(strict_types=1);

$root = dirname(__DIR__);
spl_autoload_register(static function (string $class) use ($root): void {
    $prefix = 'Vgv\\Intranet\\';
    if (!str_starts_with($class, $prefix)) return;
    $relative = str_replace('\\', '/', substr($class, strlen($prefix)));
    $file = $root . '/app/' . $relative . '.php';
    if (is_file($file)) require_once $file;
});
if (is_file($root . '/vendor/autoload.php')) require_once $root . '/vendor/autoload.php';
require_once $root . '/config/env.php';
require_once $root . '/config/database.php';
require_once $root . '/routes/api.php';

use Vgv\Intranet\Middleware\Cors;

Cors::handle();

if (strtolower((string)\envValue('APP_ENV', 'production')) === 'production') {
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    if (!$https) {
        \Vgv\Intranet\Support\JsonResponse::error('HTTPS obligatorio.', 400);
    }
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
try {
    $db = databasePdo();
    ApiRouter::dispatch($db, $method, $uri);
} catch (\Throwable $error) {
    error_log('API error: ' . $error->getMessage());
    \Vgv\Intranet\Support\JsonResponse::error('Error interno del servidor.', 500);
}
