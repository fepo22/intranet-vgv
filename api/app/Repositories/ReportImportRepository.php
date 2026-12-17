<?php
declare(strict_types=1);

namespace Vgv\Intranet\Repositories;

use PDO;
use Vgv\Intranet\Services\ReportPayloadValidator;
use Vgv\Intranet\Support\ReportFreshness;

/**
 * Persistencia de reportes recibidos desde el extractor.
 * Conserva la semántica de los importadores Python: snapshot completo por tipo,
 * cabecera *_imports + reemplazo de *_current en una sola transacción.
 */
final class ReportImportRepository
{
    private const STALE_PROCESSING_MINUTES = 10;
    private const CHUNK = 500;

    private const TABLES = [
        'stock' => [
            'imports' => 'stock_imports',
            'current' => 'stock_current',
            'count_column' => 'warehouse_count',
            'count_field' => 'warehouse',
            'key' => ['warehouse', 'product_code'],
            'order' => 'warehouse, product_code',
        ],
        'notas-venta' => [
            'imports' => 'sales_pending_imports',
            'current' => 'sales_pending_current',
            'count_column' => 'note_count',
            'count_field' => 'sale_note',
            'key' => ['sale_note', 'product_code'],
            'order' => 'id',
        ],
        'ordenes-compra' => [
            'imports' => 'purchase_pending_imports',
            'current' => 'purchase_pending_current',
            'count_column' => 'order_count',
            'count_field' => 'purchase_order',
            'key' => ['purchase_order', 'product_code'],
            'order' => 'id',
        ],
    ];

    public function __construct(private PDO $db)
    {
    }

    /**
     * Reserva la clave de idempotencia.
     * @return array{action: 'new'|'replay'|'busy', row: array}
     */
    public function claim(?int $clientId, string $type, string $key, int $bytes, string $ip): array
    {
        $existing = $this->findByKey($key);
        if ($existing) {
            if ((string)$existing['report_type'] !== $type) {
                return ['action' => 'busy', 'row' => $existing];
            }
            if (in_array($existing['status'], ['imported', 'duplicate'], true)) {
                return ['action' => 'replay', 'row' => $existing];
            }
            if ($existing['status'] === 'processing' && !$existing['processing_expired']) {
                return ['action' => 'busy', 'row' => $existing];
            }
            // Intento previo fallido o abandonado: se conserva en el historial y se libera la clave.
            $this->db->prepare(
                "UPDATE apptms_integration_imports
                 SET idempotency_key = NULL,
                     status = IF(status = 'processing', 'failed', status),
                     error_message = IF(status = 'processing', 'Procesamiento interrumpido; reemplazado por un reintento.', error_message),
                     completed_at = COALESCE(completed_at, UTC_TIMESTAMP(6))
                 WHERE id = ? AND idempotency_key = ?"
            )->execute([(int)$existing['id'], $key]);
        }
        $uid = self::uuid();
        try {
            $this->db->prepare(
                "INSERT INTO apptms_integration_imports
                 (import_uid, idempotency_key, attempt_key, client_id, report_type, received_at, status, request_bytes, client_ip)
                 VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(6), 'processing', ?, ?)"
            )->execute([$uid, $key, $key, $clientId, $type, $bytes, $ip]);
        } catch (\PDOException $error) {
            if ($error->getCode() === '23000') {
                $row = $this->findByKey($key);
                return ['action' => $row && in_array($row['status'], ['imported', 'duplicate'], true) ? 'replay' : 'busy', 'row' => $row ?: []];
            }
            throw $error;
        }
        return ['action' => 'new', 'row' => $this->findByUid($uid) ?? []];
    }

    /** Guarda el resultado de un intento que no llegó a importar datos. */
    public function finishWithoutImport(int $historyId, string $status, array $meta, int $received, int $rejected, string $message): void
    {
        $this->db->prepare(
            'UPDATE apptms_integration_imports
             SET status = ?, extraction_id = ?, source_file = ?, source_sha256 = ?, source_modified_at = ?, extracted_at = ?,
                 issued_from = ?, issued_to = ?, received_count = ?, rejected_count = ?, error_message = ?,
                 completed_at = UTC_TIMESTAMP(6)
             WHERE id = ?'
        )->execute([
            $status,
            $meta['extraction_id'] ?? null,
            $meta['source_file'] ?? null,
            $meta['source_sha256'] ?? null,
            $meta['source_modified_at'] ?? null,
            $meta['extracted_at'] ?? null,
            $meta['issued_from'] ?? null,
            $meta['issued_to'] ?? null,
            $received,
            $rejected,
            self::truncate($message, 1000),
            $historyId,
        ]);
    }

    /**
     * Importa un snapshot validado.
     * @param list<list<string>> $rows filas normalizadas en el orden de ReportPayloadValidator::REPORTS[$type]['fields']
     * @return array{status: 'imported'|'duplicate'|'stale', inserted: int, updated: int, unchanged: int, removed: int, data_import_id: ?int, message: ?string}
     */
    public function import(string $type, int $historyId, array $meta, array $rows, bool $duplicateByContent = false): array
    {
        $table = self::TABLES[$type];
        $fields = array_keys(ReportPayloadValidator::REPORTS[$type]['fields']);
        $lockName = 'vgv_extractor_import_' . $type;
        $lock = $this->db->prepare('SELECT GET_LOCK(?, 30)');
        $lock->execute([$lockName]);
        if ((int)$lock->fetchColumn() !== 1) {
            throw new \RuntimeException('Otra importación del mismo reporte sigue en curso.');
        }
        try {
            $this->db->beginTransaction();
            $previous = $this->db->query(
                "SELECT id, source_sha256, source_modified_at FROM {$table['imports']} ORDER BY id DESC LIMIT 1 FOR UPDATE"
            )->fetch();
            if ($previous && $previous['source_sha256'] === $meta['source_sha256']
                && ($duplicateByContent || self::sameTimestamp((string)$previous['source_modified_at'], $meta['source_modified_at']))) {
                $this->complete($historyId, 'duplicate', $meta, count($rows), 0, 0, 0, (int)$previous['id'], 'Archivo ya importado; no se duplicaron registros.');
                $this->db->commit();
                return ['status' => 'duplicate', 'inserted' => 0, 'updated' => 0, 'unchanged' => count($rows), 'removed' => 0, 'data_import_id' => (int)$previous['id'], 'message' => null];
            }
            if ($previous && strcmp(self::padMicros((string)$previous['source_modified_at']), $meta['source_modified_at']) >= 0) {
                $this->db->rollBack();
                $message = 'El archivo no es más reciente que el último importado; no se reemplazaron datos.';
                $this->finishWithoutImport($historyId, 'stale', $meta, count($rows), 0, $message);
                return ['status' => 'stale', 'inserted' => 0, 'updated' => 0, 'unchanged' => 0, 'removed' => 0, 'data_import_id' => null, 'message' => $message];
            }

            $diff = $this->diff($table, $fields, $rows);
            $countIndex = array_search($table['count_field'], $fields, true);
            $distinct = count(array_unique(array_column($rows, $countIndex)));
            $headerColumns = ['source_file', 'source_sha256', 'source_modified_at', 'imported_at', 'row_count', $table['count_column']];
            $headerValues = [$meta['source_file'], $meta['source_sha256'], $meta['source_modified_at'], count($rows), $distinct];
            if ($type !== 'stock') {
                array_splice($headerColumns, 4, 0, ['issued_from', 'issued_to']);
                array_splice($headerValues, 3, 0, [$meta['issued_from'], $meta['issued_to']]);
            }
            $placeholders = implode(', ', array_map(
                static fn(string $column): string => $column === 'imported_at' ? 'UTC_TIMESTAMP(6)' : '?',
                $headerColumns
            ));
            $this->db->prepare("INSERT INTO {$table['imports']} (" . implode(', ', $headerColumns) . ") VALUES ({$placeholders})")
                ->execute($headerValues);
            $dataImportId = (int)$this->db->lastInsertId();

            $this->db->exec("DELETE FROM {$table['current']}");
            $columns = implode(', ', [...$fields, 'import_id']);
            $rowPlaceholder = '(' . implode(', ', array_fill(0, count($fields) + 1, '?')) . ')';
            foreach (array_chunk($rows, self::CHUNK) as $chunk) {
                $values = [];
                foreach ($chunk as $row) {
                    array_push($values, ...$row);
                    $values[] = $dataImportId;
                }
                $sql = "INSERT INTO {$table['current']} ({$columns}) VALUES " . implode(', ', array_fill(0, count($chunk), $rowPlaceholder));
                $this->db->prepare($sql)->execute($values);
            }
            $actual = (int)$this->db->query("SELECT COUNT(*) FROM {$table['current']}")->fetchColumn();
            if ($actual !== count($rows)) {
                throw new \RuntimeException('El recuento en MySQL no coincide con el reporte; se revierte la carga.');
            }
            $this->complete($historyId, 'imported', $meta, count($rows), $diff['inserted'], $diff['updated'], $diff['removed'], $dataImportId, null);
            $this->db->commit();
            return ['status' => 'imported', ...$diff, 'data_import_id' => $dataImportId, 'message' => null];
        } catch (\Throwable $error) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            throw $error;
        } finally {
            $this->db->prepare('SELECT RELEASE_LOCK(?)')->execute([$lockName]);
        }
    }

    /** Historial de intentos, más reciente primero. */
    public function history(?string $type, int $limit): array
    {
        $sql = 'SELECT i.import_uid, i.report_type, i.extraction_id, i.source_file, i.source_modified_at, i.extracted_at,
                       i.received_at, i.completed_at, i.issued_from, i.issued_to, i.received_count, i.inserted_count,
                       i.updated_count, i.removed_count, i.rejected_count, i.status, i.data_import_id, i.error_message,
                       c.name AS client_name
                FROM apptms_integration_imports i
                LEFT JOIN apptms_integration_clients c ON c.id = i.client_id';
        $params = [];
        if ($type !== null) {
            $sql .= ' WHERE i.report_type = ?';
            $params[] = $type;
        }
        $sql .= ' ORDER BY i.id DESC LIMIT ' . max(1, min(200, $limit));
        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        return array_map([self::class, 'formatHistory'], $stmt->fetchAll());
    }

    /** Último intento y última importación confirmada por tipo. */
    public function summary(): array
    {
        $result = [];
        foreach (array_keys(self::TABLES) as $type) {
            $last = $this->db->prepare('SELECT * FROM apptms_integration_imports WHERE report_type = ? ORDER BY id DESC LIMIT 1');
            $last->execute([$type]);
            $ok = $this->db->prepare(
                "SELECT * FROM apptms_integration_imports WHERE report_type = ? AND status IN ('imported', 'duplicate') ORDER BY id DESC LIMIT 1"
            );
            $ok->execute([$type]);
            $imported = $this->db->prepare(
                "SELECT * FROM apptms_integration_imports WHERE report_type = ? AND status = 'imported' ORDER BY id DESC LIMIT 1"
            );
            $imported->execute([$type]);
            $lastRow = $last->fetch();
            $okRow = $ok->fetch();
            $importedRow = $imported->fetch();
            $lastSuccess = $okRow ? self::formatHistory($okRow) : null;
            $result[$type] = [
                'lastAttempt' => $lastRow ? self::formatHistory($lastRow) : null,
                'lastSuccess' => $lastSuccess,
                ...ReportFreshness::metadata($type, $lastSuccess['fileModified'] ?? null),
                'lastImport' => $importedRow ? self::formatHistory($importedRow) : null,
            ];
        }
        return $result;
    }

    private function complete(int $historyId, string $status, array $meta, int $received, int $inserted, int $updated, int $removed, int $dataImportId, ?string $message): void
    {
        $this->db->prepare(
            'UPDATE apptms_integration_imports
             SET status = ?, extraction_id = ?, source_file = ?, source_sha256 = ?, source_modified_at = ?, extracted_at = ?,
                 issued_from = ?, issued_to = ?, received_count = ?, inserted_count = ?, updated_count = ?, removed_count = ?,
                 rejected_count = 0, data_import_id = ?, error_message = ?, completed_at = UTC_TIMESTAMP(6)
             WHERE id = ?'
        )->execute([
            $status, $meta['extraction_id'], $meta['source_file'], $meta['source_sha256'], $meta['source_modified_at'],
            $meta['extracted_at'], $meta['issued_from'], $meta['issued_to'], $received, $inserted, $updated, $removed,
            $dataImportId, $message, $historyId,
        ]);
    }

    /**
     * Compara contra la carga vigente usando la clave natural del reporte (multiconjunto para NV/OC).
     * @return array{inserted: int, updated: int, unchanged: int, removed: int}
     */
    private function diff(array $table, array $fields, array $rows): array
    {
        $keyIndexes = array_map(static fn(string $field): int => (int)array_search($field, $fields, true), $table['key']);
        $previous = [];
        $previousCount = 0;
        $stmt = $this->db->query('SELECT ' . implode(', ', $fields) . " FROM {$table['current']}");
        while ($row = $stmt->fetch(PDO::FETCH_NUM)) {
            $row = array_map('strval', $row);
            $key = implode("\x1F", array_map(static fn(int $i): string => $row[$i], $keyIndexes));
            $hash = hash('sha1', implode("\x1F", $row));
            $previous[$key][$hash] = ($previous[$key][$hash] ?? 0) + 1;
            $previousCount++;
        }
        $inserted = $updated = $unchanged = 0;
        $pending = [];
        foreach ($rows as $row) {
            $key = implode("\x1F", array_map(static fn(int $i): string => (string)$row[$i], $keyIndexes));
            $hash = hash('sha1', implode("\x1F", array_map('strval', $row)));
            if (!empty($previous[$key][$hash])) {
                $previous[$key][$hash]--;
                $unchanged++;
            } else {
                $pending[] = $key;
            }
        }
        foreach ($pending as $key) {
            $available = array_filter($previous[$key] ?? []);
            if ($available) {
                $previous[$key][array_key_first($available)]--;
                $updated++;
            } else {
                $inserted++;
            }
        }
        $removed = $previousCount - $unchanged - $updated;
        return ['inserted' => $inserted, 'updated' => $updated, 'unchanged' => $unchanged, 'removed' => $removed];
    }

    private function findByKey(string $key): ?array
    {
        $stmt = $this->db->prepare(
            'SELECT *, received_at < DATE_SUB(UTC_TIMESTAMP(6), INTERVAL ' . self::STALE_PROCESSING_MINUTES . ' MINUTE) AS processing_expired
             FROM apptms_integration_imports WHERE idempotency_key = ? LIMIT 1'
        );
        $stmt->execute([$key]);
        $row = $stmt->fetch();
        if (!$row) return null;
        $row['processing_expired'] = (bool)$row['processing_expired'];
        return $row;
    }

    private function findByUid(string $uid): ?array
    {
        $stmt = $this->db->prepare('SELECT * FROM apptms_integration_imports WHERE import_uid = ? LIMIT 1');
        $stmt->execute([$uid]);
        return $stmt->fetch() ?: null;
    }

    public static function formatHistory(array $row): array
    {
        $iso = static function (mixed $value): ?string {
            if ($value === null || $value === '') return null;
            $time = strtotime(str_replace(' ', 'T', (string)$value) . 'Z');
            return $time === false ? null : gmdate('Y-m-d\TH:i:s\Z', $time);
        };
        return [
            'importId' => (string)$row['import_uid'],
            'reportType' => (string)$row['report_type'],
            'extractionId' => $row['extraction_id'] ?? null,
            'sourceFile' => $row['source_file'] ?? null,
            'fileModified' => $iso($row['source_modified_at'] ?? null),
            'extractedAt' => $iso($row['extracted_at'] ?? null),
            'receivedAt' => $iso($row['received_at'] ?? null),
            'completedAt' => $iso($row['completed_at'] ?? null),
            'issuedFrom' => $row['issued_from'] ?? null,
            'issuedTo' => $row['issued_to'] ?? null,
            'received' => (int)($row['received_count'] ?? 0),
            'inserted' => (int)($row['inserted_count'] ?? 0),
            'updated' => (int)($row['updated_count'] ?? 0),
            'removed' => (int)($row['removed_count'] ?? 0),
            'rejected' => (int)($row['rejected_count'] ?? 0),
            'status' => (string)$row['status'],
            'dataImportId' => isset($row['data_import_id']) ? (int)$row['data_import_id'] : null,
            'error' => $row['error_message'] ?? null,
            'client' => $row['client_name'] ?? null,
        ];
    }

    private static function truncate(string $value, int $length): string
    {
        return preg_match('/^.{0,' . $length . '}/su', $value, $match) === 1 ? $match[0] : substr($value, 0, $length);
    }

    private static function padMicros(string $value): string
    {
        return str_contains($value, '.') ? str_pad($value, 26, '0') : $value . '.000000';
    }

    private static function sameTimestamp(string $stored, string $incoming): bool
    {
        return self::padMicros($stored) === $incoming;
    }

    private static function uuid(): string
    {
        $bytes = random_bytes(16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
        $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
    }
}
