<?php
declare(strict_types=1);

namespace Vgv\Intranet\Controllers;

use Vgv\Intranet\Services\OnwayClient;
use Vgv\Intranet\Services\OnwayError;
use Vgv\Intranet\Support\JsonResponse;

final class GpsController
{
    private static ?OnwayClient $client = null;
    private OnwayClient $onway;

    public function __construct(?OnwayClient $client = null)
    {
        $this->onway = $client ?? (self::$client ??= new OnwayClient());
    }

    public function run(string $path, string $method): never
    {
        try {
            $payload = $this->dispatch($path, $method);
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
        $records = 0;
        for ($page = 0; $page < 40; $page++) {
            $result = $fetchPage(['page'=>$page,'pageSize'=>50] + $baseQuery);
            $items = is_array($result['content'] ?? null) ? $result['content'] : [];
            $records = (int)($result['records'] ?? $records);
            $content = array_merge($content, $items);
            if (count($items) < 50 || ($records && count($content) >= $records)) break;
        }
        return ['records'=>$records ?: count($content),'content'=>$content];
    }
}
