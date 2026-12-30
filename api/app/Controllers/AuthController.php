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
        $username = trim((string)($body['email'] ?? $body['username'] ?? ''));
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
        if (!filter_var($username, FILTER_VALIDATE_EMAIL) && str_contains($username, '@')) {
            $this->recordFailure($db);
            JsonResponse::error('Usuario o contraseña incorrectos.', 401);
        }
        $stmt = $db->prepare(
            'SELECT id, username, email, full_name, password_hash, role, seller_code, active, must_change_password
             FROM apptms_admins
             WHERE (email = ? OR username = ?) AND active = 1
             LIMIT 1'
        );
        $stmt->execute([strtolower($username), $username]);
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
        $role = in_array((string)($admin['role'] ?? ''), SessionAuth::ROLES, true)
            ? (string)$admin['role']
            : 'Gerencia';
        JsonResponse::send([
            'authenticated' => true,
            'admin' => [
                'username' => $admin['email'] ?: $admin['username'],
                'email' => $admin['email'] ?: null,
                'fullName' => $admin['full_name'] ?: $admin['username'],
                'role' => $role,
                'sellerCode' => $role === 'Comercial' && $admin['seller_code'] !== null ? (int)$admin['seller_code'] : null,
                'sellerCodes' => $this->sellerCodes($db, $admin, $role),
                'mustChangePassword' => ((int)($admin['must_change_password'] ?? 0) === 1),
                'portfolio' => $this->portfolio($db, $admin, $role),
            ],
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
        $role = in_array((string)($admin['role'] ?? ''), SessionAuth::ROLES, true)
            ? (string)$admin['role']
            : 'Gerencia';
        JsonResponse::send([
            'authenticated' => true,
            'admin' => [
                'username' => $admin['email'] ?: $admin['username'],
                'email' => $admin['email'] ?: null,
                'fullName' => $admin['full_name'] ?: $admin['username'],
                'role' => $role,
                'sellerCode' => $role === 'Comercial' && $admin['seller_code'] !== null ? (int)$admin['seller_code'] : null,
                'sellerCodes' => $this->sellerCodes($db, $admin, $role),
                'mustChangePassword' => ((int)($admin['must_change_password'] ?? 0) === 1),
                'portfolio' => $this->portfolio($db, $admin, $role),
            ],
            'expiresInSeconds' => max(0, (int)$admin['expires_in_seconds']),
            'csrfToken' => $csrf,
        ]);
    }

    /** Códigos de vendedor (principal + adicionales) de una cuenta Comercial. */
    private function sellerCodes(PDO $db, array $admin, string $role): array
    {
        if ($role !== 'Comercial' || $admin['seller_code'] === null) return [];
        try {
            return \Vgv\Intranet\Repositories\PortfolioRepository::sellerScope($db, $admin) ?? [];
        } catch (\Throwable $error) {
            error_log('Códigos de vendedor: ' . $error::class);
            return [(int)$admin['seller_code']];
        }
    }
    /** Comerciales asignados a una cuenta Administrativo; vacío para los demás perfiles. */
    private function portfolio(PDO $db, array $admin, string $role): array
    {
        if ($role !== 'Administrativo') return [];
        try {
            return (new \Vgv\Intranet\Repositories\PortfolioRepository($db))->sellersFor((int)$admin['id']);
        } catch (\Throwable $error) {
            error_log('Cartera del administrativo: ' . $error::class);
            return [];
        }
    }

    public function forgotPassword(PDO $db): never
    {
        $body = json_decode(file_get_contents('php://input') ?: '', true);
        $body = is_array($body) ? $body : [];
        $email = strtolower(trim((string)($body['email'] ?? '')));
        if ($email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL)) {
            try {
                $stmt = $db->prepare(
                    'INSERT INTO apptms_password_reset_requests (email, ip_address)
                     VALUES (?, ?)'
                );
                $stmt->execute([$email, substr((string)($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45)]);
            } catch (\Throwable) {}
        }
        JsonResponse::send([
            'success' => true,
            'message' => 'Si existe una cuenta autorizada, el responsable de VGV podrá gestionar el restablecimiento.',
        ]);
    }

    public function changePassword(PDO $db): never
    {
        $admin = SessionAuth::requireAdmin($db);
        if (!$admin) JsonResponse::error('Debes iniciar sesión para continuar.', 401);
        $body = json_decode(file_get_contents('php://input') ?: '', true);
        $body = is_array($body) ? $body : [];
        $current = (string)($body['currentPassword'] ?? '');
        $next = (string)($body['newPassword'] ?? '');
        if (strlen($next) < 12) JsonResponse::error('La nueva contraseña debe tener al menos 12 caracteres.', 400);
        $stmt = $db->prepare('SELECT password_hash FROM apptms_admins WHERE id = ? AND active = 1 LIMIT 1');
        $stmt->execute([(int)$admin['id']]);
        $row = $stmt->fetch();
        if (!$row || !PasswordVerifier::verify($current, (string)$row['password_hash'])) {
            JsonResponse::error('La contraseña actual no es correcta.', 401);
        }
        $hash = PasswordVerifier::hashPassword($next);
        $db->prepare('UPDATE apptms_admins SET password_hash = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?')
            ->execute([$hash, (int)$admin['id']]);
        $db->prepare('UPDATE apptms_admins SET must_change_password = 0 WHERE id = ?')
            ->execute([(int)$admin['id']]);
        $db->prepare('DELETE FROM apptms_admin_sessions WHERE admin_id = ?')
            ->execute([(int)$admin['id']]);
        SessionAuth::clearCookie();
        SessionAuth::clearCsrfCookie();
        JsonResponse::send(['success' => true, 'message' => 'Contraseña actualizada. Debes iniciar sesión nuevamente.']);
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
