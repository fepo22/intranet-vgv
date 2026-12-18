<?php
declare(strict_types=1);

namespace Vgv\Intranet\Controllers;

use PDO;
use Vgv\Intranet\Auth\PasswordVerifier;
use Vgv\Intranet\Auth\SessionAuth;
use Vgv\Intranet\Support\AuditLog;
use Vgv\Intranet\Support\JsonResponse;

final class AuthController
{
    public function login(PDO $db): never
    {
        $body = json_decode(file_get_contents('php://input') ?: '', true);
        $body = is_array($body) ? $body : [];
        $username = trim((string)($body['username'] ?? ''));
        $password = (string)($body['password'] ?? '');
        $ip = substr((string)($_SERVER['REMOTE_ADDR'] ?? 'unknown'), 0, 45);
        $attempt = $db->prepare(
            'SELECT COUNT(*) AS failures
             FROM apptms_login_attempts
             WHERE ip_address = ? AND failed_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 15 MINUTE)'
        );
        $attempt->execute([$ip]);
        $failures = (int)($attempt->fetch()['failures'] ?? 0);
        if ($failures >= 5) {
            JsonResponse::error('Demasiados intentos. Espera 15 minutos antes de volver a intentarlo.', 429);
        }
        if ($username === '' || $password === '' || strlen($username) > 80 || strlen($password) > 256) {
            $this->recordFailure($db);
            JsonResponse::error('Usuario o contraseña incorrectos.', 401);
        }
        $stmt = $db->prepare('SELECT id, username, password_hash, role FROM apptms_admins WHERE username = ? LIMIT 1');
        $stmt->execute([$username]);
        $admin = $stmt->fetch();
        $valid = $admin ? PasswordVerifier::verify($password, (string)$admin['password_hash']) : false;
        if (!$valid) {
            $this->recordFailure($db);
            JsonResponse::error('Usuario o contraseña incorrectos.', 401);
        }
        $stmt = $db->prepare('DELETE FROM apptms_admin_sessions WHERE expires_at <= UTC_TIMESTAMP()');
        $stmt->execute();
        $token = SessionAuth::createToken();
        $csrf = SessionAuth::newCsrfToken();
        $stmt = $db->prepare(
            'INSERT INTO apptms_admin_sessions (token_hash, admin_id, expires_at, csrf_token_hash)
             VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 28800 SECOND), ?)'
        );
        $stmt->execute([
            SessionAuth::hashToken($token),
            (int)$admin['id'],
            hash('sha256', $csrf),
        ]);
        $stmt = $db->prepare('DELETE FROM apptms_login_attempts WHERE ip_address = ?');
        $stmt->execute([$ip]);
        SessionAuth::setCookie($token);
        SessionAuth::setCsrfCookie($csrf);
        AuditLog::record($db, (int)$admin['id'], 'auth.login', ['username' => $username]);
        $role = in_array((string)($admin['role'] ?? ''), ['Gerencia', 'Comercial', 'Abastecimiento'], true)
            ? (string)$admin['role']
            : 'Gerencia';
        JsonResponse::send([
            'authenticated' => true,
            'admin' => ['username' => $admin['username'], 'role' => $role],
            'expiresInSeconds' => SessionAuth::TTL_SECONDS,
            'csrfToken' => $csrf,
        ]);
    }

    public function session(PDO $db): never
    {
        $token = SessionAuth::getToken();
        $admin = $token ? SessionAuth::findAdmin($db, $token) : null;
        if (!$admin) {
            SessionAuth::clearCookie();
            SessionAuth::clearCsrfCookie();
            JsonResponse::send(['authenticated' => false]);
        }
        $csrf = SessionAuth::getCsrfToken();
        if (!$csrf || !hash_equals((string)$admin['csrf_token_hash'], hash('sha256', $csrf))) {
            JsonResponse::send(['authenticated' => false]);
        }
        $role = in_array((string)($admin['role'] ?? ''), ['Gerencia', 'Comercial', 'Abastecimiento'], true)
            ? (string)$admin['role']
            : 'Gerencia';
        JsonResponse::send([
            'authenticated' => true,
            'admin' => ['username' => $admin['username'], 'role' => $role],
            'expiresInSeconds' => max(0, (int)$admin['expires_in_seconds']),
            'csrfToken' => $csrf,
        ]);
    }

    public function logout(PDO $db): never
    {
        $token = SessionAuth::getToken();
        $admin = $token ? SessionAuth::findAdmin($db, $token) : null;
        if ($token) {
            $stmt = $db->prepare('DELETE FROM apptms_admin_sessions WHERE token_hash = ?');
            $stmt->execute([SessionAuth::hashToken($token)]);
        }
        SessionAuth::clearCookie();
        SessionAuth::clearCsrfCookie();
        if ($admin) AuditLog::record($db, (int)$admin['id'], 'auth.logout');
        JsonResponse::send(['ok' => true]);
    }

    private function recordFailure(PDO $db): void
    {
        try {
            $ip = substr((string)($_SERVER['REMOTE_ADDR'] ?? 'unknown'), 0, 45);
            $stmt = $db->prepare(
                'INSERT INTO apptms_login_attempts (ip_address, failed_at)
                 VALUES (?, UTC_TIMESTAMP())'
            );
            $stmt->execute([$ip]);
        } catch (\Throwable) {
            // The login response must not reveal infrastructure details.
        }
    }
}
