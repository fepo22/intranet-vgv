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
        if (($admin['role'] ?? '') === 'Comercial') {
            $sellerCode = $admin['seller_code'] !== null ? (int)$admin['seller_code'] : null;
            $scopedNotes = [];
            foreach ((array)($payload['salesNotes'] ?? []) as $note) {
                if ($sellerCode !== null && (int)($note['sellerCode'] ?? -1) === $sellerCode) {
                    $scopedNotes[] = $note;
                }
            }
            $scopedNvIds = array_fill_keys(array_map(static fn(array $note): string => (string)$note['id'], $scopedNotes), true);
            $payload['salesNotes'] = $scopedNotes;
            $payload['requests'] = array_values(array_filter(
                (array)($payload['requests'] ?? []),
                static fn(array $request): bool =>
                    isset($scopedNvIds[(string)($request['nvId'] ?? '')])
            ));
            $payload['users'] = array_values(array_filter(
                (array)($payload['users'] ?? []),
                static fn(array $user): bool => $sellerCode !== null && (int)($user['code'] ?? -1) === $sellerCode
            ));
            $payload['adminUsers'] = [];
            $payload['stock'] = [];
            $payload['oc'] = [];
            $payload['purchaseOrders'] = [];
            $payload['plans'] = [];
            $payload['guides'] = [];
            $payload['stops'] = [];
            $payload['vehicles'] = [];
            $payload['drivers'] = [];
            $payload['reviewCases'] = [];
            $payload['incidents'] = [];
            $payload['maintenances'] = [];
        }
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
