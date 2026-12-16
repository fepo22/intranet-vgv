<?php
declare(strict_types=1);

namespace Vgv\Intranet\Services;

final class SalesPendingParser
{
    private const MONTHS = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];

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

    public static function parseWorkbook(string $path): array
    {
        $extension = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        if ($extension === 'csv') {
            $rows = [];
            if (($handle = fopen($path, 'rb')) !== false) {
                while (($row = fgetcsv($handle, 0, ';')) !== false) $rows[] = $row;
                fclose($handle);
            }
            return self::buildFromMatrix($rows);
        }
        if (class_exists('\\PhpOffice\\PhpSpreadsheet\\IOFactory')) {
            $sheet = \PhpOffice\PhpSpreadsheet\IOFactory::load($path)->getActiveSheet();
            return self::buildFromMatrix($sheet->toArray(null, true, true, false));
        }
        throw new \RuntimeException('No se pudo leer el archivo. Instala las dependencias PHP de Composer.');
    }

    public static function buildFromMatrix(array $allRows): array
    {
        $notes = [];
        $col = ['nv'=>0,'issue'=>1,'code'=>2,'product'=>3,'ordered'=>4,'unit'=>5,'delivered'=>6,'pending'=>7,'price'=>8,'amount'=>9,'client'=>10,'rut'=>11,'siteCode'=>12,'site'=>13,'seller'=>14,'po'=>15,'warehouse'=>16,'delivery'=>17];
        $grouped = [];
        foreach ($allRows as $row) {
            $nv = trim((string)($row[$col['nv']] ?? ''));
            $code = trim((string)($row[$col['code']] ?? ''));
            if (!preg_match('/^\d+$/', $nv) || $code === '') continue;
            $client = trim((string)($row[$col['client']] ?? ''));
            $rut = trim((string)($row[$col['rut']] ?? ''));
            if (preg_match('/^\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]$/', $client) && !preg_match('/^\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]$/', $rut)) {
                [$client, $rut] = [$rut, $client];
            }
            $row['_client'] = $client;
            $row['_rut'] = $rut;
            $grouped[$nv][] = $row;
        }
        if (!$grouped) throw new \RuntimeException('El archivo no contiene filas de artículos pendientes con el formato esperado.');
        foreach ($grouped as $nv => $group) {
            $first = $group[0];
            $issueDate = self::toIso((string)($first[$col['issue']] ?? ''));
            $merged = [];
            foreach ($group as $row) {
                $code = trim((string)($row[$col['code']] ?? ''));
                $num = static fn($value) => is_numeric(str_replace(',', '.', (string)$value)) ? (float)str_replace(',', '.', (string)$value) : 0.0;
                if (!isset($merged[$code])) {
                    $merged[$code] = [
                        'code'=>$code, 'product'=>trim((string)($row[$col['product']] ?? '')), 'unit'=>trim((string)($row[$col['unit']] ?? '')),
                        'orderedQty'=>$num($row[$col['ordered']] ?? 0), 'deliveredQty'=>$num($row[$col['delivered']] ?? 0),
                        'noteQty'=>$num($row[$col['pending']] ?? 0), 'price'=>$num($row[$col['price']] ?? 0),
                        'pendingAmount'=>$num($row[$col['amount']] ?? 0), 'warehouse'=>trim((string)($row[$col['warehouse']] ?? '')),
                        'deliveryDate'=>self::toIso((string)($row[$col['delivery']] ?? '')), 'rawDelivery'=>trim((string)($row[$col['delivery']] ?? '')), 'repeats'=>1,
                    ];
                } else {
                    $merged[$code]['repeats']++;
                    $merged[$code]['orderedQty'] += $num($row[$col['ordered']] ?? 0);
                    $merged[$code]['deliveredQty'] += $num($row[$col['delivered']] ?? 0);
                    $merged[$code]['noteQty'] += $num($row[$col['pending']] ?? 0);
                    $merged[$code]['pendingAmount'] += $num($row[$col['amount']] ?? 0);
                }
            }
            $lines = [];
            foreach (array_values($merged) as $index => $line) {
                $alerts = [];
                if ($line['deliveredQty'] < 0) $alerts[] = 'Cantidad entregada negativa (' . $line['deliveredQty'] . ')';
                $calculated = $line['orderedQty'] - $line['deliveredQty'];
                if ($line['noteQty'] != $calculated) $alerts[] = 'Pendiente informado (' . $line['noteQty'] . ') distinto de cantidad − entregada (' . $calculated . ')';
                if ($line['repeats'] > 1) $alerts[] = 'Artículo repetido en la NV: ' . $line['repeats'] . ' filas sumadas';
                if ($line['rawDelivery'] && !$line['deliveryDate']) $alerts[] = 'Fecha de entrega no interpretable (' . $line['rawDelivery'] . ')';
                if ($line['deliveryDate'] && $issueDate && $line['deliveryDate'] < $issueDate) $alerts[] = 'Fecha de entrega (' . $line['deliveryDate'] . ') anterior a la emisión';
                unset($line['repeats'], $line['rawDelivery']);
                $lines[] = array_merge(['id'=>'NVL-'.$nv.'-'.($index+1)], $line, ['alerts'=>$alerts]);
            }
            $notes[] = [
                'id'=>'NV-'.$nv, 'client'=>(string)$first['_client'], 'clientRut'=>(string)$first['_rut'],
                'sellerCode'=>(int)($first[$col['seller']] ?? 0), 'status'=>'Abierta',
                'date'=>$issueDate ? self::label($issueDate) : '', 'issueDate'=>$issueDate,
                'site'=>trim((string)($first[$col['site']] ?? '')), 'siteCode'=>(int)($first[$col['siteCode']] ?? 0),
                'purchaseOrder'=>trim((string)($first[$col['po']] ?? '')), 'lines'=>$lines,
            ];
        }
        return $notes;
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
