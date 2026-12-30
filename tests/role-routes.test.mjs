import test from "node:test";
import assert from "node:assert/strict";
import { routesForRole } from "../src/components/layout.js";
import { commercialManagementData, parseLabelDate } from "../src/views/commercial-management.js";
import { pendingSellerAccounts } from "../src/views/master-data.js";
import { getSellerScope, setActiveSellerCode, setAdminUsers, setActiveRole, setPortfolioSellers, setSalesNotes, getCommercialSalesNotes, getCommercialRequests, importSnapshot } from "../src/data/store.js";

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

test("Gerencia Comercial ve su panel y el equipo comercial, sin Control ni Logística", () => {
  const routes = routesForRole("Gerencia Comercial");
  for (const route of ["commercial-management", "commercial-dashboard", "commercial-requests", "users"]) assert.equal(routes.has(route), true, route);
  for (const route of ["dashboard", "control-dashboard", "planning-inbox", "validation", "plans"]) assert.equal(routes.has(route), false, route);
  setActiveRole("Gerencia Comercial");
  setSalesNotes([{ id: "NV-1", sellerCode: 12, lines: [] }, { id: "NV-2", sellerCode: 99, lines: [] }]);
  assert.equal(getCommercialSalesNotes().length, 2);
});

test("Indicadores de Gerencia Comercial: devoluciones, NV sin gestión, cobertura, entregas y carga", () => {
  assert.equal(parseLabelDate("20-11-2026 14:30").getHours(), 14);
  assert.equal(parseLabelDate("20 nov 2026, 09:05").getMonth(), 10);
  const data = commercialManagementData({
    today: new Date(2026, 10, 22, 12, 0),
    notes: [
      { id: "NV-1", sellerCode: 12, seller: "Ricardo", issueDate: "2026-11-01", lines: [{ pendingAmount: 1000 }] },
      { id: "NV-2", sellerCode: 12, seller: "Ricardo", issueDate: "2026-10-01", lines: [{ pendingAmount: 500 }] },
      { id: "NV-3", sellerCode: 15, seller: "Richard", issueDate: "2026-11-20", lines: [{ pendingAmount: 200 }] },
    ],
    requests: [
      { id: "SOL-1", nvId: "NV-1", status: "Pendiente de validación", returns: [{}],
        comments: [{ kind: "Devolución", area: "Logística", date: "20-11-2026 10:00" }, { kind: "Reenvío", area: "Comercial", date: "20-11-2026 16:00" }] },
      { id: "SOL-2", nvId: "NV-3", status: "Devuelta a Comercial", returns: [{}], comments: [{ kind: "Devolución", area: "Logística", date: "21-11-2026 12:00", text: "Sin stock" }] },
      { id: "SOL-3", nvId: "NV-1", status: "Guía incorporada", planId: "PL-1", guideId: "GD-1" },
    ],
    guides: [{ id: "GD-1", delivery: { result: "Completa" } }],
    followUpFor: () => null,
    adminUsers: [
      { id: 1, role: "Comercial", sellerCode: 12, fullName: "Ricardo", active: 1 },
      { id: 2, role: "Administrativo", fullName: "Ana", active: 1, portfolio: [1] },
    ],
    commitment: [{ code: "A", balance: 5, projected: 5 }, { code: "B", balance: -2, projected: 1 }, { code: "C", balance: -4, projected: -3 }, { code: "D", balance: null, projected: null }],
  });
  assert.equal(data.totals.amount, 1700);
  assert.equal(data.totals.returned, 1);
  assert.equal(data.totals.avgResponseHours, 6);
  assert.equal(data.returnedNow[0].waitingHours, 24);
  // NV-2 sin solicitud ni seguimiento y con 52 días; NV-3 tiene solicitud.
  assert.deepEqual(data.alerts.map((alert) => alert.note.id), ["NV-2"]);
  assert.deepEqual(data.coverage, { stock: 1, transit: 1, short: 1, unknown: 1 });
  assert.equal(data.deliveries.delivered, 1);
  const ricardo = data.sellers.find((row) => row.sellerCode === 12);
  assert.equal(ricardo.toValidate, 1);
  assert.equal(ricardo.unmanaged, 1);
  assert.deepEqual(data.workload.map((row) => [row.name, row.notes, row.amount, row.unmanaged]), [["Ana", 2, 1500, 1]]);
});
test("Usuarios lista los vendedores preliminares sin los códigos ya usados por cuentas activas", () => {
  setAdminUsers([
    { id: 1, role: "Comercial", sellerCode: 27, active: 1 },
    { id: 2, role: "Gerencia Comercial", seller_code: 16, active: true },
    { id: 3, role: "Comercial", sellerCode: 2, active: 0 },
  ]);
  const codes = pendingSellerAccounts().map((seller) => seller.code);
  assert.equal(codes.includes(27), false);
  assert.equal(codes.includes(16), false);
  assert.equal(codes.includes(2), true);
  assert.equal(codes.length, 20);
  setAdminUsers([]);
});
test("una cuenta con códigos adicionales ve las NV de todos sus códigos", () => {
  setActiveRole("Comercial");
  setActiveSellerCode(12, [12, 23, 24]);
  assert.deepEqual(getSellerScope(), [12, 23, 24]);
  setActiveRole("Administrativo");
  setPortfolioSellers([{ id: 7, fullName: "Vanessa Vera", sellerCode: 12, sellerCodes: [12, 23, 24] }, { id: 8, fullName: "Ricardo Ruiz", sellerCode: 27 }]);
  assert.deepEqual(getSellerScope(), [12, 23, 24, 27]);
  setAdminUsers([{ id: 7, role: "Comercial", sellerCode: 12, extraSellerCodes: [23, 24], active: 1 }]);
  const pending = pendingSellerAccounts().map((seller) => seller.code);
  assert.equal(pending.some((code) => [12, 23, 24].includes(code)), false);
  setAdminUsers([]);
  setPortfolioSellers([]);
  setActiveSellerCode(null);
});