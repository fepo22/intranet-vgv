import { getState } from "../data/store.js";
import { badge, dataTable, pageHeading, searchBar, sectionHeader } from "../components/ui.js";
import { escapeHtml } from "../components/ui.js";

// Debe coincidir con PortfolioRepository::MAX_SELLERS en la API.
export const MAX_PORTFOLIO_SELLERS = 5;
export const canAssignPortfolio = () => ["Administrador", "Gerencia", "Gerencia Comercial"].includes(getState().accountRole);
// Deben coincidir con UserAdminController::roleManagementError en la API.
const USER_MANAGER_ROLES = ["Gerencia", "Administrativo", "Gerencia Comercial"];
const COMMERCIAL_TEAM_ROLES = ["Comercial", "Administrativo"];
const isCommercialManager = () => getState().activeRole === "Gerencia Comercial";
const canManageAccount = (user) => !isCommercialManager() || COMMERCIAL_TEAM_ROLES.includes(user.role);
const isActive = (user) => user.active === true || Number(user.active) === 1;
// Pueden integrar una cartera las cuentas Comercial y Gerencia Comercial con código de vendedor.
const sellerCodeOf = (user) => user.sellerCode ?? user.seller_code ?? null;
// Código principal + adicionales (una vendedora puede tener varios códigos en Compudata).
const sellerCodesOf = (user) => {
  const primary = sellerCodeOf(user);
  return primary === null || primary === "" ? [] : [...new Set([Number(primary), ...(user.extraSellerCodes || []).map(Number)])];
};
const commercialAccounts = () => getState().adminUsers.filter((user) => isActive(user)
  && (user.role === "Comercial" || (user.role === "Gerencia Comercial" && sellerCodeOf(user) !== null)));
const accountName = (user) => user.fullName || user.full_name || user.email || user.username || String(user.id);

function portfolioLabel(user) {
  const ids = (user.portfolio || []).map(String);
  const names = getState().adminUsers.filter((item) => ids.includes(String(item.id))).map(accountName);
  return names.length ? `<small class="cell-subtitle">Cartera: ${escapeHtml(names.join(", "))}</small>` : '<span class="muted">Sin cartera</span>';
}

// Catálogo preliminar de vendedores Compudata: solo los códigos que aún no tienen una cuenta activa.
export function pendingSellerAccounts() {
  const { users, adminUsers } = getState();
  const used = new Set(adminUsers.filter(isActive).flatMap(sellerCodesOf));
  return users.filter((seller) => Number.isInteger(seller.code) && !used.has(seller.code)).sort((a, b) => a.code - b.code);
}

function renderPendingSellers(activeRole) {
  const canCreate = USER_MANAGER_ROLES.includes(activeRole);
  const rows = pendingSellerAccounts().map((seller) => `<tr data-search-row>
    <td>${seller.code}</td><td><span class="table-primary">${escapeHtml(seller.name)}</span></td><td>${badge("Preliminar · sin cuenta", "warning")}</td>
    <td>${canCreate ? `<button class="button button--small button--secondary" data-action="new-user-from-seller" data-id="${seller.code}">Crear cuenta</button>` : '<span class="muted">—</span>'}</td>
  </tr>`);
  return `<section class="panel panel--table">
      ${sectionHeader("Vendedores Compudata sin cuenta (preliminar)", "Listado de referencia de códigos de vendedor. No son cuentas: al crear la cuenta el código sale de esta lista.")}
      ${dataTable(["Código", "Nombre", "Estado", "Acciones"], rows, "Todos los códigos de vendedor ya tienen una cuenta.")}
    </section>`;
}

export function renderUsers() {
  const { users, adminUsers, adminUsersStatus, activeRole } = getState();
  // Los usuarios de ejemplo del MVP solo se usan en la vista previa; en producción se espera la lista real.
  const accounts = adminUsersStatus !== "preview" ? adminUsers : users.map((user) => ({
    id: user.id,
    fullName: user.name,
    email: user.email === "Pendiente" ? "" : user.email,
    role: user.roles?.[0] || "Comercial",
    sellerCode: user.code,
    active: user.status === "Activo",
  }));
  const rows = accounts.map((user) => `<tr data-search-row data-status="${user.active ? "Activo" : "Inactivo"}">
    <td><span class="table-primary">${escapeHtml(user.fullName || user.full_name || user.username || "Sin nombre")}</span><small class="cell-subtitle">${escapeHtml(user.username || user.email || user.id)}</small></td>
    <td>${escapeHtml(user.email || "—")}</td>
    <td><div class="role-list"><span class="tag">${escapeHtml(user.role)}</span></div></td>
    <td>${["Comercial", "Gerencia Comercial"].includes(user.role) ? escapeHtml(sellerCodesOf(user).join(", ") || "—") : user.role === "Administrativo" ? portfolioLabel(user) : '<span class="muted">—</span>'}</td>
    <td>${badge(user.active ? "Activo" : "Inactivo")}</td>
    <td>${canManageAccount(user) ? `<div class="table-actions"><button class="button button--small button--secondary" data-action="edit-user" data-id="${escapeHtml(String(user.id))}">Editar</button><button class="button button--small button--secondary" data-action="reset-user-password" data-id="${escapeHtml(String(user.id))}">Restablecer</button>${user.active && USER_MANAGER_ROLES.includes(activeRole) ? `<button class="button button--small button--secondary" data-action="deactivate-user" data-id="${escapeHtml(String(user.id))}">Dar de baja</button>` : ""}</div>` : '<span class="muted">—</span>'}</td>
  </tr>`);
  return `
    ${pageHeading("Módulo A · Gestión", "Usuarios, roles y permisos", "Cuentas reales autenticadas por correo electrónico.", USER_MANAGER_ROLES.includes(activeRole) ? `<div class="table-actions">${getState().accountRole === "Administrador" ? `<button type="button" class="button button--secondary" data-action="bulk-import-users">Cargar CSV</button>` : ""}<button type="button" class="button button--primary" data-action="new-user">Nueva cuenta</button></div>` : "")}
    <div class="notice notice--info"><span class="notice__symbol">i</span><div><strong>Gestión de usuarios</strong><p>El acceso se determina por el rol guardado en la cuenta autenticada.</p></div></div>
    <section class="panel">
      ${sectionHeader("Cuentas registradas", "Altas, bajas, edición y restablecimiento de contraseñas.", searchBar("Buscar usuario, correo o rol"))}
      ${dataTable(["Usuario", "Correo", "Rol", "Cód. vendedor / cartera", "Estado", "Acciones"], rows,
        adminUsersStatus === "pending" ? "Cargando cuentas…" : adminUsersStatus === "error" ? "No se pudieron cargar las cuentas. Intenta nuevamente." : "No hay usuarios.")}
    </section>
    ${adminUsersStatus === "ready" ? renderPendingSellers(activeRole) : ""}
  `;
}

export function renderBulkUserImportForm() {
  return `
    <form class="stack-form" data-form="bulk-import-users">
      <div class="notice notice--info"><span class="notice__symbol">i</span><div><strong>Plantilla CSV</strong><p>Usa encabezados: <b>nombre,correo,rol,codigo_vendedor</b>. El código de vendedor es obligatorio para perfiles Comerciales. Separadores compatibles: coma, punto y coma o tabulación.</p></div></div>
      <label class="field field--full"><span>Archivo CSV</span><input name="file" type="file" accept=".csv,text/csv" required></label>
      <p class="form-note">Máximo 500 cuentas por carga y 5 MB. Se genera una contraseña temporal por cuenta y se exige cambiarla al iniciar.</p>
      <div class="modal-actions"><button type="button" class="button button--secondary" data-action="download-user-template">Descargar plantilla</button><button type="button" class="button button--secondary" data-action="close-modal">Cancelar</button><button type="submit" class="button button--primary">Crear cuentas</button></div>
    </form>
  `;
}

export function renderUserForm(user = null, preset = null) {
  const { accountRole } = getState();
  const assignable = isCommercialManager()
    ? COMMERCIAL_TEAM_ROLES
    : ["Gerencia", "Comercial", "Abastecimiento", "Logística", "Facturación", "Conductor", "Administrativo",
      ...(["Administrador", "Gerencia"].includes(accountRole) || user?.role === "Gerencia Comercial" ? ["Gerencia Comercial"] : [])];
  const roles = accountRole === "Administrador" || user?.role === "Administrador"
    ? ["Administrador", ...assignable]
    : assignable;
  return `
    <form class="stack-form" data-form="${user ? "edit-user" : "new-user"}" ${user ? `data-user-id="${escapeHtml(String(user.id))}"` : ""}>
      <div class="form-grid">
        <label class="field field--full"><span>Nombre completo</span><input name="fullName" value="${escapeHtml(user?.fullName || user?.full_name || preset?.fullName || "")}" maxlength="120" required></label>
        <label class="field field--full"><span>Correo electrónico / usuario</span><input name="email" type="email" value="${escapeHtml(user?.email || "")}" maxlength="255" required></label>
        <label class="field"><span>Rol</span><select name="role" required>${roles.map((role) => `<option value="${role}" ${role === (user?.role || "Comercial") ? "selected" : ""}>${role}</option>`).join("")}</select></label>
        <label class="field" data-seller-code-field><span>Código de vendedor (Comercial; opcional en Gerencia Comercial)</span><input name="sellerCode" type="number" min="1" step="1" value="${escapeHtml(String(user?.sellerCode ?? user?.seller_code ?? preset?.sellerCode ?? ""))}" placeholder="Ej: 25"></label>
        <label class="field" data-extra-seller-codes-field><span>Códigos de vendedor adicionales (opcional)</span><input name="extraSellerCodes" value="${escapeHtml((user?.extraSellerCodes || []).join(", "))}" pattern="[0-9 ,;]*" placeholder="Ej: 23, 24"><small class="form-note">Mismo vendedor con más de un código en Compudata: verá las NV de todos sus códigos.</small></label>
        ${canAssignPortfolio() ? renderPortfolioField(user, (user?.role || "Comercial") === "Administrativo") : ""}
        ${user ? `<label class="field"><span>Estado</span><select name="active"><option value="true" ${user.active ? "selected" : ""}>Activo</option><option value="false" ${!user.active ? "selected" : ""}>Inactivo</option></select></label>` : ""}
        ${user ? "" : `<label class="field field--full"><span>Contraseña inicial</span><input name="password" type="password" minlength="12" autocomplete="new-password" required></label>`}
      </div>
      <div class="modal-actions"><button type="button" class="button button--secondary" data-action="close-modal">Cancelar</button><button type="submit" class="button button--primary">${user ? "Guardar cambios" : "Crear cuenta"}</button></div>
    </form>
  `;
}

function renderPortfolioField(user, visible) {
  const selected = (user?.portfolio || []).map(String);
  const options = commercialAccounts().map((account) => `<label class="portfolio-option"><input type="checkbox" name="portfolio[]" value="${escapeHtml(String(account.id))}" ${selected.includes(String(account.id)) ? "checked" : ""}> ${escapeHtml(accountName(account))}${account.role === "Gerencia Comercial" ? ' <span class="tag">Gerencia Comercial</span>' : ""} <small class="muted">· vendedor ${escapeHtml(sellerCodesOf(account).join(", ") || "—")}</small></label>`).join("");
  return `<fieldset class="field field--full portfolio-field" data-portfolio-field ${visible ? "" : "hidden disabled"}><legend>Cartera comercial (máximo ${MAX_PORTFOLIO_SELLERS} comerciales)</legend>
    <p class="form-note">El Administrativo verá y gestionará las NV y solicitudes de estos comerciales.</p>
    ${options || '<span class="muted">No hay cuentas Comercial o Gerencia Comercial activas con código de vendedor.</span>'}</fieldset>`;
}

export function renderResetUserPasswordForm(user) {
  return `
    <form class="stack-form" data-form="reset-user-password" data-user-id="${escapeHtml(String(user.id))}">
      <p>Se generará una contraseña temporal para <strong>${escapeHtml(user.fullName || user.full_name || user.email)}</strong>.</p>
      <p class="form-note">Entrégala por un canal seguro. La sesión activa del usuario se cerrará y deberá cambiarla al ingresar.</p>
      <div class="modal-actions"><button type="button" class="button button--secondary" data-action="close-modal">Cancelar</button><button type="submit" class="button button--primary">Restablecer contraseña</button></div>
    </form>
  `;
}

export function renderChangePasswordForm(forced = false) {
  return `
    <form class="stack-form" data-form="change-own-password">
      <label class="field"><span>Contraseña actual</span><input name="currentPassword" type="password" autocomplete="current-password" required></label>
      <label class="field"><span>Contraseña nueva</span><input name="newPassword" type="password" minlength="12" autocomplete="new-password" required></label>
      <label class="field"><span>Confirmar contraseña</span><input name="confirmPassword" type="password" minlength="12" autocomplete="new-password" required></label>
      <div class="modal-actions">${forced ? "" : `<button type="button" class="button button--secondary" data-action="close-modal">Cancelar</button>`}<button type="submit" class="button button--primary">Cambiar contraseña</button></div>
    </form>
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
    ${pageHeading("Módulo B · Flota", "Vehículos", "Vehículos identificados por patente; las asignaciones pertenecen a la planificación.")}
    <section class="panel">
      ${sectionHeader("Flota", "Vehículos y planificación vigente.", searchBar("Buscar patente o modelo"))}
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
    ${pageHeading("Módulo C · Personas", "Conductores", "Registro operativo y asignaciones temporales.")}
    <section class="panel">
      ${sectionHeader("Conductores", "El RUT identifica al conductor.", searchBar("Buscar conductor o RUT"))}
      ${dataTable(["Conductor", "RUT", "Contacto", "Estado", "Planificación"], rows, "No hay conductores.")}
    </section>
  `;
}
