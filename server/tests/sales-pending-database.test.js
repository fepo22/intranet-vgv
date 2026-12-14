const test = require("node:test");
const assert = require("node:assert/strict");
const { buildSalesPendingEntry } = require("../sales-pending-database");

const record = {
  id: 2, source_file: "C:\\Exporta\\Articulos_Pendientes.xls", source_modified_at: "2026-12-11 18:28:14.585968",
  issued_from: "2026-01-01", issued_to: "2026-12-11", row_count: 3, note_count: 2
};
const row = (overrides) => ({
  sale_note: "32943", issued_on: "2026-12-01", product_code: "21189", product_name: "TUBO PVC", quantity: "62.000000",
  unit: "TIR", delivered: "0.000000", pending: "62.000000", unit_price: "21792.000000", pending_amount: "1351104.000000",
  customer_name: "CONSTRUCTORA DON PEDRO LIMITADA", customer_rut: "76144575-8", project_code: "0", project_name: "ADMINISTRACION",
  seller_code: "5", purchase_order: "43851", warehouse: "B-1", delivery_text: "18/12/2026", ...overrides
});

test("los pendientes de XAMPP se agrupan por NV con cliente y RUT en su lugar", () => {
  const entry = buildSalesPendingEntry(record, [row({}), row({ product_code: "23486" }), row({ sale_note: "32944" })], new Date("2026-12-11T18:30:00Z"));
  assert.equal(entry.origin, "mysql");
  assert.equal(entry.source, "Articulos_Pendientes.xls");
  assert.equal(entry.fileModified, "2026-12-11T18:28:14.585Z");
  assert.equal(entry.notes.length, 2);
  const [note] = entry.notes;
  assert.deepEqual([note.id, note.client, note.clientRut, note.sellerCode, note.issueDate], ["NV-32943", "CONSTRUCTORA DON PEDRO LIMITADA", "76144575-8", 5, "2026-12-01"]);
  assert.deepEqual(note.lines.map((line) => [line.code, line.noteQty, line.deliveryDate]), [["21189", 62, "2026-12-18"], ["23486", 62, "2026-12-18"]]);
});

test("una carga incompleta en XAMPP no se muestra", () => {
  assert.throws(() => buildSalesPendingEntry(record, [row({})]), /no coinciden/);
});
