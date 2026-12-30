<?php
declare(strict_types=1);

use Vgv\Intranet\Auth\SessionAuth;
use Vgv\Intranet\Controllers\AuthController;
use Vgv\Intranet\Controllers\ExtractorController;
use Vgv\Intranet\Controllers\StateController;
use Vgv\Intranet\Controllers\StagingController;
use Vgv\Intranet\Controllers\GpsController;
use Vgv\Intranet\Controllers\UserAdminController;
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
        if ($path === '/api/auth/forgot-password' && $method === 'POST') {
            (new AuthController())->forgotPassword($db);
        }
        if ($path === '/api/auth/password' && $method === 'PUT') {
            $admin = Auth::require($db);
            Auth::requireCsrf($db, $admin);
            (new AuthController())->changePassword($db);
        }
        if ($path === '/api/admin/users' && $method === 'GET') {
            $admin = Auth::require($db);
            (new UserAdminController())->list($db, $admin);
        }
        if ($path === '/api/admin/users' && $method === 'POST') {
            $admin = Auth::require($db);
            Auth::requireCsrf($db, $admin);
            (new UserAdminController())->create($db, $admin);
        }
        if ($path === '/api/admin/users/import' && $method === 'POST') {
            $admin = Auth::require($db);
            Auth::requireCsrf($db, $admin);
            Auth::requireFileUploader($admin);
            (new UserAdminController())->import($db, $admin);
        }
        if (preg_match('#^/api/admin/users/(\\d+)$#', $path, $matches)) {
            $admin = Auth::require($db);
            Auth::requireCsrf($db, $admin);
            if ($method === 'PUT') (new UserAdminController())->update($db, $admin, (int)$matches[1]);
            if ($method === 'DELETE') (new UserAdminController())->delete($db, $admin, (int)$matches[1]);
        }
        if (preg_match('#^/api/admin/users/(\\d+)/password$#', $path, $matches) && $method === 'PUT') {
            $admin = Auth::require($db);
            Auth::requireCsrf($db, $admin);
            (new UserAdminController())->resetPassword($db, $admin, (int)$matches[1]);
        }

        $admin = null;
        // Integración máquina-a-máquina: token Bearer propio, sin cookie de sesión ni CSRF.
        $extractorRoutes = [
            '/api/integraciones/extractor/stock' => 'stock',
            '/api/integraciones/extractor/notas-venta' => 'notas-venta',
            '/api/integraciones/extractor/ordenes-compra' => 'ordenes-compra',
        ];
        if (isset($extractorRoutes[$path])) {
            if ($method !== 'POST') JsonResponse::error('Método no permitido.', 405);
            (new ExtractorController())->import($db, $extractorRoutes[$path]);
        }
        if ($path === '/api/integraciones/extractor/estado') {
            if ($method !== 'GET') JsonResponse::error('Método no permitido.', 405);
            (new ExtractorController())->status($db);
        }

        if (str_starts_with($path, '/api/')) {
            $admin = Auth::require($db);
        }
        if ($path === '/api/gps/odometros') {
            Auth::requireRole($admin, ['Gerencia', 'Logística', 'Administrativo', 'Facturación', 'Conductor']);
            if ($method === 'POST') Auth::requireCsrf($db, $admin);
            $includeLocation = in_array($admin['role'] ?? '', ['Administrador', 'Gerencia', 'Administrativo'], true);
            (new GpsController())->run($db, $path, $method, $includeLocation);
        }
        if ($path === '/api/integraciones/importaciones' && $method === 'GET') {
            Auth::requireRole($admin, ['Gerencia', 'Administrativo']);
            (new ExtractorController())->history($db);
        }
        if ($path === '/api/estado' && $method === 'GET') {
            Auth::requireRole($admin, ['Gerencia', 'Comercial', 'Abastecimiento', 'Logística', 'Facturación', 'Conductor', 'Administrativo', 'Gerencia Comercial']);
            (new StateController())->get($db, $admin);
        }
        if ($path === '/api/estado/version' && $method === 'GET') {
            Auth::requireRole($admin, ['Gerencia', 'Comercial', 'Abastecimiento', 'Logística', 'Facturación', 'Conductor', 'Administrativo', 'Gerencia Comercial']);
            (new StateController())->version($db);
        }
        if ($path === '/api/estado' && $method === 'PUT') {
            Auth::requireCsrf($db, $admin);
            Auth::requireRole($admin, ['Gerencia', 'Logística', 'Administrativo', 'Gerencia Comercial']);
            (new StateController())->put($db, $admin);
        }
        if ($path === '/api/estado/solicitudes' && $method === 'POST') {
            Auth::requireCsrf($db, $admin);
            Auth::requireRole($admin, ['Gerencia', 'Comercial', 'Abastecimiento', 'Administrativo', 'Gerencia Comercial']);
            (new StateController())->appendRequest($db, $admin);
        }
        if (preg_match('#^/api/estado/solicitudes/([A-Za-z0-9_-]{1,40})/respuesta$#', $path, $match) && $method === 'POST') {
            Auth::requireCsrf($db, $admin);
            Auth::requireRole($admin, ['Gerencia', 'Comercial', 'Gerencia Comercial']);
            (new StateController())->respondRequest($db, $admin, $match[1]);
        }
        if ($path === '/api/stock' && $method === 'GET') {
            Auth::requireRole($admin, ['Gerencia', 'Abastecimiento', 'Comercial', 'Logística', 'Gerencia Comercial']);
            (new StagingController())->stock($db, $admin);
        }
        if ($path === '/api/stock/refrescar' && $method === 'POST') {
            Auth::requireCsrf($db, $admin);
            Auth::requireRole($admin, ['Gerencia', 'Abastecimiento']);
            (new StagingController())->stock($db, $admin);
        }
        if ($path === '/api/notas-pendientes' && $method === 'GET') {
            Auth::requireRole($admin, ['Gerencia', 'Comercial', 'Abastecimiento', 'Administrativo', 'Gerencia Comercial']);
            (new StagingController())->sales($db, $admin);
        }
        if ($path === '/api/notas-pendientes/refrescar' && $method === 'POST') {
            Auth::requireCsrf($db, $admin);
            Auth::requireRole($admin, ['Gerencia', 'Comercial', 'Administrativo', 'Gerencia Comercial']);
            (new StagingController())->sales($db, $admin);
        }
        $manualReports = [
            '/api/stock/archivo' => 'stock',
            '/api/notas-pendientes/archivo' => 'notas-venta',
            '/api/oc/archivo' => 'ordenes-compra',
        ];
        if ($method === 'POST' && isset($manualReports[$path])) {
            Auth::requireCsrf($db, $admin);
            Auth::requireFileUploader($admin);
            (new StagingController())->upload($db, $admin, $manualReports[$path]);
        }
        if ($path === '/api/oc' && $method === 'GET') {
            Auth::requireRole($admin, ['Gerencia', 'Abastecimiento', 'Comercial', 'Logística', 'Gerencia Comercial']);
            (new StagingController())->oc($db, $admin);
        }
        if ($path === '/api/oc/refrescar' && $method === 'POST') {
            Auth::requireCsrf($db, $admin);
            Auth::requireRole($admin, ['Gerencia', 'Abastecimiento']);
            (new StagingController())->oc($db, $admin);
        }
        if ($path === '/api/autopistas' && $method === 'GET') {
            Auth::requireRole($admin, ['Gerencia', 'Logística', 'Administrativo']);
            (new \Vgv\Intranet\Controllers\TollController())->list($db);
        }
        if ($path === '/api/autopistas/archivo' && $method === 'POST') {
            Auth::requireCsrf($db, $admin);
            Auth::requireFileUploader($admin);
            (new \Vgv\Intranet\Controllers\TollController())->upload($db, $admin);
        }
        if ($path === '/api/combustible' && $method === 'GET') {
            Auth::requireRole($admin, ['Gerencia', 'Logística', 'Administrativo']);
            (new \Vgv\Intranet\Controllers\FuelController())->list($db);
        }
        if ($path === '/api/combustible/archivo' && $method === 'POST') {
            Auth::requireCsrf($db, $admin);
            Auth::requireFileUploader($admin);
            (new \Vgv\Intranet\Controllers\FuelController())->upload($db, $admin);
        }
        if (str_starts_with($path, '/api/gps/')) {
            Auth::requireRole($admin, ['Gerencia', 'Administrativo']);
            if (in_array($method, ['POST','PUT','DELETE','PATCH'], true)) {
                Auth::requireCsrf($db, $admin);
            }
            (new GpsController())->run($db, $path, $method);
        }
        JsonResponse::error('Ruta no encontrada.', 404);
    }
}
