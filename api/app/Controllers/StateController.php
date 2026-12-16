<?php
declare(strict_types=1);

namespace Vgv\Intranet\Controllers;

use PDO;
use Vgv\Intranet\Support\AuditLog;
use Vgv\Intranet\Support\JsonResponse;

final class StateController
{
    public function get(PDO $db, array $admin): never
    {
        $stmt = $db->prepare('SELECT payload FROM apptms_state WHERE id = 1');
        $stmt->execute();
        $row = $stmt->fetch();
        if (!$row) JsonResponse::send([]);
        $payload = json_decode((string)$row['payload'], true);
        if (!is_array($payload)) JsonResponse::error('El estado guardado no contiene JSON válido.', 500);
        JsonResponse::send($payload);
    }

    public function put(PDO $db, array $admin): never
    {
        $body = json_decode(file_get_contents('php://input') ?: '', true);
        if (!is_array($body) || array_is_list($body)) JsonResponse::error('El estado debe enviarse como un objeto JSON.', 400);
        $stmt = $db->prepare(
            'INSERT INTO apptms_state (id, payload)
             VALUES (1, ?)
             ON DUPLICATE KEY UPDATE payload = VALUES(payload)'
        );
        $stmt->execute([json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
        AuditLog::record($db, (int)$admin['id'], 'state.update', ['bytes' => strlen((string)json_encode($body))]);
        JsonResponse::send(['ok' => true]);
    }
}
