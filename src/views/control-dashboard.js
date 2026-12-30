import { getState, canUploadFiles, getMaintenanceRecords, getMaintenanceSummary, getTollRecords, getTollExpenses, getFuelRecords, getFuelExpenses, getVehicleGpsMileage, getVehicleOnwayRecord, MAINTENANCE_TODAY } from "../data/store.js";
import { badge, dataTable, metricCard, pageHeading, sectionHeader, searchBar } from "../components/ui.js";
import { icon } from "../components/layout.js";
import { escapeHtml } from "../components/ui.js";

const money = (value) => new Intl.NumberFormat("es-CL", {
  style: "currency",
  currency: "CLP",
  maximumFractionDigits: 0,
}).format(value);

const km = (value) => `${new Intl.NumberFormat("es-CL").format(value)} km`;

const periodLabels = {
  month: "Mes actual",
  year: "Año actual",
  all: "Todo el historial",
};

function periodStart(period) {
  const [year, month] = MAINTENANCE_TODAY.split("-");
  if (period === "month") return `${year}-${month}-01`;
  if (period === "year") return `${year}-01-01`;
  return "";
}

function maintenanceExpense(vehicleId, period) {
  const start = periodStart(period);
  return getMaintenanceRecords(vehicleId)
    .filter((item) => !start || (item.date >= start && item.date <= MAINTENANCE_TODAY))
    .reduce((sum, item) => sum + item.cost, 0);
}

function formatGpsUpdate(value) {
  if (!value) return "Sin actualización";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return escapeHtml(value);
  return date.toLocaleString("es-CL", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function renderControlDashboard() {
  const state = getState();
  const period = state.maintenancePeriod;
  const start = periodStart(period);
  const maintenanceTotal = state.maintenance
    .filter((item) => !start || (item.date >= start && item.date <= MAINTENANCE_TODAY))
    .reduce((sum, item) => sum + item.cost, 0);
  const tollTotal = getTollRecords()
    .filter((item) => !start || (item.date >= start && item.date <= MAINTENANCE_TODAY))
    .reduce((sum, item) => sum + item.cost, 0);
  const fuelRecords = getFuelRecords().filter((item) => {
    if (!start) return true;
    const month = item.month;
    if (period === "month") return month === MAINTENANCE_TODAY.slice(0, 7);
    if (period === "year") return month >= MAINTENANCE_TODAY.slice(0, 4) + "-01";
    return true;
  });
  const fuelTotal = fuelRecords.reduce((sum, item) => sum + item.cost, 0);
  const controlTotal = maintenanceTotal + tollTotal + fuelTotal;

  const rows = state.vehicles.map((vehicle) => {
    const maintenance = maintenanceExpense(vehicle.id, period);
    const toll = getTollExpenses(vehicle.id, period);
    const fuel = getFuelExpenses(vehicle.plate, period);
    const summary = getMaintenanceSummary(vehicle);
    const gpsMileage = getVehicleGpsMileage(vehicle);
    const telemetry = getVehicleOnwayRecord(vehicle);
    const sourceConnected = Number.isFinite(telemetry?.mileage);
    return `<tr data-search-row>
      <td><span class="plate">${escapeHtml(vehicle.plate)}</span><small class="cell-subtitle">${escapeHtml(vehicle.id)}</small></td>
      <td>${escapeHtml(vehicle.brand)} · ${escapeHtml(vehicle.model)}</td>
      <td><span class="table-primary">${km(gpsMileage)}</span><small class="cell-subtitle">${sourceConnected ? `GPS · ${escapeHtml(formatGpsUpdate(telemetry.queriedAt))}` : "Odómetro registrado"}</small></td>
      <td>${money(maintenance)}</td>
      <td>${money(toll)}</td>
      <td>${money(fuel)}</td>
      <td><span class="table-primary">${money(maintenance + toll + fuel)}</span></td>
      <td>${badge(summary.status, summary.status === "Atrasada" ? "danger" : summary.status === "Próxima" ? "warning" : summary.status === "Vigente" ? "positive" : "neutral")}</td>
    </tr>`;
  });

  const topVehicles = state.vehicles.map((vehicle) => ({
    vehicle,
    total: maintenanceExpense(vehicle.id, period) + getTollExpenses(vehicle.id, period) + getFuelExpenses(vehicle.plate, period),
  })).sort((a, b) => b.total - a.total).slice(0, 5);

  const topRows = topVehicles.map(({ vehicle, total }) => `
    <tr>
      <td><span class="plate">${escapeHtml(vehicle.plate)}</span></td>
      <td>${km(getVehicleGpsMileage(vehicle))}</td>
      <td><span class="table-primary">${money(total)}</span></td>
    </tr>
  `);

  const tollRecords = getTollRecords();
  const monthly = new Map();
  const annual = new Map();
  const plateDetail = new Map();
  tollRecords.forEach((item) => {
    const month = item.month || (item.date ? item.date.slice(0, 7) : "Sin fecha");
    monthly.set(month, (monthly.get(month) || 0) + item.cost);
    const year = month === "Sin fecha" ? "Sin fecha" : month.slice(0, 4);
    annual.set(year, (annual.get(year) || 0) + item.cost);
    const plate = item.plate || state.vehicles.find((vehicle) => vehicle.id === item.vehicleId)?.plate || "Sin patente";
    if (!plateDetail.has(plate)) plateDetail.set(plate, new Map());
    const plateMonths = plateDetail.get(plate);
    plateMonths.set(month, (plateMonths.get(month) || 0) + item.cost);
  });
  const monthNames = ["", "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
  const monthRows = [...monthly.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([month, total]) => {
    const label = /^\d{4}-\d{2}$/.test(month)
      ? `${monthNames[Number(month.slice(5, 7))]} ${month.slice(0, 4)}`
      : month;
    return `<tr><td>${escapeHtml(label)}</td><td><span class="table-primary">${money(total)}</span></td></tr>`;
  });
  const annualRows = [...annual.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([year, total]) =>
    `<tr><td>${escapeHtml(year)}</td><td><span class="table-primary">${money(total)}</span></td></tr>`
  );
  const monthKeys = Array.from({ length: 12 }, (_, index) => `2026-${String(index + 1).padStart(2, "0")}`);
  const tollMonthColumns = monthKeys.map((month) =>
    monthNames[Number(month.slice(5, 7))]
  );
  const tollMatrixHeaders = ["Patente", ...tollMonthColumns, "Total"];
  const tollMatrixRows = [...plateDetail.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([plate, months]) => {
    const total = monthKeys.reduce((sum, month) => sum + (months.get(month) || 0), 0);
    return `<tr><td><span class="plate">${escapeHtml(plate)}</span></td>${monthKeys.map((month) =>
      `<td>${months.get(month) ? money(months.get(month)) : '<span class="muted">—</span>'}</td>`
    ).join("")}<td><span class="table-primary">${money(total)}</span></td></tr>`;
  });
  const fuelPlateDetail = new Map();
  const fuelMonthly = new Map();
  fuelRecords.forEach((item) => {
    if (!fuelPlateDetail.has(item.plate)) fuelPlateDetail.set(item.plate, new Map());
    const plateMonths = fuelPlateDetail.get(item.plate);
    plateMonths.set(item.month, (plateMonths.get(item.month) || 0) + item.cost);
    fuelMonthly.set(item.month, (fuelMonthly.get(item.month) || 0) + item.cost);
  });
  const fuelMonthColumns = monthKeys.map((month) =>
    monthNames[Number(month.slice(5, 7))]
  );
  const fuelMatrixHeaders = ["Patente", ...fuelMonthColumns, "Total"];
  const fuelMatrixRows = [...fuelPlateDetail.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([plate, months]) => {
    const displayPlate = plate.replace(/(\D+)(\d+)$/, "$1-$2");
    const total = monthKeys.reduce((sum, month) => sum + (months.get(month) || 0), 0);
    return `<tr><td><span class="plate">${escapeHtml(displayPlate)}</span></td>${monthKeys.map((month) =>
      `<td>${months.get(month) ? money(months.get(month)) : '<span class="muted">—</span>'}</td>`
    ).join("")}<td><span class="table-primary">${money(total)}</span></td></tr>`;
  });
  const fuelMonthRows = [...fuelMonthly.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([month, total]) =>
    `<tr><td>${escapeHtml(month)}</td><td><span class="table-primary">${money(total)}</span></td></tr>`
  );

  return `
    ${pageHeading("Control · Flota", "Dashboard de control", "Costos por patente, mantenciones, peajes, combustible y kilometraje actualizado desde GPS.", `<div class="table-actions"><button type="button" class="button button--secondary" data-action="refresh-gps-odometers">Actualizar odómetros</button>${canUploadFiles() ? `<button type="button" class="button button--secondary" data-action="import-fuel">Cargar combustible</button><button type="button" class="button button--primary" data-action="import-tolls">Cargar consolidado de autopistas</button>` : ""}</div>`)}
    <div class="metric-grid metric-grid--five">
      ${metricCard("Mantenciones y reparaciones", money(maintenanceTotal), periodLabels[period], icon("wrench"))}
      ${metricCard("Gasto en peajes", money(tollTotal), periodLabels[period], icon("route"))}
      ${metricCard("Gasto en combustible", money(fuelTotal), periodLabels[period], icon("fuel"))}
      ${metricCard("Costo total de control", money(controlTotal), "Mantenciones + peajes + combustible", icon("guide"))}
      ${metricCard("Vehículos con odómetro", String(state.vehicles.filter((vehicle) => Number.isFinite(getVehicleOnwayRecord(vehicle)?.mileage)).length).padStart(2, "0"), "Valor GPS disponible", icon("gps"))}
    </div>
    <section class="panel">
      ${sectionHeader("Resumen por patente", "Costo consolidado por vehículo y kilometraje actual.", `<div class="table-actions"><label class="select-filter">Período <select data-maint-period>${Object.entries(periodLabels).map(([value, label]) => `<option value="${value}" ${period === value ? "selected" : ""}>${label}</option>`).join("")}</select></label></div>`)}
      ${searchBar("Buscar patente, marca o modelo")}
      ${dataTable(["Patente", "Vehículo", "Kilometraje actual", "Mantenciones", "Peajes", "Combustible", "Costo total", "Mantención"], rows, "No hay vehículos registrados.")}
    </section>
    <div class="dashboard-grid dashboard-grid--even control-dashboard-grid">
      <section class="panel panel--table">
        ${sectionHeader("Detalle por patente y mes", "Gasto consolidado de peajes por mes.")}
        <div class="table-wrap monthly-matrix-wrap">
          <table class="data-table monthly-matrix"><thead><tr>${tollMatrixHeaders.map((header) => `<th scope="col">${escapeHtml(header)}</th>`).join("")}</tr></thead><tbody>${tollMatrixRows.join("")}</tbody></table>
        </div>
      </section>
      <section class="panel panel--table">
        ${sectionHeader("Resumen mensual", "Gasto total por mes.")}
        ${dataTable(["Mes", "Total"], monthRows, "No hay registros mensuales cargados.")}
      </section>
    </div>
    <div class="dashboard-grid dashboard-grid--even control-dashboard-grid">
      <section class="panel panel--table">
        ${sectionHeader("Combustible por patente y mes", "Consumo PD en pesos por patente.", badge(state.fuelMeta?.source_file ? "Archivo cargado" : "Sin consolidado", state.fuelMeta?.source_file ? "positive" : "neutral"))}
        <div class="table-wrap monthly-matrix-wrap">
          <table class="data-table monthly-matrix"><thead><tr>${fuelMatrixHeaders.map((header) => `<th scope="col">${escapeHtml(header)}</th>`).join("")}</tr></thead><tbody>${fuelMatrixRows.join("")}</tbody></table>
        </div>
      </section>
      <section class="panel panel--table">
        ${sectionHeader("Combustible por mes", "Gasto mensual PD en pesos.")}
        ${dataTable(["Mes", "Total"], fuelMonthRows, "No hay combustible cargado.")}
      </section>
    </div>
    <section class="panel panel--table">
      ${sectionHeader("Resumen anual", "Gasto total por año y registros sin fecha.", badge(state.tollsMeta?.source_file ? "Archivo cargado" : "Sin consolidado", state.tollsMeta?.source_file ? "positive" : "neutral"))}
      ${dataTable(["Año", "Total"], annualRows, "No hay registros anuales cargados.")}
    </section>
    <div class="dashboard-grid dashboard-grid--even control-dashboard-grid">
      <section class="panel panel--table">
        ${sectionHeader("Mayores costos de control", "Top 5 por patente en el período seleccionado.")}
        ${dataTable(["Patente", "Kilometraje GPS", "Costo total"], topRows, "No hay gastos registrados.")}
      </section>
      <section class="panel">
        ${sectionHeader("Origen del kilometraje", "Conectividad con telemetría.", badge("Preparado para GPS", "warning"))}
        <div class="gps-rule">
          <strong>Fuente actual</strong>
          <p>El odómetro utiliza el valor informativo del GPS configurado en el vehículo. Cuando la integración esté activa, reemplazará este dato automáticamente.</p>
        </div>
      </section>
    </div>
  `;
}

export function renderTollImportForm() {
  return `
    <form class="stack-form" data-form="toll-import">
      <div class="form-note">
        Consolida el detalle por patente y mes con resumen anual.
        Usa el archivo Excel <strong>Consolidado autopistas.xlsx</strong> (hoja “Resumen por autopista”).
      </div>
      <label class="field field--full">
        <span>Archivo consolidado</span>
        <input type="file" name="tollsFile" accept=".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required>
      </label>
      <div class="modal-actions">
        <button type="button" class="button button--secondary" data-action="close-modal">Cancelar</button>
        <button type="submit" class="button button--primary">Importar registros</button>
      </div>
    </form>
  `;
}

export function renderFuelImportForm() {
  return `
    <form class="stack-form" data-form="fuel-import">
      <div class="form-note">
        Importa el consolidado mensual de combustible PD en pesos.
        Usa la hoja con columnas <strong>Patente</strong> y <strong>Mes año</strong>.
      </div>
      <label class="field field--full">
        <span>Archivo consolidado de combustible</span>
        <input type="file" name="fuelFile" accept=".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required>
      </label>
      <div class="modal-actions">
        <button type="button" class="button button--secondary" data-action="close-modal">Cancelar</button>
        <button type="submit" class="button button--primary">Importar combustible</button>
      </div>
    </form>
  `;
}
