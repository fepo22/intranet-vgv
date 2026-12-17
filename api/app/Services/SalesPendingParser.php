<?php
declare(strict_types=1);

namespace Vgv\Intranet\Services;

use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Shared\Date;

final class SalesPendingParser
{
    private const MONTHS = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
    private const MAX_CELLS = 200000;
    private const HEADERS = [
        'N° NOTA' => 'sale_note', 'FECHAEMI' => 'issued_on', 'CODIGO' => 'product_code',
        'ARTICULO' => 'product_name', 'CANTIDAD' => 'quantity', 'UMED' => 'unit',
        'CAN ENTREGADA' => 'delivered', 'CAN PENDIENTE' => 'pending', 'PVENTA' => 'unit_price',
        'MTO PENDTE' => 'pending_amount', 'RAZON SOCIAL' => 'customer_name', 'RUT' => 'customer_rut',
        'COD OBRA' => 'project_code', 'NOMBRE OBRA' => 'project_name', 'VENDEDOR' => 'seller_code',
        '#ORD COMPRA' => 'purchase_order', 'BODEGA' => 'warehouse', 'FECHA ENTREGA' => 'delivery_text',
    ];
    private const DECIMALS = ['quantity', 'delivered', 'pending', 'unit_price', 'pending_amount'];
    private const STOCK_HEADERS = [
        'BODEGA' => 'warehouse', 'CODIGO' => 'product_code', 'ARTICULO' => 'product_name',
        'STOCK' => 'quantity', 'UMED' => 'unit',
    ];
    private const OC_HEADERS = [
        'Nº ORDEN' => 'purchase_order', 'CODIGO' => 'product_code', 'ARTICULO' => 'product_name',
        'UM.' => 'unit', 'CAN PEDIDA' => 'ordered', 'CAN RECIBIDA' => 'received',
        'CAN SALDO' => 'pending', 'SUBTOTAL' => 'subtotal', 'PROVEEDOR' => 'supplier',
        'TELEFONO' => 'phone', 'CONTACTO' => 'contact', 'FECHA EMI' => 'issued_on',
    ];

    public static function fromRows(array $record, array $rows): array
    {
        if (!$rows || count($rows) !== (int)$record['row_count']) {
            throw new \RuntimeException('Los pendientes no coinciden con la última carga confirmada.');
        }
        $notes = [];
        $grouped = [];
        foreach ($rows as $row) {
            $nv = (string)$row['sale_note'];
            if ($nv === '') continue;
            $grouped[$nv][] = $row;
        }
        foreach ($grouped as $nv => $group) {
            $first = $group[0];
            $issueDate = self::toIso((string)$first['issued_on']);
            $merged = [];
            foreach ($group as $row) {
                $code = (string)$row['product_code'];
                if ($code === '') continue;
                if (!isset($merged[$code])) {
                    $merged[$code] = [
                        'code' => $code,
                        'product' => (string)$row['product_name'],
                        'unit' => (string)$row['unit'],
                        'orderedQty' => (float)$row['quantity'],
                        'deliveredQty' => (float)$row['delivered'],
                        'noteQty' => (float)$row['pending'],
                        'price' => (float)$row['unit_price'],
                        'pendingAmount' => (float)$row['pending_amount'],
                        'warehouse' => (string)$row['warehouse'],
                        'deliveryDate' => self::toIso((string)$row['delivery_text']),
                        'rawDelivery' => (string)$row['delivery_text'],
                        'repeats' => 1,
                    ];
                } else {
                    $merged[$code]['repeats']++;
                    $merged[$code]['orderedQty'] += (float)$row['quantity'];
                    $merged[$code]['deliveredQty'] += (float)$row['delivered'];
                    $merged[$code]['noteQty'] += (float)$row['pending'];
                    $merged[$code]['pendingAmount'] += (float)$row['pending_amount'];
                }
            }
            $lines = [];
            foreach (array_values($merged) as $index => $line) {
                $alerts = [];
                if ($line['deliveredQty'] < 0) $alerts[] = 'Cantidad entregada negativa (' . $line['deliveredQty'] . ')';
                $calculated = $line['orderedQty'] - $line['deliveredQty'];
                if ($line['noteQty'] != $calculated) $alerts[] = 'Pendiente informado (' . $line['noteQty'] . ') distinto de cantidad − entregada (' . $calculated . ')';
                if ($line['repeats'] > 1) $alerts[] = 'Artículo repetido en la NV: ' . $line['repeats'] . ' filas sumadas';
                if ($line['rawDelivery'] !== '' && !$line['deliveryDate']) $alerts[] = 'Fecha de entrega no interpretable (' . $line['rawDelivery'] . ')';
                if ($line['deliveryDate'] && $issueDate && $line['deliveryDate'] < $issueDate) $alerts[] = 'Fecha de entrega (' . $line['deliveryDate'] . ') anterior a la emisión';
                unset($line['repeats'], $line['rawDelivery']);
                $lines[] = array_merge(['id' => 'NVL-' . $nv . '-' . ($index + 1)], $line, ['alerts' => $alerts]);
            }
            $notes[] = [
                'id' => 'NV-' . $nv,
                'client' => (string)$first['customer_name'],
                'clientRut' => (string)$first['customer_rut'],
                'sellerCode' => (int)$first['seller_code'],
                'status' => 'Abierta',
                'date' => $issueDate ? self::label($issueDate) : '',
                'issueDate' => $issueDate,
                'site' => (string)$first['project_name'],
                'siteCode' => (int)$first['project_code'],
                'purchaseOrder' => (string)$first['purchase_order'],
                'lines' => $lines,
            ];
        }
        if (count($notes) !== (int)$record['note_count']) {
            throw new \RuntimeException('El número de notas no coincide con la carga confirmada.');
        }
        $fileModified = self::utcIso((string)$record['source_modified_at']);
        return [
            'notes' => $notes,
            'origin' => 'mysql',
            'source' => basename(str_replace('\\', '/', (string)$record['source_file'])),
            'importId' => (int)$record['id'],
            'issuedFrom' => $record['issued_from'],
            'issuedTo' => $record['issued_to'],
            'fileModified' => $fileModified,
            'readAt' => gmdate('Y-m-d\TH:i:s\Z'),
        ];
    }

    /** @return list<array<string, string>> */
    public static function parseWorkbook(string $path, string $extension, string $type = 'notas-venta'): array
    {
        $maxCells = $type === 'stock' ? 350000 : self::MAX_CELLS;
        if ($extension === 'csv') {
            $handle = fopen($path, 'rb');
            if ($handle === false) throw new \RuntimeException('No se pudo leer el archivo temporal.');
            $rows = [];
            $cells = 0;
            try {
                while (($row = fgetcsv($handle, null, ';', '"', '')) !== false) {
                    $cells += count($row);
                    if ($cells > $maxCells) self::tooLarge();
                    $rows[] = $row;
                }
                if (!feof($handle)) throw new \RuntimeException('No se pudo leer el CSV completo.');
            } finally {
                fclose($handle);
            }
            return self::parseMatrix($rows, $type);
        }
        if (!in_array($extension, ['xls', 'xlsx'], true)) {
            throw new \InvalidArgumentException('Formato no soportado. Usa CSV, XLS o XLSX.');
        }
        if ($extension === 'xls') {
            $signature = file_get_contents($path, false, null, 0, 8);
            if ($signature === false) throw new \RuntimeException('No se pudo leer el archivo temporal.');
            if ($signature !== "\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1") {
                throw new \InvalidArgumentException('Este XLS no tiene el formato de Excel compatible con el servidor. Ábrelo en Excel, guárdalo como XLSX y vuelve a cargarlo.');
            }
        }
        if (!class_exists(IOFactory::class) || ($extension === 'xlsx' && !class_exists(\ZipArchive::class))) {
            throw new \RuntimeException('Faltan las dependencias PHP para leer Excel.');
        }
        if ($extension === 'xlsx') self::checkZipSize($path);
        $reader = IOFactory::createReader($extension === 'xls' ? 'Xls' : 'Xlsx');
        $info = $reader->listWorksheetInfo($path)[0] ?? null;
        if ($info === null) throw new \InvalidArgumentException('El archivo Excel no contiene hojas.');
        if ($info['totalRows'] * $info['totalColumns'] > $maxCells) self::tooLarge();

        $reader->setReadDataOnly(true)->setReadEmptyCells(false)->setLoadSheetsOnly($info['worksheetName']);
        $workbook = $reader->load($path);
        try {
            return self::parseMatrix($workbook->getSheet(0)->toArray(null, false, false), $type);
        } finally {
            $workbook->disconnectWorksheets();
        }
    }

    private static function checkZipSize(string $path): void
    {
        $zip = new \ZipArchive();
        if ($zip->open($path, \ZipArchive::RDONLY) !== true) {
            throw new \InvalidArgumentException('El archivo XLSX no es válido.');
        }
        try {
            $bytes = 0;
            for ($i = 0; $i < $zip->numFiles; $i++) {
                $entry = $zip->statIndex($i);
                if ($entry === false) throw new \InvalidArgumentException('El archivo XLSX no es válido.');
                $bytes += $entry['size'];
                if ($bytes > 64 * 1024 * 1024) self::tooLarge();
            }
        } finally {
            $zip->close();
        }
    }

    private static function tooLarge(): never
    {
        throw new \InvalidArgumentException('El contenido del archivo supera el límite de procesamiento.');
    }

    /** @return list<array<string, string>> */
    public static function parseMatrix(array $matrix, string $type = 'notas-venta'): array
    {
        $fields = match ($type) {
            'stock' => self::STOCK_HEADERS,
            'ordenes-compra' => self::OC_HEADERS,
            'notas-venta' => self::HEADERS,
        };
        $decimals = $type === 'ordenes-compra' ? ['ordered', 'received', 'pending', 'subtotal'] : self::DECIMALS;
        $columns = [];
        $rows = [];
        foreach ($matrix as $index => $cells) {
            $values = array_map(static fn($cell): string => trim((string)$cell), $cells);
            if (!$columns) {
                if ($index >= 10) break;
                $headers = array_map(static fn(string $cell): string => mb_strtoupper($cell, 'UTF-8'), $values);
                $headers[0] = preg_replace('/^\xEF\xBB\xBF/', '', $headers[0] ?? '');
                if ($type === 'ordenes-compra') {
                    $headers = array_map(static fn(string $header): string => $header === 'N° ORDEN' ? 'Nº ORDEN' : $header, $headers);
                }
                if (array_diff_key($fields, array_flip($headers))) continue;
                foreach (array_count_values($headers) as $header => $count) {
                    if ($count > 1 && isset($fields[$header])) {
                        throw new \InvalidArgumentException('El informe contiene encabezados obligatorios duplicados.');
                    }
                }
                $columns = array_flip($headers);
                if ($type === 'ordenes-compra') {
                    $next = $columns['FECHA EMI'] + 1;
                    if (($headers[$next] ?? null) !== '' || ($headers[$next + 1] ?? null) !== '') {
                        throw new \InvalidArgumentException('El informe de OC debe traer cliente y bodega sin encabezado después de FECHA EMI.');
                    }
                    $columns += ['@cliente' => $next, '@bodega' => $next + 1];
                    $fields += ['@cliente' => 'customer_name', '@bodega' => 'warehouse'];
                }
                continue;
            }
            if ($values === array_fill(0, count($values), '')) continue;
            $row = [];
            foreach ($fields as $header => $field) {
                $column = $columns[$header];
                if (!array_key_exists($column, $values)) {
                    throw new \InvalidArgumentException('Fila ' . ($index + 1) . ': registro incompleto.');
                }
                $value = $values[$column];
                $raw = $cells[$column];
                if ($field === 'issued_on' || $field === 'delivery_text') {
                    if ((is_int($raw) || is_float($raw)) && $raw >= 1 && $raw <= 2958465) {
                        $value = Date::excelToDateTimeObject($raw)->format('Y-m-d');
                    } elseif (preg_match('/^\d{1,2}[-\/]\d{1,2}[-\/]\d{4}$/D', $value) === 1) {
                        $value = self::toIso($value);
                    }
                } elseif (in_array($field, $decimals, true)) {
                    if (is_float($raw) && stripos($value, 'e') !== false) {
                        $fixed = sprintf('%.6F', $raw);
                        if ((float)$fixed === $raw) $value = $fixed;
                    }
                    if (!str_contains($value, '.')) $value = str_replace(',', '.', $value);
                    if (str_starts_with($value, '+')) $value = substr($value, 1);
                }
                $row[$field] = $value;
            }
            $rut = '/^\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]$|^\d{1,9}-[\dkK]$/D';
            if ($type === 'notas-venta' && preg_match($rut, $row['customer_name']) && !preg_match($rut, $row['customer_rut'])) {
                [$row['customer_name'], $row['customer_rut']] = [$row['customer_rut'], $row['customer_name']];
            }
            $rows[] = $row;
        }
        if (!$columns) {
            throw new \InvalidArgumentException("No se encontraron las columnas del reporte seleccionado ({$type}).");
        }
        return $rows;
    }

    private static function toIso(string $value): string
    {
        $value = trim($value);
        if (preg_match('/^(\d{4})-(\d{2})-(\d{2})/', $value, $m)) return "{$m[1]}-{$m[2]}-{$m[3]}";
        if (preg_match('/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})$/', $value, $m)) return "{$m[3]}-" . str_pad($m[2],2,'0',STR_PAD_LEFT) . '-' . str_pad($m[1],2,'0',STR_PAD_LEFT);
        return '';
    }

    private static function utcIso(string $value): string
    {
        $timestamp = strtotime(str_replace(' ', 'T', $value) . 'Z');
        return $timestamp === false ? '' : gmdate('Y-m-d\TH:i:s\Z', $timestamp);
    }

    private static function label(string $iso): string
    {
        [$year,$month,$day] = explode('-', $iso);
        return ((int)$day) . ' ' . self::MONTHS[(int)$month - 1] . ' ' . $year;
    }
}
