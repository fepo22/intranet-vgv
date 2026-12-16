<?php
declare(strict_types=1);

namespace Vgv\Intranet\Support;

use PDO;

final class AuditLog
{
    public static function record(PDO $db, ?int $adminId, string $action, array $metadata = []): void
    {
        if (function_exists('envValue') && strtolower((string)\envValue('AUDIT_ENABLED', 'true')) === 'false') return;
        $stmt = $db->prepare(
            'INSERT INTO apptms_audit (admin_id, action, ip_address, user_agent, metadata_json)
             VALUES (?, ?, ?, ?, ?)'
        );
        $ip = $_SERVER['REMOTE_ADDR'] ?? null;
        $agent = substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 500);
        $stmt->execute([
            $adminId,
            substr($action, 0, 120),
            $ip ? substr($ip, 0, 45) : null,
            $agent,
            json_encode($metadata, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        ]);
    }
}
