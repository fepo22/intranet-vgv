const test = require("node:test");
const assert = require("node:assert/strict");

test("inventory shows one row per product before paginating and preserves raw stock", async () => {
  const { getInventoryPage } = await import("../../src/views/inventory.js");
  const items = Object.fromEntries(Array.from({ length: 205 }, (_, i) => [
    `P${String(i).padStart(3, "0")}`,
    { name: `Articulo ${i}`, unit: "UN", stock: i === 0 ? { "B-2": 1 } : { "B-1": -i, "B-2": i + 0.125 } }
  ]));
  assert.equal(getInventoryPage(items).rows.length, 100);
  assert.equal(getInventoryPage(items).total, 205);
  assert.equal(getInventoryPage(items, { page: 3 }).rows.length, 5);
  assert.equal(getInventoryPage(items, { warehouse: "B-1" }).total, 204);
  const result = getInventoryPage(items, { query: "p204", warehouse: "B-1", page: 99 });
  assert.equal(result.total, 1);
  assert.equal(result.page, 1);
  assert.deepEqual(result.rows[0].stock, { "B-1": -204, "B-2": 204.125 });
  assert.equal(getInventoryPage(items, { query: "no existe" }).total, 0);
});

test("inventory displays provenance, escapes source text and does not render all stock rows", async () => {
  const { renderInventory } = await import("../../src/views/inventory.js");
  const { setStock, setStockError } = await import("../../src/data/store.js");
  const items = Object.fromEntries(Array.from({ length: 150 }, (_, i) => [
    `P${i}`, { name: "<img src=x>", unit: "UN", stock: i === 0 ? { "B-1": -1.5, "B-2 <x>": 3 } : { "B-1": -1.5 } }
  ]));
  setStock(items, {
    sourceFile: "<script>.xls", fileModified: "2026-01-01T00:00:00Z",
    importedAt: "2026-01-01T00:01:00Z", readAt: "2026-01-01T00:02:00Z",
    rowCount: 151, itemCount: 150, warehouseCount: 2, stale: true
  });
  const html = renderInventory();
  assert.match(html, /más de 2 h 30 min/);
  assert.match(html, /&lt;script&gt;\.xls/);
  assert.match(html, /&lt;img src=x&gt;/);
  assert.match(html, /<th[^>]*>B-1<\/th><th[^>]*>B-2 &lt;x&gt;<\/th>/);
  assert.match(html, /<td>P0<\/td>[\s\S]*?<td>-1,5<\/td><td>3<\/td>/);
  assert.match(html, /<td>P1<\/td>[\s\S]*?<td>-1,5<\/td><td>—<\/td>/);
  assert.equal((html.match(/<tr>/g) || []).length, 101);
  assert.match(html, /Página 1 de 2/);
  setStockError("Conexión interrumpida");
  const unavailable = renderInventory();
  assert.match(unavailable, /Conexión interrumpida/);
  assert.doesNotMatch(unavailable, /<table/);
});
