<?php
declare(strict_types=1);

namespace Vgv\Intranet\Controllers;

use PDO;
use Vgv\Intranet\Repositories\PortfolioRepository;
use Vgv\Intranet\Repositories\StagingRepository;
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
            try {
                $sellerCodes = PortfolioRepository::sellerScope($db, $admin) ?? [];
            } catch (\Throwable $error) {
                error_log('Estado comercial, códigos de vendedor: ' . $error::class);
                $sellerCodes = $admin['seller_code'] !== null ? [(int)$admin['seller_code']] : [];
            }
            $admin['portfolio_codes'] = $sellerCodes;
            $inCodes = static fn($code): bool => is_numeric($code) && in_array((int)$code, $sellerCodes, true);
            $scopedNotes = [];
            foreach ((array)($payload['salesNotes'] ?? []) as $note) {
                if ($inCodes($note['sellerCode'] ?? null)) {
                    $scopedNotes[] = $note;
                }
            }
            $scopedNvIds = array_fill_keys(array_map(static fn(array $note): string => (string)$note['id'], $scopedNotes), true);
            try {
                foreach ($this->sellerNvIds($db, $admin) as $nvId) $scopedNvIds[$nvId] = true;
            } catch (\Throwable $error) {
                error_log('Estado comercial, notas de venta: ' . $error::class);
            }
            $payload['salesNotes'] = $scopedNotes;
            $payload['requests'] = array_values(array_filter(
                (array)($payload['requests'] ?? []),
                static fn(array $request): bool =>
                    isset($scopedNvIds[(string)($request['nvId'] ?? '')])
            ));
            if (is_array($payload['collections'] ?? null)) {
                $payload['collections']['requests'] = array_values(array_filter(
                    (array)($payload['collections']['requests'] ?? []),
                    static fn($request): bool => is_array($request)
                        && ($request['type'] ?? 'Comercial') === 'Comercial'
                        && (isset($scopedNvIds[(string)($request['nvId'] ?? '')])
                            || $inCodes($request['sellerCode'] ?? null))
                ));
            }
            $payload['users'] = array_values(array_filter(
                (array)($payload['users'] ?? []),
                static fn(array $user): bool => $inCodes($user['code'] ?? null)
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
        $db->beginTransaction();
        try {
            $stored = $this->lockState($db);
            $storedVersion = (int)($stored['syncVersion'] ?? 0);
            $baseVersion = $body['baseVersion'] ?? null;
            unset($body['baseVersion']);
            // Otra terminal guardó después de la base de este cliente: debe traer el remoto y combinar antes de guardar.
            if (is_int($baseVersion) && $baseVersion !== $storedVersion) {
                $db->rollBack();
                JsonResponse::error('El estado cambió en otra terminal.', 409, ['conflict' => true, 'syncVersion' => $storedVersion]);
            }
            $body = self::mergeIncomingState($stored, $body);
            $version = $this->saveState($db, $body, $stored);
            $db->commit();
        } catch (\Throwable $error) {
            if ($db->inTransaction()) $db->rollBack();
            throw $error;
        }
        AuditLog::record($db, (int)$admin['id'], 'state.update', ['bytes' => strlen((string)json_encode($body))]);
        JsonResponse::send(['ok' => true, 'syncVersion' => $version]);
    }

    /** Consulta liviana para que cada terminal sepa si debe traer el estado completo. */
    public function version(PDO $db): never
    {
        try {
            $stmt = $db->prepare("SELECT JSON_UNQUOTE(JSON_EXTRACT(payload, '$.syncVersion')) AS v FROM apptms_state WHERE id = 1");
            $stmt->execute();
            $value = $stmt->fetchColumn();
        } catch (\Throwable) {
            $stmt = $db->prepare('SELECT payload FROM apptms_state WHERE id = 1');
            $stmt->execute();
            $payload = json_decode((string)$stmt->fetchColumn(), true);
            $value = is_array($payload) ? ($payload['syncVersion'] ?? 0) : 0;
        }
        JsonResponse::send(['syncVersion' => is_numeric($value) ? (int)$value : 0]);
    }

    /** Agrega una solicitud sin reescribir el resto del estado (perfiles Comercial y Abastecimiento). */
    public function appendRequest(PDO $db, array $admin): never
    {
        $raw = file_get_contents('php://input') ?: '';
        if (strlen($raw) > 200000) JsonResponse::error('La solicitud es demasiado grande.', 413);
        $body = json_decode($raw, true);
        $request = is_array($body) ? ($body['request'] ?? null) : null;
        if (!is_array($request) || array_is_list($request)) JsonResponse::error('La solicitud debe enviarse como un objeto JSON.', 400);
        $sellerNvIds = null;
        if (in_array($admin['role'] ?? '', ['Comercial', 'Administrativo'], true)) {
            try {
                $admin['portfolio_codes'] = PortfolioRepository::sellerScope($db, $admin) ?? [];
                $sellerNvIds = $this->sellerNvIds($db, $admin);
            } catch (\Throwable $error) {
                error_log('Solicitud comercial, notas de venta: ' . $error::class);
                JsonResponse::error('No se pudieron verificar tus Notas de Venta. Intenta nuevamente.', 503);
            }
        }
        $db->beginTransaction();
        try {
            $stored = $this->lockState($db);
            [$state, $saved] = self::withAppendedRequest($stored, $request, $admin, $sellerNvIds);
            $this->saveState($db, $state, $stored);
            $db->commit();
        } catch (\InvalidArgumentException $error) {
            if ($db->inTransaction()) $db->rollBack();
            JsonResponse::error($error->getMessage(), 422);
        } catch (\Throwable $error) {
            if ($db->inTransaction()) $db->rollBack();
            throw $error;
        }
        AuditLog::record($db, (int)$admin['id'], 'request.create', ['id' => $saved['id'], 'type' => $saved['type']]);
        JsonResponse::send(['request' => $saved, 'nextRequest' => (int)$state['counters']['nextRequest']]);
    }

    /**
     * Valida y normaliza una solicitud nueva; el servidor asigna ID, estado y autor.
     * @return array{0: array, 1: array}
     */
    public static function withAppendedRequest(array $state, array $request, array $admin, ?array $sellerNvIds): array
    {
        $role = (string)($admin['role'] ?? '');
        $type = (string)($request['type'] ?? 'Comercial');
        $allowed = [
            'Comercial' => ['Comercial', 'Gerencia', 'Administrador', 'Administrativo', 'Gerencia Comercial'],
            'Abastecimiento' => ['Abastecimiento', 'Gerencia', 'Administrador'],
        ];
        if (!isset($allowed[$type]) || !in_array($role, $allowed[$type], true)) {
            throw new \InvalidArgumentException('Tu perfil no puede crear este tipo de solicitud.');
        }
        $nvId = trim((string)($request['nvId'] ?? ''));
        if ($type === 'Comercial') {
            if ($nvId === '') throw new \InvalidArgumentException('Selecciona una NV válida.');
            if ($sellerNvIds !== null && !in_array($nvId, $sellerNvIds, true)) {
                throw new \InvalidArgumentException('Solo puedes crear solicitudes para tus propias Notas de Venta.');
            }
        }
        $lines = $request['lines'] ?? null;
        if (!is_array($lines) || $lines === [] || !array_is_list($lines)) {
            throw new \InvalidArgumentException('Agrega al menos un producto a la solicitud.');
        }

        $collections = is_array($state['collections'] ?? null) ? $state['collections'] : [];
        $requests = is_array($collections['requests'] ?? null) ? $collections['requests'] : [];
        $counters = is_array($state['counters'] ?? null) ? $state['counters'] : [];
        $next = max(1, (int)($counters['nextRequest'] ?? 1));
        foreach ($requests as $existing) {
            if (preg_match('/^SOL-(\d+)$/', (string)($existing['id'] ?? ''), $match)) $next = max($next, (int)$match[1] + 1);
        }

        $cleanLines = [];
        foreach ($lines as $index => $line) {
            $product = trim((string)($line['product'] ?? ''));
            $quantity = $line['requested'] ?? null;
            if ($product === '') throw new \InvalidArgumentException('Cada producto debe tener nombre.');
            if (!is_numeric($quantity) || (float)$quantity <= 0) throw new \InvalidArgumentException('Las cantidades deben ser mayores que cero.');
            $clean = [
                'id' => 'SL-' . $next . '-' . ($index + 1),
                'product' => $product,
                'code' => trim((string)($line['code'] ?? '')),
                'requested' => (float)$quantity,
                'unit' => trim((string)($line['unit'] ?? '')),
            ];
            if ($type === 'Comercial') $clean += ['available' => null, 'notAvailable' => null];
            $cleanLines[] = $clean;
        }

        $fields = ['originArea', 'client', 'clientRut', 'seller', 'salesNoteSnapshot', 'sourceReferences', 'requiredDate',
            'destination', 'notes', 'createdAt', 'createdOn', 'captureMode', 'purchaseOrderId', 'purchaseOrderNumber',
            'purchaseOrderSnapshot', 'supplier', 'supplierRut', 'operationType', 'supplyType', 'originLocation'];
        $saved = ['id' => 'SOL-' . $next, 'type' => $type];
        foreach ($fields as $field) {
            if (array_key_exists($field, $request)) $saved[$field] = $request[$field];
        }
        $saved['originArea'] = $type;
        $saved['nvId'] = $type === 'Comercial' ? $nvId : '';
        $saved['createdBy'] = trim((string)($admin['full_name'] ?? '')) ?: (string)($admin['username'] ?? $role);
        if ($type === 'Comercial' && $role === 'Comercial' && ($admin['seller_code'] ?? null) !== null) {
            // Con códigos adicionales, la solicitud queda con el código de la NV si pertenece a la cuenta.
            $ownCodes = self::ownSellerCodes($admin);
            $saved['sellerCode'] = is_numeric($request['sellerCode'] ?? null) && in_array((int)$request['sellerCode'], $ownCodes, true)
                ? (int)$request['sellerCode']
                : (int)$admin['seller_code'];
        }
        // Administrativo gestiona la cartera asignada: la solicitud queda a nombre del vendedor de la NV.
        if ($type === 'Comercial' && $role === 'Administrativo' && is_numeric($request['sellerCode'] ?? null)
            && in_array((int)$request['sellerCode'], (array)($admin['portfolio_codes'] ?? []), true)) {
            $saved['sellerCode'] = (int)$request['sellerCode'];
        }
        $saved['status'] = $type === 'Comercial' ? 'Pendiente de validación' : 'Pendiente de definición';
        $saved['planId'] = '';
        $saved['guideId'] = '';
        $saved['lines'] = $cleanLines;

        array_unshift($requests, $saved);
        $collections['requests'] = $requests;
        $state['collections'] = $collections;
        $counters['nextRequest'] = $next + 1;
        $state['counters'] = $counters;
        return [$state, $saved];
    }

    /** Comercial reenvía (con cantidades corregidas) o anula una solicitud devuelta por Logística. */
    public function respondRequest(PDO $db, array $admin, string $requestId): never
    {
        $raw = file_get_contents('php://input') ?: '';
        if (strlen($raw) > 50000) JsonResponse::error('La respuesta es demasiado grande.', 413);
        $body = json_decode($raw, true);
        if (!is_array($body) || array_is_list($body)) JsonResponse::error('La respuesta debe enviarse como un objeto JSON.', 400);
        $sellerNvIds = null;
        if (($admin['role'] ?? '') === 'Comercial') {
            try {
                $admin['portfolio_codes'] = PortfolioRepository::sellerScope($db, $admin) ?? [];
                $sellerNvIds = $this->sellerNvIds($db, $admin);
            } catch (\Throwable $error) {
                error_log('Respuesta comercial, notas de venta: ' . $error::class);
                JsonResponse::error('No se pudieron verificar tus Notas de Venta. Intenta nuevamente.', 503);
            }
        }
        $db->beginTransaction();
        try {
            $stored = $this->lockState($db);
            [$state, $saved] = self::withCommercialResponse($stored, $requestId, $body, $admin, $sellerNvIds, date('d-m-Y H:i'));
            $this->saveState($db, $state, $stored);
            $db->commit();
        } catch (\InvalidArgumentException $error) {
            if ($db->inTransaction()) $db->rollBack();
            JsonResponse::error($error->getMessage(), 422);
        } catch (\Throwable $error) {
            if ($db->inTransaction()) $db->rollBack();
            throw $error;
        }
        AuditLog::record($db, (int)$admin['id'], 'request.respond', ['id' => $saved['id'], 'status' => $saved['status']]);
        JsonResponse::send(['request' => $saved]);
    }

    /** @return array{0: array, 1: array} */
    public static function withCommercialResponse(array $state, string $requestId, array $body, array $admin, ?array $sellerNvIds, string $now): array
    {
        $requests = is_array($state['collections']['requests'] ?? null) ? $state['collections']['requests'] : [];
        $index = null;
        foreach ($requests as $i => $request) {
            if (is_array($request) && (string)($request['id'] ?? '') === $requestId) { $index = $i; break; }
        }
        if ($index === null) throw new \InvalidArgumentException('No se encontró la solicitud.');
        $request = $requests[$index];
        $ownCodes = self::ownSellerCodes($admin);
        if ($sellerNvIds !== null
            && !in_array((string)($request['nvId'] ?? ''), $sellerNvIds, true)
            && !(is_numeric($request['sellerCode'] ?? null) && in_array((int)$request['sellerCode'], $ownCodes, true))) {
            throw new \InvalidArgumentException('Solo puedes responder solicitudes de tus propias Notas de Venta.');
        }
        if (($request['status'] ?? '') !== 'Devuelta a Comercial') throw new \InvalidArgumentException('La solicitud no está devuelta a Comercial.');
        $comment = trim((string)($body['comment'] ?? ''));
        if ($comment === '') throw new \InvalidArgumentException('Agrega un comentario para Logística.');
        $action = (string)($body['action'] ?? '');
        $quantities = is_array($body['quantities'] ?? null) ? $body['quantities'] : [];
        if ($action === 'cancel') {
            $request['status'] = 'Anulada';
            $kind = 'Anulación';
        } elseif ($action === 'resend') {
            $lines = [];
            foreach ((array)($request['lines'] ?? []) as $line) {
                $max = (float)($line['requested'] ?? 0);
                $value = $quantities[(string)($line['id'] ?? '')] ?? $max;
                if (!is_numeric($value) || (float)$value < 0 || (float)$value > $max) {
                    throw new \InvalidArgumentException(sprintf('%s: la cantidad debe estar entre 0 y %s.', (string)($line['product'] ?? 'Material'), $max));
                }
                if ((float)$value > 0) {
                    $line['requested'] = (float)$value;
                    $lines[] = $line;
                }
            }
            if ($lines === []) throw new \InvalidArgumentException('Deja al menos un material con cantidad mayor que cero, o anula la solicitud.');
            $request['lines'] = $lines;
            $request['status'] = 'Pendiente de validación';
            $kind = 'Reenvío';
        } else {
            throw new \InvalidArgumentException('Selecciona reenviar o anular la solicitud.');
        }
        $user = trim((string)($admin['full_name'] ?? '')) ?: (string)($admin['username'] ?? 'Comercial');
        $request['comments'] = array_values(array_merge((array)($request['comments'] ?? []), [[
            'date' => $now, 'user' => $user, 'area' => 'Comercial', 'kind' => $kind, 'text' => $comment,
        ]]));
        $request['revision'] = (int)($request['revision'] ?? 0) + 1;
        $requests[$index] = $request;
        $state['collections']['requests'] = $requests;
        return [$state, $request];
    }

    /**
     * Un PUT completo puede venir de una pestaña que aún no conoce solicitudes creadas por Comercial o
     * Abastecimiento; esas solicitudes se conservan y el contador nunca retrocede.
     */
    public static function mergeIncomingState(array $stored, array $incoming): array
    {
        $storedRequests = $stored['collections']['requests'] ?? null;
        if (!is_array($storedRequests) || $storedRequests === []) return $incoming;
        $incomingRequests = is_array($incoming['collections']['requests'] ?? null) ? $incoming['collections']['requests'] : [];
        $known = [];
        foreach ($incomingRequests as $request) $known[(string)($request['id'] ?? '')] = true;
        // Si el servidor tiene una revisión más nueva (p. ej. respuesta de Comercial), prevalece sobre la pestaña.
        $storedById = [];
        foreach ($storedRequests as $request) {
            if (is_array($request)) $storedById[(string)($request['id'] ?? '')] = $request;
        }
        foreach ($incomingRequests as $index => $request) {
            $kept = $storedById[(string)($request['id'] ?? '')] ?? null;
            if ($kept !== null && (int)($kept['revision'] ?? 0) > (int)($request['revision'] ?? 0)) {
                $incomingRequests[$index] = $kept;
                $incoming['collections']['requests'] = $incomingRequests;
            }
        }
        $missing = array_values(array_filter(
            $storedRequests,
            static fn($request): bool => is_array($request) && !isset($known[(string)($request['id'] ?? '')])
        ));
        if ($missing !== []) {
            if (!is_array($incoming['collections'] ?? null)) $incoming['collections'] = [];
            $incoming['collections']['requests'] = array_merge($missing, $incomingRequests);
        }
        $storedNext = (int)($stored['counters']['nextRequest'] ?? 0);
        if ($storedNext > (int)($incoming['counters']['nextRequest'] ?? 0)) {
            if (!is_array($incoming['counters'] ?? null)) $incoming['counters'] = [];
            $incoming['counters']['nextRequest'] = $storedNext;
        }
        return $incoming;
    }

    /**
     * Códigos de vendedor propios de la cuenta Comercial (principal + adicionales).
     * @return list<int>
     */
    private static function ownSellerCodes(array $admin): array
    {
        $codes = array_map('intval', (array)($admin['portfolio_codes'] ?? []));
        if (($admin['seller_code'] ?? null) !== null) $codes[] = (int)$admin['seller_code'];
        return array_values(array_unique($codes));
    }

    /** @return string[] */
    private function sellerNvIds(PDO $db, array $admin): array
    {
        $codes = $admin['portfolio_codes'] ?? PortfolioRepository::sellerScope($db, $admin) ?? [];
        if ($codes === []) return [];
        $notes = (new StagingRepository(reportsPdo($db)))->salesPending()['notes'] ?? [];
        $ids = [];
        foreach ($notes as $note) {
            if (in_array((int)($note['sellerCode'] ?? -1), $codes, true)) $ids[] = (string)$note['id'];
        }
        return $ids;
    }

    private function lockState(PDO $db): array
    {
        $stmt = $db->prepare('SELECT payload FROM apptms_state WHERE id = 1 FOR UPDATE');
        $stmt->execute();
        $row = $stmt->fetch();
        $payload = $row ? json_decode((string)$row['payload'], true) : [];
        return is_array($payload) ? $payload : [];
    }

    /** Guarda el estado e incrementa syncVersion para que las demás terminales detecten el cambio. */
    private function saveState(PDO $db, array $state, array $previous): int
    {
        $state['syncVersion'] = (int)($previous['syncVersion'] ?? 0) + 1;
        $stmt = $db->prepare(
            'INSERT INTO apptms_state (id, payload)
             VALUES (1, ?)
             ON DUPLICATE KEY UPDATE payload = VALUES(payload)'
        );
        $stmt->execute([json_encode($state, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
        return $state['syncVersion'];
    }
}
