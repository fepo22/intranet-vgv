<?php
declare(strict_types=1);

namespace Vgv\Intranet\Services;

use PhpOffice\PhpSpreadsheet\IOFactory;

final class FuelConsolidadoParser
{
    public static function parse(string $path, string $extension): array
    {
        if (!in_array(strtolower($extension), ['xls', 'xlsx'], true)) {
            throw new \InvalidArgumentException('El consolidado debe estar en formato XLS o XLSX.');
        }
        $spreadsheet = IOFactory::load($path);
        $sheet = $spreadsheet->getActiveSheet();
        $highestRow = $sheet->getHighestDataRow();
        $highestColumn = $sheet->getHighestDataColumn();
        $values = $sheet->rangeToArray('A1:' . $highestColumn . $highestRow, null, true, true, true);

        $monthColumns = [];
        $plateColumn = null;
        foreach ($values as $rowNumber => $row) {
            foreach ($row as $column => $value) {
                $text = trim((string)$value);
                if (mb_strtolower($text, 'UTF-8') === 'patente') $plateColumn = $column;
                if (preg_match('/^(Enero|Febrero|Marzo|Abril|Mayo|Junio|Julio|Agosto|Septiembre|Octubre|Noviembre|Diciembre)\s+(\d{4})$/iu', $text, $match) === 1) {
                    $months = [
                        'enero' => '01', 'febrero' => '02', 'marzo' => '03', 'abril' => '04',
                        'mayo' => '05', 'junio' => '06', 'julio' => '07', 'agosto' => '08',
                        'septiembre' => '09', 'octubre' => '10', 'noviembre' => '11', 'diciembre' => '12',
                    ];
                    $monthColumns[$column] = $match[2] . '-' . $months[mb_strtolower($match[1], 'UTF-8')];
                }
            }
            if ($plateColumn !== null && $monthColumns) break;
        }
        if ($plateColumn === null || !$monthColumns) {
            throw new \InvalidArgumentException('El Excel no contiene una fila de patentes y encabezados mensuales válidos.');
        }

        $rows = [];
        $headerRow = null;
        foreach ($values as $rowNumber => $row) {
            if (isset($row[$plateColumn]) && mb_strtolower(trim((string)$row[$plateColumn]), 'UTF-8') === 'patente') {
                $headerRow = $rowNumber;
                break;
            }
        }
        if ($headerRow === null) throw new \InvalidArgumentException('No se encontró la fila de encabezados.');

        foreach ($values as $rowNumber => $row) {
            if ($rowNumber <= $headerRow) continue;
            $plate = strtoupper(preg_replace('/[^A-Z0-9]/i', '', trim((string)($row[$plateColumn] ?? ''))) ?: '');
            if ($plate === '' || $plate === 'TOTALMES') break;
            if ($plate === 'TOTAL') continue;
            foreach ($monthColumns as $column => $month) {
                $amount = self::number($row[$column] ?? null);
                if ($amount !== null) {
                    $rows[] = ['plate' => $plate, 'month' => $month, 'amount' => $amount];
                }
            }
        }
        if (!$rows) throw new \InvalidArgumentException('El consolidado no contiene consumos de combustible.');
        return $rows;
    }

    private static function number(mixed $value): ?float
    {
        if ($value === null || $value === '') return null;
        if (is_int($value) || is_float($value)) return (float)$value;
        $text = trim((string)$value);
        $text = str_replace(['$', ' ', "\u{00A0}"], '', $text);
        if (preg_match('/^\d{1,3}(?:,\d{3})+$/', $text) === 1) {
            $text = str_replace(',', '', $text);
        } elseif (str_contains($text, ',') && str_contains($text, '.')) {
            $text = str_replace('.', '', $text);
            $text = str_replace(',', '.', $text);
        } elseif (str_contains($text, ',')) {
            $text = str_replace(',', '.', $text);
        }
        if (!is_numeric($text)) return null;
        return (float)$text;
    }
}
