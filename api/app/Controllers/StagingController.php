<?php
declare(strict_types=1);

namespace Vgv\Intranet\Controllers;

use PDO;
use PhpOffice\PhpSpreadsheet\Reader\Exception as SpreadsheetReadException;
use Vgv\Intranet\Repositories\ReportImportRepository;
use Vgv\Intranet\Repositories\StagingRepository;
use Vgv\Intranet\Services\ReportPayloadValidator;
use Vgv\Intranet\Services\SalesPendingParser;
use Vgv\Intranet\Support\AuditLog;
use Vgv\Intranet\Support\JsonResponse;
use Vgv\Intranet\Support\ReportFreshness;

final class StagingController
{
    private const SALES_REPORT = 'notas-venta';

    public function stock(PDO $db, array $admin): never
    {
        try {
            $staging = reportsPdo($db);

            JsonResponse::send((new StagingRepository($staging))->stock());
        } catch (\Throwable $error) {
            error_log('Inventario staging: ' . $error->getMessage());
            JsonResponse::error('Inventario no disponible. Verifica la conexión y que exista una importación confirmada.', 503);
        }
    }

    public function sales(PDO $db, array $admin): never
    {
        try {
            JsonResponse::send($this->salesPayload(reportsPdo($db), \Vgv\Intranet\Repositories\PortfolioRepository::sellerScope($db, $admin)));
        } catch (\Throwable $error) {
            error_log('Notas de venta staging: ' . $error::class);
            JsonResponse::error('No se pudieron cargar los pendientes desde el staging.', 503);
        }
    }

    /** @param list<int>|null $sellerCodes Comercial: su c?digo; Administrativo: su cartera; null = todas. */
    private function salesPayload(PDO $reports, ?array $sellerCodes = null): array
    {
        $entry = (new StagingRepository($reports))->salesPending();
        if ($sellerCodes !== null) {
            $entry['notes'] = array_values(array_filter(
                $entry['notes'],
                static fn(array $note): bool => in_array((int)($note['sellerCode'] ?? -1), $sellerCodes, true)
            ));
            $entry['note_count'] = count($entry['notes']);
        }
        $notes = $entry['notes'];
        $lineCount = array_sum(array_map(fn($note) => count($note['lines']), $notes));
        $alertCount = 0;
        foreach ($notes as $note) foreach ($note['lines'] as $line) $alertCount += count($line['alerts']);
        return [
            'meta' => [
                'origin'=>$entry['origin'], 'source'=>$entry['source'], 'importId'=>$entry['importId'],
                'issuedFrom'=>$entry['issuedFrom'], 'issuedTo'=>$entry['issuedTo'],
                'fileModified'=>$entry['fileModified'], 'readAt'=>$entry['readAt'],
                ...ReportFreshness::metadata(self::SALES_REPORT, $entry['fileModified']),
                'noteCount'=>count($notes), 'lineCount'=>$lineCount, 'alertCount'=>$alertCount,
            ],
            'notes' => $notes,
        ];
    }

    public function upload(PDO $db, array $admin, string $type): never
    {
        $file = $_FILES['file'] ?? [];
        $uploadError = $file['error'] ?? UPLOAD_ERR_NO_FILE;
        if (in_array($uploadError, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)) {
            JsonResponse::error('El archivo supera el límite de subida del servidor.', 413);
        }
        $path = $file['tmp_name'] ?? null;
        $bytes = $file['size'] ?? null;
        $filename = $file['name'] ?? null;
        if ($uploadError !== UPLOAD_ERR_OK || !is_string($path) || !is_uploaded_file($path)
            || !is_int($bytes) || $bytes < 1 || !is_string($filename)) {
            JsonResponse::error('No se recibió un archivo completo. Verifica el tamaño y vuelve a intentar.', 400);
        }
        if ($bytes > 25 * 1024 * 1024) JsonResponse::error('El archivo supera el límite de 25 MB.', 413);
        $name = basename(str_replace('\\', '/', $filename));
        if (strlen($name) > 255 || preg_match('/^[^\x00-\x1F]+$/uD', $name) !== 1) {
            JsonResponse::error('El nombre del archivo no es válido.', 400);
        }
        $extension = strtolower(pathinfo($name, PATHINFO_EXTENSION));
        if (!in_array($extension, ['csv', 'xls', 'xlsx'], true)) {
            JsonResponse::error('Formato no soportado. Usa CSV, XLS o XLSX.', 415);
        }
        $hash = hash_file('sha256', $path);
        if ($hash === false) {
            error_log('Carga manual: no se pudo calcular el hash del archivo temporal.');
            JsonResponse::error('No se pudo verificar el archivo recibido.', 500);
        }

        try {
            $reports = reportsPdo($db);
            $repository = new ReportImportRepository($reports);
            $key = hash('sha256', 'manual:' . $type . ':' . $hash);
            $ip = substr((string)($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45);
            $claim = $repository->claim(null, $type, $key, $bytes, $ip);
        } catch (\PDOException $error) {
            error_log('Carga manual: no se pudo reservar la carga (' . $error->getCode() . ').');
            JsonResponse::error('No se pudo iniciar la carga en MySQL. Verifica la conexión y las migraciones 002 y 003.', 503);
        }
        if ($claim['action'] === 'busy') {
            JsonResponse::error('Este archivo ya se está procesando. Espera el resultado antes de reintentar.', 409);
        }
        $uid = (string)$claim['row']['import_uid'];
        $status = 'duplicate';
        $received = (int)$claim['row']['received_count'];
        if ($claim['action'] === 'new') {
            $historyId = (int)$claim['row']['id'];
            $meta = ['source_file' => $name, 'source_sha256' => $hash];
            try {
                $rows = SalesPendingParser::parseWorkbook($path, $extension, $type);
                $positiveInt = ['options' => ['min_range' => 1]];
                $maxRows = filter_var(envValue('INTEGRATION_MAX_ROWS'), FILTER_VALIDATE_INT, $positiveInt) ?: 200000;
                $maxAge = filter_var(envValue('INTEGRATION_MAX_REPORT_AGE_HOURS'), FILTER_VALIDATE_INT, $positiveInt) ?: 168;
                $validation = ReportPayloadValidator::validateManual($type, [
                    'file_name' => $name,
                    'sha256' => $hash,
                    'modified_at' => $_POST['modified_at'] ?? null,
                    'size_bytes' => $bytes,
                ], $rows, time(), $maxRows, $maxAge);
                $meta = $validation['meta'] + $meta;
                $received = $validation['received'];
                if (!$validation['valid']) {
                    $this->rejectUpload($db, $repository, $admin, $type, $historyId, $uid, $meta, $received,
                        $validation['rejected'] ?: $received, implode(' ', array_slice($validation['errors'], 0, 3)));
                }
                $result = $repository->import($type, $historyId, $meta, $validation['rows'], true);
                $status = $result['status'];
            } catch (SpreadsheetReadException) {
                $this->rejectUpload($db, $repository, $admin, $type, $historyId, $uid, $meta, 0, 0, 'No se pudo leer el Excel en el formato indicado.');
            } catch (\InvalidArgumentException $error) {
                $this->rejectUpload($db, $repository, $admin, $type, $historyId, $uid, $meta, 0, 0, $error->getMessage());
            } catch (\PDOException $error) {
                error_log("Carga manual {$type}: error MySQL (" . $error->getCode() . '): ' . $error->getMessage());
                $message = 'No se pudo importar el archivo porque MySQL no está disponible o rechazó la carga.';
                $this->finishAttempt($repository, $historyId, 'failed', $meta, $received, 0, $message);
                $this->auditUpload($db, $admin, $type, $uid, $name, 'failed', $received);
                JsonResponse::error($message, 503);
            } catch (\Throwable $error) {
                error_log("Carga manual {$type}: fallo de procesamiento (" . $error::class . ', ' . $error->getCode() . '): ' . $error->getMessage());
                $message = 'No se pudo completar la lectura o importación del reporte. Verifica el lector de Excel y el estado de MySQL.';
                $this->finishAttempt($repository, $historyId, 'failed', $meta, $received, 0, $message);
                $this->auditUpload($db, $admin, $type, $uid, $name, 'failed', $received);
                JsonResponse::error($message, 503);
            }
            if ($status === 'stale') {
                $this->auditUpload($db, $admin, $type, $uid, $name, $status, $received);
                JsonResponse::error($result['message'], 409);
            }
        }
        $this->auditUpload($db, $admin, $type, $uid, $name, $status, $received);
        try {
            $payload = match ($type) {
                'stock' => (new StagingRepository($reports))->stock(),
                'ordenes-compra' => $this->ocPayload($reports),
                'notas-venta' => $this->salesPayload($reports),
            };
            JsonResponse::send($payload + [
                'import' => ['id' => $uid, 'status' => $status, 'received' => $received],
            ]);
        } catch (\Throwable $error) {
            error_log("Carga manual {$type}: no se pudo leer el resultado confirmado (" . $error::class . ').');
            JsonResponse::error('La carga ya está registrada en MySQL, pero no se pudo mostrar. Usa Actualizar.', 503);
        }
    }

    private function rejectUpload(PDO $db, ReportImportRepository $repository, array $admin, string $type, int $historyId,
        string $uid, array $meta, int $received, int $rejected, string $reason): never
    {
        $this->finishAttempt($repository, $historyId, 'rejected', $meta, $received, $rejected, $reason);
        $this->auditUpload($db, $admin, $type, $uid, $meta['source_file'], 'rejected', $received);
        JsonResponse::error($reason . ' No se modificaron los datos vigentes.', 422);
    }

    private function finishAttempt(ReportImportRepository $repository, int $historyId, string $status,
        array $meta, int $received, int $rejected, string $reason): void
    {
        try {
            $repository->finishWithoutImport($historyId, $status, $meta, $received, $rejected, $reason);
        } catch (\PDOException $error) {
            error_log('Carga manual: no se pudo cerrar el historial (' . $error->getCode() . ').');
            JsonResponse::error('No se pudo registrar el resultado en el historial de importaciones.', 503);
        }
    }

    private function auditUpload(PDO $db, array $admin, string $type, string $uid, string $name, string $status, int $received): void
    {
        try {
            AuditLog::record($db, (int)$admin['id'], 'integration.manual.import', [
                'report_type' => $type, 'import_id' => $uid,
                'source_file' => $name, 'status' => $status, 'received' => $received,
            ]);
        } catch (\PDOException $error) {
            error_log("Auditoría de carga manual {$type}: " . $error->getCode());
        }
    }

    public function oc(PDO $db, array $admin): never
    {
        try {
            JsonResponse::send($this->ocPayload(reportsPdo($db), $admin));
        } catch (\Throwable $error) {
            JsonResponse::error('OC pendiente de integración. No hay una carga en el staging ni una ruta de archivos configurada.', 503);
        }
    }

    private function ocPayload(PDO $reports, ?array $admin = null): array
    {
        $entry = (new StagingRepository($reports))->ocPending();
        if (in_array($admin['role'] ?? '', ['Comercial', 'Logística'], true)) {
            // Comercial y Logística solo necesitan cantidades en tránsito; no se exponen montos ni contactos de proveedores.
            $entry['lines'] = array_map(
                static fn(array $line): array => array_diff_key($line, array_flip(['subtotal', 'contact', 'phone'])),
                $entry['lines']
            );
        }
        return [
                'meta'=>[
                    'source'=>$entry['source'], 'fileModified'=>$entry['fileModified'], 'readAt'=>$entry['readAt'],
                    'lineCount'=>count($entry['lines']), 'origin'=>$entry['origin'],
                    ...ReportFreshness::metadata('ordenes-compra', $entry['fileModified']),
                    'importId'=>$entry['importId'], 'issuedFrom'=>$entry['issuedFrom'], 'issuedTo'=>$entry['issuedTo'],
                ],
                'lines'=>$entry['lines'],
        ];
    }
}
