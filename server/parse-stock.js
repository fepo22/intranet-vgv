const XLSX = require("xlsx");

const clean = (value) => String(value ?? "").trim();

// Devuelve { [codigo]: { name, unit, stock: { [bodega]: cantidad } } } sumando filas repetidas por código y bodega.
function parseStock(buffer) {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: "" });
  const items = {};
  for (const row of rows) {
    const code = clean(row.CODIGO);
    const warehouse = clean(row.BODEGA);
    if (!code || !warehouse) continue;
    const item = items[code] || (items[code] = { name: clean(row.ARTICULO), unit: clean(row.UMED), stock: {} });
    item.stock[warehouse] = Math.round(((item.stock[warehouse] || 0) + (Number(row.STOCK) || 0)) * 1000) / 1000;
  }
  return items;
}

module.exports = { parseStock };
