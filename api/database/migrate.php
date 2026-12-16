<?php
declare(strict_types=1);

$root = dirname(__DIR__);
require_once $root . '/config/env.php';
require_once $root . '/config/database.php';

try {
    $db = databasePdo();
    $sql = file_get_contents($root . '/database/migrations/001_initial.sql');
    if (!is_string($sql)) throw new RuntimeException('No se pudo leer la migración inicial.');
    foreach (array_filter(array_map('trim', explode(';', $sql))) as $statement) {
        $db->exec($statement);
    }

    $columns = $db->query("SHOW COLUMNS FROM apptms_admin_sessions")->fetchAll(PDO::FETCH_COLUMN);
    if (!in_array('csrf_token_hash', $columns, true)) {
        $db->exec('ALTER TABLE apptms_admin_sessions ADD COLUMN csrf_token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL');
    }
    echo "Migración completada.\n";
} catch (Throwable $error) {
    fwrite(STDERR, 'Migración fallida: ' . $error->getMessage() . PHP_EOL);
    exit(1);
}
