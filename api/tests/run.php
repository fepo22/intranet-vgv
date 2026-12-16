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

use Vgv\Intranet\Auth\IntegrationAuth;
use Vgv\Intranet\Auth\PasswordVerifier;
use Vgv\Intranet\Auth\SessionAuth;
use Vgv\Intranet\Services\ReportPayloadValidator;
use Vgv\Intranet\Services\SalesPendingParser;
use Vgv\Intranet\Services\OcParser;
use Vgv\Intranet\Support\ReportFreshness;

$tests = [];
$test = static function(string $name, callable $fn) use (&$tests): void {
    $tests[] = [$name, $fn];
};

$test('Compudata freshness expires at the report interval plus its grace period', function(): bool {
    $file = '2026-12-16T12:00:00Z';
    foreach (['stock' => 270, 'notas-venta' => 150, 'ordenes-compra' => 150] as $type => $minutes) {
        $deadline = strtotime($file) + $minutes * 60;
        if (ReportFreshness::metadata($type, $file, $deadline - 1)['stale']) return false;
        if (!ReportFreshness::metadata($type, $file, $deadline)['stale']) return false;
        if (strtotime(ReportFreshness::metadata($type, $file, $deadline)['freshUntil']) !== $deadline) return false;
    }
    return ReportFreshness::metadata('stock', null) === ['freshUntil' => null, 'stale' => true];
});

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

$now = strtotime('2026-12-14T15:00:00Z');
$stockPayload = static fn(array $override = [], ?array $rows = null): array => array_replace([
    'schema_version' => 1,
    'report_type' => 'stock',
    'extraction_id' => 'ext_20261214T1430',
    'source' => [
        'file_name' => 'Articulos_por_Bodegas_14-12-2026.xls',
        'sha256' => str_repeat('a', 64),
        'modified_at' => '2026-12-14T14:30:00.123456Z',
        'size_bytes' => 1024,
    ],
    'extracted_at' => '2026-12-14T14:31:00Z',
    'row_count' => count($rows ?? [1]),
    'rows' => $rows ?? [['warehouse' => 'BODEGA 1', 'product_code' => 'A-1', 'product_name' => 'Cañería', 'unit' => 'UN', 'quantity' => '12.5']],
], $override);
$test('integration token roundtrip', function() {
    $token = IntegrationAuth::generateToken();
    return preg_match(IntegrationAuth::TOKEN_PATTERN, $token['token']) === 1
        && IntegrationAuth::bearerToken(['HTTP_AUTHORIZATION' => 'Bearer ' . $token['token']]) === $token['token']
        && $token['hash'] === hash('sha256', $token['token']);
});
$test('integration bearer rejects malformed token', fn() =>
    IntegrationAuth::bearerToken(['HTTP_AUTHORIZATION' => 'Bearer abc']) === null
    && IntegrationAuth::bearerToken(['HTTP_AUTHORIZATION' => 'Basic dXNlcjpwYXNz']) === null);
$test('integration scopes reject unknown scope', function() {
    try { IntegrationAuth::parseScopes('stock,admin'); return false; }
    catch (InvalidArgumentException) { return true; }
});
$test('integration ip allowlist', fn() =>
    IntegrationAuth::ipAllowed(null, '1.1.1.1') && IntegrationAuth::ipAllowed('1.1.1.1, 2.2.2.2', '2.2.2.2')
    && !IntegrationAuth::ipAllowed('1.1.1.1', '3.3.3.3'));
$test('stock payload accepted and normalized', function() use ($stockPayload, $now) {
    $result = ReportPayloadValidator::validate('stock', $stockPayload(), $now, 1000, 168);
    return $result['valid'] && $result['rows'][0] === ['BODEGA 1', 'A-1', 'Cañería', 'UN', '12.500000']
        && $result['meta']['source_modified_at'] === '2026-12-14 14:30:00.123456';
});
$test('stock payload rejects wrong file type', function() use ($stockPayload, $now) {
    $payload = $stockPayload();
    $payload['source']['file_name'] = 'Articulos_Pendientes_con_Notas_de_Ventas_x.xls';
    return !ReportPayloadValidator::validate('stock', $payload, $now, 1000, 168)['valid'];
});
$test('stock payload rejects future and old files', function() use ($stockPayload, $now) {
    $future = $stockPayload();
    $future['source']['modified_at'] = '2026-12-14T16:00:00Z';
    $old = $stockPayload();
    $old['source']['modified_at'] = '2026-11-01T00:00:00Z';
    return !ReportPayloadValidator::validate('stock', $future, $now, 1000, 168)['valid']
        && !ReportPayloadValidator::validate('stock', $old, $now, 1000, 168)['valid'];
});
$test('stock payload rejects duplicated pair, bad decimal and unknown field', function() use ($stockPayload, $now) {
    $row = ['warehouse' => 'B', 'product_code' => 'X', 'product_name' => 'N', 'unit' => '', 'quantity' => '1'];
    $result = ReportPayloadValidator::validate('stock', $stockPayload([], [$row, $row, ['quantity' => '1e3'] + $row, $row + ['extra' => 'x']]), $now, 1000, 168);
    return !$result['valid'] && $result['rejected'] === 3 && $result['rows'] === [];
});
$test('stock payload rejects row_count mismatch and too many rows', function() use ($stockPayload, $now) {
    return !ReportPayloadValidator::validate('stock', $stockPayload(['row_count' => 2]), $now, 1000, 168)['valid']
        && !ReportPayloadValidator::validate('stock', $stockPayload(), $now, 0, 168)['valid'];
});
$test('sales payload validates dates and integer note', function() use ($now) {
    $row = [
        'sale_note' => 125001, 'issued_on' => '2026-12-01', 'product_code' => 'A', 'product_name' => 'B', 'unit' => 'UN',
        'quantity' => '3', 'delivered' => '1', 'pending' => '2', 'unit_price' => '100', 'pending_amount' => '200',
        'customer_rut' => '1-9', 'customer_name' => 'Cliente', 'project_code' => '', 'project_name' => '', 'seller_code' => '',
        'purchase_order' => '', 'warehouse' => '', 'delivery_text' => '',
    ];
    $payload = [
        'schema_version' => 1, 'report_type' => 'notas-venta', 'extraction_id' => 'ext_12345678',
        'source' => ['file_name' => 'Articulos_Pendientes_con_Notas_de_Ventas_1.xls', 'sha256' => str_repeat('b', 64),
            'modified_at' => '2026-12-14T11:30:00-03:00', 'size_bytes' => 10],
        'extracted_at' => '2026-12-14T14:31:00Z', 'issued_from' => '2026-01-01', 'issued_to' => '2026-12-14',
        'row_count' => 1, 'rows' => [$row],
    ];
    $ok = ReportPayloadValidator::validate('notas-venta', $payload, $now, 1000, 168);
    $badDate = $payload;
    $badDate['rows'][0]['issued_on'] = '2026-02-30';
    $badRange = $payload;
    $badRange['issued_from'] = '2026-12-15';
    return $ok['valid'] && $ok['rows'][0][0] === '125001' && $ok['meta']['source_modified_at'] === '2026-12-14 14:30:00.000000'
        && !ReportPayloadValidator::validate('notas-venta', $badDate, $now, 1000, 168)['valid']
        && !ReportPayloadValidator::validate('notas-venta', $badRange, $now, 1000, 168)['valid']
        && !ReportPayloadValidator::validate('ordenes-compra', $payload, $now, 1000, 168)['valid'];
});
$test('canonical decimal matches MySQL DECIMAL(24,6)', fn() =>
    ReportPayloadValidator::canonicalDecimal('-0') === '0.000000'
    && ReportPayloadValidator::canonicalDecimal('007.5') === '7.500000'
    && ReportPayloadValidator::canonicalDecimal('-12.123456') === '-12.123456');
$test('extractor routes dispatched before session auth', function() use ($root) {
    $router = file_get_contents($root . '/routes/api.php');
    $extractor = strpos($router, '/api/integraciones/extractor/stock');
    $session = strpos($router, "if (str_starts_with(\$path, '/api/'))");
    return $extractor !== false && $session !== false && $extractor < $session;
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
