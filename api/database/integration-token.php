<?php
declare(strict_types=1);

/**
 * Administración de credenciales de integración (solo CLI, en el servidor).
 *
 *   php database/integration-token.php create "Extractor Oficina" [--scopes=stock,notas-venta,ordenes-compra] [--ips=1.2.3.4] [--days=365]
 *   php database/integration-token.php list
 *   php database/integration-token.php revoke <id>
 *
 * El token se muestra una sola vez; en la base solo se guarda su SHA-256.
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

$root = dirname(__DIR__);
require_once $root . '/config/env.php';
require_once $root . '/config/database.php';
require_once $root . '/app/Auth/IntegrationAuth.php';

use Vgv\Intranet\Auth\IntegrationAuth;

function option(array $args, string $name, ?string $default = null): ?string
{
    foreach ($args as $arg) {
        if (str_starts_with($arg, "--{$name}=")) return substr($arg, strlen($name) + 3);
    }
    return $default;
}

$args = array_slice($argv, 1);
$command = $args[0] ?? '';
try {
    $db = reportsPdo();
    if ($command === 'create') {
        $name = trim((string)($args[1] ?? ''));
        if ($name === '' || str_starts_with($name, '--') || strlen($name) > 80) {
            throw new InvalidArgumentException('Indica un nombre descriptivo (máx. 80 caracteres).');
        }
        $scopes = IntegrationAuth::parseScopes((string)option($args, 'scopes', implode(',', IntegrationAuth::SCOPES)));
        if (!$scopes) throw new InvalidArgumentException('Debe indicar al menos un alcance.');
        $ips = option($args, 'ips');
        if ($ips !== null) {
            foreach (array_filter(array_map('trim', explode(',', $ips))) as $ip) {
                if (filter_var($ip, FILTER_VALIDATE_IP) === false) throw new InvalidArgumentException("IP inválida: {$ip}");
            }
        }
        $days = option($args, 'days', '365');
        if (!ctype_digit((string)$days) || (int)$days < 0 || (int)$days > 3650) {
            throw new InvalidArgumentException('--days debe estar entre 0 (sin vencimiento) y 3650.');
        }
        $token = IntegrationAuth::generateToken();
        $db->prepare(
            'INSERT INTO apptms_integration_clients (name, token_prefix, token_hash, scopes, allowed_ips, created_at, expires_at)
             VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(), IF(? = 0, NULL, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY)))'
        )->execute([$name, $token['prefix'], $token['hash'], implode(',', $scopes), $ips ?: null, (int)$days, (int)$days]);
        echo "Credencial creada (id " . $db->lastInsertId() . ").\n";
        echo "Token (se muestra solo esta vez; guárdalo en el Administrador de credenciales de Windows):\n\n";
        echo $token['token'] . "\n\n";
        exit(0);
    }
    if ($command === 'list') {
        $rows = $db->query(
            'SELECT id, name, token_prefix, scopes, allowed_ips, created_at, expires_at, revoked_at, last_used_at, last_used_ip
             FROM apptms_integration_clients ORDER BY id'
        )->fetchAll();
        foreach ($rows as $row) {
            $state = $row['revoked_at'] ? 'revocada' : (($row['expires_at'] && strtotime($row['expires_at'] . 'Z') < time()) ? 'vencida' : 'activa');
            printf(
                "#%d %s [%s] vgvx_%s… alcances=%s ips=%s creada=%s vence=%s último uso=%s %s\n",
                $row['id'], $row['name'], $state, $row['token_prefix'], $row['scopes'], $row['allowed_ips'] ?: '*',
                $row['created_at'], $row['expires_at'] ?: 'nunca', $row['last_used_at'] ?: '-', $row['last_used_ip'] ?: ''
            );
        }
        if (!$rows) echo "No hay credenciales de integración.\n";
        exit(0);
    }
    if ($command === 'revoke') {
        $id = (string)($args[1] ?? '');
        if (!ctype_digit($id)) throw new InvalidArgumentException('Indica el id numérico de la credencial.');
        $stmt = $db->prepare('UPDATE apptms_integration_clients SET revoked_at = UTC_TIMESTAMP() WHERE id = ? AND revoked_at IS NULL');
        $stmt->execute([(int)$id]);
        echo $stmt->rowCount() === 1 ? "Credencial #{$id} revocada.\n" : "La credencial #{$id} no existe o ya estaba revocada.\n";
        exit(0);
    }
    fwrite(STDERR, "Uso: php database/integration-token.php create <nombre> [--scopes=..] [--ips=..] [--days=365] | list | revoke <id>\n");
    exit(2);
} catch (Throwable $error) {
    fwrite(STDERR, 'Error: ' . $error->getMessage() . PHP_EOL);
    exit(1);
}
