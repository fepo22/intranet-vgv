<?php
declare(strict_types=1);

namespace Vgv\Intranet\Repositories;

use PDO;
use Vgv\Intranet\Support\ReportFreshness;

final class StagingRepository
{
    private PDO $db;

    public function __construct(PDO $db)
    {
        $this->db = $db;
    }

    public function stock(): array
    {
        $this->db->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
        $this->db->beginTransaction();
        try {
            $record = $this->db->query(
                'SELECT id, source_file, source_modified_at, imported_at, row_count, warehouse_count
                 FROM stock_imports ORDER BY id DESC LIMIT 1'
            )->fetch();
            if (!$record) throw new \RuntimeException('Todavía no hay una importación de inventario confirmada.');
            $stmt = $this->db->prepare(
                'SELECT warehouse, product_code, product_name, unit, quantity
                 FROM stock_current WHERE import_id = ? ORDER BY product_code, warehouse'
            );
            $stmt->execute([(int)$record['id']]);
            $rows = $stmt->fetchAll();
            $payload = $this->buildStock((array)$record, $rows);
            $this->db->commit();
            return $payload;
        } catch (\Throwable $error) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            throw $error;
        }
    }

    private function buildStock(array $record, array $rows): array
    {
        if (!$rows || count($rows) !== (int)$record['row_count']) {
            throw new \RuntimeException('El inventario no coincide con la última carga confirmada.');
        }
        $items = [];
        $warehouses = [];
        foreach ($rows as $row) {
            $code = (string)$row['product_code'];
            $warehouse = (string)$row['warehouse'];
            $quantity = (float)$row['quantity'];
            if ($warehouse === '' || $code === '' || !is_finite($quantity)) {
                throw new \RuntimeException('El inventario contiene un registro inválido.');
            }
            if (!isset($items[$code])) {
                $items[$code] = [
                    'name' => (string)$row['product_name'],
                    'unit' => (string)$row['unit'],
                    'stock' => [],
                ];
            }
            if (array_key_exists($warehouse, $items[$code]['stock'])) {
                throw new \RuntimeException('El inventario contiene un par producto/bodega duplicado.');
            }
            $items[$code]['stock'][$warehouse] = $quantity;
            $warehouses[$warehouse] = true;
        }
        if (count($warehouses) !== (int)$record['warehouse_count']) {
            throw new \RuntimeException('El número de bodegas no coincide con la carga confirmada.');
        }
        $fileModified = $this->utcIso((string)$record['source_modified_at']);
        $importedAt = $this->utcIso((string)$record['imported_at']);
        $readAt = gmdate('Y-m-d\TH:i:s\Z');
        $sourceFile = basename(str_replace('\\', '/', (string)$record['source_file']));
        return [
            'meta' => [
                'origin' => 'mysql',
                'source' => 'MySQL · inventario importado de Compudata',
                'sourceFile' => $sourceFile,
                'importId' => (int)$record['id'],
                'fileModified' => $fileModified,
                'importedAt' => $importedAt,
                'readAt' => $readAt,
                'itemCount' => count($items),
                'rowCount' => count($rows),
                'warehouseCount' => count($warehouses),
                ...ReportFreshness::metadata('stock', $fileModified),
            ],
            'items' => $items,
        ];
    }

    public function salesPending(): array
    {
        $this->db->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
        $this->db->beginTransaction();
        try {
            $record = $this->db->query(
                'SELECT id, source_file, source_modified_at, issued_from, issued_to, row_count, note_count
                 FROM sales_pending_imports ORDER BY id DESC LIMIT 1'
            )->fetch();
            if (!$record) throw new \RuntimeException('Todavía no hay una importación de pendientes confirmada.');
            $columns = 'sale_note, issued_on, product_code, product_name, quantity, unit, delivered, pending, unit_price,
                        pending_amount, customer_name, customer_rut, project_code, project_name, seller_code, purchase_order,
                        warehouse, delivery_text';
            $stmt = $this->db->prepare("SELECT {$columns} FROM sales_pending_current WHERE import_id = ? ORDER BY id");
            $stmt->execute([(int)$record['id']]);
            $rows = $stmt->fetchAll();
            $entry = \Vgv\Intranet\Services\SalesPendingParser::fromRows((array)$record, $rows);
            $this->db->commit();
            return $entry;
        } catch (\Throwable $error) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            throw $error;
        }
    }

    public function ocPending(): array
    {
        $this->db->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
        $this->db->beginTransaction();
        try {
            $record = $this->db->query(
                'SELECT id, source_file, source_modified_at, issued_from, issued_to, row_count, order_count
                 FROM purchase_pending_imports ORDER BY id DESC LIMIT 1'
            )->fetch();
            if (!$record) throw new \RuntimeException('Todavía no hay una importación de OC en tránsito confirmada.');
            $columns = 'purchase_order, issued_on, product_code, product_name, unit, ordered, received, pending, subtotal,
                        supplier, phone, contact, customer_name, warehouse';
            $stmt = $this->db->prepare("SELECT {$columns} FROM purchase_pending_current WHERE import_id = ? ORDER BY id");
            $stmt->execute([(int)$record['id']]);
            $rows = $stmt->fetchAll();
            $entry = \Vgv\Intranet\Services\OcParser::fromRows((array)$record, $rows);
            $this->db->commit();
            return $entry;
        } catch (\Throwable $error) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            throw $error;
        }
    }

    private function utcIso(string $value): string
    {
        $timestamp = strtotime(str_replace(' ', 'T', $value) . 'Z');
        if ($timestamp === false) throw new \RuntimeException('La carga contiene una fecha inválida.');
        return gmdate('Y-m-d\TH:i:s\Z', $timestamp);
    }
}
