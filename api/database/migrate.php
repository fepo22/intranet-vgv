<?php
declare(strict_types=1);

$root = dirname(__DIR__);
require_once $root . '/config/env.php';
require_once $root . '/config/database.php';

try {
    $runFile = static function (PDO $target, string $file) use ($root): void {
        $sql = file_get_contents($root . '/database/migrations/' . $file);
        if (!is_string($sql)) throw new RuntimeException("No se pudo leer la migración {$file}.");
        foreach (array_filter(array_map('trim', explode(';', $sql))) as $statement) {
            $target->exec($statement);
        }
    };
    $db = databasePdo();
    $runFile($db, '001_initial.sql');

    $columns = $db->query("SHOW COLUMNS FROM apptms_admin_sessions")->fetchAll(PDO::FETCH_COLUMN);
    if (!in_array('csrf_token_hash', $columns, true)) {
        $db->exec('ALTER TABLE apptms_admin_sessions ADD COLUMN csrf_token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL');
    }
    $adminColumns = $db->query("SHOW COLUMNS FROM apptms_admins")->fetchAll(PDO::FETCH_COLUMN);
    if (!in_array('role', $adminColumns, true)) {
        $db->exec("ALTER TABLE apptms_admins ADD COLUMN role VARCHAR(40) NOT NULL DEFAULT 'Gerencia' AFTER password_hash");
    }

    // Reportes de Compudata e integración del extractor: base principal salvo que STAGING_DB_NAME esté definido.
    $reports = reportsPdo($db);
    $runFile($reports, '002_integration.sql');
    $runFile($reports, '003_compudata_reports.sql');
    echo "Migración completada.\n";
} catch (Throwable $error) {
    fwrite(STDERR, 'Migración fallida: ' . $error->getMessage() . PHP_EOL);
    exit(1);
}
