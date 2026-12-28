<?php
declare(strict_types=1);

namespace Vgv\Intranet\Controllers;

use PDO;
use Vgv\Intranet\Services\TollConsolidadoParser;
use Vgv\Intranet\Support\JsonResponse;

final class TollController
{
    public function list(PDO $db): never
    {
        $pdo = reportsPdo($db);
        $meta = $pdo->query(
            'SELECT id, source_file, imported_at, row_count, plate_count, period_from, period_to
             FROM toll_imports ORDER BY id DESC LIMIT 1'
        )->fetch(PDO::FETCH_ASSOC) ?: null;
        $rows = [];
        if ($meta) {
            $stmt = $pdo->prepare(
                'SELECT highway, plate, toll_date, toll_month, amount, toll_hour, toll_point, vehicle_class
                 FROM toll_current WHERE import_id = ? ORDER BY toll_date IS NULL, toll_date DESC, plate, id'
            );
            $stmt->execute([(int)$meta['id']]);
            $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        }
        JsonResponse::send(['meta' => $meta, 'rows' => $rows]);
    }

    public function upload(PDO $db, array $admin): never
    {
        $file = $_FILES['file'] ?? [];
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            JsonResponse::error('No se recibió un archivo válido.', 400);
        }
        $path = (string)($file['tmp_name'] ?? '');
        $name = basename(str_replace('\\', '/', (string)($file['name'] ?? '')));
        $bytes = (int)($file['size'] ?? 0);
        if ($path === '' || $bytes < 1 || !is_uploaded_file($path)) {
            JsonResponse::error('No se recibió un archivo completo.', 400);
        }
        if ($bytes > 25 * 1024 * 1024) JsonResponse::error('El archivo supera el límite de 25 MB.', 413);
        $extension = strtolower(pathinfo($name, PATHINFO_EXTENSION));
        if (!in_array($extension, ['xls', 'xlsx'], true)) {
            JsonResponse::error('Formato no soportado. Usa XLS o XLSX.', 415);
        }
        try {
            $rows = TollConsolidadoParser::parse($path, $extension);
        } catch (\Throwable $error) {
            JsonResponse::error($error->getMessage(), 422);
        }
        $hash = hash_file('sha256', $path);
        if (!is_string($hash)) JsonResponse::error('No se pudo verificar el archivo.', 500);
        $pdo = reportsPdo($db);
        $exists = $pdo->prepare('SELECT id FROM toll_imports WHERE source_sha256 = ? LIMIT 1');
        $exists->execute([$hash]);
        if ($exists->fetchColumn()) {
            JsonResponse::send($this->payloadAfterUpload($pdo, $name));
        }
        $dates = array_values(array_filter(array_column($rows, 'date')));
        sort($dates);
        $periodFrom = $dates ? $dates[0] : null;
        $periodTo = $dates ? $dates[count($dates) - 1] : null;
        $plates = array_unique(array_column($rows, 'plate'));
        try {
            $pdo->beginTransaction();
            $stmt = $pdo->prepare(
                'INSERT INTO toll_imports
                 (source_file, source_sha256, imported_at, row_count, plate_count, period_from, period_to)
                 VALUES (?, ?, UTC_TIMESTAMP(6), ?, ?, ?, ?)'
            );
            $stmt->execute([$name, $hash, count($rows), count($plates), $periodFrom, $periodTo]);
            $importId = (int)$pdo->lastInsertId();
            $insert = $pdo->prepare(
                'INSERT INTO toll_current
                 (highway, plate, toll_date, toll_month, amount, toll_hour, toll_point, vehicle_class, import_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            foreach ($rows as $row) {
                $insert->execute([
                    $row['highway'], $row['plate'], $row['date'], $row['month'], $row['amount'],
                    $row['hour'], $row['point'], $row['class'], $importId,
                ]);
            }
            $pdo->exec('DELETE tc FROM toll_current tc JOIN toll_imports ti ON ti.id = tc.import_id WHERE tc.import_id <> ' . $importId);
            $pdo->exec('DELETE FROM toll_imports WHERE id <> ' . $importId);
            $pdo->commit();
        } catch (\Throwable $error) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            JsonResponse::error('No se pudo guardar el consolidado en MySQL.', 500);
        }
        JsonResponse::send($this->payloadAfterUpload($pdo, $name));
    }

    private function payloadAfterUpload(PDO $pdo, string $name): array
    {
        $meta = $pdo->query(
            'SELECT id, source_file, imported_at, row_count, plate_count, period_from, period_to
             FROM toll_imports ORDER BY id DESC LIMIT 1'
        )->fetch(PDO::FETCH_ASSOC) ?: null;
        $rows = [];
        if ($meta) {
            $stmt = $pdo->prepare(
                'SELECT highway, plate, toll_date, toll_month, amount, toll_hour, toll_point, vehicle_class
                 FROM toll_current WHERE import_id = ? ORDER BY toll_date IS NULL, toll_date DESC, plate, id'
            );
            $stmt->execute([(int)$meta['id']]);
            $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        }
        return ['meta' => $meta, 'rows' => $rows];
    }
}
