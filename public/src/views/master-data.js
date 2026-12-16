import { getState } from "../data/store.js";
import { badge, dataTable, pageHeading, searchBar, sectionHeader } from "../components/ui.js";
import { escapeHtml } from "../components/ui.js";

export function renderUsers() {
  const { users } = getState();
  const rows = users.map((user) => `<tr data-search-row>
    <td><span class="table-primary">${escapeHtml(user.name)}</span><small class="cell-subtitle">${escapeHtml(user.id)}</small></td>
    <td>${escapeHtml(user.email)}</td>
    <td><div class="role-list">${user.roles.map((role) => `<span class="tag">${escapeHtml(role)}</span>`).join("")}</div></td>
    <td>${badge(user.status)}</td>
    <td><span class="muted">Solo consulta demo</span></td>
  </tr>`);
  return `
    ${pageHeading("Módulo A · Gestión", "Usuarios, roles y permisos", "Cuentas ficticias para explorar perfiles múltiples y acceso por rol.")}
    <div class="notice notice--info"><span class="notice__symbol">i</span><div><strong>Perfil visual de demostración</strong><p>El selector superior cambia el perfil mostrado; no implementa autenticación ni aplica permisos reales.</p></div></div>
    <section class="panel">
      ${sectionHeader("Cuentas registradas", "La matriz de permisos efectivos continúa pendiente de aprobación.", searchBar("Buscar usuario, correo o rol"))}
      ${dataTable(["Usuario", "Correo de demostración", "Roles", "Estado", "Acceso"], rows, "No hay usuarios.")}
    </section>
  `;
}

export function renderVehicles() {
  const { vehicles, plans, drivers } = getState();
  const rows = vehicles.map((vehicle) => {
    const plan = plans.find((item) => item.id === vehicle.assignment);
    const driver = plan ? drivers.find((item) => item.id === plan.driverId) : null;
    return `<tr data-search-row>
      <td><span class="plate">${escapeHtml(vehicle.plate)}</span><small class="cell-subtitle">${escapeHtml(vehicle.id)}</small></td>
      <td>${escapeHtml(vehicle.brand)} ${escapeHtml(vehicle.model)}<small class="cell-subtitle">${vehicle.year} · ${Number(vehicle.capacityKg).toLocaleString("es-CL")} kg · ${vehicle.volumeM3 ? `${vehicle.volumeM3} m³` : "m³ sin dato"}</small></td>
      <td>${badge(vehicle.status)}</td>
      <td>${plan ? `<span class="table-primary">${escapeHtml(plan.id)}</span><small class="cell-subtitle">${escapeHtml(driver?.name || "Conductor pendiente")}</small>` : '<span class="muted">Sin asignación activa</span>'}</td>
    </tr>`;
  });
  return `
    ${pageHeading("Módulo B · Flota", "Vehículos", "Vehículos ficticios identificados por patente; las asignaciones pertenecen a la planificación.")}
    <section class="panel">
      ${sectionHeader("Flota de demostración", "No se incluyen inspecciones ni mantenimiento.", searchBar("Buscar patente o modelo"))}
      ${dataTable(["Patente / identificador", "Tipo", "Disponibilidad", "Planificación vigente"], rows, "No hay vehículos.")}
    </section>
  `;
}

export function renderDrivers() {
  const { drivers, plans } = getState();
  const rows = drivers.map((driver) => {
    const plan = plans.find((item) => item.id === driver.assignment);
    return `<tr data-search-row>
      <td><span class="table-primary">${escapeHtml(driver.name)}</span><small class="cell-subtitle">${escapeHtml(driver.id)}</small></td>
      <td>${escapeHtml(driver.rut)} <small class="cell-subtitle">Identificador, no contraseña</small></td>
      <td>${escapeHtml(driver.phone)}</td>
      <td>${badge(driver.status)}</td>
      <td>${plan ? `<span class="table-primary">${escapeHtml(plan.id)}</span><small class="cell-subtitle">Asignación de planificación completa</small>` : '<span class="muted">Sin asignación activa</span>'}</td>
    </tr>`;
  });
  return `
    ${pageHeading("Módulo C · Personas", "Conductores", "Registro operativo y asignaciones temporales con datos ficticios.")}
    <section class="panel">
      ${sectionHeader("Conductores de demostración", "El RUT identifica al conductor; no se usa como contraseña.", searchBar("Buscar conductor o RUT"))}
      ${dataTable(["Conductor", "RUT", "Contacto ficticio", "Estado", "Planificación"], rows, "No hay conductores.")}
    </section>
  `;
}
