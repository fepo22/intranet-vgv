<?php
declare(strict_types=1);

namespace Vgv\Intranet\Controllers;

use PDO;
use Vgv\Intranet\Auth\PasswordVerifier;
use Vgv\Intranet\Auth\SessionAuth;
use Vgv\Intranet\Middleware\Auth;
use Vgv\Intranet\Support\AuditLog;
use Vgv\Intranet\Support\JsonResponse;

final class UserAdminController
{
    public function list(PDO $db, array $admin): never
    {
        Auth::requireRole($admin, ['Gerencia', 'Administrativo']);
        $stmt = $db->query(
            'SELECT id, username, email, full_name, role, active, created_at, updated_at
             FROM apptms_admins
             ORDER BY full_name, email, username'
        );
        JsonResponse::send(['success' => true, 'users' => $stmt->fetchAll()]);
    }

    public function create(PDO $db, array $admin): never
    {
        Auth::requireRole($admin, ['Gerencia', 'Administrativo']);
        $body = $this->body();
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $fullName = trim((string)($body['fullName'] ?? ''));
        $role = (string)($body['role'] ?? '');
        $password = (string)($body['password'] ?? '');
        $this->validate($email, $fullName, $role, $password);
        $this->assertRoleAssignmentAllowed($admin, null, $role);
        $hash = PasswordVerifier::hashPassword($password);
        try {
            $stmt = $db->prepare(
                'INSERT INTO apptms_admins (username, email, full_name, password_hash, role, active)
                 VALUES (?, ?, ?, ?, ?, 1)'
            );
            $stmt->execute([$email, $email, $fullName, $hash, $role]);
            $id = (int)$db->lastInsertId();
            AuditLog::record($db, (int)$admin['id'], 'auth.user.created', ['user_id' => $id, 'email' => $email, 'role' => $role]);
            JsonResponse::send(['success' => true, 'user' => $this->getOne($db, $id)], 201);
        } catch (\PDOException $error) {
            if ((int)$error->errorInfo[1] === 1062) JsonResponse::error('Ya existe una cuenta con ese correo.', 409);
            throw $error;
        }
    }

    public function update(PDO $db, array $admin, int $id): never
    {
        Auth::requireRole($admin, ['Gerencia', 'Administrativo']);
        $body = $this->body();
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $fullName = trim((string)($body['fullName'] ?? ''));
        $role = (string)($body['role'] ?? '');
        $target = $this->getOne($db, $id);
        if ($id === (int)$admin['id'] && $active === 0) {
            JsonResponse::error('No puedes desactivar tu propia cuenta.', 400);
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
        try {
            $stmt = $db->prepare(
                'UPDATE apptms_admins
                 SET username = ?, email = ?, full_name = ?, role = ?, active = ?
                 WHERE id = ?'
            );
            $stmt->execute([$email, $email, $fullName, $role, $active, $id]);
            if ($stmt->rowCount() === 0 && !$this->getOneExists($db, $id)) JsonResponse::error('Usuario no encontrado.', 404);
            if ($active === 0) $db->prepare('DELETE FROM apptms_admin_sessions WHERE admin_id = ?')->execute([$id]);
            AuditLog::record($db, (int)$admin['id'], 'auth.user.updated', ['user_id' => $id, 'email' => $email, 'role' => $role, 'active' => $active]);
            JsonResponse::send(['success' => true, 'user' => $this->getOne($db, $id)]);
        } catch (\PDOException $error) {
            if ((int)$error->errorInfo[1] === 1062) JsonResponse::error('Ya existe una cuenta con ese correo.', 409);
            throw $error;
        }
    }

    public function resetPassword(PDO $db, array $admin, int $id): never
    {
        Auth::requireRole($admin, ['Gerencia', 'Administrativo']);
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
        Auth::requireRole($admin, ['Gerencia', 'Administrativo']);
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

    private function assertRoleAssignmentAllowed(array $admin, ?string $currentRole, string $newRole): void
    {
        $callerRole = (string)($admin['role'] ?? '');
        if ($callerRole !== 'Gerencia' && ($newRole === 'Gerencia' || $currentRole === 'Gerencia')) {
            JsonResponse::error('Solo Gerencia puede asignar o modificar cuentas con rol Gerencia.', 403);
        }
    }

    private function assertManagedAccount(array $admin, array $target): void
    {
        $callerRole = (string)($admin['role'] ?? '');
        if ($callerRole !== 'Gerencia' && (string)$target['role'] === 'Gerencia') {
            JsonResponse::error('Solo Gerencia puede gestionar cuentas con rol Gerencia.', 403);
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
            'SELECT id, username, email, full_name, role, active, created_at, updated_at
             FROM apptms_admins WHERE id = ? LIMIT 1'
        );
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        if (!$row) JsonResponse::error('Usuario no encontrado.', 404);
        return $row;
    }

    private function getOneExists(PDO $db, int $id): bool
    {
        $stmt = $db->prepare('SELECT 1 FROM apptms_admins WHERE id = ? LIMIT 1');
        $stmt->execute([$id]);
        return (bool)$stmt->fetchColumn();
    }
}
