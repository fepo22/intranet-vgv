<?php
declare(strict_types=1);

namespace Vgv\Intranet\Controllers;

use PDO;
use Vgv\Intranet\Auth\PasswordVerifier;
use Vgv\Intranet\Auth\SessionAuth;
use Vgv\Intranet\Middleware\Auth;
use Vgv\Intranet\Repositories\PortfolioRepository;
use Vgv\Intranet\Repositories\SellerCodeRepository;
use Vgv\Intranet\Support\AuditLog;
use Vgv\Intranet\Support\JsonResponse;

final class UserAdminController
{
    private const MANAGER_ROLES = ['Gerencia', 'Administrativo', 'Gerencia Comercial'];
    /** Gerencia Comercial solo ve y gestiona las cuentas de su equipo. */
    private const COMMERCIAL_TEAM_ROLES = ['Comercial', 'Administrativo'];
    /** Cuentas con código de vendedor: obligatorio en Comercial y opcional en Gerencia Comercial (cartera propia). */
    private const SELLER_ROLES = ['Comercial', 'Gerencia Comercial'];
    private const PORTFOLIO_MANAGERS = [SessionAuth::SUPERUSER_ROLE, 'Gerencia', 'Gerencia Comercial'];

    public function list(PDO $db, array $admin): never
    {
        Auth::requireRole($admin, self::MANAGER_ROLES);
        $stmt = $db->query(
            'SELECT id, username, email, full_name, role, seller_code, active, created_at, updated_at
             FROM apptms_admins
             ORDER BY full_name, email, username'
        );
        $users = $stmt->fetchAll();
        if (($admin['role'] ?? '') === 'Gerencia Comercial') {
            $users = array_values(array_filter($users, static fn(array $user): bool =>
                in_array($user['role'], self::COMMERCIAL_TEAM_ROLES, true) || (int)$user['id'] === (int)$admin['id']));
        }
        try {
            $portfolios = (new PortfolioRepository($db))->all();
        } catch (\Throwable $error) {
            error_log('Carteras comerciales: ' . $error::class);
            $portfolios = [];
        }
        $extraCodes = $this->extraCodeMap($db);
        foreach ($users as &$user) {
            $user['portfolio'] = $portfolios[(int)$user['id']] ?? [];
            $user['extraSellerCodes'] = $extraCodes[(int)$user['id']] ?? [];
        }
        unset($user);
        JsonResponse::send(['success' => true, 'users' => $users]);
    }

    public function create(PDO $db, array $admin): never
    {
        Auth::requireRole($admin, self::MANAGER_ROLES);
        $body = $this->body();
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $fullName = trim((string)($body['fullName'] ?? ''));
        $role = (string)($body['role'] ?? '');
        $password = (string)($body['password'] ?? '');
        $sellerCode = in_array($role, self::SELLER_ROLES, true) && isset($body['sellerCode']) && (int)$body['sellerCode'] > 0 ? (int)$body['sellerCode'] : null;
        if ($role === 'Comercial' && $sellerCode === null) {
            JsonResponse::error('Una cuenta Comercial debe tener código de vendedor.', 400);
        }
        $this->validate($email, $fullName, $role, $password);
        $this->assertRoleAssignmentAllowed($admin, null, $role);
        $extraCodes = $this->requestedExtraCodes($role, $sellerCode, $body) ?? [];
        foreach ([$sellerCode, ...$extraCodes] as $code) $this->assertSellerCodeAvailable($db, $code, null);
        $portfolio = $this->requestedPortfolio($admin, $role, $body);
        $hash = PasswordVerifier::hashPassword($password);
        try {
            $stmt = $db->prepare(
                'INSERT INTO apptms_admins                 (username, email, full_name, password_hash, role, seller_code, active)
                VALUES (?, ?, ?, ?, ?, ?, 1)'
            );
            $stmt->execute([$email, $email, $fullName, $hash, $role, $sellerCode]);
            $id = (int)$db->lastInsertId();
            $this->savePortfolio($db, $admin, $id, $portfolio);
            if ($extraCodes !== []) (new SellerCodeRepository($db))->replace($id, $extraCodes);
            AuditLog::record($db, (int)$admin['id'], 'auth.user.created', ['user_id' => $id, 'email' => $email, 'role' => $role, 'extraSellerCodes' => $extraCodes]);
            JsonResponse::send(['success' => true, 'user' => $this->getOne($db, $id)], 201);
        } catch (\PDOException $error) {
            if ((int)$error->errorInfo[1] === 1062) JsonResponse::error('Ya existe una cuenta con ese correo.', 409);
            throw $error;
        }
    }

    public function import(PDO $db, array $admin): never
    {
        Auth::requireRole($admin, ['Gerencia', 'Administrativo']);
        $file = $_FILES['file'] ?? [];
        $uploadError = $file['error'] ?? UPLOAD_ERR_NO_FILE;
        if (in_array($uploadError, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)) {
            JsonResponse::error('El archivo supera el límite de subida del servidor.', 413);
        }
        $path = $file['tmp_name'] ?? null;
        $bytes = $file['size'] ?? null;
        $filename = $file['name'] ?? null;
        if ($uploadError !== UPLOAD_ERR_OK || !is_string($path) || !is_uploaded_file($path)
            || !is_int($bytes) || $bytes < 1 || !is_string($filename)) {
            JsonResponse::error('No se recibió un archivo CSV completo.', 400);
        }
        if ($bytes > 5 * 1024 * 1024) {
            JsonResponse::error('El archivo supera el límite de 5 MB.', 413);
        }
        $name = basename(str_replace('\\', '/', $filename));
        $extension = strtolower(pathinfo($name, PATHINFO_EXTENSION));
        if ($extension !== 'csv') {
            JsonResponse::error('Formato no soportado. Usa un archivo CSV.', 415);
        }

        try {
            $accounts = \Vgv\Intranet\Services\BulkUserImportParser::parseCsv($path);
        } catch (\InvalidArgumentException $error) {
            JsonResponse::error($error->getMessage(), 422);
        }

        $emails = [];
        $errors = [];
        foreach ($accounts as $account) {
            $line = $account['line'];
            if (!filter_var($account['email'], FILTER_VALIDATE_EMAIL)) {
                $errors[] = ['line' => $line, 'email' => $account['email'], 'error' => 'Correo no válido'];
            }
            if ($account['fullName'] === '' || strlen($account['fullName']) > 120) {
                $errors[] = ['line' => $line, 'email' => $account['email'], 'error' => 'Nombre no válido'];
            }
            if (!in_array($account['role'], SessionAuth::ROLES, true)) {
                $errors[] = ['line' => $line, 'email' => $account['email'], 'error' => 'Rol no válido'];
            }
            if ($account['role'] === 'Comercial'
                && (!ctype_digit($account['sellerCode']) || (int)$account['sellerCode'] <= 0)) {
                $errors[] = ['line' => $line, 'email' => $account['email'], 'error' => 'Código de vendedor requerido'];
            }
            $roleError = $this->roleManagementError((string)$admin['role'], $account['role']);
            if ($roleError !== null) {
                $errors[] = ['line' => $line, 'email' => $account['email'], 'error' => $roleError];
            }
            if (isset($emails[$account['email']])) {
                $errors[] = ['line' => $line, 'email' => $account['email'], 'error' => 'Correo repetido en el archivo'];
            }
            $emails[$account['email']] = true;
        }

        foreach ($accounts as $account) {
            if ($account['email'] === '') continue;
            $stmt = $db->prepare('SELECT id FROM apptms_admins WHERE email = ? OR username = ? LIMIT 1');
            $stmt->execute([$account['email'], $account['email']]);
            if ($stmt->fetchColumn() !== false) {
                $errors[] = ['line' => $account['line'], 'email' => $account['email'], 'error' => 'Ya existe una cuenta'];
            }
        }
        $sellerCodes = [];
        $codes = new SellerCodeRepository($db);
        foreach ($accounts as $account) {
            if ($account['role'] !== 'Comercial' || !ctype_digit($account['sellerCode'])) continue;
            $code = (int)$account['sellerCode'];
            if ($codes->ownerOf($code) !== null || isset($sellerCodes[$code])) {
                $errors[] = ['line' => $account['line'], 'email' => $account['email'], 'error' => "Código de vendedor $code ya asignado"];
            }
            $sellerCodes[$code] = true;
        }
        if ($errors) {
            JsonResponse::send([
                'success' => false,
                'created' => 0,
                'errors' => $errors,
                'message' => 'No se creó ninguna cuenta. Corrige el archivo y vuelve a cargarlo.',
            ], 422);
        }

        $created = [];
        try {
            $db->beginTransaction();
            foreach ($accounts as $account) {
                $temporary = 'Vgv-' . rtrim(strtr(base64_encode(random_bytes(18)), '+/', '-_'), '=');
                $hash = PasswordVerifier::hashPassword($temporary);
                $stmt = $db->prepare(
                    'INSERT INTO apptms_admins
                     (username, email, full_name, password_hash, role, seller_code, active, must_change_password)
                     VALUES (?, ?, ?, ?, ?, ?, 1, 1)'
                );
                $sellerCode = $account['role'] === 'Comercial' ? (int)$account['sellerCode'] : null;
                $stmt->execute([$account['email'], $account['email'], $account['fullName'], $hash, $account['role'], $sellerCode]);
                $id = (int)$db->lastInsertId();
                $created[] = [
                    'id' => $id,
                    'fullName' => $account['fullName'],
                    'email' => $account['email'],
                    'role' => $account['role'],
                    'sellerCode' => $account['role'] === 'Comercial' ? (int)$account['sellerCode'] : null,
                    'temporaryPassword' => $temporary,
                ];
                AuditLog::record($db, (int)$admin['id'], 'auth.user.bulk_created', [
                    'user_id' => $id,
                    'email' => $account['email'],
                    'role' => $account['role'],
                ]);
            }
            $db->commit();
        } catch (\Throwable $error) {
            if ($db->inTransaction()) $db->rollBack();
            error_log('Carga masiva de usuarios: ' . $error::class . ': ' . $error->getMessage());
            JsonResponse::error('No se pudieron crear las cuentas. No se aplicaron cambios.', 500);
        }

        JsonResponse::send([
            'success' => true,
            'created' => count($created),
            'accounts' => $created,
            'errors' => [],
            'message' => count($created) . ' cuenta(s) creada(s). Cada usuario debe cambiar su contraseña temporal.',
        ], 201);
    }

    public function update(PDO $db, array $admin, int $id): never
    {
        Auth::requireRole($admin, self::MANAGER_ROLES);
        $body = $this->body();
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $fullName = trim((string)($body['fullName'] ?? ''));
        $role = (string)($body['role'] ?? '');
        $target = $this->getOne($db, $id);
        $sellerCode = in_array($role, self::SELLER_ROLES, true) && isset($body['sellerCode']) && (int)$body['sellerCode'] > 0 ? (int)$body['sellerCode'] : null;
        if ($role === 'Comercial' && ($sellerCode === null || $sellerCode <= 0)) {
            JsonResponse::error('Una cuenta Comercial debe tener código de vendedor.', 400);
        }
        $active = array_key_exists('active', $body)
            ? (($body['active'] === true || $body['active'] === 1 || $body['active'] === 'true') ? 1 : 0)
            : (int)$target['active'];
        if ($id === (int)$admin['id'] && $active === 0) {
            JsonResponse::error('No puedes desactivar tu propia cuenta.', 400);
        }
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) JsonResponse::error('El correo no es válido.', 400);
        if ($fullName === '' || strlen($fullName) > 120) JsonResponse::error('El nombre no es válido.', 400);
        if (!in_array($role, SessionAuth::ROLES, true)) JsonResponse::error('El rol no es válido.', 400);
        $this->assertRoleAssignmentAllowed($admin, (string)$target['role'], $role);
        $extraCodes = $this->requestedExtraCodes($role, $sellerCode, $body);
        if ($active === 1) {
            $checkedExtras = $extraCodes ?? ($sellerCode === null ? [] : $this->extraCodesFor($db, $id));
            foreach ([$sellerCode, ...$checkedExtras] as $code) $this->assertSellerCodeAvailable($db, $code, $id);
        }
        $portfolio = $this->requestedPortfolio($admin, $role, $body);
        try {
            $stmt = $db->prepare(
                'UPDATE apptms_admins
                 SET username = ?, email = ?, full_name = ?, role = ?, seller_code = ?, active = ?
                 WHERE id = ?'
            );
            $stmt->execute([$email, $email, $fullName, $role, $sellerCode, $active, $id]);
            if ($stmt->rowCount() === 0 && !$this->getOneExists($db, $id)) JsonResponse::error('Usuario no encontrado.', 404);
            if ($active === 0) $db->prepare('DELETE FROM apptms_admin_sessions WHERE admin_id = ?')->execute([$id]);
            $this->savePortfolio($db, $admin, $id, $portfolio);
            if ($extraCodes !== null) (new SellerCodeRepository($db))->replace($id, $extraCodes);
            AuditLog::record($db, (int)$admin['id'], 'auth.user.updated', ['user_id' => $id, 'email' => $email, 'role' => $role, 'active' => $active, 'portfolio' => $portfolio, 'extraSellerCodes' => $extraCodes]);
            JsonResponse::send(['success' => true, 'user' => $this->getOne($db, $id)]);
        } catch (\PDOException $error) {
            if ((int)$error->errorInfo[1] === 1062) JsonResponse::error('Ya existe una cuenta con ese correo.', 409);
            throw $error;
        }
    }

    public function resetPassword(PDO $db, array $admin, int $id): never
    {
        Auth::requireRole($admin, self::MANAGER_ROLES);
        $row = $this->getOne($db, $id);
        $this->assertManagedAccount($admin, $row);
        $temporary = rtrim(strtr(base64_encode(random_bytes(18)), '+/', '-_'), '=');
        $temporary = 'Vgv-' . $temporary;
        $hash = PasswordVerifier::hashPassword($temporary);
        $db->prepare('UPDATE apptms_admins SET password_hash = ?, must_change_password = 1, updated_at = UTC_TIMESTAMP() WHERE id = ?')
            ->execute([$hash, $id]);
        $db->prepare('DELETE FROM apptms_admin_sessions WHERE admin_id = ?')->execute([$id]);
        AuditLog::record($db, (int)$admin['id'], 'auth.user.password_reset', ['user_id' => $id]);
        JsonResponse::send([
            'success' => true,
            'user' => $row,
            'temporaryPassword' => $temporary,
            'message' => 'Entrega esta contraseña temporal al usuario y exige cambiarla al iniciar.',
        ]);
    }

    public function delete(PDO $db, array $admin, int $id): never
    {
        Auth::requireRole($admin, self::MANAGER_ROLES);
        if ($id === (int)$admin['id']) JsonResponse::error('No puedes desactivar tu propia cuenta.', 400);
        $target = $this->getOne($db, $id);
        $this->assertManagedAccount($admin, $target);
        $db->prepare('UPDATE apptms_admins SET active = 0, updated_at = UTC_TIMESTAMP() WHERE id = ?')->execute([$id]);
        if (!$this->getOneExists($db, $id)) JsonResponse::error('Usuario no encontrado.', 404);
        $db->prepare('DELETE FROM apptms_admin_sessions WHERE admin_id = ?')->execute([$id]);
        AuditLog::record($db, (int)$admin['id'], 'auth.user.deleted', ['user_id' => $id]);
        JsonResponse::send(['success' => true]);
    }

    private function validate(string $email, string $fullName, string $role, string $password): void
    {
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) JsonResponse::error('El correo no es válido.', 400);
        if ($fullName === '' || strlen($fullName) > 120) JsonResponse::error('El nombre no es válido.', 400);
        if (!in_array($role, SessionAuth::ROLES, true)) JsonResponse::error('El rol no es válido.', 400);
        if (strlen($password) < 12) JsonResponse::error('La contraseña debe tener al menos 12 caracteres.', 400);
    }

    /** Un código de vendedor pertenece a una sola cuenta activa. */
    private function assertSellerCodeAvailable(PDO $db, ?int $sellerCode, ?int $exceptId): void
    {
        if ($sellerCode === null) return;
        $owner = (new SellerCodeRepository($db))->ownerOf($sellerCode, $exceptId ?? 0);
        if ($owner) {
            JsonResponse::error(sprintf('El código de vendedor %d ya está asignado a %s.', $sellerCode, (string)($owner['full_name'] ?: $owner['email'])), 409);
        }
    }

    /**
     * Códigos adicionales pedidos: [] si la cuenta deja de tener código, null si no se modifican.
     * @return list<int>|null
     */
    private function requestedExtraCodes(string $role, ?int $sellerCode, array $body): ?array
    {
        if (!in_array($role, self::SELLER_ROLES, true) || $sellerCode === null) return [];
        if (!array_key_exists('extraSellerCodes', $body)) return null;
        try {
            return SellerCodeRepository::normalize($body['extraSellerCodes'], $sellerCode);
        } catch (\InvalidArgumentException $error) {
            JsonResponse::error($error->getMessage(), 422);
        }
    }

    /** @return array<int, list<int>> */
    private function extraCodeMap(PDO $db): array
    {
        try {
            return (new SellerCodeRepository($db))->all();
        } catch (\Throwable $error) {
            error_log('Códigos de vendedor adicionales: ' . $error::class);
            return [];
        }
    }

    /** @return list<int> */
    private function extraCodesFor(PDO $db, int $id): array
    {
        return $this->extraCodeMap($db)[$id] ?? [];
    }

    private function assertRoleAssignmentAllowed(array $admin, ?string $currentRole, string $newRole): void
    {
        $callerRole = (string)($admin['role'] ?? '');
        $error = $this->roleManagementError($callerRole, $newRole)
            ?? ($currentRole === null ? null : $this->roleManagementError($callerRole, $currentRole));
        if ($error !== null) JsonResponse::error($error . '.', 403);
    }

    private function assertManagedAccount(array $admin, array $target): void
    {
        $error = $this->roleManagementError((string)($admin['role'] ?? ''), (string)$target['role']);
        if ($error !== null) JsonResponse::error($error . '.', 403);
    }

    private function roleManagementError(string $callerRole, string $targetRole): ?string
    {
        if ($callerRole === 'Gerencia Comercial' && !in_array($targetRole, self::COMMERCIAL_TEAM_ROLES, true)) {
            return 'Gerencia Comercial solo gestiona cuentas Comercial y Administrativo';
        }
        if ($targetRole === 'Gerencia Comercial' && !in_array($callerRole, [SessionAuth::SUPERUSER_ROLE, 'Gerencia'], true)) {
            return 'Solo Gerencia o Administrador pueden asignar o gestionar cuentas Gerencia Comercial';
        }
        if ($targetRole === SessionAuth::SUPERUSER_ROLE && $callerRole !== SessionAuth::SUPERUSER_ROLE) {
            return 'Solo Administrador puede asignar o gestionar cuentas Administrador';
        }
        if ($targetRole === 'Gerencia' && !in_array($callerRole, [SessionAuth::SUPERUSER_ROLE, 'Gerencia'], true)) {
            return 'Solo Gerencia o Administrador pueden asignar o gestionar cuentas Gerencia';
        }
        return null;
    }

    /**
     * Cartera comercial pedida para la cuenta: [] si deja de ser Administrativo, null si no se modifica.
     * @return list<int>|null
     */
    private function requestedPortfolio(array $admin, string $role, array $body): ?array
    {
        if ($role !== 'Administrativo') return [];
        if (!array_key_exists('portfolio', $body)) return null;
        if (!in_array((string)($admin['role'] ?? ''), self::PORTFOLIO_MANAGERS, true)) {
            JsonResponse::error('Solo Administrador, Gerencia o Gerencia Comercial pueden asignar carteras comerciales.', 403);
        }
        try {
            return PortfolioRepository::normalizeIds($body['portfolio']);
        } catch (\InvalidArgumentException $error) {
            JsonResponse::error($error->getMessage(), 422);
        }
    }

    /** @param list<int>|null $portfolio */
    private function savePortfolio(PDO $db, array $admin, int $id, ?array $portfolio): void
    {
        if ($portfolio === null) return;
        try {
            (new PortfolioRepository($db))->replace($id, $portfolio);
        } catch (\InvalidArgumentException $error) {
            JsonResponse::error($error->getMessage(), 422);
        }
    }

    private function body(): array
    {
        $body = json_decode(file_get_contents('php://input') ?: '', true);
        return is_array($body) ? $body : [];
    }

    private function getOne(PDO $db, int $id): array
    {
        $stmt = $db->prepare(
            'SELECT id, username, email, full_name, role, seller_code, active, created_at, updated_at
             FROM apptms_admins WHERE id = ? LIMIT 1'
        );
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        if (!$row) JsonResponse::error('Usuario no encontrado.', 404);
        $row['extraSellerCodes'] = $this->extraCodesFor($db, $id);
        return $row;
    }

    private function getOneExists(PDO $db, int $id): bool
    {
        $stmt = $db->prepare('SELECT 1 FROM apptms_admins WHERE id = ? LIMIT 1');
        $stmt->execute([$id]);
        return (bool)$stmt->fetchColumn();
    }
}
