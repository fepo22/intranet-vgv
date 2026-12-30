import test from "node:test";
import assert from "node:assert/strict";
import { routesForRole } from "../src/components/layout.js";
import { setActiveRole, setPortfolioSellers, setSalesNotes, getCommercialSalesNotes, getCommercialRequests, importSnapshot } from "../src/data/store.js";

test("Administrativo con cartera gestiona solo las NV y solicitudes de sus comerciales", () => {
  setActiveRole("Administrativo");
  setPortfolioSellers([]);
  assert.equal(routesForRole("Administrativo").has("commercial-requests"), false);
  assert.equal(routesForRole("Administrativo").has("commercial-dashboard"), false);

  setPortfolioSellers([{ id: 7, fullName: "Ricardo", sellerCode: 12 }, { id: 8, fullName: "Richard", sellerCode: 15 }]);
  assert.equal(routesForRole("Administrativo").has("commercial-requests"), true);
  assert.equal(routesForRole("Administrativo").has("commercial-dashboard"), true);

  setSalesNotes([
    { id: "NV-1", sellerCode: 12, lines: [] },
    { id: "NV-2", sellerCode: 15, lines: [] },
    { id: "NV-3", sellerCode: 99, lines: [] }
  ]);
  importSnapshot({ collections: { requests: [
    { id: "SOL-1", type: "Comercial", nvId: "NV-1", lines: [] },
    { id: "SOL-2", type: "Comercial", nvId: "NV-3", lines: [] },
    { id: "SOL-3", type: "Comercial", nvId: "NV-X", sellerCode: 15, lines: [] }
  ] } });
  assert.deepEqual(getCommercialSalesNotes().map((note) => note.id), ["NV-1", "NV-2"]);
  assert.deepEqual(getCommercialRequests().map((request) => request.id), ["SOL-1", "SOL-3"]);
  setPortfolioSellers([]);
});

test("Logística no ve dashboard general ni panel de Control", () => {
  const routes = routesForRole("Logística");
  for (const route of ["dashboard", "control-dashboard", "maintenance", "audit", "gps"]) {
    assert.equal(routes.has(route), false, route);
  }
  for (const route of ["planning-inbox", "plans", "vehicles", "drivers"]) {
    assert.equal(routes.has(route), true, route);
  }
});
