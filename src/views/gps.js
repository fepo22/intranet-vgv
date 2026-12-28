import { getState, getVehicleOnwayRecord } from "../data/store.js";
import { badge, dataTable, pageHeading, notice, escapeHtml } from "../components/ui.js";

const dateFormat = new Intl.DateTimeFormat("es-CL", { dateStyle: "short", timeStyle: "short", timeZone: "America/Santiago" });
const km = new Intl.NumberFormat("es-CL");

function formatTime(value) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? dateFormat.format(date) : "Sin fecha";
}

export function renderGps() {
  const state = getState();
  const { queriedAt, nextRefreshAt, warning, simulated } = state.gpsOdometers;
  const rows = state.vehicles.map((vehicle) => {
    const record = getVehicleOnwayRecord(vehicle);
    const location = record?.location;
    const hasLocation = Number.isFinite(location?.latitude) && Number.isFinite(location?.longitude);
    return `<tr>
      <td><span class="plate">${escapeHtml(vehicle.plate)}</span></td>
      <td>${escapeHtml(vehicle.brand)} · ${escapeHtml(vehicle.model)}</td>
      <td>${Number.isFinite(record?.mileage) ? `<span class="table-primary">${km.format(record.mileage)} km</span>` : '<span class="muted">Sin dato Onway</span>'}</td>
      <td>${hasLocation
        ? `<span class="table-primary">${location.latitude}, ${location.longitude}</span><small class="cell-subtitle">${formatTime(location.recordedAt)}</small>`
        : '<span class="muted">Sin ubicación Onway</span>'}</td>
      <td>${escapeHtml(record?.imei || "Sin IMEI informado")}</td>
    </tr>`;
  });
  const action = simulated ? "" : '<button type="button" class="button button--primary" data-action="refresh-gps-odometers">Consultar Onway</button>';
  return `
    ${pageHeading("Telemetría · Onway", "Seguimiento GPS", "Última ubicación y kilometraje por patente. No es seguimiento en vivo.", action)}
    ${simulated
      ? notice("Vista previa", "Los datos son simulados. No se consulta a Onway.", "info")
      : notice("Consulta compartida", "La intranet sincroniza los datos de Onway como máximo una vez por hora. El botón también respeta esta frecuencia.", "info")}
    ${warning ? notice(queriedAt ? "Últimos datos guardados" : "No se pudo consultar Onway", warning, "warning") : ""}
    <section class="panel panel--table">
      <div class="section-header"><div><h2>Telemetría por patente</h2>
        <p>${nextRefreshAt ? `Próxima consulta permitida: ${formatTime(nextRefreshAt)} (hora de Chile).` : "La hora de ubicación corresponde al último reporte del GPS."}</p>
      </div>${badge(queriedAt ? `Última consulta exitosa: ${formatTime(queriedAt)}` : "Sin consulta exitosa", "neutral")}</div>
      ${dataTable(["Patente", "Vehículo", "Odómetro", "Última ubicación (latitud, longitud)", "IMEI"], rows, "No hay vehículos registrados.")}
    </section>
  `;
}
