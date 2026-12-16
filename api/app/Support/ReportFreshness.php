<?php
declare(strict_types=1);

namespace Vgv\Intranet\Support;

final class ReportFreshness
{
    public static function metadata(string $type, ?string $fileModified, ?int $now = null): array
    {
        $interval = match ($type) {
            'stock' => 240,
            'notas-venta', 'ordenes-compra' => 120,
        };
        $modified = $fileModified ? strtotime($fileModified) : false;
        $deadline = $modified === false ? null : $modified + ($interval + 30) * 60;
        return [
            'freshUntil' => $deadline === null ? null : gmdate('Y-m-d\TH:i:s\Z', $deadline),
            'stale' => $deadline === null || ($now ?? time()) >= $deadline,
        ];
    }
}
