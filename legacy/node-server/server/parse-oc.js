const XLSX = require("xlsx");

const clean = (value) => String(value ?? "").trim();
const num = (value) => Number(value) || 0;

function isoDate(value) {
  const text = clean(value);
  let match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  match = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (match) return `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
  return "";
}

// Cada fila es una línea de OC a proveedor; solo se conservan las que tienen saldo por recibir (en tránsito).
function parseOc(buffer) {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: "" });
  const lines = [];
  for (const raw of rows) {
    const row = Object.fromEntries(Object.entries(raw).map(([key, value]) => [key.trim(), value]));
    const code = clean(row.CODIGO);
    const oc = clean(row["Nº ORDEN"] || row["N° ORDEN"]);
    if (!code || !oc || num(row["CAN SALDO"]) <= 0) continue;
    lines.push({
      oc,
      code,
      product: clean(row.ARTICULO),
      unit: clean(row["UM."]),
      ordered: num(row["CAN PEDIDA"]),
      received: num(row["CAN RECIBIDA"]),
      pending: num(row["CAN SALDO"]),
      subtotal: num(row.SUBTOTAL),
      supplier: clean(row.PROVEEDOR),
      contact: clean(row.CONTACTO),
      phone: clean(row.TELEFONO),
      issuedOn: isoDate(row["FECHA EMI"]),
      client: clean(row.Cliente),
      warehouse: clean(row.Bodega)
    });
  }
  return lines;
}

module.exports = { parseOc };
