<?php
declare(strict_types=1);

namespace Vgv\Intranet\Repositories;

use PDO;

/**
 * Carteras comerciales asignadas a cuentas Administrativo (máximo MAX_SELLERS por cuenta).
 * Pueden incluir cuentas Comercial y Gerencia Comercial con código de vendedor.
 */
final class PortfolioRepository
{
    public const MAX_SELLERS = 5;
    private static bool $ensured = false;

    public function __construct(private PDO $db)
    {
    }

    /** La tabla se crea al primer uso para no depender de una migración manual en cPanel. */
    private function ensure(): void
    {
        if (self::$ensured) return;
        $this->db->exec(
            'CREATE TABLE IF NOT EXISTS apptms_admin_portfolios (
               admin_id BIGINT UNSIGNED NOT NULL,
               commercial_id BIGINT UNSIGNED NOT NULL,
               created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
               PRIMARY KEY (admin_id, commercial_id),
               KEY idx_portfolio_commercial (commercial_id)
             ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
        self::$ensured = true;
    }

    /** @return list<array{id:int, fullName:string, sellerCode:int}> comerciales activos de la cartera. */
    public function sellersFor(int $adminId): array
    {
        $this->ensure();
        $stmt = $this->db->prepare(
            "SELECT c.id, c.full_name, c.email, c.seller_code
             FROM apptms_admin_portfolios p
             JOIN apptms_admins c ON c.id = p.commercial_id
             WHERE p.admin_id = ? AND c.role IN ('Comercial', 'Gerencia Comercial') AND c.active = 1 AND c.seller_code IS NOT NULL
             ORDER BY c.full_name"
        );
        $stmt->execute([$adminId]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        $extras = $rows === [] ? [] : self::extraCodes($this->db);
        return array_map(static fn(array $row): array => [
            'id' => (int)$row['id'],
            'fullName' => (string)($row['full_name'] ?: $row['email']),
            'sellerCode' => (int)$row['seller_code'],
            'sellerCodes' => array_values(array_unique([(int)$row['seller_code'], ...($extras[(int)$row['id']] ?? [])])),
        ], $rows);
    }

    /** @return array<int, list<int>> */
    private static function extraCodes(PDO $db): array
    {
        try {
            return (new SellerCodeRepository($db))->all();
        } catch (\Throwable $error) {
            error_log('Códigos de vendedor adicionales: ' . $error::class);
            return [];
        }
    }

    /** @return array<int, list<int>> admin_id => ids de comerciales asignados. */
    public function all(): array
    {
        $this->ensure();
        $map = [];
        foreach ($this->db->query('SELECT admin_id, commercial_id FROM apptms_admin_portfolios')->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $map[(int)$row['admin_id']][] = (int)$row['commercial_id'];
        }
        return $map;
    }

    /** @param list<int> $commercialIds */
    public function replace(int $adminId, array $commercialIds): void
    {
        $this->ensure();
        $ids = self::normalizeIds($commercialIds);
        if ($ids !== []) {
            $marks = implode(',', array_fill(0, count($ids), '?'));
            $stmt = $this->db->prepare("SELECT COUNT(*) FROM apptms_admins
                 WHERE role IN ('Comercial', 'Gerencia Comercial') AND seller_code IS NOT NULL AND id IN ($marks)");
            $stmt->execute($ids);
            if ((int)$stmt->fetchColumn() !== count($ids)) {
                throw new \InvalidArgumentException('La cartera solo puede incluir cuentas Comercial o Gerencia Comercial con código de vendedor.');
            }
        }
        $this->db->prepare('DELETE FROM apptms_admin_portfolios WHERE admin_id = ?')->execute([$adminId]);
        $insert = $this->db->prepare('INSERT INTO apptms_admin_portfolios (admin_id, commercial_id) VALUES (?, ?)');
        foreach ($ids as $id) $insert->execute([$adminId, $id]);
    }

    /** @return list<int> */
    public static function normalizeIds(mixed $value): array
    {
        if (!is_array($value)) throw new \InvalidArgumentException('La cartera debe ser una lista de cuentas Comerciales.');
        $ids = [];
        foreach ($value as $id) {
            if (!is_int($id) && !(is_string($id) && ctype_digit($id))) throw new \InvalidArgumentException('Cuenta Comercial no válida en la cartera.');
            if ((int)$id > 0) $ids[(int)$id] = (int)$id;
        }
        if (count($ids) > self::MAX_SELLERS) {
            throw new \InvalidArgumentException(sprintf('Un Administrativo puede tener hasta %d comerciales asignados.', self::MAX_SELLERS));
        }
        return array_values($ids);
    }

    /**
     * Códigos de vendedor que la cuenta puede ver; null = sin restricción por vendedor.
     * @return list<int>|null
     */
    public static function sellerScope(PDO $db, array $admin): ?array
    {
        $role = (string)($admin['role'] ?? '');
        if ($role === 'Comercial') {
            if (($admin['seller_code'] ?? null) === null) return [];
            $extras = self::extraCodes($db)[(int)($admin['id'] ?? 0)] ?? [];
            return array_values(array_unique([(int)$admin['seller_code'], ...$extras]));
        }
        if ($role === 'Administrativo') {
            $codes = [];
            foreach ((new self($db))->sellersFor((int)$admin['id']) as $seller) array_push($codes, ...$seller['sellerCodes']);
            return array_values(array_unique($codes));
        }
        return null;
    }
}
