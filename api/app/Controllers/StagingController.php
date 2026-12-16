<?php
declare(strict_types=1);

namespace Vgv\Intranet\Controllers;

use PDO;
use Vgv\Intranet\Repositories\StagingRepository;
use Vgv\Intranet\Services\SalesPendingParser;
use Vgv\Intranet\Support\JsonResponse;

final class StagingController
{
    public function stock(PDO $db, array $admin): never
    {
        try {
            $staging = databasePdo([
                'STAGING_DB_HOST','STAGING_DB_PORT','STAGING_DB_NAME','STAGING_DB_USER','STAGING_DB_PASSWORD'
            ]);
            JsonResponse::send((new StagingRepository($staging))->stock());
        } catch (\Throwable $error) {
            error_log('Inventario staging: ' . $error->getMessage());
            JsonResponse::error('Inventario XAMPP no disponible. Verifica la conexión y que exista una importación confirmada.', 503);
        }
    }

    public function sales(PDO $db, array $admin): never
    {
        $manualDir = dirname(__DIR__, 2) . '/storage/manual-nv';
        $manualFile = $manualDir . '/latest.upload';
        $manualMeta = $manualDir . '/latest.json';
        if (is_file($manualMeta) && is_file($manualFile)) {
            try {
                $notes = SalesPendingParser::parseWorkbook($manualFile);
                $meta = json_decode((string)file_get_contents($manualMeta), true);
                $noteCount = count($notes);
                $lineCount = array_sum(array_map(fn($note) => count($note['lines']), $notes));
                $alertCount = 0;
                foreach ($notes as $note) foreach ($note['lines'] as $line) $alertCount += count($line['alerts']);
                JsonResponse::send([
                    'meta' => array_merge(is_array($meta) ? $meta : [], [
                        'noteCount'=>$noteCount, 'lineCount'=>$lineCount, 'alertCount'=>$alertCount,
                    ]),
                    'notes' => $notes,
                ]);
            } catch (\Throwable $error) {
                JsonResponse::error($error->getMessage(), 400);
            }
        }
        try {
            $staging = databasePdo([
                'STAGING_DB_HOST','STAGING_DB_PORT','STAGING_DB_NAME','STAGING_DB_USER','STAGING_DB_PASSWORD'
            ]);
            $entry = (new StagingRepository($staging))->salesPending();
            $notes = $entry['notes'];
            $lineCount = array_sum(array_map(fn($note) => count($note['lines']), $notes));
            $alertCount = 0;
            foreach ($notes as $note) foreach ($note['lines'] as $line) $alertCount += count($line['alerts']);
            JsonResponse::send([
                'meta' => [
                    'origin'=>$entry['origin'], 'source'=>$entry['source'], 'importId'=>$entry['importId'],
                    'issuedFrom'=>$entry['issuedFrom'], 'issuedTo'=>$entry['issuedTo'],
                    'fileModified'=>$entry['fileModified'], 'readAt'=>$entry['readAt'],
                    'noteCount'=>count($notes), 'lineCount'=>$lineCount, 'alertCount'=>$alertCount,
                ],
                'notes' => $notes,
            ]);
        } catch (\Throwable $error) {
            JsonResponse::error('No se pudieron cargar los pendientes desde el staging.', 503);
        }
    }

    public function refreshSales(PDO $db, array $admin): never
    {
        $manualDir = dirname(__DIR__, 2) . '/storage/manual-nv';
        @unlink($manualDir . '/latest.upload');
        @unlink($manualDir . '/latest.json');
        $this->sales($db, $admin);
    }

    public function uploadSales(PDO $db, array $admin): never
    {
        if (!isset($_FILES['file']) || !is_uploaded_file($_FILES['file']['tmp_name'])) {
            JsonResponse::error('No se recibió ningún archivo.', 400);
        }
        $name = basename((string)$_FILES['file']['name']);
        $extension = strtolower(pathinfo($name, PATHINFO_EXTENSION));
        if (!in_array($extension, ['csv','xls','xlsx'], true)) {
            JsonResponse::error('Formato no soportado. Usa CSV, XLS o XLSX.', 400);
        }
        if ((int)$_FILES['file']['size'] > 25 * 1024 * 1024) {
            JsonResponse::error('El archivo supera el límite de 25 MB.', 400);
        }
        $manualDir = dirname(__DIR__, 2) . '/storage/manual-nv';
        if (!is_dir($manualDir) && !mkdir($manualDir, 0700, true)) {
            JsonResponse::error('No se pudo preparar el almacenamiento temporal.', 500);
        }
        $target = $manualDir . '/latest.upload.' . $extension;
        $legacy = $manualDir . '/latest.upload';
        @unlink($legacy);
        if (!move_uploaded_file($_FILES['file']['tmp_name'], $target)) {
            JsonResponse::error('No se pudo guardar el archivo.', 500);
        }
        rename($target, $legacy);
        $notes = SalesPendingParser::parseWorkbook($legacy);
        $meta = [
            'origin'=>'archivo',
            'source'=>$name,
            'sourceFile'=>$name,
            'importId'=>null,
            'issuedFrom'=>null,
            'issuedTo'=>null,
            'fileModified'=>null,
            'readAt'=>gmdate('Y-m-d\TH:i:s\Z'),
            'noteCount'=>count($notes),
            'lineCount'=>array_sum(array_map(fn($note)=>count($note['lines']), $notes)),
        ];
        $alertCount = 0;
        foreach ($notes as $note) foreach ($note['lines'] as $line) $alertCount += count($line['alerts']);
        $meta['alertCount'] = $alertCount;
        file_put_contents($manualDir . '/latest.json', json_encode($meta, JSON_UNESCAPED_UNICODE), LOCK_EX);
        JsonResponse::send(['meta'=>$meta, 'notes'=>$notes]);
    }

    public function oc(PDO $db, array $admin): never
    {
        try {
            $staging = databasePdo([
                'STAGING_DB_HOST','STAGING_DB_PORT','STAGING_DB_NAME','STAGING_DB_USER','STAGING_DB_PASSWORD'
            ]);
            $entry = (new StagingRepository($staging))->ocPending();
            JsonResponse::send([
                'meta'=>[
                    'source'=>$entry['source'], 'fileModified'=>$entry['fileModified'], 'readAt'=>$entry['readAt'],
                    'lineCount'=>count($entry['lines']), 'stale'=>false, 'origin'=>$entry['origin'],
                    'importId'=>$entry['importId'], 'issuedFrom'=>$entry['issuedFrom'], 'issuedTo'=>$entry['issuedTo'],
                ],
                'lines'=>$entry['lines'],
            ]);
        } catch (\Throwable $error) {
            JsonResponse::error('OC pendiente de integración. No hay una carga en el staging ni una ruta de archivos configurada.', 503);
        }
    }
}
