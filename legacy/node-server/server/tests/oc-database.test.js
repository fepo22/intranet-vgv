const assert = require("node:assert/strict");
const test = require("node:test");
const { buildOcEntry } = require("../oc-database");

const record = {
  id: 1, source_file: "C:\\Exporta\\oc.xls", source_modified_at: "2026-12-11 18:42:43", issued_from: "2026-01-01",
  issued_to: "2026-12-11", row_count: 2, order_count: 1
};
const row = {
  purchase_order: 31507, issued_on: "2026-12-01", product_code: "0080-047", product_name: "DESAGUE", unit: "C/U",
  ordered: "50.000000", received: "20.500000", pending: "29.500000", subtotal: "160000.000000", supplier: "HOFFENS",
  phone: "27267600", contact: "E.ARAYA", customer_name: "LA RIOJA", warehouse: "B-2"
};

test("buildOcEntry entrega las líneas con la forma de parseOc", () => {
  const entry = buildOcEntry(record, [row, { ...row, product_code: "X", pending: "0.000000" }]);
  assert.equal(entry.lines.length, 1);
  assert.deepEqual(
    [entry.lines[0].oc, entry.lines[0].pending, entry.lines[0].client, entry.lines[0].issuedOn, entry.fileModified],
    ["31507", 29.5, "LA RIOJA", "2026-12-01", "2026-12-11T18:42:43.000Z"]
  );
});

test("buildOcEntry rechaza una carga incompleta", () => {
  assert.throws(() => buildOcEntry(record, [row]), /no coinciden/);
});
