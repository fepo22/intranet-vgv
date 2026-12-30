import test from "node:test";
import assert from "node:assert/strict";
import { routesForRole } from "../src/components/layout.js";

test("Logística no ve dashboard general ni panel de Control", () => {
  const routes = routesForRole("Logística");
  for (const route of ["dashboard", "control-dashboard", "maintenance", "audit", "gps"]) {
    assert.equal(routes.has(route), false, route);
  }
  for (const route of ["planning-inbox", "plans", "vehicles", "drivers"]) {
    assert.equal(routes.has(route), true, route);
  }
});
