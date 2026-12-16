const path = require("node:path");
const { buildNotes } = require("./parse-nv");
const { getStockPool, utcIso } = require("./stock-database");

const COLUMNS = [
  "sale_note", "issued_on", "product_code", "product_name", "quantity", "unit", "delivered", "pending", "unit_price",
  "pending_amount", "customer_name", "customer_rut", "project_code", "project_name", "seller_code", "purchase_order",
  "warehouse", "delivery_text"
];

function buildSalesPendingEntry(record, rows, now = new Date()) {
  if (!record) throw new Error("Todavía no hay una importación de pendientes confirmada en XAMPP.");
  if (!rows.length || rows.length !== record.row_count) throw new Error("Los pendientes no coinciden con la última carga confirmada.");
  const notes = buildNotes(rows.map((row) => COLUMNS.map((column) => row[column])));
  if (notes.length !== record.note_count) throw new Error("El número de notas no coincide con la carga confirmada.");
  return {
    notes,
    origin: "mysql",
    source: path.win32.basename(record.source_file),
    importId: record.id,
    issuedFrom: record.issued_from,
    issuedTo: record.issued_to,
    fileModified: utcIso(record.source_modified_at),
    readAt: now.toISOString()
  };
}

async function readSalesPendingSnapshot(pool = getStockPool()) {
  const connection = await pool.getConnection();
  try {
    await connection.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    await connection.beginTransaction();
    const [imports] = await connection.query(
      "SELECT id, source_file, source_modified_at, issued_from, issued_to, row_count, note_count FROM sales_pending_imports ORDER BY id DESC LIMIT 1"
    );
    if (!imports.length) throw new Error("Todavía no hay una importación de pendientes confirmada en XAMPP.");
    const [rows] = await connection.execute(
      `SELECT ${COLUMNS.join(", ")} FROM sales_pending_current WHERE import_id = ? ORDER BY id`,
      [imports[0].id]
    );
    const entry = buildSalesPendingEntry(imports[0], rows);
    await connection.commit();
    return entry;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = { buildSalesPendingEntry, readSalesPendingSnapshot };
