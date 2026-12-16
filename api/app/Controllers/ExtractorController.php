<?php
declare(strict_types=1);

namespace Vgv\Intranet\Controllers;

use PDO;
use Vgv\Intranet\Auth\IntegrationAuth;
use Vgv\Intranet\Repositories\ReportImportRepository;
use Vgv\Intranet\Services\ReportPayloadValidator;
use Vgv\Intranet\Support\AuditLog;
use Vgv\Intranet\Support\JsonResponse;

/** Endpoints de recepción de reportes Compudata enviados por el extractor local. */
final class ExtractorController
{
    private const IDEMPOTENCY_PATTERN = '/^[A-Za-z0-9_-]{16,64}$/';

    public function import(PDO $db, string $type): never
    {
        $reports = reportsPdo($db);
        $client = IntegrationAuth::require($reports, $type);
        $ip = substr((string)($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45);
        @set_time_limit(180);

        $contentType = strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0]));
        if ($contentType !== 'application/json') {
            $this->fail($type, 'El cuerpo debe enviarse como application/json.', 415);
        }
        $key = (string)($_SERVER['HTTP_IDEMPOTENCY_KEY'] ?? '');
        if (preg_match(self::IDEMPOTENCY_PATTERN, $key) !== 1) {
            $this->fail($type, 'Falta la cabecera Idempotency-Key o su formato es inválido.', 400);
        }

        $maxBytes = $this->intEnv('INTEGRATION_MAX_REQUEST_BYTES', 8 * 1024 * 1024);
        $maxDecoded = $this->intEnv('INTEGRATION_MAX_DECODED_BYTES', 64 * 1024 * 1024);
        $declared = $_SERVER['CONTENT_LENGTH'] ?? null;
        if ($declared !== null && $declared !== '' && (int)$declared > $maxBytes) {
            $this->fail($type, 'La solicitud supera el tamaño máximo permitido.', 413);
        }
        $input = fopen('php://input', 'rb');
        $body = $input === false ? false : stream_get_contents($input, $maxBytes + 1);
        if ($body === false || $body === '') $this->fail($type, 'La solicitud no contiene datos.', 400);
        if (strlen($body) > $maxBytes) $this->fail($type, 'La solicitud supera el tamaño máximo permitido.', 413);
        $bytes = strlen($body);

        $encoding = strtolower(trim((string)($_SERVER['HTTP_CONTENT_ENCODING'] ?? '')));
        if ($encoding === 'gzip') {
            $body = @gzdecode($body, $maxDecoded + 1);
            if ($body === false) $this->fail($type, 'El contenido comprimido es inválido o excede el tamaño permitido.', 400);
            if (strlen($body) > $maxDecoded) $this->fail($type, 'El contenido descomprimido supera el tamaño permitido.', 413);
        } elseif ($encoding !== '' && $encoding !== 'identity') {
            $this->fail($type, 'Content-Encoding no soportado. Usa gzip.', 415);
        }

        $repository = new ReportImportRepository($reports);
        $claim = $repository->claim((int)$client['id'], $type, $key, $bytes, $ip);
        if ($claim['action'] === 'replay') {
            $this->respond($type, $claim['row'], true);
        }
        if ($claim['action'] === 'busy') {
            header('Retry-After: 60');
            $this->fail($type, 'Ya existe un envío en proceso con esta Idempotency-Key.', 409, $claim['row']['import_uid'] ?? null);
        }
        $history = $claim['row'];
        $historyId = (int)$history['id'];
        $uid = (string)$history['import_uid'];

        try {
            $payload = json_decode($body, true, 16, JSON_BIGINT_AS_STRING | JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            $repository->finishWithoutImport($historyId, 'rejected', [], 0, 0, 'JSON inválido.');
            $this->fail($type, 'El cuerpo no es un JSON válido.', 400, $uid);
        }
        unset($body);

        $validation = ReportPayloadValidator::validate(
            $type,
            $payload,
            time(),
            $this->intEnv('INTEGRATION_MAX_ROWS', 200000),
            $this->intEnv('INTEGRATION_MAX_REPORT_AGE_HOURS', 168)
        );
        unset($payload);
        if (!$validation['valid']) {
            $message = implode(' ', array_slice($validation['errors'], 0, 5));
            $repository->finishWithoutImport($historyId, 'rejected', $validation['meta'], $validation['received'], $validation['rejected'] ?: $validation['received'], $message);
            $this->audit($db, $client, $type, $uid, 'rejected', $validation['meta'], ['received' => $validation['received'], 'rejected' => $validation['rejected']]);
            JsonResponse::send([
                'success' => false,
                'error' => 'El reporte no cumple el formato esperado; no se modificaron datos.',
                'report_type' => $type,
                'import_id' => $uid,
                'status' => 'rejected',
                'received' => $validation['received'],
                'inserted' => 0,
                'updated' => 0,
            'rejected' => $validation['rejected'] ?: $validation['received'],
                'errors' => $validation['errors'],
                'timestamp' => gmdate('Y-m-d\TH:i:s\Z'),
            ], 422);
        }

        try {
            $result = $repository->import($type, $historyId, $validation['meta'], $validation['rows']);
        } catch (\Throwable $error) {
            error_log("Integración extractor {$type}: " . $error->getMessage());
            $repository->finishWithoutImport($historyId, 'failed', $validation['meta'], $validation['received'], 0, 'Error interno al guardar el reporte.');
            $this->audit($db, $client, $type, $uid, 'failed', $validation['meta'], []);
            $this->fail($type, 'No se pudo guardar el reporte. Se conservan los datos anteriores.', 500, $uid);
        }
        $this->audit($db, $client, $type, $uid, $result['status'], $validation['meta'], [
            'received' => $validation['received'],
            'inserted' => $result['inserted'],
            'updated' => $result['updated'],
            'removed' => $result['removed'],
        ]);
        if ($result['status'] === 'stale') {
            JsonResponse::send([
                'success' => false,
                'error' => $result['message'],
                'report_type' => $type,
                'import_id' => $uid,
                'status' => 'stale',
                'received' => $validation['received'],
                'inserted' => 0,
                'updated' => 0,
                'rejected' => 0,
                'timestamp' => gmdate('Y-m-d\TH:i:s\Z'),
            ], 409);
        }
        $stmt = $reports->prepare('SELECT * FROM apptms_integration_imports WHERE id = ?');
        $stmt->execute([$historyId]);
        $this->respond($type, (array)$stmt->fetch(), false);
    }

    /** Verificación de conectividad y credencial desde el extractor. */
    public function status(PDO $db): never
    {
        $reports = reportsPdo($db);
        $client = IntegrationAuth::require($reports);
        JsonResponse::send([
            'success' => true,
            'client' => $client['name'],
            'scopes' => $client['scopes'],
            'reports' => (new ReportImportRepository($reports))->summary(),
            'timestamp' => gmdate('Y-m-d\TH:i:s\Z'),
        ]);
    }

    /** Historial para la Intranet (sesión de administrador). */
    public function history(PDO $db): never
    {
        $type = isset($_GET['tipo']) ? (string)$_GET['tipo'] : null;
        if ($type !== null && $type !== '' && !isset(ReportPayloadValidator::REPORTS[$type])) {
            JsonResponse::error('Tipo de reporte desconocido.', 400);
        }
        $limit = isset($_GET['limite']) ? (int)$_GET['limite'] : 50;
        try {
            $repository = new ReportImportRepository(reportsPdo($db));
            JsonResponse::send([
                'summary' => $repository->summary(),
                'imports' => $repository->history($type ?: null, $limit),
                'readAt' => gmdate('Y-m-d\TH:i:s\Z'),
            ]);
        } catch (\Throwable $error) {
            error_log('Historial de importaciones: ' . $error->getMessage());
            JsonResponse::error('Historial de importaciones no disponible. Verifica que las migraciones estén aplicadas.', 503);
        }
    }

    private function respond(string $type, array $row, bool $replay): never
    {
        $history = ReportImportRepository::formatHistory($row);
        JsonResponse::send([
            'success' => true,
            'report_type' => $type,
            'status' => $history['status'],
            'duplicate' => $replay || $history['status'] === 'duplicate',
            'received' => $history['received'],
            'inserted' => $history['inserted'],
            'updated' => $history['updated'],
            'removed' => $history['removed'],
            'rejected' => $history['rejected'],
            'import_id' => $history['importId'],
            'data_import_id' => $history['dataImportId'],
            'timestamp' => $history['completedAt'] ?? gmdate('Y-m-d\TH:i:s\Z'),
        ]);
    }

    private function fail(string $type, string $message, int $status, ?string $uid = null): never
    {
        JsonResponse::send([
            'success' => false,
            'error' => $message,
            'report_type' => $type,
            'import_id' => $uid,
            'timestamp' => gmdate('Y-m-d\TH:i:s\Z'),
        ], $status);
    }

    private function audit(PDO $db, array $client, string $type, string $uid, string $status, array $meta, array $counts): void
    {
        try {
            AuditLog::record($db, null, 'integration.extractor.import', [
                'client' => $client['name'],
                'client_id' => (int)$client['id'],
                'report_type' => $type,
                'import_id' => $uid,
                'status' => $status,
                'source_file' => $meta['source_file'] ?? null,
                'source_sha256' => $meta['source_sha256'] ?? null,
                ...$counts,
            ]);
        } catch (\Throwable $error) {
            error_log('Auditoría de integración: ' . $error->getMessage());
        }
    }

    private function intEnv(string $name, int $default): int
    {
        $value = \envValue($name);
        return is_string($value) && ctype_digit($value) && (int)$value > 0 ? (int)$value : $default;
    }
}
