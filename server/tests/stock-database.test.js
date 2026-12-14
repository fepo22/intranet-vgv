const test = require("node:test");
const assert = require("node:assert/strict");
const { buildStockPayload, readStockSnapshot } = require("../stock-database");

const record = {
  id: 7,
  source_file: "C:\\Exporta\\stock.xls",
  source_modified_at: "2026-12-11 15:44:00.000000",
  imported_at: "2026-12-11 15:45:00.000000",
  row_count: 2,
  warehouse_count: 2
};
const rows = [
  { warehouse: "B-1", product_code: "001", product_name: "Prueba", unit: "UN", quantity: "-1.250000" },
  { warehouse: "B-2", product_code: "001", product_name: "Prueba", unit: "UN", quantity: "3.500000" }
];

test("stock payload preserves codes, negative quantities and UTC provenance", () => {
  const payload = buildStockPayload(record, rows, new Date("2026-12-11T18:13:59.999Z"));
  assert.equal(payload.items["001"].stock["B-1"], -1.25);
  assert.equal(payload.items["001"].stock["B-2"], 3.5);
  assert.equal(payload.meta.sourceFile, "stock.xls");
  assert.equal(payload.meta.fileModified, "2026-12-11T15:44:00.000Z");
  assert.equal(payload.meta.itemCount, 1);
  assert.equal(payload.meta.rowCount, 2);
  assert.equal(payload.meta.stale, false);
  assert.equal(buildStockPayload(record, rows, new Date("2026-12-11T18:14:00Z")).meta.stale, true);
});

test("missing, incomplete, duplicate or invalid stock fails instead of producing empty success", () => {
  assert.throws(() => buildStockPayload(null, []), /no hay una importación/);
  assert.throws(() => buildStockPayload(record, rows.slice(0, 1)), /no coincide/);
  assert.throws(() => buildStockPayload(record, [rows[0], rows[0]]), /duplicado/);
  assert.throws(() => buildStockPayload(record, [{ ...rows[0], quantity: "invalid" }, rows[1]]), /inválido/);
  assert.throws(() => buildStockPayload({ ...record, warehouse_count: 3 }, rows), /bodegas/);
});

test("stock uses a consistent transaction and always releases the connection", async (t) => {
  const calls = [];
  const connection = {
    query: async (sql) => {
      calls.push(sql);
      return sql.startsWith("SELECT") ? [[record]] : [];
    },
    beginTransaction: async () => calls.push("begin"),
    execute: async (sql, params) => {
      assert.deepEqual(params, [7]);
      calls.push("rows");
      return [rows];
    },
    commit: async () => calls.push("commit"),
    rollback: async () => calls.push("rollback"),
    release: () => calls.push("release")
  };
  const pool = { getConnection: async () => connection };
  await readStockSnapshot(pool);
  assert.equal(calls[0], "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
  assert.equal(calls[1], "begin");
  assert.deepEqual(calls.slice(-3), ["rows", "commit", "release"]);
  calls.length = 0;
  t.mock.method(connection, "execute", async () => { throw new Error("database unavailable"); });
  await assert.rejects(readStockSnapshot(pool), /database unavailable/);
  assert.deepEqual(calls.slice(-2), ["rollback", "release"]);
  assert.ok(!calls.includes("commit"));
});
