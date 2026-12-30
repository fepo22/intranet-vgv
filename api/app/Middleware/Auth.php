<?php
declare(strict_types=1);

namespace Vgv\Intranet\Middleware;

use PDO;
use Vgv\Intranet\Auth\SessionAuth;
use Vgv\Intranet\Support\JsonResponse;

final class Auth
{
    public static function require(PDO $db): array
    {
        $admin = SessionAuth::requireAdmin($db);
        if (!$admin) JsonResponse::error('Debes iniciar sesión para continuar.', 401);
        $uri = parse_url((string)($_SERVER['REQUEST_URI'] ?? ''), PHP_URL_PATH) ?: '/';
        $allowed = ['/api/auth/password', '/api/auth/logout', '/api/auth/session'];
        if ((int)($admin['must_change_password'] ?? 0) === 1 && !in_array($uri, $allowed, true)) {
            JsonResponse::error('Debes cambiar la contraseña temporal antes de continuar.', 403);
        }
        return $admin;
    }

    public static function requireRole(array $admin, array $roles): void
    {
        $role = (string)($admin['role'] ?? 'Gerencia');
        if ($role !== SessionAuth::SUPERUSER_ROLE && !in_array($role, $roles, true)) {
            JsonResponse::error('Tu perfil no tiene permiso para esta sección.', 403);
        }
    }

    /** Las cargas de archivos (CSV, XLS, XML, etc.) quedan reservadas a la cuenta Administrador. */
    public static function requireFileUploader(array $admin): void
    {
        if ((string)($admin['role'] ?? '') !== SessionAuth::SUPERUSER_ROLE) {
            JsonResponse::error('Solo la cuenta Administrador puede cargar archivos.', 403);
        }
    }

    public static function requireCsrf(PDO $db, array $admin): void
    {
        $provided = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
        $storedHash = (string)($admin['csrf_token_hash'] ?? '');
        $cookieToken = SessionAuth::getCsrfToken();
        if ($storedHash === '' || !is_string($provided) || strlen($provided) < 20 || $cookieToken !== $provided) {
            JsonResponse::error('Token CSRF inválido.', 403);
        }
        // The controller login cannot reveal the original token to session lookup.
        // The frontend keeps the token returned at login and it must hash equally.
        if (!hash_equals($storedHash, hash('sha256', $provided))) {
            JsonResponse::error('Token CSRF inválido.', 403);
        }
    }
}
