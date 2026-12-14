const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { mock } = require("node:test");

process.env.NVP_PATH = "";
process.env.OC_PATH = "";
const database = require("../database");
const stockDatabase = require("../stock-database");
let failStock = false;
let revision = 1;
mock.method(database, "findAdminBySession", async () => ({ id: 1, username: "test" }));
mock.method(stockDatabase, "readStockSnapshot", async () => {
  if (failStock) throw new Error("test database unavailable");
  return { meta: { origin: "mysql", importId: revision }, items: { "001": { name: "Prueba", unit: "UN", stock: { "B-1": -2 } } } };
});
const { app } = require("../server");

test("stock API requires auth, refreshes MySQL and never falls back to network files", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}`;
  const headers = { Cookie: `intranet_vgv_admin_session=${"a".repeat(43)}` };
  const unauthenticated = await fetch(`${url}/api/stock`);
  assert.equal(unauthenticated.status, 401);
  const first = await fetch(`${url}/api/stock`, { headers });
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("cache-control"), "no-store");
  assert.equal((await first.json()).items["001"].stock["B-1"], -2);
  revision = 2;
  const refreshed = await fetch(`${url}/api/stock/refrescar`, { method: "POST", headers });
  assert.equal(refreshed.status, 200);
  assert.equal((await refreshed.json()).meta.importId, 2);
  failStock = true;
  t.mock.method(console, "error", () => {});
  const failed = await fetch(`${url}/api/stock`, { headers });
  assert.equal(failed.status, 503);
  const error = await failed.json();
  assert.match(error.error, /XAMPP no disponible/);
  assert.equal(error.items, undefined);
  for (const endpoint of ["/api/notas-pendientes", "/api/oc"]) {
    const response = await fetch(url + endpoint, { headers });
    assert.equal(response.status, 503);
    const payload = await response.json();
    assert.match(payload.error, /pendiente de integración/);
    assert.doesNotMatch(payload.error, /Z:/);
  }
});
