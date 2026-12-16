<?php
declare(strict_types=1);

require_once __DIR__ . '/env.php';

function requiredEnv(string $name): string
{
    $value = envValue($name);
    if ($value === null || $value === '') throw new RuntimeException("Falta la variable de entorno: {$name}");
    return $value;
}

function databasePdo(array $prefix = ['DB_HOST','DB_PORT','DB_NAME','DB_USER','DB_PASSWORD']): PDO
{
    $dsn = sprintf(
        'mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
        requiredEnv($prefix[0]),
        envValue($prefix[1], '3306'),
        requiredEnv($prefix[2])
    );
    return new PDO($dsn, requiredEnv($prefix[3]), requiredEnv($prefix[4]), [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
}

/**
 * Base que contiene los reportes de Compudata y las tablas de integración.
 * Si STAGING_DB_NAME está vacío se usa la base principal (producción: vgv32_api).
 */
function reportsPdo(?PDO $main = null): PDO
{
    $name = envValue('STAGING_DB_NAME');
    if ($name === null || trim($name) === '') {
        return $main ?? databasePdo();
    }
    return databasePdo(['STAGING_DB_HOST','STAGING_DB_PORT','STAGING_DB_NAME','STAGING_DB_USER','STAGING_DB_PASSWORD']);
}
