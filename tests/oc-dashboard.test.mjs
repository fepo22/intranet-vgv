import assert from "node:assert/strict";
import { test } from "node:test";
import { setOc } from "../src/data/store.js";
import { renderDashboard, renderSupplyDashboard } from "../src/views/dashboard.js";

function metricValue(html, label) {
  const card = html.split('<article class="metric-card">').find((entry) => entry.includes(`<span>${label}</span>`));
  return card?.match(/<strong>([^<]+)<\/strong>/)?.[1];
}

test("Ambos dashboards valorizan solo el saldo por recibir de las OC", () => {
  setOc([
    { oc: "1", code: "A", supplier: "Proveedor A", ordered: 10, received: 8, pending: 2, subtotal: 500 },
    { oc: "1", code: "B", supplier: "Proveedor A", ordered: 1, received: 0, pending: 1, subtotal: 25 },
    { oc: "2", code: "C", supplier: "Proveedor B", ordered: 4, received: 0, pending: 4, subtotal: 200 },
  ], { importId: 1, fileModified: new Date().toISOString() });

  const supply = renderSupplyDashboard();
  assert.equal(metricValue(renderDashboard(), "Comprometido con proveedores"), "$325");
  assert.equal(metricValue(supply, "Monto comprometido"), "$325");

  const supplierRows = supply.match(/<h2>OC pendientes por proveedor<\/h2>[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/)?.[1];
  assert.ok(supplierRows);
  const rows = [...supplierRows.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(([, row]) => row);
  assert.match(rows[0], /Proveedor B<\/span>[\s\S]*<td>\$200<\/td>/);
  assert.match(rows[1], /Proveedor A<\/span>[\s\S]*<td>\$125<\/td>/);
});
