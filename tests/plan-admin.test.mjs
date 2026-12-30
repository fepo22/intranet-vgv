import test from "node:test";
import assert from "node:assert/strict";
import { getState, importSnapshot, cancelPlan, updatePlan, mergeRemoteRequests, returnRequestToCommercial, respondReturnedRequest, getRequestableQty, setSalesNotes } from "../src/data/store.js";

const request = (id, extra = {}) => ({
  id, type: "Comercial", nvId: `NV-${id}`, client: "Cliente", status: "Validada", planId: "", guideId: "",
  lines: [{ id: `${id}-1`, product: "Fierro", requested: 2, available: 2, notAvailable: 0 }],
  validation: { date: "hoy" }, ...extra
});

function seed({ delivered = false } = {}) {
  importSnapshot({
    collections: {
      requests: [request("SOL-1", { planId: "PL-1", guideId: "GD-1", status: "En planificación" }), request("SOL-2"), request("SOL-3", { planId: "PL-1", status: "En planificación" })],
      plans: [{ id: "PL-1", name: "Prueba", date: "2026-11-21", status: "En ejecución", requestIds: ["SOL-1", "SOL-3"], guideIds: ["GD-1"], stops: ["ST-1"], vehicleId: "V-1", driverId: "D-1" }],
      guides: [{ id: "GD-1", externalId: "523", planId: "PL-1", requestId: "SOL-1", delivery: delivered ? { result: "Entregada" } : null }],
      stops: [{ id: "ST-1", planId: "PL-1" }]
    }
  });
}

test("dar de baja libera solicitudes, retira guías sin entrega y anula la planificación", () => {
  seed();
  const plan = cancelPlan("PL-1", "Planificación de prueba", "Logística");
  const state = getState();
  assert.equal(plan.status, "Anulada");
  assert.deepEqual(plan.cancellation.releasedRequestIds, ["SOL-1", "SOL-3"]);
  assert.deepEqual(plan.cancellation.removedGuides, ["523"]);
  assert.equal(state.guides.length, 0);
  assert.equal(state.stops.length, 0);
  assert.equal(state.requests.find((item) => item.id === "SOL-1").planId, "");
  assert.equal(state.requests.find((item) => item.id === "SOL-1").guideId, "");
  assert.throws(() => cancelPlan("PL-1", "otra vez", "Logística"));
});

test("no se da de baja una planificación con entregas registradas", () => {
  seed({ delivered: true });
  assert.throws(() => cancelPlan("PL-1", "motivo", "Logística"), /entregas registradas/);
});

test("editar exige motivo y no permite quitar solicitudes con guía", () => {
  seed();
  assert.throws(() => updatePlan("PL-1", { name: "Prueba", date: "2026-11-21", requestIds: ["SOL-1", "SOL-3"], reason: "" }, "Logística"));
  assert.throws(() => updatePlan("PL-1", { name: "Prueba", date: "2026-11-21", requestIds: ["SOL-3"], reason: "ajuste" }, "Logística"));
  const plan = updatePlan("PL-1", { name: "Prueba", date: "2026-11-22", requestIds: ["SOL-1"], reason: "ajuste" }, "Logística");
  assert.deepEqual(plan.requestIds, ["SOL-1"]);
  assert.equal(getState().requests.find((item) => item.id === "SOL-3").planId, "");
  assert.equal(plan.edits.length, 1);
});

test("Logística incorpora solicitudes creadas por Comercial sin perder las locales", () => {
  seed();
  const added = mergeRemoteRequests({ collections: { requests: [request("SOL-9"), request("SOL-2", { status: "remoto" })] }, counters: { nextRequest: 10 } });
  assert.equal(added, 1);
  assert.equal(getState().requests[0].id, "SOL-9");
  assert.equal(getState().requests.find((item) => item.id === "SOL-2").status, "Validada");
});

test("devolver a Comercial revierte la validación y deja comentario", () => {
  seed();
  assert.throws(() => returnRequestToCommercial("SOL-1", "motivo", "Logística"), /sin planificación/);
  assert.throws(() => returnRequestToCommercial("SOL-2", "  ", "Logística"), /comentario/);
  const returned = returnRequestToCommercial("SOL-2", "Sin stock hasta OC 27634", "Logística");
  assert.equal(returned.status, "Devuelta a Comercial");
  assert.equal(returned.validation, undefined);
  assert.equal(returned.lines[0].available, null);
  assert.equal(returned.returns[0].lines[0].available, 2);
  assert.equal(returned.comments.at(-1).text, "Sin stock hasta OC 27634");
  assert.equal(returned.revision, 1);
  assert.throws(() => returnRequestToCommercial("SOL-2", "otra", "Logística"));
});

test("Comercial reenvía con cantidades corregidas o anula liberando el saldo", () => {
  seed();
  returnRequestToCommercial("SOL-2", "Revisar", "Logística");
  assert.throws(() => respondReturnedRequest("SOL-2", { action: "resend", comment: "ok", quantities: { "SOL-2-1": 5 } }, "Ricardo"), /entre 0 y 2/);
  assert.throws(() => respondReturnedRequest("SOL-2", { action: "resend", comment: "ok", quantities: { "SOL-2-1": 0 } }, "Ricardo"), /al menos un material/);
  const resent = respondReturnedRequest("SOL-2", { action: "resend", comment: "Parcial", quantities: { "SOL-2-1": 1 } }, "Ricardo");
  assert.equal(resent.status, "Pendiente de validación");
  assert.equal(resent.lines[0].requested, 1);
  assert.equal(resent.revision, 2);
  returnRequestToCommercial("SOL-2", "Otra vez", "Logística");
  const cancelled = respondReturnedRequest("SOL-2", { action: "cancel", comment: "Cliente desiste" }, "Ricardo");
  assert.equal(cancelled.status, "Anulada");
  setSalesNotes([{ id: "NV-SOL-2", lines: [{ code: "F1", noteQty: 2 }] }]);
  cancelled.lines[0].code = "F1";
  assert.equal(getRequestableQty("NV-SOL-2", "F1"), 2);
});

test("la versión remota con mayor revisión reemplaza a la local", () => {
  seed();
  const changed = mergeRemoteRequests({ collections: { requests: [request("SOL-2", { status: "Devuelta a Comercial", revision: 1 })] } });
  assert.equal(changed, 1);
  assert.equal(getState().requests.find((item) => item.id === "SOL-2").status, "Devuelta a Comercial");
});
