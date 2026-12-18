<?php
declare(strict_types=1);

$root = dirname(__DIR__);
require_once $root . '/config/env.php';
require_once $root . '/config/database.php';
require_once $root . '/app/Auth/PasswordVerifier.php';

use Vgv\Intranet\Auth\PasswordVerifier;

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

echo "Nombre de administrador: ";
$username = trim((string)fgets(STDIN));
echo "Nueva contraseña (mínimo 12 caracteres): ";
$password = trim((string)fgets(STDIN));
echo "Confirma la contraseña: ";
$confirmation = trim((string)fgets(STDIN));
echo "Rol (Gerencia, Comercial, Abastecimiento, Logistica, Facturacion, Conductor, Administrativo): ";
$role = trim((string)fgets(STDIN));

if ($username === '' || strlen($username) > 80) {
    fwrite(STDERR, "Nombre de administrador inválido.\n");
    exit(1);
}
if (strlen($password) < 12 || !hash_equals($password, $confirmation)) {
    fwrite(STDERR, "La contraseña no cumple el mínimo o no coincide.\n");
    exit(1);
}
if (!in_array($role, ['Gerencia', 'Comercial', 'Abastecimiento', 'Logistica', 'Facturacion', 'Conductor', 'Administrativo'], true)) {
    fwrite(STDERR, "Rol inválido. Usa Gerencia, Comercial, Abastecimiento, Logistica, Facturacion, Conductor o Administrativo.\n");
    exit(1);
}

try {
    $db = databasePdo();
    $hash = PasswordVerifier::hashPassword($password);
    $stmt = $db->prepare(
        'INSERT INTO apptms_admins (username, password_hash, role)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), role = VALUES(role)'
    );
    $stmt->execute([$username, $hash, $role]);
    echo "Administrador creado o actualizado.\n";
} catch (Throwable $error) {
    fwrite(STDERR, 'No se pudo crear el administrador: ' . $error->getMessage() . PHP_EOL);
    exit(1);
}
