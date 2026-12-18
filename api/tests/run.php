<?php
declare(strict_types=1);

$root = dirname(__DIR__);
if (is_file($root . '/vendor/autoload.php')) require_once $root . '/vendor/autoload.php';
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
$test('initial migration creates admin role', fn() => str_contains(file_get_contents($root . '/database/migrations/001_initial.sql'), "role VARCHAR(40)"));
$test('admin creation exposes all role options', function() use ($root) {
    $text = file_get_contents($root . '/database/create-admin.php');
    return str_contains($text, "'Logística'") && str_contains($text, "'Facturación'")
        && str_contains($text, "'Conductor'") && str_contains($text, "'Administrativo'");
});
$test('admin migration includes email name role active fields', function() use ($root) {
    $initial = file_get_contents($root . '/database/migrations/001_initial.sql');
    return str_contains($initial, 'email VARCHAR(255)')
        && str_contains($initial, 'full_name VARCHAR(120)')
        && str_contains($initial, 'active TINYINT(1)')
        && str_contains($initial, 'must_change_password');
});
$test('initial migration creates session table', fn() => str_contains(file_get_contents($root . '/database/migrations/001_initial.sql'), 'apptms_admin_sessions'));
$test('initial migration creates audit table', fn() => str_contains(file_get_contents($root . '/database/migrations/001_initial.sql'), 'apptms_audit'));
$test('env example does not contain credentials', function() use ($root) {
    $text = file_get_contents($root . '/.env.example');
    return !preg_match('/DB_PASSWORD=.\\S/', $text) && !preg_match('/ONWAY_(CLIENT_SECRET|PASSWORD)=.\\S/', $text);
});
$test('public htaccess forces HTTPS', fn() => str_contains(file_get_contents($root . '/public/.htaccess'), 'RewriteCond %{HTTPS} !=on'));
$test('public htaccess protects env', fn() => str_contains(file_get_contents($root . '/public/.htaccess'), 'Require all denied'));
$test('public htaccess preserves original HTTP method', function() use ($root) {
    $htaccess = file_get_contents($root . '/public/.htaccess');
    return str_contains($htaccess, 'VGV_REQUEST_METHOD')
        && str_contains($htaccess, 'RewriteRule ^ index.php [END,QSA]');
});
$test('public entrypoint exposes resolved method for diagnostics', fn() =>
    str_contains(file_get_contents($root . '/public/index.php'), 'X-VGV-Resolved-Method'));
$test('API route login path preserved', fn() => str_contains(file_get_contents($root . '/routes/api.php'), '/api/auth/login'));
$test('API route state path preserved', fn() => str_contains(file_get_contents($root . '/routes/api.php'), '/api/estado'));
$test('API route stock path preserved', fn() => str_contains(file_get_contents($root . '/routes/api.php'), '/api/stock'));
$test('API route sales path preserved', fn() => str_contains(file_get_contents($root . '/routes/api.php'), '/api/notas-pendientes'));
$test('API route OC path preserved', fn() => str_contains(file_get_contents($root . '/routes/api.php'), '/api/oc'));
$test('account management routes preserved', function() use ($root) {
    $routes = file_get_contents($root . '/routes/api.php');
    return str_contains($routes, '/api/auth/forgot-password')
        && str_contains($routes, '/api/auth/password')
        && str_contains($routes, '/api/admin/users');
});
$test('account update preserves active when omitted', function() use ($root) {
    $controller = file_get_contents($root . '/app/Controllers/UserAdminController.php');
    return str_contains($controller, 'array_key_exists(\'active\', $body)')
        && str_contains($controller, 'No puedes desactivar tu propia cuenta.');
});
$test('legacy role migration does not promote accounts to Gerencia', function() use ($root) {
    $migration = file_get_contents($root . '/database/migrations/004_auth_roles.sql');
    return str_contains($migration, "SET role = 'Administrativo'")
        && str_contains($migration, "role NOT IN ('Gerencia','Comercial','Abastecimiento','Logística','Facturación','Conductor','Administrativo')");
});
$test('temporary password state blocks normal routes', function() use ($root) {
    $middleware = file_get_contents($root . '/app/Middleware/Auth.php');
    $initial = file_get_contents($root . '/database/migrations/001_initial.sql');
    return str_contains($middleware, 'Debes cambiar la contraseña temporal antes de continuar.')
        && str_contains($initial, 'must_change_password');
});
$test('staff migration creates only schema and no demo drivers', function() use ($root) {
    $migration = file_get_contents($root . '/database/migrations/006_staff_tables.sql');
    return str_contains($migration, 'CREATE TABLE IF NOT EXISTS apptms_drivers')
        && str_contains($migration, 'account_id')
        && !preg_match('/INSERT\\s+INTO\\s+apptms_drivers/i', $migration);
});
$salesMatrix = [
    ['Compudata — Artículos pendientes'],
    ['N° NOTA', 'FECHAEMI', 'CODIGO', 'ARTICULO', 'CANTIDAD', 'UMED', 'CAN ENTREGADA', 'CAN PENDIENTE',
        'PVENTA', 'MTO PENDTE', 'RAZON SOCIAL', 'RUT', 'COD OBRA', 'NOMBRE OBRA', 'VENDEDOR',
        '#ORD COMPRA', 'BODEGA', 'FECHA ENTREGA'],
    ['125001', '01/12/2026', 'A-01', 'Cañería', '3,5', 'UN', '1', '2,5', '100', '250', '12.345.678-K',
        'Cliente', '', '', '7', 'OC1', 'Bodega', '03/12/2026'],
];
$test('manual sales parser rejects wrong headers and does not skip partial rows', function() use ($salesMatrix) {
    foreach ([[['1','2026-01-01']], [...$salesMatrix, ['125002', '2026-12-01', 'A-02']]] as $matrix) {
        try { SalesPendingParser::parseMatrix($matrix); return false; }
        catch (InvalidArgumentException) {}
    }
    return true;
});
$test('OC parser rejects missing confirmed import', function() {
    try { OcParser::fromRows([], []); return false; }
    catch (RuntimeException) { return true; }
});

$now = strtotime('2026-12-14T15:00:00Z');
$manualSource = [
    'file_name' => 'Pendientes.csv', 'sha256' => str_repeat('c', 64),
    'modified_at' => '2026-12-14T14:30:00.123Z', 'size_bytes' => 1024,
];
$test('manual stock accepts Compudata quantities but rejects repeated warehouse/product pairs', function() use ($manualSource, $now) {
    $rows = SalesPendingParser::parseMatrix([
        ['BODEGA', 'CODIGO', 'ARTICULO', 'STOCK', 'UMED'],
        ['B1', 'A-1', 'Cañería', '12,5', 'UN'],
    ], 'stock');
    $result = ReportPayloadValidator::validateManual('stock', $manualSource, $rows, $now, 1000, 168);
    $duplicate = ReportPayloadValidator::validateManual('stock', $manualSource, [$rows[0], $rows[0]], $now, 1000, 168);
    return $result['rows'] === [['B1', 'A-1', 'Cañería', 'UN', '12.500000']] && !$duplicate['valid'];
});
$test('manual purchase orders use the two unlabelled Compudata columns and require a warehouse', function() use ($manualSource, $now) {
    $matrix = [
        ['Nº ORDEN', 'CODIGO', 'ARTICULO', 'UM.', 'CAN PEDIDA', 'CAN RECIBIDA', 'CAN SALDO', 'SUBTOTAL',
            'PROVEEDOR', 'TELEFONO', 'CONTACTO', 'FECHA EMI', '', ''],
        ['1234', 'A-1', 'Cañería', 'UN', '10', '2', '8', '800', 'Proveedor', '', '', '01/12/2026', 'Cliente', 'B1'],
    ];
    $rows = SalesPendingParser::parseMatrix($matrix, 'ordenes-compra');
    $result = ReportPayloadValidator::validateManual('ordenes-compra', $manualSource, $rows, $now, 1000, 168);
    $rows[0]['warehouse'] = '';
    $incomplete = ReportPayloadValidator::validateManual('ordenes-compra', $manualSource, $rows, $now, 1000, 168);
    return $result['valid'] && $result['rows'][0][1] === '2026-12-01'
        && array_slice($result['rows'][0], -2) === ['Cliente', 'B1'] && !$incomplete['valid'];
});
$test('manual sales upload reads a semicolon CSV without relying on temp file extension', function() use ($salesMatrix, $manualSource, $now) {
    $path = tempnam(sys_get_temp_dir(), 'vgv-nv');
    if ($path === false) return false;
    try {
        $csv = "\xEF\xBB\xBF" . implode("\n", array_map(static fn(array $row): string => implode(';', $row), $salesMatrix));
        if (file_put_contents($path, $csv) !== strlen($csv)) return false;
        $rows = SalesPendingParser::parseWorkbook($path, 'csv');
        $result = ReportPayloadValidator::validateManualSales($manualSource, $rows, $now, 1000, 168);
        return $result['valid'] && $result['meta']['source_file'] === 'Pendientes.csv'
            && $result['meta']['source_modified_at'] === '2026-12-14 14:30:00.123000'
            && $result['meta']['extracted_at'] === null
            && $result['rows'] === [[
                '125001', '2026-12-01', 'A-01', 'Cañería', 'UN', '3.500000', '1.000000', '2.500000',
                '100.000000', '250.000000', '12.345.678-K', 'Cliente', '', '', '7', 'OC1', 'Bodega', '2026-12-03',
            ]];
    } finally {
        unlink($path);
    }
});
$test('manual sales rejects the whole snapshot for invalid amounts, empty data or old timestamps', function() use ($salesMatrix, $manualSource, $now) {
    $rows = SalesPendingParser::parseMatrix($salesMatrix);
    $invalid = [...$rows, array_replace($rows[0], ['pending' => ''])];
    $result = ReportPayloadValidator::validateManualSales($manualSource, $invalid, $now, 1000, 168);
    $old = array_replace($manualSource, ['modified_at' => '2026-11-01T00:00:00Z']);
    return !$result['valid'] && $result['rejected'] === 1 && $result['rows'] === []
        && !ReportPayloadValidator::validateManualSales($manualSource, [], $now, 1000, 168)['valid']
        && !ReportPayloadValidator::validateManualSales($old, $rows, $now, 1000, 168)['valid'];
});
if (class_exists(\PhpOffice\PhpSpreadsheet\Spreadsheet::class)) {
    foreach (class_exists(ZipArchive::class) ? ['Xls', 'Xlsx'] : ['Xls'] as $format) {
        $test("manual sales reads native {$format} date cells from a temporary upload", function() use ($salesMatrix, $format) {
            $path = tempnam(sys_get_temp_dir(), 'vgv-nv');
            if ($path === false) return false;
            $book = new \PhpOffice\PhpSpreadsheet\Spreadsheet();
            try {
                $salesMatrix[2][1] = \PhpOffice\PhpSpreadsheet\Shared\Date::PHPToExcel(strtotime('2026-12-01T00:00:00Z'));
                $book->getActiveSheet()->fromArray($salesMatrix);
                \PhpOffice\PhpSpreadsheet\IOFactory::createWriter($book, $format)->save($path);
                $rows = SalesPendingParser::parseWorkbook($path, strtolower($format));
                return count($rows) === 1 && $rows[0]['issued_on'] === '2026-12-01'
                    && $rows[0]['product_code'] === 'A-01' && $rows[0]['pending'] === '2.5';
            } finally {
                $book->disconnectWorksheets();
                unlink($path);
            }
        });
    }
}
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
