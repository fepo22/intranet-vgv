<?php
declare(strict_types=1);

namespace Vgv\Intranet\Auth;

use PDO;
use Vgv\Intranet\Support\JsonResponse;

/**
 * Autenticación máquina-a-máquina del extractor local.
 * Independiente de la sesión por cookie: no usa cookies, por lo que no requiere CSRF,
 * y la cabecera Authorization no está permitida por CORS para navegadores.
 */
final class IntegrationAuth
{
    public const TOKEN_PATTERN = '/^vgvx_([a-f0-9]{12})\.[A-Za-z0-9_-]{43}$/';
    public const SCOPES = ['stock', 'notas-venta', 'ordenes-compra'];
    private const MAX_FAILURES = 10;
    private const FAILURE_WINDOW_MINUTES = 15;

    /** @return array{token: string, prefix: string, hash: string} */
    public static function generateToken(): array
    {
        $prefix = bin2hex(random_bytes(6));
        $secret = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        $token = "vgvx_{$prefix}.{$secret}";
        return ['token' => $token, 'prefix' => $prefix, 'hash' => self::hashToken($token)];
    }

    public static function hashToken(string $token): string
    {
        return hash('sha256', $token);
    }

    public static function bearerToken(array $server): ?string
    {
        $header = $server['HTTP_AUTHORIZATION'] ?? $server['REDIRECT_HTTP_AUTHORIZATION'] ?? null;
        if ($header === null && function_exists('getallheaders')) {
            foreach ((array)getallheaders() as $name => $value) {
                if (strcasecmp((string)$name, 'Authorization') === 0) $header = $value;
            }
        }
        if (!is_string($header) || strlen($header) > 200) return null;
        if (preg_match('/^Bearer\s+(\S+)$/i', trim($header), $match) !== 1) return null;
        return preg_match(self::TOKEN_PATTERN, $match[1]) === 1 ? $match[1] : null;
    }

    public static function parseScopes(string $scopes): array
    {
        $list = array_values(array_unique(array_filter(array_map('trim', explode(',', $scopes)))));
        foreach ($list as $scope) {
            if (!in_array($scope, self::SCOPES, true)) {
                throw new \InvalidArgumentException("Alcance desconocido: {$scope}");
            }
        }
        return $list;
    }

    public static function ipAllowed(?string $allowedIps, string $ip): bool
    {
        if ($allowedIps === null || trim($allowedIps) === '') return true;
        $list = array_filter(array_map('trim', explode(',', $allowedIps)));
        return in_array($ip, $list, true);
    }

    /** Devuelve el cliente autenticado o termina la solicitud con 401/403/429. */
    public static function require(PDO $db, ?string $scope = null): array
    {
        $ip = substr((string)($_SERVER['REMOTE_ADDR'] ?? 'unknown'), 0, 45);
        $stmt = $db->prepare(
            'SELECT COUNT(*) FROM apptms_integration_auth_failures
             WHERE ip_address = ? AND failed_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL ' . self::FAILURE_WINDOW_MINUTES . ' MINUTE)'
        );
        $stmt->execute([$ip]);
        if ((int)$stmt->fetchColumn() >= self::MAX_FAILURES) {
            header('Retry-After: ' . (self::FAILURE_WINDOW_MINUTES * 60));
            self::deny('Demasiados intentos de autenticación. Espera 15 minutos.', 429);
        }

        $token = self::bearerToken($_SERVER);
        $client = null;
        if ($token !== null) {
            $stmt = $db->prepare(
                'SELECT id, name, token_prefix, token_hash, scopes, allowed_ips
                 FROM apptms_integration_clients
                 WHERE token_hash = ? AND revoked_at IS NULL
                   AND (expires_at IS NULL OR expires_at > UTC_TIMESTAMP())
                 LIMIT 1'
            );
            $stmt->execute([self::hashToken($token)]);
            $row = $stmt->fetch();
            if ($row && hash_equals((string)$row['token_hash'], self::hashToken($token))) $client = $row;
        }
        if (!$client) {
            self::recordFailure($db, $ip);
            header('WWW-Authenticate: Bearer realm="vgv-integraciones"');
            self::deny('Credenciales de integración inválidas o revocadas.', 401);
        }
        if (!self::ipAllowed($client['allowed_ips'] ?? null, $ip)) {
            self::recordFailure($db, $ip);
            self::deny('El origen de la solicitud no está autorizado para esta integración.', 403);
        }
        $scopes = array_filter(array_map('trim', explode(',', (string)$client['scopes'])));
        if ($scope !== null && !in_array($scope, $scopes, true)) {
            self::deny('La credencial de integración no tiene permiso para este reporte.', 403);
        }
        $db->prepare('UPDATE apptms_integration_clients SET last_used_at = UTC_TIMESTAMP(), last_used_ip = ? WHERE id = ?')
            ->execute([$ip, (int)$client['id']]);
        unset($client['token_hash']);
        $client['scopes'] = array_values($scopes);
        return $client;
    }

    private static function recordFailure(PDO $db, string $ip): void
    {
        try {
            $db->prepare('INSERT INTO apptms_integration_auth_failures (ip_address, failed_at) VALUES (?, UTC_TIMESTAMP())')
                ->execute([$ip]);
            $db->exec('DELETE FROM apptms_integration_auth_failures WHERE failed_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)');
        } catch (\Throwable) {
            // No revelar detalles de infraestructura en la respuesta de autenticación.
        }
    }

    private static function deny(string $message, int $status): never
    {
        JsonResponse::send(['success' => false, 'error' => $message], $status);
    }
}
