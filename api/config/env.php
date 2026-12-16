<?php
declare(strict_types=1);

function envLoad(string $path): void
{
    if (!is_file($path)) return;
    $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if ($lines === false) return;
    foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '' || str_starts_with($line, '#') || !str_contains($line, '=')) continue;
        [$name, $value] = array_map('trim', explode('=', $line, 2));
        if (!array_key_exists($name, $_ENV) && getenv($name) === false) {
            $value = trim($value, "\"'");
            putenv($name . '=' . $value);
            $_ENV[$name] = $value;
        }
    }
}

envLoad(dirname(__DIR__) . '/.env');

function envValue(string $name, ?string $default = null): ?string
{
    $value = getenv($name);
    return $value === false ? ($_ENV[$name] ?? $default) : $value;
}
