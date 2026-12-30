<?php
declare(strict_types=1);

namespace Vgv\Intranet\Repositories;

use PDO;

/**
 * Códigos de vendedor adicionales de una cuenta (p. ej. una vendedora con códigos 12, 23 y 24 en Compudata).
 * El código principal sigue en apptms_admins.seller_code.
 */
final class SellerCodeRepository
{
    public const MAX_EXTRA = 5;
    private static bool $ensured = false;

    public function __construct(private PDO $db)
    {
    }

    /** La tabla se crea al primer uso para no depender de una migración manual en cPanel. */
    private function ensure(): void
    {
        if (self::$ensured) return;
        $this->db->exec(
            'CREATE TABLE IF NOT EXISTS apptms_admin_seller_codes (
               admin_id BIGINT UNSIGNED NOT NULL,
               seller_code INT UNSIGNED NOT NULL,
               created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
               PRIMARY KEY (admin_id, seller_code),
               KEY idx_extra_seller_code (seller_code)
             ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
        self::$ensured = true;
    }

    /** @return list<int> */
    public function extraFor(int $adminId): array
    {
        $this->ensure();
        $stmt = $this->db->prepare('SELECT seller_code FROM apptms_admin_seller_codes WHERE admin_id = ? ORDER BY seller_code');
        $stmt->execute([$adminId]);
        return array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN));
    }

    /** @return array<int, list<int>> admin_id => códigos adicionales. */
    public function all(): array
    {
        $this->ensure();
        $map = [];
        foreach ($this->db->query('SELECT admin_id, seller_code FROM apptms_admin_seller_codes ORDER BY seller_code')->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $map[(int)$row['admin_id']][] = (int)$row['seller_code'];
        }
        return $map;
    }

    /** @param list<int> $codes */
    public function replace(int $adminId, array $codes): void
    {
        $this->ensure();
        $this->db->prepare('DELETE FROM apptms_admin_seller_codes WHERE admin_id = ?')->execute([$adminId]);
        $insert = $this->db->prepare('INSERT INTO apptms_admin_seller_codes (admin_id, seller_code) VALUES (?, ?)');
        foreach ($codes as $code) $insert->execute([$adminId, $code]);
    }

    /** Cuenta activa (distinta de $exceptId) que ya usa el código como principal o adicional. */
    public function ownerOf(int $code, int $exceptId = 0): ?array
    {
        $this->ensure();
        $stmt = $this->db->prepare(
            'SELECT a.full_name, a.email FROM apptms_admins a
             LEFT JOIN apptms_admin_seller_codes x ON x.admin_id = a.id AND x.seller_code = ?
             WHERE a.active = 1 AND a.id <> ? AND (a.seller_code = ? OR x.seller_code IS NOT NULL)
             LIMIT 1'
        );
        $stmt->execute([$code, $exceptId, $code]);
        $owner = $stmt->fetch(PDO::FETCH_ASSOC);
        return $owner ?: null;
    }

    /**
     * Acepta lista o texto separado por comas; descarta el código principal y repetidos.
     * @return list<int>
     */
    public static function normalize(mixed $value, ?int $primary): array
    {
        if ($value === null || $value === '') return [];
        if (is_string($value)) $value = preg_split('/[\s,;]+/', trim($value), -1, PREG_SPLIT_NO_EMPTY);
        if (!is_array($value)) throw new \InvalidArgumentException('Los códigos adicionales deben ser una lista de números.');
        $codes = [];
        foreach ($value as $code) {
            if (is_string($code)) $code = trim($code);
            if (!is_int($code) && !(is_string($code) && ctype_digit($code))) {
                throw new \InvalidArgumentException('Código de vendedor adicional no válido: ' . (is_scalar($code) ? (string)$code : '?') . '.');
            }
            $code = (int)$code;
            if ($code > 0 && $code !== $primary) $codes[$code] = $code;
        }
        if ($codes !== [] && $primary === null) {
            throw new \InvalidArgumentException('Asigna un código de vendedor principal antes de agregar códigos adicionales.');
        }
        if (count($codes) > self::MAX_EXTRA) {
            throw new \InvalidArgumentException(sprintf('Una cuenta puede tener hasta %d códigos adicionales.', self::MAX_EXTRA));
        }
        ksort($codes);
        return array_values($codes);
    }
}
