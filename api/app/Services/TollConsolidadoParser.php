<?php
declare(strict_types=1);

namespace Vgv\Intranet\Services;

use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Shared\Date;

final class TollConsolidadoParser
{
    public static function parse(string $path, string $extension): array
    {
        if (!in_array(strtolower($extension), ['xls', 'xlsx'], true)) {
            throw new \InvalidArgumentException('El consolidado debe estar en formato XLS o XLSX.');
        }
        $spreadsheet = IOFactory::load($path);
        $sheet = $spreadsheet->getSheetByName('Resumen por autopista') ?? $spreadsheet->getSheet(0);
        $highestRow = $sheet->getHighestDataRow();
        $highestColumn = $sheet->getHighestDataColumn();
        $values = $sheet->rangeToArray('A1:' . $highestColumn . $highestRow, null, true, true, true);
        $header = array_shift($values);
        $columns = [];
        foreach ($header as $column => $label) {
            $normalized = mb_strtolower(trim((string)$label), 'UTF-8');
            $normalized = str_replace([' ', '_'], '', $normalized);
            if (in_array($normalized, ['sourcename', 'source', 'archivo'], true)) {
                $normalized = 'autopista';
            }
            $columns[$normalized] = $column;
        }
        $required = ['autopista', 'patente', 'fecha', 'monto', 'hora', 'puntocobro', 'clase'];
        foreach ($required as $name) {
            if (!isset($columns[$name])) {
                throw new \InvalidArgumentException('El Excel no tiene la columna requerida: ' . $name . '.');
            }
        }
        $rows = [];
        foreach ($values as $row) {
            $get = static function (string $name) use ($columns, $row): mixed {
                $key = $columns[$name] ?? null;
                return $key ? ($row[$key] ?? null) : null;
            };
            $plate = strtoupper(trim((string)$get('patente')));
            $amount = self::number($get('monto'));
            $highway = trim((string)$get('autopista'));
            $point = trim((string)$get('puntocobro'));
            $class = trim((string)$get('clase'));
            if ($plate === '' && $amount === null) continue;
            if ($plate === '') throw new \InvalidArgumentException('Hay una fila sin patente en el consolidado.');
            if ($amount === null || $amount < 0) throw new \InvalidArgumentException("Monto invalido para la patente {$plate}.");
            $date = self::dateValue($get('fecha'));
            $month = $date ? substr($date, 0, 7) : null;
            $hour = self::hourValue($get('hora'));
            $rows[] = [
                'highway' => $highway !== '' ? $highway : 'Sin indicar',
                'plate' => $plate,
                'date' => $date,
                'month' => $month,
                'amount' => $amount,
                'hour' => $hour,
                'point' => $point !== '' ? $point : 'Sin indicar',
                'class' => $class !== '' ? $class : 'Sin indicar',
            ];
        }
        if (!$rows) throw new \InvalidArgumentException('El consolidado no contiene registros.');
        return $rows;
    }

    private static function number(mixed $value): ?float
    {
        if ($value === null || $value === '') return null;
        if (is_int($value) || is_float($value)) {
            $number = (float)$value;
            return is_finite($number) ? $number : null;
        }
        $text = trim((string)$value);
        $text = str_replace(['$', ' ', "\u{00A0}"], '', $text);
        if (str_contains($text, ',') && str_contains($text, '.')) {
            $text = str_replace('.', '', $text);
            $text = str_replace(',', '.', $text);
        } elseif (str_contains($text, ',')) {
            $text = str_replace('.', '', $text);
            $text = str_replace(',', '.', $text);
        } elseif (preg_match('/^\d{1,3}(?:\.\d{3})+$/', $text) === 1) {
            $text = str_replace('.', '', $text);
        }
        $clean = $text;
        if (!is_numeric($clean)) return null;
        return (float)$clean;
    }

    private static function dateValue(mixed $value): ?string
    {
        if ($value === null || $value === '') return null;
        if (is_numeric($value)) {
            $date = Date::excelToDateTimeObject((float)$value);
            return $date->format('Y-m-d');
        }
        $text = trim((string)$value);
        foreach (['Y-m-d', 'd-m-Y', 'd/m/Y', 'Y/m/d'] as $format) {
            $date = \DateTimeImmutable::createFromFormat('!' . $format, $text);
            if ($date) return $date->format('Y-m-d');
        }
        return null;
    }

    private static function hourValue(mixed $value): ?string
    {
        if ($value === null || $value === '') return null;
        if (is_numeric($value)) {
            $date = Date::excelToDateTimeObject((float)$value);
            return $date->format('H:i:s');
        }
        $text = trim((string)$value);
        $date = \DateTimeImmutable::createFromFormat('!H:i:s', $text)
            ?: \DateTimeImmutable::createFromFormat('!H:i', $text);
        return $date ? $date->format('H:i:s') : null;
    }
}
