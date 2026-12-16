<?php
declare(strict_types=1);

use Vgv\Intranet\Auth\SessionAuth;
use Vgv\Intranet\Controllers\AuthController;
use Vgv\Intranet\Controllers\StateController;
use Vgv\Intranet\Controllers\StagingController;
use Vgv\Intranet\Controllers\GpsController;
use Vgv\Intranet\Middleware\Auth;
use Vgv\Intranet\Support\JsonResponse;

final class ApiRouter
{
    public static function dispatch(PDO $db, string $method, string $path): void
    {
        $path = rtrim($path, '/') ?: '/';
        if ($path === '/api/auth/login' && $method === 'POST') {
            (new AuthController())->login($db);
        }
        if ($path === '/api/auth/session' && $method === 'GET') {
            (new AuthController())->session($db);
        }
        if ($path === '/api/auth/logout' && $method === 'POST') {
            $admin = Auth::require($db);
            Auth::requireCsrf($db, $admin);
            (new AuthController())->logout($db);
        }

        $admin = null;
        if (str_starts_with($path, '/api/')) {
            $admin = Auth::require($db);
        }
        if ($path === '/api/estado' && $method === 'GET') {
            (new StateController())->get($db, $admin);
        }
        if ($path === '/api/estado' && $method === 'PUT') {
            Auth::requireCsrf($db, $admin);
            (new StateController())->put($db, $admin);
        }
        if ($path === '/api/stock' && $method === 'GET') {
            (new StagingController())->stock($db, $admin);
        }
        if ($path === '/api/stock/refrescar' && $method === 'POST') {
            Auth::requireCsrf($db, $admin);
            (new StagingController())->stock($db, $admin);
        }
        if ($path === '/api/notas-pendientes' && $method === 'GET') {
            (new StagingController())->sales($db, $admin);
        }
        if ($path === '/api/notas-pendientes/refrescar' && $method === 'POST') {
            Auth::requireCsrf($db, $admin);
            (new StagingController())->refreshSales($db, $admin);
        }
        if ($path === '/api/notas-pendientes/archivo' && $method === 'POST') {
            Auth::requireCsrf($db, $admin);
            (new StagingController())->uploadSales($db, $admin);
        }
        if ($path === '/api/oc' && $method === 'GET') {
            (new StagingController())->oc($db, $admin);
        }
        if ($path === '/api/oc/refrescar' && $method === 'POST') {
            Auth::requireCsrf($db, $admin);
            (new StagingController())->oc($db, $admin);
        }
        if (str_starts_with($path, '/api/gps')) {
            if (in_array($method, ['POST','PUT','DELETE','PATCH'], true)) {
                Auth::requireCsrf($db, $admin);
            }
            (new GpsController())->run($path, $method);
        }
        JsonResponse::error('Ruta no encontrada.', 404);
    }
}
