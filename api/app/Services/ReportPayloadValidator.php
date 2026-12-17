<?php
declare(strict_types=1);

namespace Vgv\Intranet\Services;

/**
 * Valida y normaliza los reportes enviados por el extractor.
 * Los campos y límites replican los importadores Python y las columnas MySQL existentes.
 */
final class ReportPayloadValidator
{
    public const SCHEMA_VERSION = 1;
    private const MAX_ERRORS = 50;
    private const CLOCK_SKEW_SECONDS = 300;

    /** Definición por tipo: archivo esperado, tabla, columnas (orden de inserción) y tipo de cada campo. */
    public const REPORTS = [
        'stock' => [
            'file_prefix' => 'Articulos_por_Bodegas_',
            'dated' => false,
            'fields' => [
                'warehouse' => ['text', 1, 80],
                'product_code' => ['text', 1, 120],
                'product_name' => ['text', 1, 1000],
                'unit' => ['text', 0, 80],
                'quantity' => ['decimal'],
            ],
        ],
        'notas-venta' => [
            'file_prefix' => 'Articulos_Pendientes_con_Notas_de_Ventas_',
            'dated' => true,
            'fields' => [
                'sale_note' => ['integer'],
                'issued_on' => ['date'],
                'product_code' => ['text', 1, 120],
                'product_name' => ['text', 1, 1000],
                'unit' => ['text', 0, 80],
                'quantity' => ['decimal'],
                'delivered' => ['decimal'],
                'pending' => ['decimal'],
                'unit_price' => ['decimal'],
                'pending_amount' => ['decimal'],
                'customer_rut' => ['text', 0, 20],
                'customer_name' => ['text', 0, 255],
                'project_code' => ['text', 0, 40],
                'project_name' => ['text', 0, 255],
                'seller_code' => ['text', 0, 40],
                'purchase_order' => ['text', 0, 80],
                'warehouse' => ['text', 0, 80],
                'delivery_text' => ['text', 0, 80],
            ],
        ],
        'ordenes-compra' => [
            'file_prefix' => 'Articulos_PENDientes_de_Ordenes_Compras_a_Proveedores_',
            'dated' => true,
            'fields' => [
                'purchase_order' => ['integer'],
                'issued_on' => ['date'],
                'product_code' => ['text', 1, 120],
                'product_name' => ['text', 1, 1000],
                'unit' => ['text', 0, 80],
                'ordered' => ['decimal'],
                'received' => ['decimal'],
                'pending' => ['decimal'],
                'subtotal' => ['decimal'],
                'supplier' => ['text', 0, 255],
                'phone' => ['text', 0, 80],
                'contact' => ['text', 0, 120],
                'customer_name' => ['text', 0, 255],
                'warehouse' => ['text', 1, 80],
            ],
        ],
    ];

    /**
     * @return array{valid: bool, errors: list<string>, rejected: int, received: int, meta: array, rows: list<array>}
     */
    public static function validate(string $type, mixed $payload, int $now, int $maxRows, int $maxAgeHours): array
    {
        return self::validateReport($type, $payload, $now, $maxRows, $maxAgeHours, false);
    }

    public static function validateManualSales(array $source, array $rows, int $now, int $maxRows, int $maxAgeHours): array
    {
        return self::validateManual('notas-venta', $source, $rows, $now, $maxRows, $maxAgeHours);
    }

    public static function validateManual(string $type, array $source, array $rows, int $now, int $maxRows, int $maxAgeHours): array
    {
        return self::validateReport($type, [
            'schema_version' => self::SCHEMA_VERSION,
            'report_type' => $type,
            'source' => $source,
            'row_count' => count($rows),
            'rows' => $rows,
        ], $now, $maxRows, $maxAgeHours, true);
    }

    private static function validateReport(string $type, mixed $payload, int $now, int $maxRows, int $maxAgeHours, bool $manual): array
    {
        $errors = [];
        $result = ['valid' => false, 'rejected' => 0, 'received' => 0, 'meta' => [], 'rows' => []];
        if (!isset(self::REPORTS[$type])) {
            $errors[] = 'Tipo de reporte desconocido.';
            return self::finish($result, $errors);
        }
        $definition = self::REPORTS[$type];
        if (!is_array($payload) || array_is_list($payload)) {
            $errors[] = 'El cuerpo debe ser un objeto JSON.';
            return self::finish($result, $errors);
        }
        $allowed = ['schema_version', 'report_type', 'extraction_id', 'source', 'extracted_at', 'issued_from', 'issued_to', 'row_count', 'rows'];
        foreach (array_keys($payload) as $key) {
            if (!in_array($key, $allowed, true)) $errors[] = "Campo no permitido: {$key}.";
        }
        if (($payload['schema_version'] ?? null) !== self::SCHEMA_VERSION) $errors[] = 'schema_version debe ser 1.';
        if (($payload['report_type'] ?? null) !== $type) $errors[] = "report_type debe ser '{$type}' para este endpoint.";
        $extractionId = $payload['extraction_id'] ?? null;
        if (!$manual && (!is_string($extractionId) || preg_match('/^[A-Za-z0-9_-]{8,64}$/', $extractionId) !== 1)) {
            $errors[] = 'extraction_id inválido.';
        }

        $source = $payload['source'] ?? null;
        $meta = ['extraction_id' => is_string($extractionId) ? $extractionId : null];
        if (!is_array($source) || array_is_list($source)) {
            $errors[] = 'source debe ser un objeto.';
        } else {
            foreach (array_keys($source) as $key) {
                if (!in_array($key, ['file_name', 'sha256', 'modified_at', 'size_bytes'], true)) $errors[] = "Campo no permitido en source: {$key}.";
            }
            $file = $source['file_name'] ?? null;
            if (!is_string($file) || $file === '' || strlen($file) > 255 || preg_match('/[\\\\\/\x00-\x1F]/', $file) === 1) {
                $errors[] = 'source.file_name inválido.';
            } elseif (!$manual && (stripos($file, $definition['file_prefix']) !== 0 || strtolower(pathinfo($file, PATHINFO_EXTENSION)) !== 'xls')) {
                $errors[] = "El archivo no corresponde al reporte '{$type}' ({$definition['file_prefix']}*.xls).";
            } else {
                $meta['source_file'] = $file;
            }
            $sha = $source['sha256'] ?? null;
            if (!is_string($sha) || preg_match('/^[a-f0-9]{64}$/', $sha) !== 1) $errors[] = 'source.sha256 inválido.';
            else $meta['source_sha256'] = $sha;
            $size = $source['size_bytes'] ?? null;
            if (!is_int($size) || $size < 1) $errors[] = 'source.size_bytes inválido.';
            $modified = self::timestamp($source['modified_at'] ?? null);
            if ($modified === null) {
                $errors[] = 'source.modified_at debe ser una fecha ISO 8601 con zona horaria.';
            } elseif ($modified[0] > $now + self::CLOCK_SKEW_SECONDS) {
                $errors[] = 'La fecha de extracción del archivo está en el futuro.';
            } elseif ($modified[0] < $now - $maxAgeHours * 3600) {
                $errors[] = "El archivo tiene más de {$maxAgeHours} horas; no se importará.";
            } else {
                $meta['source_modified_at'] = $modified[1];
                $meta['source_modified_ts'] = $modified[0];
            }
        }
        $extracted = self::timestamp($payload['extracted_at'] ?? null);
        if ($manual) {
            $meta['extracted_at'] = null;
        } elseif ($extracted === null) {
            $errors[] = 'extracted_at debe ser una fecha ISO 8601 con zona horaria.';
        } elseif ($extracted[0] > $now + self::CLOCK_SKEW_SECONDS) {
            $errors[] = 'extracted_at está en el futuro.';
        } elseif (isset($meta['source_modified_ts']) && $extracted[0] < $meta['source_modified_ts'] - self::CLOCK_SKEW_SECONDS) {
            $errors[] = 'extracted_at es anterior a la fecha del archivo.';
        } else {
            $meta['extracted_at'] = $extracted[1];
        }

        $meta['issued_from'] = null;
        $meta['issued_to'] = null;
        if ($definition['dated']) {
            $from = $payload['issued_from'] ?? null;
            $to = $payload['issued_to'] ?? null;
            if ($from !== null || $to !== null) {
                if (!self::isDate($from) || !self::isDate($to)) {
                    $errors[] = 'issued_from e issued_to deben ser fechas AAAA-MM-DD.';
                } elseif ($from > $to) {
                    $errors[] = 'issued_from es posterior a issued_to.';
                } elseif ($to > gmdate('Y-m-d', $now + 86400)) {
                    $errors[] = 'issued_to está en el futuro.';
                } else {
                    $meta['issued_from'] = $from;
                    $meta['issued_to'] = $to;
                }
            }
        } elseif (array_key_exists('issued_from', $payload) || array_key_exists('issued_to', $payload)) {
            $errors[] = 'El inventario no admite rango de emisión.';
        }

        $rows = $payload['rows'] ?? null;
        if (!is_array($rows) || !array_is_list($rows)) {
            $errors[] = 'rows debe ser una lista.';
            return self::finish($result, $errors);
        }
        $result['received'] = count($rows);
        if (count($rows) === 0) $errors[] = 'El reporte no contiene registros; se conserva la carga anterior.';
        if (count($rows) > $maxRows) {
            $errors[] = "El reporte supera el máximo de {$maxRows} registros.";
            return self::finish($result, $errors);
        }
        if (($payload['row_count'] ?? null) !== count($rows)) $errors[] = 'row_count no coincide con la cantidad de registros enviados.';

        $fields = $definition['fields'];
        $normalized = [];
        $seen = [];
        $rejected = 0;
        foreach ($rows as $index => $row) {
            $rowErrors = self::validateRow($row, $fields);
            if (!$rowErrors && $type === 'stock') {
                $key = $row['warehouse'] . "\x1F" . $row['product_code'];
                if (isset($seen[$key])) $rowErrors[] = 'par bodega/código duplicado';
                $seen[$key] = true;
            }
            if ($rowErrors) {
                $rejected++;
                if (count($errors) < self::MAX_ERRORS) $errors[] = 'Fila ' . ($index + 1) . ': ' . implode('; ', $rowErrors) . '.';
                continue;
            }
            $values = [];
            foreach ($fields as $name => $spec) {
                $values[] = match ($spec[0]) {
                    'integer' => ltrim((string)$row[$name], '0') ?: '0',
                    'decimal' => self::canonicalDecimal($row[$name]),
                    default => $row[$name],
                };
            }
            $normalized[] = $values;
        }
        $result['rejected'] = $rejected;
        $result['meta'] = $meta;
        $result['rows'] = $normalized;
        return self::finish($result, $errors);
    }

    private static function finish(array $result, array $errors): array
    {
        $result['errors'] = array_slice($errors, 0, self::MAX_ERRORS);
        $result['valid'] = !$errors;
        if (!$result['valid']) $result['rows'] = [];
        return $result;
    }

    /** @return list<string> */
    private static function validateRow(mixed $row, array $fields): array
    {
        if (!is_array($row) || array_is_list($row)) return ['debe ser un objeto'];
        $errors = [];
        foreach (array_keys($row) as $key) {
            if (!isset($fields[$key])) $errors[] = "campo no permitido {$key}";
        }
        foreach ($fields as $name => $spec) {
            if (!array_key_exists($name, $row)) {
                $errors[] = "falta {$name}";
                continue;
            }
            $value = $row[$name];
            switch ($spec[0]) {
                case 'text':
                    if (!is_string($value)) { $errors[] = "{$name} debe ser texto"; break; }
                    $length = preg_match_all('/./su', $value);
                    if ($length === false) $errors[] = "{$name} no contiene texto UTF-8 válido";
                    elseif ($length < $spec[1]) $errors[] = "{$name} vacío";
                    elseif ($length > $spec[2]) $errors[] = "{$name} excede {$spec[2]} caracteres";
                    elseif (preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', $value) === 1) $errors[] = "{$name} contiene caracteres de control";
                    break;
                case 'decimal':
                    if (!is_string($value) || preg_match('/^-?\d{1,18}(\.\d{1,6})?$/', $value) !== 1) {
                        $errors[] = "{$name} debe ser un decimal en texto (máx. 18 enteros y 6 decimales)";
                    }
                    break;
                case 'integer':
                    $text = is_int($value) ? (string)$value : $value;
                    if (!is_string($text) || preg_match('/^\d{1,18}$/', $text) !== 1) $errors[] = "{$name} debe ser un entero positivo";
                    break;
                case 'date':
                    if (!self::isDate($value)) $errors[] = "{$name} debe ser una fecha AAAA-MM-DD";
                    break;
            }
        }
        return $errors;
    }

    /** Formato idéntico al que devuelve MySQL para DECIMAL(24,6), para comparar con la carga anterior. */
    public static function canonicalDecimal(string $value): string
    {
        $negative = str_starts_with($value, '-');
        [$integer, $fraction] = array_pad(explode('.', ltrim($value, '-'), 2), 2, '');
        $integer = ltrim($integer, '0') ?: '0';
        $fraction = str_pad($fraction, 6, '0');
        $zero = $integer === '0' && trim($fraction, '0') === '';
        return ($negative && !$zero ? '-' : '') . $integer . '.' . $fraction;
    }

    public static function isDate(mixed $value): bool
    {
        if (!is_string($value) || preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $value, $m) !== 1) return false;
        return checkdate((int)$m[2], (int)$m[3], (int)$m[1]);
    }

    /** @return array{0: int, 1: string}|null  [epoch, 'Y-m-d H:i:s.u' en UTC] */
    public static function timestamp(mixed $value): ?array
    {
        if (!is_string($value) || preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/', $value) !== 1) {
            return null;
        }
        try {
            $date = new \DateTimeImmutable($value);
        } catch (\Exception) {
            return null;
        }
        if (\DateTimeImmutable::getLastErrors() !== false) return null;
        $utc = $date->setTimezone(new \DateTimeZone('UTC'));
        return [$utc->getTimestamp(), $utc->format('Y-m-d H:i:s.u')];
    }
}
