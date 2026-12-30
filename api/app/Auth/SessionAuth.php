<?php
declare(strict_types=1);

namespace Vgv\Intranet\Auth;

use PDO;

final class SessionAuth
{
    public const COOKIE_NAME = 'intranet_vgv_admin_session';
    public const CSRF_COOKIE_NAME = 'intranet_vgv_csrf';
    public const TTL_SECONDS = 28800;
    public const SUPERUSER_ROLE = 'Administrador';
    public const ROLES = [
        'Administrador',
        'Gerencia',
        'Comercial',
        'Abastecimiento',
        'Logística',
        'Facturación',
        'Conductor',
        'Administrativo',
        'Gerencia Comercial',
    ];

    public static function createToken(): string
    {
        return rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
    }

    public static function hashToken(string $token): string
    {
        return hash('sha256', $token);
    }

    public static function getToken(): ?string
    {
        $token = $_COOKIE[self::COOKIE_NAME] ?? null;
        return is_string($token) && preg_match('/^[A-Za-z0-9_-]{43}$/', $token) === 1 ? $token : null;
    }

    public static function setCookie(string $token): void
    {
        $secure = strtolower((string)\envValue('APP_COOKIE_SECURE', 'true')) === 'true';
        setcookie(self::COOKIE_NAME, $token, [
            'expires' => time() + self::TTL_SECONDS,
            'path' => '/',
            'secure' => $secure,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
    }

    public static function clearCookie(): void
    {
        $secure = strtolower((string)\envValue('APP_COOKIE_SECURE', 'true')) === 'true';
        setcookie(self::COOKIE_NAME, '', [
            'expires' => time() - 3600,
            'path' => '/',
            'secure' => $secure,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
    }

    public static function setCsrfCookie(string $token): void
    {
        $secure = strtolower((string)\envValue('APP_COOKIE_SECURE', 'true')) === 'true';
        setcookie(self::CSRF_COOKIE_NAME, $token, [
            'expires' => time() + self::TTL_SECONDS,
            'path' => '/',
            'secure' => $secure,
            'httponly' => false,
            'samesite' => 'Lax',
        ]);
    }

    public static function clearCsrfCookie(): void
    {
        $secure = strtolower((string)\envValue('APP_COOKIE_SECURE', 'true')) === 'true';
        setcookie(self::CSRF_COOKIE_NAME, '', [
            'expires' => time() - 3600,
            'path' => '/',
            'secure' => $secure,
            'httponly' => false,
            'samesite' => 'Lax',
        ]);
    }

    public static function getCsrfToken(): ?string
    {
        $token = $_COOKIE[self::CSRF_COOKIE_NAME] ?? null;
        return is_string($token) && preg_match('/^[A-Za-z0-9_-]{43}$/', $token) === 1 ? $token : null;
    }

    public static function findAdmin(PDO $db, string $token): ?array
    {
        $stmt = $db->prepare(
            '            SELECT a.id, a.username, a.email, a.full_name, a.role, a.seller_code, a.active, a.must_change_password, TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(), s.expires_at) AS expires_in_seconds,
                    s.csrf_token_hash
             FROM apptms_admin_sessions s
             JOIN apptms_admins a ON a.id = s.admin_id
             WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP() AND a.active = 1
             LIMIT 1'
        );
        $stmt->execute([self::hashToken($token)]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    public static function requireAdmin(PDO $db): ?array
    {
        $token = self::getToken();
        return $token ? self::findAdmin($db, $token) : null;
    }

    public static function newCsrfToken(): string
    {
        return rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
    }
}
