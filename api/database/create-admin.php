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
echo "Correo electrónico: ";
$email = strtolower(trim((string)fgets(STDIN)));
echo "Nueva contraseña (mínimo 12 caracteres): ";
$password = trim((string)fgets(STDIN));
echo "Confirma la contraseña: ";
$confirmation = trim((string)fgets(STDIN));
echo "Rol (Administrador, Gerencia, Comercial, Abastecimiento, Logística, Facturación, Conductor, Administrativo, Gerencia Comercial): ";
$role = trim((string)fgets(STDIN));

if ($username === '' || strlen($username) > 80) {
    fwrite(STDERR, "Nombre de administrador inválido.\n");
    exit(1);
}
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    fwrite(STDERR, "Correo electrónico inválido.\n");
    exit(1);
}
if (strlen($password) < 12 || !hash_equals($password, $confirmation)) {
    fwrite(STDERR, "La contraseña no cumple el mínimo o no coincide.\n");
    exit(1);
}
if (!in_array($role, ['Administrador', 'Gerencia', 'Comercial', 'Abastecimiento', 'Logística', 'Facturación', 'Conductor', 'Administrativo', 'Gerencia Comercial'], true)) {
    fwrite(STDERR, "Rol inválido. Usa Administrador, Gerencia, Comercial, Abastecimiento, Logística, Facturación, Conductor, Administrativo o Gerencia Comercial.\n");
    exit(1);
}

try {
    $db = databasePdo();
    $hash = PasswordVerifier::hashPassword($password);
    $stmt = $db->prepare(
        'INSERT INTO apptms_admins (username, email, full_name, password_hash, role, active)
         VALUES (?, ?, ?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE username = VALUES(username), email = VALUES(email),
             full_name = VALUES(full_name), password_hash = VALUES(password_hash), role = VALUES(role), active = 1'
    );
    $stmt->execute([$username, $email, $username, $hash, $role]);
    echo "Administrador creado o actualizado.\n";
} catch (Throwable $error) {
    fwrite(STDERR, 'No se pudo crear el administrador: ' . $error->getMessage() . PHP_EOL);
    exit(1);
}
