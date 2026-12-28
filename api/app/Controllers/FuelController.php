<?php
declare(strict_types=1);

namespace Vgv\Intranet\Controllers;

use PDO;
use Vgv\Intranet\Services\FuelConsolidadoParser;
use Vgv\Intranet\Support\JsonResponse;

final class FuelController
{
    public function list(PDO $db): never
    {
        $pdo = reportsPdo($db);
        $meta = $pdo->query(
            'SELECT id, source_file, imported_at, row_count, plate_count, period_from, period_to
             FROM fuel_imports ORDER BY id DESC LIMIT 1'
        )->fetch(PDO::FETCH_ASSOC) ?: null;
        $rows = [];
        if ($meta) {
            $stmt = $pdo->prepare(
                'SELECT plate, fuel_month, amount
                 FROM fuel_current WHERE import_id = ? ORDER BY fuel_month, plate'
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
        if ($path === '' || $bytes < 1 || !is_uploaded_file($path)) JsonResponse::error('No se recibió un archivo completo.', 400);
        if ($bytes > 25 * 1024 * 1024) JsonResponse::error('El archivo supera el límite de 25 MB.', 413);
        $extension = strtolower(pathinfo($name, PATHINFO_EXTENSION));
        try {
            $rows = FuelConsolidadoParser::parse($path, $extension);
        } catch (\Throwable $error) {
            JsonResponse::error($error->getMessage(), 422);
        }
        $hash = hash_file('sha256', $path);
        if (!is_string($hash)) JsonResponse::error('No se pudo verificar el archivo.', 500);
        $pdo = reportsPdo($db);
        $exists = $pdo->prepare('SELECT id FROM fuel_imports WHERE source_sha256 = ? LIMIT 1');
        $exists->execute([$hash]);
        if ($exists->fetchColumn()) JsonResponse::send($this->payloadAfterUpload($pdo, $name));

        $months = array_values(array_unique(array_column($rows, 'month')));
        sort($months);
        $plates = array_values(array_unique(array_column($rows, 'plate')));
        try {
            $pdo->beginTransaction();
            $stmt = $pdo->prepare(
                'INSERT INTO fuel_imports
                 (source_file, source_sha256, imported_at, row_count, plate_count, period_from, period_to)
                 VALUES (?, ?, UTC_TIMESTAMP(6), ?, ?, ?, ?)'
            );
            $stmt->execute([
                $name,
                $hash,
                count($rows),
                count($plates),
                $months ? $months[0] . '-01' : null,
                $months ? $months[count($months) - 1] . '-01' : null,
            ]);
            $importId = (int)$pdo->lastInsertId();
            $insert = $pdo->prepare(
                'INSERT INTO fuel_current (plate, fuel_month, amount, import_id)
                 VALUES (?, ?, ?, ?)'
            );
            foreach ($rows as $row) $insert->execute([$row['plate'], $row['month'], $row['amount'], $importId]);
            $pdo->exec('DELETE fc FROM fuel_current fc JOIN fuel_imports fi ON fi.id = fc.import_id WHERE fc.import_id <> ' . $importId);
            $pdo->exec('DELETE FROM fuel_imports WHERE id <> ' . $importId);
            $pdo->commit();
        } catch (\Throwable $error) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            JsonResponse::error('No se pudo guardar el combustible en MySQL.', 500);
        }
        JsonResponse::send($this->payloadAfterUpload($pdo, $name));
    }

    private function payloadAfterUpload(PDO $pdo, string $name): array
    {
        $meta = $pdo->query(
            'SELECT id, source_file, imported_at, row_count, plate_count, period_from, period_to
             FROM fuel_imports ORDER BY id DESC LIMIT 1'
        )->fetch(PDO::FETCH_ASSOC) ?: null;
        $rows = [];
        if ($meta) {
            $stmt = $pdo->prepare(
                'SELECT plate, fuel_month, amount FROM fuel_current WHERE import_id = ? ORDER BY fuel_month, plate'
            );
            $stmt->execute([(int)$meta['id']]);
            $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        }
        return ['meta' => $meta, 'rows' => $rows];
    }
}
