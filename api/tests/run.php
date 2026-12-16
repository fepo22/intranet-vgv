<?php
declare(strict_types=1);

$root = dirname(__DIR__);
spl_autoload_register(static function(string $class) use ($root): void {
    $prefix = 'Vgv\\Intranet\\';
    if (!str_starts_with($class, $prefix)) return;
    $relative = str_replace('\\', '/', substr($class, strlen($prefix)));
    $file = $root . '/app/' . $relative . '.php';
    if (is_file($file)) require_once $file;
});

use Vgv\Intranet\Auth\PasswordVerifier;
use Vgv\Intranet\Auth\SessionAuth;
use Vgv\Intranet\Services\SalesPendingParser;
use Vgv\Intranet\Services\OcParser;

$tests = [];
$test = static function(string $name, callable $fn) use (&$tests): void {
    $tests[] = [$name, $fn];
};

$test('password hash verifies matching password', fn() =>
    PasswordVerifier::verify('MigracionSegura123!', PasswordVerifier::hashPassword('MigracionSegura123!')));
$test('password hash rejects wrong password', fn() =>
    !PasswordVerifier::verify('otraClave', PasswordVerifier::hashPassword('MigracionSegura123!')));
$test('malformed password hash rejected', fn() => !PasswordVerifier::verify('test', 'scrypt$invalid'));
$test('session token format', fn() => (bool)preg_match('/^[A-Za-z0-9_-]{43}$/', SessionAuth::createToken()));
$test('session token hash format', fn() => (bool)preg_match('/^[a-f0-9]{64}$/', SessionAuth::hashToken(SessionAuth::createToken())));
$test('session hash differs from token', function() {
    $token = SessionAuth::createToken();
    return SessionAuth::hashToken($token) !== $token;
});
$test('csrf token format', fn() => (bool)preg_match('/^[A-Za-z0-9_-]{43}$/', SessionAuth::newCsrfToken()));
$test('initial migration exists', fn() => is_file($root . '/database/migrations/001_initial.sql'));
$test('initial migration creates state table', fn() => str_contains(file_get_contents($root . '/database/migrations/001_initial.sql'), 'apptms_state'));
$test('initial migration creates admin table', fn() => str_contains(file_get_contents($root . '/database/migrations/001_initial.sql'), 'apptms_admins'));
$test('initial migration creates session table', fn() => str_contains(file_get_contents($root . '/database/migrations/001_initial.sql'), 'apptms_admin_sessions'));
$test('initial migration creates audit table', fn() => str_contains(file_get_contents($root . '/database/migrations/001_initial.sql'), 'apptms_audit'));
$test('env example does not contain credentials', function() use ($root) {
    $text = file_get_contents($root . '/.env.example');
    return !preg_match('/DB_PASSWORD=.\\S/', $text) && !preg_match('/ONWAY_(CLIENT_SECRET|PASSWORD)=.\\S/', $text);
});
$test('public htaccess forces HTTPS', fn() => str_contains(file_get_contents($root . '/public/.htaccess'), 'RewriteCond %{HTTPS} !=on'));
$test('public htaccess protects env', fn() => str_contains(file_get_contents($root . '/public/.htaccess'), 'Require all denied'));
$test('API route login path preserved', fn() => str_contains(file_get_contents($root . '/routes/api.php'), '/api/auth/login'));
$test('API route state path preserved', fn() => str_contains(file_get_contents($root . '/routes/api.php'), '/api/estado'));
$test('API route stock path preserved', fn() => str_contains(file_get_contents($root . '/routes/api.php'), '/api/stock'));
$test('API route sales path preserved', fn() => str_contains(file_get_contents($root . '/routes/api.php'), '/api/notas-pendientes'));
$test('API route OC path preserved', fn() => str_contains(file_get_contents($root . '/routes/api.php'), '/api/oc'));
$test('sales parser rejects incomplete matrix', function() {
    try { SalesPendingParser::buildFromMatrix([['1','2026-01-01']]); return false; }
    catch (RuntimeException) { return true; }
});
$test('OC parser rejects missing confirmed import', function() {
    try { OcParser::fromRows([], []); return false; }
    catch (RuntimeException) { return true; }
});

$failed = 0;
foreach ($tests as [$name, $fn]) {
    try {
        $ok = (bool)$fn();
    } catch (Throwable $error) {
        $ok = false;
    }
    if ($ok) echo "PASS {$name}\n";
    else {
        echo "FAIL {$name}\n";
        $failed++;
    }
}
echo count($tests) . " pruebas, " . ($failed ? "{$failed} fallidas" : "0 fallidas") . ".\n";
exit($failed ? 1 : 0);
