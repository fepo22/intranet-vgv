import { getState, getMaintenanceRecords, getMaintenanceSummary, getPeriodExpenses, MAINTENANCE_TODAY } from "../data/store.js";
import { badge, button, dataTable, escapeHtml, formatDate, metricCard, notice, pageHeading, searchBar, sectionHeader } from "../components/ui.js";
import { icon } from "../components/layout.js";

export const MAINTENANCE_EDIT_ROLES = ["Logística", "Administrativo", "Gerencia"];

const statusTone = { Vigente: "positive", Próxima: "warning", Atrasada: "danger", "Sin programar": "neutral" };
const periodLabels = { month: "Mes actual", year: "Año actual", all: "Todo el historial" };
const money = (value) => new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 }).format(value);
const km = (value) => `${new Intl.NumberFormat("es-CL").format(value)} km`;
const statusBadge = (status) => badge(status, statusTone[status]);

function nextLabel(summary) {
  const parts = [];
  if (summary.nextDate) parts.push(formatDate(summary.nextDate));
  if (summary.nextMileage !== null) parts.push(km(summary.nextMileage));
  return parts.length ? parts.join(" · ") : '<span class="muted">Sin programar</span>';
}

export function renderMaintenance() {
  const state = getState();
  const canEdit = MAINTENANCE_EDIT_ROLES.includes(state.activeRole);
  const summaries = state.vehicles.map((vehicle) => ({ vehicle, summary: getMaintenanceSummary(vehicle) }));
  const count = (status) => summaries.filter((item) => item.summary.status === status).length;

  const rows = summaries.map(({ vehicle, summary }) => `<tr data-search-row data-status="${summary.status}">
    <td><span class="plate">${escapeHtml(vehicle.plate)}</span><small class="cell-subtitle">${escapeHtml(vehicle.id)}</small></td>
    <td>${escapeHtml(vehicle.brand)} · ${escapeHtml(vehicle.model)}</td>
    <td>${km(vehicle.mileage)}</td>
    <td>${summary.last ? `${formatDate(summary.last.date)}<small class="cell-subtitle">${km(summary.last.mileage)}</small>` : '<span class="muted">Sin registros</span>'}</td>
    <td>${nextLabel(summary)}</td>
    <td>${statusBadge(summary.status)}</td>
    <td><div class="table-actions"><button class="button button--small button--secondary" data-action="view-maintenance" data-id="${vehicle.id}">Ver ficha</button>${canEdit ? `<button class="button button--small button--primary" data-action="new-maintenance" data-id="${vehicle.id}">Registrar</button>` : ""}</div></td>
  </tr>`);

  const filters = `<div class="table-toolbar">
    ${searchBar("Buscar por patente")}
    <label class="select-filter">Estado <select data-filter-status><option value="">Todos</option>${Object.keys(statusTone).map((status) => `<option>${status}</option>`).join("")}</select></label>
  </div>`;

  return `
    ${pageHeading("Control · Flota", "Mantenciones y reparaciones", "Historial por vehículo vinculado al módulo Vehículos. Registros ficticios en memoria.", canEdit ? button("Registrar mantención o reparación", "new-maintenance", "primary") : "")}
    <div class="metric-grid metric-grid--five">
      ${metricCard("Vehículos registrados", state.vehicles.length, "Módulo Vehículos", icon("truck"))}
      ${metricCard("Mantenciones vigentes", count("Vigente"), "Dentro de plazo y kilometraje", icon("check"))}
      ${metricCard("Mantenciones próximas", count("Próxima"), "≤ 30 días o ≤ 1.500 km", icon("plan"))}
      ${metricCard("Mantenciones atrasadas", count("Atrasada"), "Plazo o km superado", icon("alert"))}
      ${metricCard("Gastos del período", money(getPeriodExpenses()), periodLabels[state.maintenancePeriod], icon("guide"))}
    </div>
    <section class="panel">
      ${sectionHeader("Vehículos", "Estado según la última mantención y el kilometraje actual.", `<label class="select-filter">Período de gastos <select data-maint-period>${Object.entries(periodLabels).map(([value, label]) => `<option value="${value}" ${state.maintenancePeriod === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>`)}
      ${filters}
      ${dataTable(["Patente", "Marca y modelo", "Kilometraje actual", "Última mantención", "Próxima mantención", "Estado", "Acciones"], rows, "No hay vehículos registrados.")}
    </section>
  `;
}

function recordTable(records, emptyMessage) {
  const rows = records.map((item) => `<tr>
    <td>${formatDate(item.date)}<small class="cell-subtitle">${escapeHtml(item.id)}</small></td>
    <td>${km(item.mileage)}</td>
    <td>${escapeHtml(item.description)}<small class="cell-subtitle">${escapeHtml(item.provider || "Sin proveedor")}</small></td>
    <td>${money(item.cost)}</td>
  </tr>`);
  return dataTable(["Fecha", "Kilometraje", "Trabajo / taller", "Costo"], rows, emptyMessage);
}

export function renderMaintenanceDetail(vehicleId) {
  const state = getState();
  const vehicle = state.vehicles.find((item) => item.id === vehicleId);
  if (!vehicle) return notice("Vehículo no encontrado", "El vehículo no existe en el módulo Vehículos.", "warning");
  const summary = getMaintenanceSummary(vehicle);
  const records = getMaintenanceRecords(vehicle.id);
  const canEdit = MAINTENANCE_EDIT_ROLES.includes(state.activeRole);
  return `
    <div class="detail-grid">
      <div class="detail-item"><small>Patente</small><strong>${escapeHtml(vehicle.plate)}</strong></div>
      <div class="detail-item"><small>Marca y modelo</small><strong>${escapeHtml(vehicle.brand)} · ${escapeHtml(vehicle.model)}</strong></div>
      <div class="detail-item"><small>Kilometraje actual</small><strong>${km(vehicle.mileage)}</strong></div>
      <div class="detail-item"><small>Estado de mantención</small><strong>${statusBadge(summary.status)}</strong></div>
      <div class="detail-item"><small>Costo en mantenciones</small><strong>${money(summary.maintenanceTotal)}</strong></div>
      <div class="detail-item"><small>Costo en reparaciones</small><strong>${money(summary.repairTotal)}</strong></div>
      <div class="detail-item"><small>Costo acumulado total</small><strong>${money(summary.total)}</strong></div>
      <div class="detail-item"><small>Próxima mantención</small><strong>${nextLabel(summary)}</strong></div>
    </div>
    <h3 class="subsection-title">Historial de mantenciones</h3>
    ${recordTable(records.filter((item) => item.kind === "Mantención"), "Sin mantenciones registradas.")}
    <h3 class="subsection-title">Historial de reparaciones</h3>
    ${recordTable(records.filter((item) => item.kind === "Reparación"), "Sin reparaciones registradas.")}
    ${canEdit ? `<div class="detail-actions"><button class="button button--primary" data-action="new-maintenance" data-id="${vehicle.id}">Registrar mantención o reparación</button></div>` : ""}
  `;
}

export function renderMaintenanceForm(vehicleId = "") {
  const state = getState();
  const options = state.vehicles.map((item) => `<option value="${item.id}" ${item.id === vehicleId ? "selected" : ""}>${escapeHtml(item.plate)} · ${escapeHtml(item.brand)} ${escapeHtml(item.model)}</option>`).join("");
  return `
    <form class="stack-form" data-form="maintenance">
      <div class="form-grid">
        <label class="field"><span>Vehículo (patente)</span><select name="vehicleId" required>${options}</select></label>
        <label class="field"><span>Tipo de registro</span><select name="kind" required data-maintenance-kind><option>Mantención</option><option>Reparación</option></select></label>
        <label class="field"><span>Fecha</span><input type="date" name="date" value="${MAINTENANCE_TODAY}" max="${MAINTENANCE_TODAY}" required></label>
        <label class="field"><span>Kilometraje</span><input type="number" name="mileage" min="0" step="1" required></label>
        <label class="field field--full"><span>Trabajo realizado</span><textarea name="description" rows="2" required placeholder="Describe la mantención o reparación"></textarea></label>
        <label class="field"><span>Taller o proveedor</span><input name="provider" placeholder="Opcional"></label>
        <label class="field"><span>Costo (CLP)</span><input type="number" name="cost" min="0" step="1" required></label>
        <label class="field" data-next-field><span>Próxima mantención · fecha</span><input type="date" name="nextDate"></label>
        <label class="field" data-next-field><span>Próxima mantención · kilometraje</span><input type="number" name="nextMileage" min="0" step="1"></label>
      </div>
      <div class="form-note">La próxima mantención aplica solo a mantenciones. Si el kilometraje supera el actual, se actualiza en el vehículo.</div>
      <div class="modal-actions"><button class="button button--secondary" type="button" data-action="close-modal">Cancelar</button><button class="button button--primary" type="submit">Guardar registro</button></div>
    </form>
  `;
}
