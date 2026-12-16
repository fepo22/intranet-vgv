<?php
declare(strict_types=1);

namespace Vgv\Intranet\Services;

final class OcParser
{
    public static function fromRows(array $record, array $rows): array
    {
        if (!$rows || count($rows) !== (int)$record['row_count']) {
            throw new \RuntimeException('Las OC en tránsito no coinciden con la última carga confirmada.');
        }
        $orders = [];
        $lines = [];
        foreach ($rows as $row) {
            $orders[(string)$row['purchase_order']] = true;
            if ((float)$row['pending'] <= 0) continue;
            $lines[] = [
                'oc'=>(string)$row['purchase_order'],
                'code'=>(string)$row['product_code'],
                'product'=>(string)$row['product_name'],
                'unit'=>(string)$row['unit'],
                'ordered'=>(float)$row['ordered'],
                'received'=>(float)$row['received'],
                'pending'=>(float)$row['pending'],
                'subtotal'=>(float)$row['subtotal'],
                'supplier'=>(string)$row['supplier'],
                'contact'=>(string)$row['contact'],
                'phone'=>(string)$row['phone'],
                'issuedOn'=>(string)$row['issued_on'],
                'client'=>(string)$row['customer_name'],
                'warehouse'=>(string)$row['warehouse'],
            ];
        }
        if (count($orders) !== (int)$record['order_count']) {
            throw new \RuntimeException('El número de OC no coincide con la carga confirmada.');
        }
        return [
            'lines'=>$lines,
            'origin'=>'mysql',
            'source'=>basename(str_replace('\\','/',(string)$record['source_file'])),
            'importId'=>(int)$record['id'],
            'issuedFrom'=>$record['issued_from'],
            'issuedTo'=>$record['issued_to'],
            'fileModified'=>self::utcIso((string)$record['source_modified_at']),
            'readAt'=>gmdate('Y-m-d\TH:i:s\Z'),
        ];
    }

    private static function utcIso(string $value): string
    {
        $timestamp = strtotime(str_replace(' ', 'T', $value) . 'Z');
        return $timestamp === false ? '' : gmdate('Y-m-d\TH:i:s\Z', $timestamp);
    }
}
