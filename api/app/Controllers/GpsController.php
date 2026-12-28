<?php
declare(strict_types=1);

namespace Vgv\Intranet\Controllers;

use PDO;
use Vgv\Intranet\Services\OnwayClient;
use Vgv\Intranet\Services\OnwayError;
use Vgv\Intranet\Services\OnwayGate;
use Vgv\Intranet\Support\JsonResponse;

final class GpsController
{
    private const REFRESH_SECONDS = 3600;
    private OnwayClient $onway;

    private function odometerSnapshot(PDO $db, OnwayGate $gate, bool $includeLocation): array
    {
        $refreshed = false;
        $warning = null;
        try {
            $this->onway->ensureConfigured();
            if ($this->refreshDue($gate->state())) {
                $refreshed = $gate->synchronized(fn() => $this->refresh($db, $gate));
            }
        } catch (OnwayError $error) {
            $warning = $error->getMessage();
        }

        $cached = $db->query('SELECT s.last_synced_at, s.last_warning, s.blocked_until, UNIX_TIMESTAMP() AS now_seconds,
                GREATEST(s.next_refresh_at, s.blocked_until) AS next_refresh_at,
                c.plate, c.mileage, c.device_id, c.imei, c.queried_at, c.source_payload
            FROM apptms_gps_sync_state s LEFT JOIN apptms_gps_odometer_cache c ON 1 = 1
            WHERE s.id = 1')->fetchAll();
        if (!$cached) throw new \RuntimeException('Falta el estado de sincronización de Onway.');
        $state = $cached[0];
        $records = [];
        $lastQuery = $state['last_synced_at'] !== null ? (int)$state['last_synced_at'] : 0;
        foreach ($cached as $row) {
            if ($row['plate'] === null) continue;
            $queried = strtotime($row['queried_at'] . ' UTC');
            $record = [
                'plate' => (string)$row['plate'],
                'mileage' => $row['mileage'] !== null ? (float)$row['mileage'] : null,
                'deviceId' => $row['device_id'] ?: null,
                'imei' => $row['imei'] ?: null,
                'queriedAt' => $queried !== false ? gmdate('Y-m-d\TH:i:s\Z', $queried) : null,
            ];
            if ($includeLocation) {
                $payload = json_decode($row['source_payload'] ?? 'null', true);
                $record['location'] = $payload['location'] ?? null;
            }
            $records[] = $record;
            $lastQuery = max($lastQuery, $queried ?: 0);
        }
        return [
            'records' => $records,
            'count' => count($records),
            'refreshed' => $refreshed,
            'cached' => !$refreshed,
            'freshUntil' => $lastQuery ? gmdate('Y-m-d\TH:i:s\Z', $lastQuery + self::REFRESH_SECONDS) : null,
            'queriedAt' => $lastQuery ? gmdate('Y-m-d\TH:i:s\Z', $lastQuery) : null,
            'nextRefreshAt' => (int)$state['next_refresh_at'] ? gmdate('Y-m-d\TH:i:s\Z', (int)$state['next_refresh_at']) : null,
            'warning' => $warning ?? $state['last_warning'] ?? ((int)$state['blocked_until'] > (int)$state['now_seconds']
                ? 'Onway está en pausa para respetar el límite de consultas.' : null),
        ];
    }

    private function refreshDue(array $state): bool
    {
        return intdiv((int)$state['now_ms'], 1000) >= max((int)$state['next_refresh_at'], (int)$state['blocked_until']);
    }

    private function refresh(PDO $db, OnwayGate $gate): bool
    {
        $state = $gate->state();
        if (!$this->refreshDue($state)) return false;
        // Reserve the hourly attempt before contacting Entel, even if the request fails or returns no vehicles.
        $stmt = $db->prepare('UPDATE apptms_gps_sync_state SET next_refresh_at = ? WHERE id = 1');
        $stmt->execute([intdiv((int)$state['now_ms'] + 999, 1000) + self::REFRESH_SECONDS]);

        try {
            $result = $this->fetchAll(
                fn(array $query) => $this->onway->listAutomotors($query),
                ['automotorExpandEnum' => 'geolocationInfo', 'autotomotFieldSortEnum' => 'plate', 'directionSortEnum' => 'asc']
            );
            $records = $this->normalizeVehicles($result['content']);
        } catch (OnwayError $error) {
            $stmt = $db->prepare('UPDATE apptms_gps_sync_state SET last_warning = ? WHERE id = 1');
            $stmt->execute([$error->getMessage()]);
            throw $error;
        }

        $synced = intdiv((int)$gate->state()['now_ms'], 1000);
        $db->beginTransaction();
        try {
            $db->exec('DELETE FROM apptms_gps_odometer_cache');
            $insert = $db->prepare('INSERT INTO apptms_gps_odometer_cache
                (plate, mileage, device_id, imei, source_payload, queried_at) VALUES (?, ?, ?, ?, ?, ?)');
            foreach ($records as $plate => $record) {
                $insert->execute([
                    $plate, $record['mileage'], $record['deviceId'], $record['imei'],
                    json_encode(['location' => $record['location']], JSON_THROW_ON_ERROR), gmdate('Y-m-d H:i:s', $synced),
                ]);
            }
            $stmt = $db->prepare('UPDATE apptms_gps_sync_state
                SET last_synced_at = ?, last_warning = NULL WHERE id = 1');
            $stmt->execute([$synced]);
            $db->commit();
        } catch (\Throwable $error) {
            if ($db->inTransaction()) $db->rollBack();
            throw $error;
        }
        return true;
    }

    private function normalizeVehicles(array $rows): array
    {
        $records = [];
        foreach ($rows as $row) {
            if (!is_array($row) || !is_string($row['plate'] ?? null)) {
                throw new OnwayError('Onway devolvió un vehículo sin patente válida.');
            }
            $plate = strtoupper(preg_replace('/[^A-Z0-9]/i', '', $row['plate']));
            if ($plate === '' || strlen($plate) > 20 || isset($records[$plate])) {
                throw new OnwayError('Onway devolvió una patente inválida o duplicada.');
            }
            $odometer = $row['expand']['currentOdometer'] ?? null;
            if (is_array($odometer)) $odometer = $odometer['value'] ?? $odometer['odometer'] ?? $odometer['km'] ?? null;
            $records[$plate] = [
                'mileage' => $this->numberInRange($odometer, 0, 9999999999999.99),
                'deviceId' => is_string($row['deviceId'] ?? null) ? $row['deviceId'] : null,
                'imei' => is_scalar($row['imei'] ?? null) ? (string)$row['imei'] : null,
                'location' => $this->normalizeLocation($row['expand']['lastLocation'] ?? null),
            ];
        }
        return $records;
    }

    private function numberInRange(mixed $value, float $min, float $max): ?float
    {
        return is_numeric($value) && (float)$value >= $min && (float)$value <= $max ? (float)$value : null;
    }

    private function normalizeLocation(mixed $location): ?array
    {
        if (!is_array($location)) return null;
        $latitude = $this->numberInRange($location['latitude'] ?? null, -90, 90);
        $longitude = $this->numberInRange($location['longitude'] ?? null, -180, 180);
        if ($latitude === null || $longitude === null) return null;
        return [
            'latitude' => $latitude,
            'longitude' => $longitude,
            'recordedAt' => $this->utcDate($location['messageTime'] ?? null) ?? $this->utcDate($location['generatedTime'] ?? null),
        ];
    }

    private function utcDate(mixed $value): ?string
    {
        if (!is_string($value) || !preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})?$/D', $value)) {
            return null;
        }
        $parsed = date_parse($value);
        if ($parsed['warning_count'] || $parsed['error_count']) return null;
        $utc = new \DateTimeZone('UTC');
        $date = new \DateTimeImmutable($value, $utc);
        return $date->setTimezone($utc)->format('Y-m-d\TH:i:s\Z');
    }

    public function run(PDO $db, string $path, string $method, bool $includeLocation = false): never
    {
        try {
            $gate = new OnwayGate($db);
            $this->onway = new OnwayClient($gate);
            if ($path === '/api/gps/odometros') {
                if (!in_array($method, ['GET','POST'], true)) JsonResponse::error('Método no permitido.', 405);
                JsonResponse::send($this->odometerSnapshot($db, $gate, $includeLocation));
            }
            $payload = $gate->synchronized(fn() => $this->dispatch($path, $method));
            JsonResponse::send(is_array($payload) ? $payload : ['value'=>$payload]);
        } catch (OnwayError $error) {
            JsonResponse::error($error->getMessage(), $error->status, $error->upstreamStatus ? ['upstreamStatus'=>$error->upstreamStatus] : []);
        } catch (\Throwable $error) {
            error_log('GPS error: ' . $error->getMessage());
            JsonResponse::error('Error inesperado al consultar Onway.', 500);
        }
    }

    private function dispatch(string $path, string $method): mixed
    {
        $query = $_GET;
        if ($path === '/api/gps/estado') return $this->onway->status();
        if ($path === '/api/gps/cliente') return $this->onway->getClient();
        if ($path === '/api/gps/vehiculos' && $method === 'GET') {
            if (($query['todas'] ?? '') === '1') return $this->fetchAll(fn($q) => $this->onway->listAutomotors($q), $query);
            return $this->onway->listAutomotors($this->pagination($query));
        }
        if ($path === '/api/gps/vehiculos/buscar' && $method === 'POST') {
            $body = json_decode(file_get_contents('php://input') ?: '', true);
            $body = is_array($body) ? $body : [];
            $allowed = ['plate','imei','alias'];
            if (!in_array($body['campo'] ?? '', $allowed, true) || !isset($body['valor']) || trim((string)$body['valor']) === '') {
                throw new OnwayError('Indica campo (plate, imei o alias) y valor.', 400);
            }
            $value = trim((string)$body['valor']);
            if (strlen($value) > 100) throw new OnwayError('Indica campo (plate, imei o alias) y valor.', 400);
            return $this->onway->searchAutomotors([
                'automotorFieldSearchEnum'=>$body['campo'],
                'value'=>$value,
                'automotorExpandEnum'=>$body['expand'] ?? 'none',
                'page'=>$this->pagination($body)['page'],
                'pageSize'=>$this->pagination($body)['pageSize'],
            ]);
        }
        if (preg_match('#^/api/gps/vehiculos/([^/]+)/puntaje$#', $path, $m)) {
            return $this->onway->getDrivingScore(rawurldecode($m[1]), $this->dateRange($query));
        }
        if (preg_match('#^/api/gps/vehiculos/([^/]+)$#', $path, $m)) {
            return $this->onway->getAutomotor(rawurldecode($m[1]));
        }
        if ($path === '/api/gps/dispositivos' && $method === 'GET') {
            if (($query['todas'] ?? '') === '1') return $this->fetchAll(fn($q) => $this->onway->listDevices($q), $query);
            return $this->onway->listDevices($this->pagination($query));
        }
        if ($path === '/api/gps/dispositivos/indicadores' && $method === 'POST') {
            $body = json_decode(file_get_contents('php://input') ?: '', true);
            $ids = is_array($body) ? ($body['deviceIds'] ?? null) : null;
            if (!is_array($ids) || !$ids || count($ids) > 100) throw new OnwayError('deviceIds debe ser una lista de 1 a 100 identificadores.', 400);
            foreach ($ids as $id) if (!is_string($id) || !$id || strlen($id) > 1024) throw new OnwayError('deviceIds no es válido.', 400);
            return $this->onway->getOperationIndicators($ids, $this->dateRange($query) + $this->pagination($query));
        }
        if (preg_match('#^/api/gps/dispositivos/([^/]+)/([^/]+)$#', $path, $m)) {
            $id = rawurldecode($m[1]);
            $suffix = rawurldecode($m[2]);
            if ($suffix === 'ultima-ubicacion') return $this->onway->getLastLocation($id);
            if ($suffix === 'odometro') return $this->onway->getCurrentOdometer($id);
            if (in_array($suffix, ['historial','alertas','viajes'], true)) {
                $range = $this->dateRange($query) + $this->pagination($query);
                return match ($suffix) {
                    'historial'=>$this->onway->getHistory($id, $range),
                    'alertas'=>$this->onway->getAlerts($id, $range),
                    'viajes'=>$this->onway->getTrips($id, $range),
                };
            }
        }
        if (preg_match('#^/api/gps/dispositivos/([^/]+)/viajes/([^/]+)$#', $path, $m)) {
            return $this->onway->getTrip(rawurldecode($m[1]), rawurldecode($m[2]));
        }
        if (preg_match('#^/api/gps/dispositivos/([^/]+)$#', $path, $m)) {
            return $this->onway->getDevice(rawurldecode($m[1]));
        }
        if ($path === '/api/gps/unidades') return $this->onway->listGpsUnits($this->pagination($query));
        throw new OnwayError('Ruta GPS no encontrada.', 404);
    }

    private function pagination(array $query): array
    {
        $page = isset($query['page']) ? (int)$query['page'] : 0;
        $pageSize = isset($query['pageSize']) ? (int)$query['pageSize'] : 50;
        if (($query['page'] ?? '') !== '' && (string)$page !== (string)($query['page'] ?? '')) throw new OnwayError('page debe ser un entero mayor o igual a 0.', 400);
        if ($page < 0) throw new OnwayError('page debe ser un entero mayor o igual a 0.', 400);
        if ($pageSize < 1 || $pageSize > 50) throw new OnwayError('pageSize debe estar entre 1 y 50.', 400);
        return ['page'=>$page,'pageSize'=>$pageSize];
    }

    private function dateRange(array $query): array
    {
        if (isset($query['fecha'])) {
            if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$query['fecha'])) throw new OnwayError('fecha debe tener formato AAAA-MM-DD.', 400);
            $date = new \DateTimeImmutable((string)$query['fecha'] . ' 00:00:00', new \DateTimeZone('America/Santiago'));
            $to = $date->modify('+1 day')->modify('-1 second');
            return ['from'=>$date->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z'),'to'=>$to->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z')];
        }
        if (!isset($query['from'], $query['to'])) throw new OnwayError('Indica fecha=AAAA-MM-DD (día de Chile) o from y to en UTC.', 400);
        $from = strtotime((string)$query['from']);
        $to = strtotime((string)$query['to']);
        if ($from === false || $to === false) throw new OnwayError('from y to deben tener formato UTC válido.', 400);
        if ($to < $from) throw new OnwayError('to debe ser posterior a from.', 400);
        if ($to - $from > 86400) throw new OnwayError('El rango entre from y to no puede superar un día.', 400);
        return ['from'=>(string)$query['from'],'to'=>(string)$query['to']];
    }

    private function fetchAll(callable $fetchPage, array $baseQuery): array
    {
        $content = [];
        for ($page = 0; $page < 40; $page++) {
            $result = $fetchPage(['page'=>$page,'pageSize'=>50] + $baseQuery);
            $items = $result['content'] ?? null;
            $records = $result['records'] ?? null;
            if (!is_array($items) || !array_is_list($items) || count($items) > 50
                || filter_var($records, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0]]) === false) {
                throw new OnwayError('Onway devolvió una página de vehículos o dispositivos inválida.');
            }
            $content = array_merge($content, $items);
            if (count($content) === (int)$records) return ['records'=>(int)$records, 'content'=>$content];
            if (count($items) < 50 || count($content) > (int)$records) {
                throw new OnwayError('Onway devolvió una lista incompleta. Se conservaron los últimos datos.');
            }
        }
        throw new OnwayError('La lista Onway superó el máximo de páginas por consulta.');
    }
}
