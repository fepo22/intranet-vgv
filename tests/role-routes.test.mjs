import test from "node:test";
import assert from "node:assert/strict";
import { routesForRole } from "../src/components/layout.js";

test("Logística ve el dashboard de control, no el dashboard general", () => {
  const routes = routesForRole("Logística");
  assert.equal(routes.has("dashboard"), false);
  assert.equal(routes.has("control-dashboard"), true);
  assert.equal(routes.has("vehicles") && routes.has("drivers"), true);
});
