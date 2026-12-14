const path = require("node:path");
const { getStockPool, utcIso } = require("./stock-database");

const COLUMNS = [
  "purchase_order", "issued_on", "product_code", "product_name", "unit", "ordered", "received", "pending", "subtotal",
  "supplier", "phone", "contact", "customer_name", "warehouse"
];
const NO_IMPORT = "Todavía no hay una importación de OC en tránsito confirmada en XAMPP.";

// Devuelve las líneas con la misma forma que parseOc; solo se conservan las que tienen saldo por recibir.
function buildOcEntry(record, rows, now = new Date()) {
  if (!record) throw new Error(NO_IMPORT);
  if (!rows.length || rows.length !== record.row_count) throw new Error("Las OC en tránsito no coinciden con la última carga confirmada.");
  if (new Set(rows.map((row) => String(row.purchase_order))).size !== record.order_count) {
    throw new Error("El número de OC no coincide con la carga confirmada.");
  }
  const lines = rows.filter((row) => Number(row.pending) > 0).map((row) => ({
    oc: String(row.purchase_order),
    code: row.product_code,
    product: row.product_name,
    unit: row.unit,
    ordered: Number(row.ordered),
    received: Number(row.received),
    pending: Number(row.pending),
    subtotal: Number(row.subtotal),
    supplier: row.supplier,
    contact: row.contact,
    phone: row.phone,
    issuedOn: row.issued_on,
    client: row.customer_name,
    warehouse: row.warehouse
  }));
  return {
    lines,
    origin: "mysql",
    source: path.win32.basename(record.source_file),
    importId: record.id,
    issuedFrom: record.issued_from,
    issuedTo: record.issued_to,
    fileModified: utcIso(record.source_modified_at),
    readAt: now.toISOString()
  };
}

async function readOcSnapshot(pool = getStockPool()) {
  const connection = await pool.getConnection();
  try {
    await connection.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    await connection.beginTransaction();
    const [imports] = await connection.query(
      "SELECT id, source_file, source_modified_at, issued_from, issued_to, row_count, order_count FROM purchase_pending_imports ORDER BY id DESC LIMIT 1"
    );
    if (!imports.length) throw new Error(NO_IMPORT);
    const [rows] = await connection.execute(
      `SELECT ${COLUMNS.join(", ")} FROM purchase_pending_current WHERE import_id = ? ORDER BY id`,
      [imports[0].id]
    );
    const entry = buildOcEntry(imports[0], rows);
    await connection.commit();
    return entry;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = { buildOcEntry, readOcSnapshot };
