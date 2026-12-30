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
        $db->exec("ALTER TABLE apptms_admins ADD COLUMN role VARCHAR(40) NOT NULL DEFAULT 'Administrativo' AFTER password_hash");
    }
    if (!in_array('email', $adminColumns, true)) {
        $db->exec("ALTER TABLE apptms_admins ADD COLUMN email VARCHAR(255) NULL UNIQUE AFTER username");
        $db->exec("UPDATE apptms_admins SET email = username WHERE email IS NULL");
    }
    if (!in_array('full_name', $adminColumns, true)) {
        $db->exec("ALTER TABLE apptms_admins ADD COLUMN full_name VARCHAR(120) NOT NULL DEFAULT '' AFTER email");
    }
    if (!in_array('active', $adminColumns, true)) {
        $db->exec("ALTER TABLE apptms_admins ADD COLUMN active TINYINT(1) NOT NULL DEFAULT 1 AFTER role");
    }
    if (!in_array('updated_at', $adminColumns, true)) {
        $db->exec("ALTER TABLE apptms_admins ADD COLUMN updated_at TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP");
    }
    if (!in_array('must_change_password', $adminColumns, true)) {
        $db->exec("ALTER TABLE apptms_admins ADD COLUMN must_change_password TINYINT(1) NOT NULL DEFAULT 0");
    }
    if (!in_array('seller_code', $adminColumns, true)) {
        $db->exec("ALTER TABLE apptms_admins ADD COLUMN seller_code INT UNSIGNED NULL AFTER role");
    }
    $runFile($db, '004_auth_roles.sql');
    $runFile($db, '005_account_operations.sql');
    $runFile($db, '006_staff_tables.sql');
    $runFile($db, '009_gps_odometer_cache.sql');
    $runFile($db, '011_gps_sync_state.sql');
    $runFile($db, '012_admin_portfolios.sql');

    // Reportes de Compudata e integración del extractor: base principal salvo que STAGING_DB_NAME esté definido.
    $reports = reportsPdo($db);
    $runFile($reports, '002_integration.sql');
    $runFile($reports, '003_compudata_reports.sql');
    $runFile($reports, '007_tolls.sql');
    $runFile($reports, '010_fuel.sql');
    echo "Migración completada.\n";
} catch (Throwable $error) {
    fwrite(STDERR, 'Migración fallida: ' . $error->getMessage() . PHP_EOL);
    exit(1);
}
