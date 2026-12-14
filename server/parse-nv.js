const XLSX = require("xlsx");

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const text = (value) => (value === undefined || value === null ? "" : String(value).trim());
const number = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

function toIso(value) {
  if (value === undefined || value === null || value === "") return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "number") {
    const date = XLSX.SSF.parse_date_code(value);
    return date ? `${date.y}-${String(date.m).padStart(2, "0")}-${String(date.d).padStart(2, "0")}` : "";
  }
  const raw = String(value).trim();
  let match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  match = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (match) return `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
  return "";
}

const label = (iso) => {
  const [year, month, day] = iso.split("-");
  return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`;
};

// Columnas por posición: el encabezado del origen trae caracteres no estándar.
const COL = { nv: 0, issue: 1, code: 2, product: 3, ordered: 4, unit: 5, delivered: 6, pending: 7, price: 8, amount: 9, client: 10, rut: 11, siteCode: 12, site: 13, seller: 14, po: 15, warehouse: 16, delivery: 17 };

const isCsv = (buffer) => buffer.subarray(0, 8).toString("latin1").split("\0").length === 1 && !(buffer[0] === 0x50 && buffer[1] === 0x4b) && !(buffer[0] === 0xd0 && buffer[1] === 0xcf);

function readCsvRows(buffer) {
  let content = buffer.toString("utf8");
  if (content.includes("\uFFFD")) content = buffer.toString("latin1");
  return content.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim()).map((line) => line.split(";").map((cell) => cell.trim()));
}

// En el CSV las columnas razón social y RUT pueden venir intercambiadas respecto del encabezado.
const RUT_PATTERN = /^\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]$/;
function normalizeClientColumns(row) {
  if (RUT_PATTERN.test(text(row[COL.client])) && !RUT_PATTERN.test(text(row[COL.rut]))) [row[COL.client], row[COL.rut]] = [row[COL.rut], row[COL.client]];
  return row;
}

function parseWorkbook(buffer) {
  let allRows;
  if (isCsv(buffer)) {
    allRows = readCsvRows(buffer).map((row) => row.map((cell, index) => (index === COL.ordered || index === COL.delivered || index === COL.pending || index === COL.price || index === COL.amount ? cell.replace(",", ".") : cell)));
  } else {
    const workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
    allRows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1, defval: "", raw: true });
  }
  return buildNotes(allRows);
}

// Agrupa filas en el orden de columnas de COL (informe de Compudata) en notas de venta con sus líneas.
function buildNotes(allRows) {
  const rows = allRows.filter((row) => /^\d+$/.test(text(row[COL.nv])) && text(row[COL.code])).map(normalizeClientColumns);
  if (!rows.length) throw new Error("El archivo no contiene filas de artículos pendientes con el formato esperado.");

  const grouped = new Map();
  rows.forEach((row) => {
    const nv = text(row[COL.nv]);
    if (!grouped.has(nv)) grouped.set(nv, []);
    grouped.get(nv).push(row);
  });

  const notes = [];
  grouped.forEach((group, nv) => {
    const first = group[0];
    const issueDate = toIso(first[COL.issue]);
    const merged = new Map();
    group.forEach((row) => {
      const code = text(row[COL.code]);
      const current = merged.get(code);
      if (current) {
        current.repeats += 1;
        current.orderedQty += number(row[COL.ordered]);
        current.deliveredQty += number(row[COL.delivered]);
        current.noteQty += number(row[COL.pending]);
        current.pendingAmount += number(row[COL.amount]);
        return;
      }
      merged.set(code, {
        code,
        product: text(row[COL.product]),
        unit: text(row[COL.unit]),
        orderedQty: number(row[COL.ordered]),
        deliveredQty: number(row[COL.delivered]),
        noteQty: number(row[COL.pending]),
        price: number(row[COL.price]),
        pendingAmount: number(row[COL.amount]),
        warehouse: text(row[COL.warehouse]),
        deliveryDate: toIso(row[COL.delivery]),
        rawDelivery: text(row[COL.delivery]),
        repeats: 1
      });
    });

    const lines = [...merged.values()].map((line, index) => {
      const alerts = [];
      if (line.deliveredQty < 0) alerts.push(`Cantidad entregada negativa (${line.deliveredQty})`);
      if (line.noteQty !== line.orderedQty - line.deliveredQty) alerts.push(`Pendiente informado (${line.noteQty}) distinto de cantidad − entregada (${line.orderedQty - line.deliveredQty})`);
      if (line.repeats > 1) alerts.push(`Artículo repetido en la NV: ${line.repeats} filas sumadas`);
      if (line.rawDelivery && !line.deliveryDate) alerts.push(`Fecha de entrega no interpretable (${line.rawDelivery})`);
      if (line.deliveryDate && issueDate && line.deliveryDate < issueDate) alerts.push(`Fecha de entrega (${line.deliveryDate}) anterior a la emisión`);
      const { repeats, rawDelivery, ...clean } = line;
      return { id: `NVL-${nv}-${index + 1}`, ...clean, alerts };
    });

    notes.push({
      id: `NV-${nv}`,
      client: text(first[COL.client]),
      clientRut: text(first[COL.rut]),
      sellerCode: number(first[COL.seller]),
      status: "Abierta",
      date: issueDate ? label(issueDate) : "",
      issueDate,
      site: text(first[COL.site]),
      siteCode: number(first[COL.siteCode]),
      purchaseOrder: text(first[COL.po]),
      lines
    });
  });
  return notes;
}

module.exports = { parseWorkbook, buildNotes };
