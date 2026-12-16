const mysql = require("mysql2/promise");
const path = require("node:path");

const STALE_AFTER_MS = 150 * 60 * 1000;
let pool;

function getStockPool() {
  if (pool) return pool;
  if (!process.env.STAGING_DB_USER) throw new Error("Falta STAGING_DB_USER para consultar el inventario importado.");
  const port = Number(process.env.STAGING_DB_PORT || 3306);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("STAGING_DB_PORT debe ser un puerto válido.");
  pool = mysql.createPool({
    host: process.env.STAGING_DB_HOST || "127.0.0.1",
    port,
    database: process.env.STAGING_DB_NAME || "compudata_staging_local",
    user: process.env.STAGING_DB_USER,
    password: process.env.STAGING_DB_PASSWORD || "",
    charset: "utf8mb4",
    dateStrings: true,
    connectionLimit: 2,
    connectTimeout: 10000,
    waitForConnections: true,
    queueLimit: 10
  });
  return pool;
}

function utcIso(value) {
  const date = new Date(value.replace(" ", "T") + "Z");
  if (!Number.isFinite(date.getTime())) throw new Error("El inventario tiene una fecha de carga inválida.");
  return date.toISOString();
}

function buildStockPayload(record, rows, now = new Date()) {
  if (!record) throw new Error("Todavía no hay una importación de inventario confirmada en XAMPP.");
  if (!rows.length || rows.length !== record.row_count) throw new Error("El inventario no coincide con la última carga confirmada.");
  const items = Object.create(null);
  const warehouses = new Set();
  for (const row of rows) {
    const quantity = Number(row.quantity);
    if (!Number.isFinite(quantity) || !row.warehouse || !row.product_code) throw new Error("El inventario contiene un registro inválido.");
    const item = items[row.product_code] || (items[row.product_code] = {
      name: row.product_name,
      unit: row.unit,
      stock: Object.create(null)
    });
    if (Object.hasOwn(item.stock, row.warehouse)) throw new Error("El inventario contiene un par producto/bodega duplicado.");
    item.stock[row.warehouse] = quantity;
    warehouses.add(row.warehouse);
  }
  if (warehouses.size !== record.warehouse_count) throw new Error("El número de bodegas no coincide con la carga confirmada.");
  const fileModified = utcIso(record.source_modified_at);
  return {
    meta: {
      origin: "mysql",
      source: "MySQL · inventario importado de Compudata",
      sourceFile: path.win32.basename(record.source_file),
      importId: record.id,
      fileModified,
      importedAt: utcIso(record.imported_at),
      readAt: now.toISOString(),
      itemCount: Object.keys(items).length,
      rowCount: rows.length,
      warehouseCount: warehouses.size,
      stale: now.getTime() - new Date(fileModified).getTime() >= STALE_AFTER_MS
    },
    items
  };
}

async function readStockSnapshot(stockPool = getStockPool()) {
  const connection = await stockPool.getConnection();
  try {
    await connection.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    await connection.beginTransaction();
    const [imports] = await connection.query(
      "SELECT id, source_file, source_modified_at, imported_at, row_count, warehouse_count FROM stock_imports ORDER BY id DESC LIMIT 1"
    );
    if (!imports.length) throw new Error("Todavía no hay una importación de inventario confirmada en XAMPP.");
    const [rows] = await connection.execute(
      "SELECT warehouse, product_code, product_name, unit, quantity FROM stock_current WHERE import_id = ? ORDER BY product_code, warehouse",
      [imports[0].id]
    );
    const payload = buildStockPayload(imports[0], rows);
    await connection.commit();
    return payload;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = { buildStockPayload, readStockSnapshot, getStockPool, utcIso };
