<?php
declare(strict_types=1);

namespace Vgv\Intranet\Middleware;

final class Cors
{
    public static function handle(): void
    {
        $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
        $allowed = array_filter(array_map('trim', explode(',', (string)\envValue('CORS_ALLOWED_ORIGINS', ''))));
        $allowedExact = $origin !== '' && in_array(rtrim($origin, '/'), $allowed, true);
        $appUrl = rtrim((string)\envValue('APP_URL', ''), '/');
        $allowedApp = $appUrl !== '' && $origin === $appUrl;
        if ($allowedExact || $allowedApp) {
            header('Access-Control-Allow-Origin: ' . $origin);
            header('Vary: Origin');
            header('Access-Control-Allow-Credentials: true');
        }
        header('Access-Control-Allow-Headers: Content-Type, X-CSRF-Token');
        header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
        if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
            http_response_code(204);
            exit;
        }
    }
}
