<?php
declare(strict_types=1);

namespace Vgv\Intranet\Services;

use InvalidArgumentException;

final class BulkUserImportParser
{
    public static function parseCsv(string $path): array
    {
        if (!is_file($path) || !is_readable($path)) {
            throw new InvalidArgumentException('No se pudo leer el archivo CSV.');
        }
        $handle = fopen($path, 'rb');
        if ($handle === false) {
            throw new InvalidArgumentException('No se pudo abrir el archivo CSV.');
        }
        try {
            $first = fgets($handle);
            if ($first === false) {
                throw new InvalidArgumentException('El archivo CSV está vacío.');
            }
            rewind($handle);
            $delimiter = str_contains($first, ';') ? ';' : (str_contains($first, "\t") ? "\t" : ',');
            $rows = [];
            while (($row = fgetcsv($handle, 4096, $delimiter, '"', '\\')) !== false) {
                $rows[] = $row;
            }
        } finally {
            fclose($handle);
        }
        if (!$rows) {
            throw new InvalidArgumentException('El archivo CSV está vacío.');
        }
        $rows[0] = array_map(static fn(string $value): string => trim((string)preg_replace('/^\xEF\xBB\xBF/', '', $value)), $rows[0]);
        return self::parseMatrix($rows);
    }

    public static function parseMatrix(array $rows): array
    {
        if (count($rows) < 2) {
            throw new InvalidArgumentException('El CSV debe incluir encabezados y al menos una cuenta.');
        }
        $headers = array_map(static function ($value): string {
            $value = mb_strtolower(trim((string)$value), 'UTF-8');
            $value = strtr($value, [
                'á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u',
                'ñ' => 'n',
            ]);
            return preg_replace('/[^a-z0-9]+/', '_', $value) ?: '';
        }, $rows[0]);
        $aliases = [
            'nombre' => 'fullName',
            'nombre_completo' => 'fullName',
            'fullname' => 'fullName',
            'correo' => 'email',
            'email' => 'email',
            'correo_electronico' => 'email',
            'usuario' => 'email',
            'rol' => 'role',
            'role' => 'role',
            'codigo_vendedor' => 'sellerCode',
            'vendedor_codigo' => 'sellerCode',
            'sellercode' => 'sellerCode',
        ];
        $positions = [];
        foreach ($headers as $index => $header) {
            $field = $aliases[$header] ?? null;
            if ($field !== null && !isset($positions[$field])) {
                $positions[$field] = $index;
            }
        }
        foreach (['fullName', 'email', 'role'] as $required) {
            if (!isset($positions[$required])) {
                throw new InvalidArgumentException("Falta la columna requerida: {$required}.");
            }
        }
        $accounts = [];
        foreach (array_slice($rows, 1) as $lineIndex => $row) {
            if (count(array_filter($row, static fn($value): bool => trim((string)$value) !== '')) === 0) {
                continue;
            }
            $accounts[] = [
                'line' => $lineIndex + 2,
                'fullName' => trim((string)($row[$positions['fullName']] ?? '')),
                'email' => strtolower(trim((string)($row[$positions['email']] ?? ''))),
                'role' => trim((string)($row[$positions['role']] ?? '')),
                'sellerCode' => isset($positions['sellerCode']) ? trim((string)($row[$positions['sellerCode']] ?? '')) : '',
            ];
        }
        if (!$accounts) {
            throw new InvalidArgumentException('El CSV no contiene cuentas.');
        }
        if (count($accounts) > 500) {
            throw new InvalidArgumentException('El CSV permite hasta 500 cuentas por carga.');
        }
        return $accounts;
    }
}
