import { getState, canUploadFiles, applyServerRequest, discardLocalRequest, mergeSnapshots, returnRequestToCommercial, respondReturnedRequest, exportSnapshot, importSnapshot, getActiveUserName, setActiveUserName, setActiveRole, setActiveSellerCode, setPortfolioSellers, setAdminUsers, setAdminUsersStatus, setSalesNotes, setSalesSourceError, setSalesSourceLoading, setStock, setStockError, setOc, setOcError, setImports, setImportsError, setTollRecords, setFuelRecords, setVehicleGpsOdometers, setVehicleGpsError, createRequest, createSupplyRequest, saveValidation, confirmMaquila, createPlan, updatePlan, cancelPlan, assignPlanResources, addGuideToPlan, addStop, recordPickup, recordDelivery, reopenGuide, resolveReviewCase, createIncident, createMaintenanceRecord, setMaintenancePeriod, saveNoteFollowUp, importTollRecords } from "./data/store.js";
import { renderShell, routesForRole, toggleNavGroup, moveNavItem, resetNavOrder } from "./components/layout.js";
import { escapeHtml } from "./components/ui.js";
import { renderDashboard, renderCommercialDashboard, renderSupplyDashboard, renderAgingDetail, agingTitle, agingCsv } from "./views/dashboard.js";
import { renderBulkUserImportForm, renderDrivers, renderUsers, renderVehicles, renderUserForm, pendingSellerAccounts, renderResetUserPasswordForm, renderChangePasswordForm, canAssignPortfolio, MAX_PORTFOLIO_SELLERS } from "./views/master-data.js";
import { renderFollowUpForm, renderQuotationDetail, renderRequestDetail, renderRequestForm, renderRequests, renderRespondRequestForm, renderSalesNoteDetail, requestLineRow } from "./views/requests.js";
import { renderAssignmentForm, renderAssignments, renderPickupForm, renderRequestPrint, renderReturnRequestForm, renderStopForm, renderStops, renderValidation, renderValidationForm } from "./views/logistics.js";
import { guideRequestOption, renderGuideDetail, renderGuideForm, renderGuides, renderPlanDetail, renderPlanForm, renderPlanEditForm, renderPlanCancelForm, renderPlans, renderReopenGuideForm } from "./views/plans-guides.js";
import { renderDeliveryForm, renderDriverView } from "./views/driver.js";
import { renderDeliveries, renderResolveCaseForm } from "./views/deliveries.js";
import { renderIncidentForm, renderIncidents } from "./views/incidents.js";
import { renderAudit } from "./views/audit.js";
import { renderGps } from "./views/gps.js";
import { renderPurchaseOrderDetail, renderCommitmentDetail, renderOcDetail, renderSupplierDetail, renderSupplyRequests, renderSupplyForm, supplyLineRow } from "./views/procurement.js";
import { renderPlanningInbox } from "./views/planning-inbox.js";
import { MAINTENANCE_EDIT_ROLES, renderMaintenance, renderMaintenanceDetail, renderMaintenanceForm } from "./views/maintenance.js";
import { renderControlDashboard, renderFuelImportForm, renderTollImportForm } from "./views/control-dashboard.js";
import { renderInventory } from "./views/inventory.js";
import { renderCommercialManagement } from "./views/commercial-management.js";
import { apiUrl, setCsrfToken, csrfToken } from "./api-config.js";

let inventoryFilters = { query: "", warehouse: "", page: 1 };
const isPreview = new URLSearchParams(window.location.search).get("preview") === "1"
  || window.location.hostname.endsWith("github.io")
  || window.location.hostname === "localhost"
  || window.location.hostname === "127.0.0.1";

const routeViews = {
  dashboard: renderDashboard,
  "control-dashboard": renderControlDashboard,
  users: renderUsers,
  vehicles: renderVehicles,
  drivers: renderDrivers,
  "commercial-management": renderCommercialManagement,
  "commercial-dashboard": renderCommercialDashboard,
  "commercial-requests": renderRequests,
  "supply-dashboard": renderSupplyDashboard,
  "supply-requests": renderSupplyRequests,
  "planning-inbox": renderPlanningInbox,
  requests: renderRequests,
  validation: renderValidation,
  assignments: renderAssignments,
  stops: renderStops,
  guides: renderGuides,
  plans: renderPlans,
  driver: renderDriverView,
  deliveries: renderDeliveries,
  incidents: renderIncidents,
  maintenance: renderMaintenance,
  inventory: () => renderInventory(inventoryFilters),
  audit: renderAudit,
  gps: renderGps
};

let toastMessage = "";
let toastTimer;
let adminSession = null;
let authMessage = "";
let loggingOut = false;
let sessionTimer = null;

function currentRoute() {
  return window.location.hash.replace(/^#\/?/, "") || "dashboard";
}

function renderApp() {
  if (!adminSession) {
    renderLogin(authMessage);
    return;
  }
  const route = currentRoute();
  const allowedRoutes = routesForRole(getState().activeRole);
  if (!allowedRoutes.has(route)) {
    const fallback = getState().activeRole === "Comercial"
      ? "commercial-dashboard"
      : getState().activeRole === "Abastecimiento"
        ? "supply-dashboard"
        : getState().activeRole === "Logística"
          ? "planning-inbox"
          : getState().activeRole === "Facturación"
            ? "guides"
            : getState().activeRole === "Conductor"
              ? "driver"
              : getState().activeRole === "Administrativo"
                ? "users"
                : getState().activeRole === "Gerencia Comercial"
                  ? "commercial-management"
                  : "dashboard";
    window.location.replace("#/" + fallback);
    return;
  }
  const view = routeViews[route] || renderDashboard;
  document.getElementById("app").innerHTML = renderShell(route, view(), toastMessage, adminSession.username, getState().activeRole, getState().accountRole);
  applyAccordionState();
  // #modal-root lives inside the shell, so the mandatory password form must be restored after every render.
  if (mustChangePassword()) openForcedPasswordModal();
}

// Views render accordions open by default; re-renders must keep what the user collapsed.
const ACCORDION_STORAGE_KEY = "vgv.accordions";
const accordionState = (() => {
  try {
    return JSON.parse(localStorage.getItem(ACCORDION_STORAGE_KEY)) || {};
  } catch {
    return {};
  }
})();

function applyAccordionState() {
  document.querySelectorAll("details[data-accordion]").forEach((element) => {
    const saved = accordionState[element.dataset.accordion];
    if (typeof saved === "boolean") element.open = saved;
  });
}

document.addEventListener("toggle", (event) => {
  const element = event.target;
  if (!(element instanceof HTMLDetailsElement) || !element.dataset.accordion) return;
  accordionState[element.dataset.accordion] = element.open;
  try {
    localStorage.setItem(ACCORDION_STORAGE_KEY, JSON.stringify(accordionState));
  } catch {
    // Storage may be unavailable (private mode); in-memory state still applies.
  }
}, true);

function mustChangePassword() {
  return Boolean(adminSession?.mustChangePassword);
}

function openForcedPasswordModal() {
  openModal("Cambio obligatorio de contraseña", renderChangePasswordForm(true), "Debes cambiar la contraseña temporal antes de continuar.");
}

function renderLogin(error = "") {
  document.getElementById("app").innerHTML = `
    <main class="auth-screen">
      <section class="auth-card" aria-labelledby="auth-title">
        <div class="auth-brand">
          <div class="auth-brand__mark">VGV</div>
          <div><strong>Intranet VGV</strong><small>Gestión logística</small></div>
        </div>
        <p class="eyebrow">Acceso seguro</p>
        <h1 id="auth-title">Iniciar sesión</h1>
        <p class="auth-copy">Ingresa con tu correo corporativo para continuar.</p>
        ${error ? `<div class="form-error" role="alert">${escapeHtml(error)}</div>` : ""}
        <form class="stack-form auth-form" data-form="admin-login">
          <label class="field">
            <span>Correo electrónico</span>
            <input name="email" type="email" autocomplete="username" maxlength="255" required autofocus>
          </label>
          <label class="field">
            <span>Contraseña</span>
            <input name="password" type="password" autocomplete="current-password" maxlength="256" required>
          </label>
          <button type="submit" class="button button--primary">Ingresar</button>
          <button type="button" class="button button--secondary" data-action="forgot-password">¿Olvidaste tu contraseña?</button>
        </form>
        <p class="auth-footnote">Si no tienes acceso, contacta al responsable del sistema.</p>
      </section>
    </main>
  `;
}

function renderAuthLoading() {
  document.getElementById("app").innerHTML = `
    <main class="auth-screen">
      <div class="auth-loading" role="status">Comprobando sesión...</div>
    </main>
  `;
}

function expireAdminSession(message) {
  window.clearTimeout(sessionTimer);
  sessionTimer = null;
  adminSession = null;
  authMessage = message;
  restoring = true;
  renderLogin(message);
}

async function apiFetch(url, options = {}) {
  if (isPreview) {
    throw new Error("Modo vista previa: esta acción no se comunica con el servidor.");
  }
  const headers = new Headers(options.headers || {});
  if (csrfToken) headers.set("X-CSRF-Token", csrfToken);
  const response = await fetch(apiUrl(url), { ...options, headers, cache: "no-store", credentials: "include" });
  if (response.status === 401 && adminSession) {
    expireAdminSession("Tu sesión expiró. Inicia sesión nuevamente.");
    throw new Error("Tu sesión expiró. Inicia sesión nuevamente.");
  }
  return response;
}

async function submitAdminLogin(form) {
  const button = form.querySelector('button[type="submit"]');
  const formData = new FormData(form);
  button.disabled = true;
  button.textContent = "Ingresando...";
  try {
    const response = await fetch(apiUrl("/api/auth/login"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: formData.get("email"), password: formData.get("password") }),
      cache: "no-store",
      credentials: "include"
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "No se pudo iniciar sesión.");
    authMessage = "";
    setCsrfToken(payload.csrfToken);
    await restoreAdminApp(payload.admin, payload.expiresInSeconds);
  } catch (error) {
    authMessage = error.message === "Failed to fetch"
      ? "No se pudo conectar con el servidor."
      : error.message;
    renderLogin(authMessage);
  } finally {
    if (button.isConnected) {
      button.disabled = false;
      button.textContent = "Ingresar";
    }
  }
}

async function logoutAdmin() {
  if (!adminSession || loggingOut) return;
  loggingOut = true;
  try {
    const response = await apiFetch("/api/auth/logout", { method: "POST" });
    const payload = await response.json().catch(() => ({}));
    window.clearTimeout(sessionTimer);
    sessionTimer = null;
    adminSession = null;
    authMessage = response.ok ? "" : payload.error || "La sesión local se cerró, pero el servidor no confirmó su revocación.";
    if (response.ok) {
      window.location.replace("/");
      return;
    }
    loggingOut = false;
    restoring = true;
    renderLogin(authMessage);
  } catch (error) {
    loggingOut = false;
    showToast(error.message === "Failed to fetch" ? "No se pudo conectar para cerrar sesión." : error.message);
  }
}

function navigate(route) {
  if (currentRoute() === route) {
    renderApp();
    return;
  }
  window.location.hash = `/${route}`;
  document.body.classList.remove("nav-open");
}

function showToast(message) {
  toastMessage = message;
  renderApp();
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastMessage = "";
    document.querySelector(".toast-region")?.replaceChildren();
  }, 3600);
}

function openModal(title, content, subtitle = "") {
  const root = document.getElementById("modal-root");
  if (!root) return;
  root.innerHTML = `
    <div class="modal-backdrop" data-action="backdrop-close">
      <section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <header class="modal-header">
          <div><h2 id="modal-title">${escapeHtml(title)}</h2>${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ""}</div>
          <button type="button" class="icon-button modal-close" data-action="close-modal" aria-label="Cerrar ventana">×</button>
        </header>
        <div class="modal-body">${content}</div>
      </section>
    </div>
  `;
  root.querySelector("input:not([type=hidden]), select, textarea, button")?.focus();
  const guideForm = root.querySelector('form[data-form="guide"]');
  if (guideForm) syncGuideParty(guideForm);
  root.querySelectorAll(".validation-line").forEach(updateStockAlert);
}

function syncGuideParty(form) {
  const option = form.querySelector("[data-guide-request]")?.selectedOptions[0];
  const client = form.querySelector("[data-guide-client]");
  const rut = form.querySelector("[data-guide-rut]");
  if (!client || !rut) return;
  const linked = Boolean(option?.value);
  client.readOnly = linked;
  rut.readOnly = linked;
  if (linked) {
    client.value = option.dataset.client || "";
    rut.value = option.dataset.rut || "";
  }
}

function closeModal() {
  if (mustChangePassword()) return;
  const root = document.getElementById("modal-root");
  if (root) root.innerHTML = "";
  if (pendingRender) renderAfterSync("");
}

function requireFileUploader() {
  if (!canUploadFiles()) throw new Error("Solo la cuenta Administrador puede cargar archivos.");
}

// Solo Administrador y Gerencia asignan carteras; la cartera aplica únicamente a cuentas Administrativo.
// La cartera comercial solo se muestra cuando el rol elegido es Administrativo.
function toggleUserRoleFields(form) {
  const field = form?.querySelector("[data-portfolio-field]");
  if (!field) return;
  const isAdministrativo = form.elements.role?.value === "Administrativo";
  field.hidden = !isAdministrativo;
  field.disabled = !isAdministrativo;
}

function extraSellerCodesOf(data) {
  const codes = String(data.get("extraSellerCodes") || "").split(/[\s,;]+/).filter(Boolean);
  if (codes.some((code) => !/^\d+$/.test(code))) throw new Error("Los códigos adicionales deben ser números separados por coma.");
  return [...new Set(codes.map(Number).filter((code) => code > 0))];
}

function portfolioPayload(data) {
  if (!canAssignPortfolio() || data.get("role") !== "Administrativo") return {};
  const portfolio = data.getAll("portfolio[]").map(Number).filter((id) => Number.isInteger(id) && id > 0);
  if (portfolio.length > MAX_PORTFOLIO_SELLERS) throw new Error(`Un Administrativo puede tener hasta ${MAX_PORTFOLIO_SELLERS} comerciales asignados.`);
  return { portfolio };
}

function requireRole(roles) {
  if (!roles.includes(getState().activeRole)) {
    throw new Error("Esta acción no está habilitada para el perfil seleccionado.");
  }
}

function requestProductsChanged(nvId) {
  const state = getState();
  const note = state.salesNotes.find((item) => item.id === nvId);
  if (!note) return;
  const client = document.getElementById("request-client");
  if (client) client.value = `${note.client} · ${note.clientRut || "RUT pendiente"}`;
  const seller = document.getElementById("request-seller");
  if (seller) seller.value = note.seller;
  const noteLines = Array.isArray(note.lines) ? note.lines : [];
  document.querySelectorAll("[data-product-select]").forEach((select) => {
    const previous = select.value;
    select.innerHTML = noteLines.map((line) => `<option value="${escapeHtml(line.code)}">${escapeHtml(line.product)} · ${escapeHtml(line.code)}</option>`).join("");
    if (noteLines.some((line) => line.code === previous)) select.value = previous;
  });
}

function updateDeliveryRequirements(form) {
  const result = form.querySelector("[data-delivery-result]")?.value;
  const evidenceInput = form.querySelector('input[name="evidence"]');
  const observationInput = form.querySelector('textarea[name="observation"]');
  const observationLabel = form.querySelector("[data-observation-required]");
  const evidenceLabel = form.querySelector("[data-delivery-evidence]");
  const rule = form.querySelector("[data-delivery-rule]");
  const needsObservation = result === "Parcial" || result === "No recepcionada";
  const needsPhoto = result === "Completa" || result === "Parcial";
  if (evidenceInput) evidenceInput.required = needsPhoto;
  if (observationInput) observationInput.required = needsObservation;
  if (observationLabel) observationLabel.textContent = needsObservation ? "· obligatoria" : "· opcional";
  if (evidenceLabel) evidenceLabel.hidden = !needsPhoto;
  if (rule) {
    rule.textContent = result === "No recepcionada"
      ? "No se solicita fotografía. La observación obligatoria permite cerrar la planificación si las demás guías cumplen su requisito."
      : result === "Parcial"
        ? "Se requiere fotografía y observación. Se generará automáticamente un caso de revisión."
        : "Se requiere una fotografía de respaldo.";
  }
}

function filterPanelRows(panel) {
  const query = panel.querySelector("[data-search-table]")?.value.trim().toLowerCase() || "";
  const status = panel.querySelector("[data-filter-status]")?.value || "";
  const requestFilter = panel.querySelector("[data-filter-request]")?.value || "all";
  const party = panel.querySelector("[data-filter-party]")?.value.trim().toLowerCase() || "";
  const date = panel.querySelector("[data-filter-date]")?.value || "";
  const seller = panel.querySelector("[data-filter-seller]")?.value.trim().toLowerCase() || "";
  const sellerExact = panel.querySelector("[data-filter-seller-exact]")?.value || "";
  const nv = panel.querySelector("[data-filter-nv]")?.value.trim().toLowerCase() || "";
  const product = panel.querySelector("[data-filter-product]")?.value.trim().toLowerCase() || "";
  const from = panel.querySelector("[data-filter-from]")?.value || "";
  const to = panel.querySelector("[data-filter-to]")?.value || "";
  let visible = 0;
  panel.querySelectorAll("[data-search-row]").forEach((row) => {
    const matchesText = !query || row.textContent.toLowerCase().includes(query);
    const matchesStatus = !status || row.dataset.status === status;
    const matchesRequestFilter = requestFilter === "all"
      || row.dataset.requestType === requestFilter
      || (requestFilter === "pending-validation" && row.dataset.status === "Pendiente de validación")
      || (requestFilter === "planning-ready" && row.dataset.planningReady === "true");
    const matchesParty = !party || (row.dataset.party || "").includes(party);
    const matchesDate = !date || row.dataset.requestDate === date;
    const rowDate = row.dataset.requestDate || "";
    const matchesRange = (!from || (rowDate && rowDate >= from)) && (!to || (rowDate && rowDate <= to));
    const matchesSeller = (!seller || (row.dataset.seller || "").includes(seller)) && (!sellerExact || row.dataset.seller === sellerExact);
    const matchesNv = !nv || (row.dataset.nv || "").includes(nv);
    const matchesProduct = !product || (row.dataset.product || "").includes(product);
    row.hidden = !matchesText || !matchesStatus || !matchesRequestFilter || !matchesParty || !matchesDate || !matchesRange || !matchesSeller || !matchesNv || !matchesProduct;
    if (row.classList.contains("sales-note-row")) {
      const detail = row.nextElementSibling?.matches("[data-detail-for]")
        ? row.nextElementSibling
        : [...row.parentElement.querySelectorAll("[data-detail-for]")]
          .find((candidate) => candidate.dataset.detailFor === row.dataset.id);
      if (detail) detail.hidden = row.hidden || row.getAttribute("aria-expanded") !== "true";
    }
    if (row.classList.contains("seller-note-row")) {
      const detail = row.nextElementSibling?.matches(".seller-note-detail")
        ? row.nextElementSibling
        : null;
      if (detail) detail.hidden = row.hidden || row.getAttribute("aria-expanded") !== "true";
    }
    if (!row.hidden) visible += 1;
  });
  const counter = panel.querySelector("[data-visible-count]");
  if (counter) counter.textContent = `${visible} de ${panel.querySelectorAll("[data-search-row]").length}`;
}

function updateGuideRequestOptions(form) {
  const planId = form.querySelector("[data-guide-plan]")?.value;
  const requestSelect = form.querySelector("[data-guide-request]");
  if (!requestSelect) return;
  const selectedRequestId = requestSelect.value;
  const requests = getState().requests.filter((request) =>
    request.planId === planId && request.type !== "Abastecimiento" && !request.guideId
  );
  requestSelect.innerHTML = `<option value="">Sin solicitud asociada</option>${requests.map((request) => guideRequestOption(request)).join("")}`;
  if (requests.some((request) => request.id === selectedRequestId)) requestSelect.value = selectedRequestId;
  syncGuideParty(form);
}

function updatePlanSelectionReview(form) {
  const preview = form.querySelector("#plan-selection-review");
  if (!preview) return;
  const state = getState();
  const selectedIds = Array.from(form.querySelectorAll('input[name="requestIds"]:checked'), (input) => input.value);
  const requests = selectedIds.map((id) => state.requests.find((request) => request.id === id)).filter(Boolean);
  if (!requests.length) {
    preview.innerHTML = "<strong>Revisión previa</strong><span>Selecciona solicitudes para revisar el conjunto antes de confirmar.</span>";
    return;
  }
  preview.innerHTML = `
    <strong>Conjunto seleccionado · ${requests.length} solicitud(es)</strong>
    <ul>${requests.map((request) => `<li><b>${escapeHtml(request.id)} · ${escapeHtml(request.type || "Comercial")}</b>
      <span>${request.type === "Abastecimiento" ? `${escapeHtml(request.originLocation)} → ${escapeHtml(request.destination)}` : `${escapeHtml(request.nvId)} · ${escapeHtml(request.client)} · ${escapeHtml(request.destination || "—")}`}</span>
      <small>${request.lines.map((line) => `${escapeHtml(line.product)} · ${line.requested}${line.unit ? ` ${escapeHtml(line.unit)}` : ""}`).join(" / ")}</small></li>`).join("")}</ul>
  `;
}

function selectedFileName(form, fieldName = "evidence") {
  return form.querySelector(`input[name="${fieldName}"]`)?.files?.[0]?.name || "";
}

function parseTollCsv(text) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) throw new Error("El archivo CSV está vacío.");
  const delimiter = lines[0].includes(";") ? ";" : ",";
  const parseLine = (line) => line.split(delimiter).map((value) => value.trim().replace(/^"|"$/g, ""));
  const headers = parseLine(lines[0]).map((value) => value.toLowerCase());
  const required = ["fecha", "patente", "costo", "kilometraje"];
  const missing = required.filter((name) => !headers.includes(name));
  if (missing.length) throw new Error(`Faltan columnas: ${missing.join(", ")}`);
  const index = (name) => headers.indexOf(name);
  return lines.slice(1).map((line) => {
    const values = parseLine(line);
    return {
      date: values[index("fecha")] || "",
      plate: values[index("patente")] || "",
      cost: values[index("costo")] || "",
      mileage: values[index("kilometraje")] || "",
      plaza: index("plaza") >= 0 ? values[index("plaza")] || "" : "",
    };
  }).filter((row) => row.date || row.plate || row.cost || row.mileage);
}

async function handleSubmit(event) {
  const form = event.target.closest("form[data-form]");
  if (!form) return;
  event.preventDefault();
  const data = new FormData(form);
  const activeRole = getState().activeRole;
  try {
    switch (form.dataset.form) {
      case "toll-import": {
        requireFileUploader();
        const file = form.querySelector('input[name="tollsFile"]')?.files?.[0];
        if (!file) throw new Error("Selecciona el archivo consolidado.");
        if (!/\.(xls|xlsx)$/i.test(file.name)) throw new Error("El consolidado debe ser XLS o XLSX.");
        const upload = new FormData();
        upload.append("file", file);
        const response = await apiFetch("/api/autopistas/archivo", {
          method: "POST",
          body: upload,
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "No se pudo importar el consolidado.");
        setTollRecords(payload.rows, payload.meta);
        closeModal();
        renderApp();
        showToast(`${payload.meta?.row_count || payload.rows.length} registro(s) de autopistas importado(s).`);
        return;
      }
      case "fuel-import": {
        requireFileUploader();
        const file = form.querySelector('input[name="fuelFile"]')?.files?.[0];
        if (!file) throw new Error("Selecciona el archivo de combustible.");
        if (!/\.(xls|xlsx)$/i.test(file.name)) throw new Error("El consolidado debe ser XLS o XLSX.");
        const upload = new FormData();
        upload.append("file", file);
        const response = await apiFetch("/api/combustible/archivo", {
          method: "POST",
          body: upload,
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "No se pudo importar el combustible.");
        setFuelRecords(payload.rows, payload.meta);
        closeModal();
        renderApp();
        showToast(`${payload.meta?.row_count || payload.rows.length} registro(s) de combustible importado(s).`);
        return;
      }
      case "forgot-password": {
        const response = await fetch(apiUrl("/api/auth/forgot-password"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: data.get("email") }),
          cache: "no-store",
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "No se pudo registrar la solicitud.");
        closeModal();
        showToast(payload.message || "Solicitud registrada.");
        return;
      }
      case "change-own-password": {
        if (data.get("newPassword") !== data.get("confirmPassword")) throw new Error("Las contraseñas nuevas no coinciden.");
        const response = await apiFetch("/api/auth/password", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ currentPassword: data.get("currentPassword"), newPassword: data.get("newPassword") }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "No se pudo cambiar la contraseña.");
        if (adminSession) adminSession.mustChangePassword = false;
        closeModal();
        showToast(payload.message || "Contraseña actualizada.");
        window.setTimeout(() => window.location.replace("/"), 800);
        return;
      }
      case "new-user": {
        requireRole(userManagerRoles);
        const response = await apiFetch("/api/admin/users", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullName: data.get("fullName"),
            email: data.get("email"),
            role: data.get("role"),
            password: data.get("password"),
            sellerCode: data.get("sellerCode") ? Number(data.get("sellerCode")) : null,
            extraSellerCodes: extraSellerCodesOf(data),
            ...portfolioPayload(data),
          }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "No se pudo crear la cuenta.");
        closeModal();
        await loadUsers();
        showToast("Cuenta creada.");
        return;
      }
      case "bulk-import-users": {
        requireFileUploader();
        const file = form.querySelector('input[name="file"]')?.files?.[0];
        if (!file) throw new Error("Selecciona el archivo CSV.");
        if (!/\.csv$/i.test(file.name)) throw new Error("El archivo debe tener extensión CSV.");
        if (file.size > 5 * 1024 * 1024) throw new Error("El archivo supera el límite de 5 MB.");
        const upload = new FormData();
        upload.append("file", file);
        const response = await apiFetch("/api/admin/users/import", {
          method: "POST",
          body: upload,
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (Array.isArray(payload.errors) && payload.errors.length) {
            const errors = payload.errors.map((error) =>
              `<li>Línea ${escapeHtml(error.line)} · ${escapeHtml(error.email || "Sin correo")}: ${escapeHtml(error.error)}</li>`
            ).join("");
            throw new Error(`No se creó ninguna cuenta.<ul>${errors}</ul>`);
          }
          throw new Error(payload.error || payload.message || "No se pudo cargar el archivo.");
        }
        closeModal();
        await loadUsers();
        const rows = (payload.accounts || []).map((account) =>
          `<tr><td>${escapeHtml(account.fullName)}</td><td>${escapeHtml(account.email)}</td><td>${escapeHtml(account.role)}</td><td><code>${escapeHtml(account.temporaryPassword)}</code></td></tr>`
        ).join("");
        openModal("Cuentas creadas", `
          <div class="notice notice--warning"><span class="notice__symbol">!</span><div><strong>Contraseñas temporales</strong><p>Entrega estas contraseñas por un canal seguro. Cada usuario deberá cambiarla al iniciar.</p></div></div>
          ${rows ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Usuario</th><th>Correo</th><th>Rol</th><th>Contraseña temporal</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="muted">No se creó ninguna cuenta.</p>'}
        `, `${payload.created} cuenta(s) creada(s)`);
        showToast(payload.message || "Cuentas creadas.");
        return;
      }
      case "edit-user": {
        requireRole(userManagerRoles);
        const id = form.dataset.userId;
        const response = await apiFetch(`/api/admin/users/${encodeURIComponent(id)}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullName: data.get("fullName"),
            email: data.get("email"),
            role: data.get("role"),
            active: data.get("active") === "true",
            sellerCode: data.get("sellerCode") ? Number(data.get("sellerCode")) : null,
            extraSellerCodes: extraSellerCodesOf(data),
            ...portfolioPayload(data),
          }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "No se pudo actualizar la cuenta.");
        closeModal();
        await loadUsers();
        showToast("Cuenta actualizada.");
        return;
      }
      case "reset-user-password": {
        requireRole(userManagerRoles);
        const id = form.dataset.userId;
        const response = await apiFetch(`/api/admin/users/${encodeURIComponent(id)}/password`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "No se pudo restablecer la contraseña.");
        closeModal();
        // loadUsers re-renders the shell, which contains #modal-root; refresh first so the password modal survives.
        await loadUsers();
        openModal("Contraseña temporal", `
          <div class="notice notice--warning"><span class="notice__symbol">!</span><div><strong>Visible una sola vez</strong><p>Entrega esta contraseña por un canal seguro.</p></div></div>
          <div class="field"><span>Contraseña temporal</span><input value="${escapeHtml(payload.temporaryPassword || "")}" readonly></div>
        `, payload.user?.email || "");
        return;
      }
      case "inventory-filter":
        inventoryFilters = { query: String(data.get("query") || ""), warehouse: String(data.get("warehouse") || ""), page: 1 };
        renderApp();
        return;
      case "request": {
        requireRole(commercialRoles);
        const codes = data.getAll("productCode[]");
        const quantities = data.getAll("quantity[]");
        const request = await persistNewRequest(createRequest({
          nvId: data.get("nvId"),
          seller: data.get("seller"),
          requiredDate: data.get("requiredDate"),
          destination: data.get("destination"),
          notes: data.get("notes"),
          createdBy: getActiveUserName(),
          lines: codes.map((code, index) => ({ code, quantity: Number(quantities[index]) }))
        }));
        closeModal();
        showToast(isPreview
          ? `Solicitud ${request.id} creada en memoria (vista previa).`
          : `Solicitud ${request.id} enviada a Logística para validación.`);
        return;
      }
      case "supply-request": {
        requireRole(["Abastecimiento", "Gerencia"]);
        const products = data.getAll("product[]");
        const quantities = data.getAll("quantity[]");
        const units = data.getAll("unit[]");
        const request = await persistNewRequest(createSupplyRequest({
          purchaseOrderId: data.get("purchaseOrderId"),
          supplyType: data.get("supplyType"),
          operationType: data.get("operationType"),
          requiredDate: data.get("requiredDate"),
          originLocation: data.get("originLocation"),
          destination: data.get("destination"),
          notes: data.get("notes"),
          lines: products.map((product, index) => ({
            product,
            quantity: Number(quantities[index]),
            unit: units[index]
          }))
        }, getActiveUserName()));
        closeModal();
        navigate("supply-requests");
        showToast(`Solicitud de abastecimiento ${request.id} creada.`);
        return;
      }
      case "validation": {
        requireRole(["Logística", "Gerencia"]);
        const requestId = form.dataset.requestId;
        const request = getState().requests.find((item) => item.id === requestId);
        const lines = {};
        request.lines.forEach((line) => {
          lines[line.id] = {
            available: data.get(`available_${line.id}`),
            maquila: data.get(`maquila_${line.id}`),
            note: data.get(`note_${line.id}`)
          };
        });
        const updated = saveValidation(requestId, lines, activeRole);
        closeModal();
        showToast(`${updated.id}: validación guardada.`);
        return;
      }
      case "return-request": {
        requireRole(["Logística", "Gerencia"]);
        const request = returnRequestToCommercial(form.dataset.requestId, data.get("comment"), getActiveUserName());
        closeModal();
        renderApp();
        showToast(`${request.id} devuelta a Comercial con tu comentario.`);
        return;
      }
      case "request-response": {
        requireRole(commercialRoles);
        const requestId = form.dataset.requestId;
        const current = getState().requests.find((item) => item.id === requestId);
        const quantities = {};
        (current?.lines || []).forEach((line) => { quantities[line.id] = Number(data.get(`qty-${line.id}`)); });
        const body = { action: data.get("action"), comment: data.get("comment"), quantities };
        let request;
        if (isPreview || !adminSession || stateWriterRoles.includes(activeRole)) {
          request = respondReturnedRequest(requestId, body, getActiveUserName());
        } else {
          const response = await apiFetch(`/api/estado/solicitudes/${encodeURIComponent(requestId)}/respuesta`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
          });
          const payload = await response.json().catch(() => ({}));
          if (!response.ok || !payload.request) throw new Error(payload.error || "No se pudo enviar la respuesta a Logística.");
          request = applyServerRequest(requestId, payload.request);
        }
        closeModal();
        renderApp();
        showToast(request.status === "Anulada" ? `${request.id} anulada; el saldo de la NV quedó disponible.` : `${request.id} reenviada a Logística.`);
        return;
      }
      case "plan": {
        requireRole(["Logística", "Gerencia"]);
        const plan = createPlan({
          name: data.get("name"),
          date: data.get("date"),
          requestIds: data.getAll("requestIds")
        }, activeRole);
        closeModal();
        navigate("plans");
        showToast(`Planificación ${plan.id} creada; asigna recursos antes de incorporar guías.`);
        return;
      }
      case "plan-edit": {
        requireRole(["Logística", "Gerencia"]);
        const plan = updatePlan(form.dataset.planId, {
          name: data.get("name"),
          date: data.get("date"),
          requestIds: [...new Set(data.getAll("requestIds"))],
          reason: data.get("reason")
        }, getActiveUserName());
        closeModal();
        navigate("plans");
        showToast(`Planificación ${plan.id} actualizada.`);
        return;
      }
      case "plan-cancel": {
        requireRole(["Logística", "Gerencia"]);
        const plan = cancelPlan(form.dataset.planId, data.get("reason"), getActiveUserName());
        closeModal();
        navigate("plans");
        showToast(`Planificación ${plan.id} dada de baja; ${plan.cancellation.releasedRequestIds.length} solicitud(es) volvieron a la bandeja.`);
        return;
      }
      case "assignment": {
        requireRole(["Logística", "Gerencia"]);
        const plan = assignPlanResources(form.dataset.planId, data.get("vehicleId"), data.get("driverId"), data.get("reason"), activeRole);
        closeModal();
        showToast(`Recursos actualizados para toda la planificación ${plan.id}.`);
        return;
      }
      case "guide": {
        requireRole(["Facturación", "Logística", "Gerencia"]);
        const guide = addGuideToPlan(data.get("planId"), {
          requestId: data.get("requestId") || "",
          guideNumber: data.get("guideNumber"),
          issueDate: data.get("issueDate"),
          client: data.get("client"),
          clientRut: data.get("clientRut"),
          reference: data.get("reference"),
          issuedBy: data.get("issuedBy")
        }, activeRole);
        closeModal();
        showToast(`Simulación: referencia ${guide.guideNumber} registrada en ${guide.planId}. No se consultó Compudata.`);
        return;
      }
      case "stop": {
        requireRole(["Logística", "Gerencia"]);
        const stop = addStop(data.get("planId"), {
          type: data.get("type"),
          name: data.get("name"),
          address: data.get("address")
        }, activeRole);
        closeModal();
        showToast(`Punto ${stop.id} agregado al recorrido.`);
        return;
      }
      case "pickup": {
        requireRole(["Conductor", "Gerencia"]);
        const stop = recordPickup(form.dataset.stopId, data.get("result"), selectedFileName(form), activeRole);
        closeModal();
        showToast(`Retiro ${stop.status.toLowerCase()} registrado.`);
        return;
      }
      case "delivery": {
        requireRole(["Conductor", "Gerencia"]);
        const result = recordDelivery(form.dataset.guideId, data.get("result"), data.get("observation"), selectedFileName(form), activeRole);
        closeModal();
        showToast(result.plan?.status === "Cerrada"
          ? `Entrega registrada; ${result.plan.id} cumple el criterio de cierre.`
          : result.createdCase
            ? `Entrega registrada; se creó el caso ${result.createdCase.id}.`
            : "Entrega registrada en memoria.");
        return;
      }
      case "reopen-guide": {
        requireRole(["Administrativo", "Gerencia"]);
        const guide = reopenGuide(form.dataset.guideId, data.get("reason"), activeRole);
        closeModal();
        showToast(`Guía ${guide.externalId} reabierta para revisión documental.`);
        return;
      }
      case "resolve-case": {
        requireRole(["Logística", "Gerencia"]);
        resolveReviewCase(form.dataset.caseId, data.get("resolution"), data.get("note"), activeRole);
        closeModal();
        showToast("Resolución registrada.");
        return;
      }
      case "note-follow-up": {
        requireRole(commercialRoles);
        const entry = saveNoteFollowUp(form.dataset.nvId, { comment: data.get("comment"), nextDelivery: data.get("nextDelivery") }, getActiveUserName());
        closeModal();
        showToast(`${entry.nvId}: seguimiento guardado${entry.nextDelivery ? `, próxima entrega ${entry.nextDelivery}` : ""}.`);
        return;
      }
      case "incident": {
        requireRole(["Conductor", "Logística", "Gerencia"]);
        const incident = createIncident({
          planId: data.get("planId"),
          guideId: data.get("guideId"),
          type: data.get("type"),
          description: data.get("description"),
          evidence: selectedFileName(form)
        }, activeRole);
        closeModal();
        showToast(`Incidencia ${incident.id} registrada.`);
        return;
      }
      case "maintenance": {
        requireRole(MAINTENANCE_EDIT_ROLES);
        const record = createMaintenanceRecord({
          vehicleId: data.get("vehicleId"),
          kind: data.get("kind"),
          date: data.get("date"),
          mileage: data.get("mileage"),
          description: data.get("description"),
          provider: data.get("provider") || "",
          cost: data.get("cost"),
          nextDate: data.get("nextDate") || "",
          nextMileage: data.get("nextMileage")
        }, activeRole);
        closeModal();
        showToast(`${record.kind} ${record.id} registrada.`);
        return;
      }
      default:
        throw new Error("No se reconoce el formulario.");
    }
  } catch (error) {
    const errorNode = form.querySelector(".form-error");
    if (errorNode) {
      errorNode.textContent = error.message;
      errorNode.hidden = false;
    } else {
      form.insertAdjacentHTML("afterbegin", `<div class="form-error" role="alert">${escapeHtml(error.message)}</div>`);
    }
  }
}

function showDetailModal(title, renderer, id) {
  openModal(title, renderer(id));
}

async function loadUsers() {
  try {
    const response = await apiFetch("/api/admin/users");
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "No se pudieron cargar las cuentas.");
    setAdminUsers(payload.users || []);
    if (usersRoutes.includes(currentRoute())) renderApp();
  } catch (error) {
    if (!getState().adminUsers.length) {
      setAdminUsersStatus("error");
      if (usersRoutes.includes(currentRoute())) renderApp();
    }
    showToast(error.message);
  }
}

function handleAction(button, event) {
  const action = button.dataset.action;
  const id = button.dataset.id;
  switch (action) {
    case "forgot-password":
      openModal("Restablecer contraseña", `
        <form class="stack-form" data-form="forgot-password">
          <label class="field"><span>Correo electrónico</span><input name="email" type="email" maxlength="255" required></label>
          <p class="form-note">El sistema registrará la solicitud. Un administrador podrá restablecer la contraseña.</p>
          <div class="modal-actions"><button type="button" class="button button--secondary" data-action="close-modal">Cancelar</button><button type="submit" class="button button--primary">Solicitar restablecimiento</button></div>
        </form>
      `, "No se envían enlaces por correo en esta versión.");
      break;
    case "change-own-password":
      openModal("Cambiar mi contraseña", renderChangePasswordForm(), "Se cerrarán todas tus sesiones activas.");
      break;
    case "new-user":
      requireRole(userManagerRoles);
      openModal("Nueva cuenta", renderUserForm(), "El usuario iniciará con el correo como usuario.");
      break;
    case "new-user-from-seller": {
      requireRole(userManagerRoles);
      const seller = pendingSellerAccounts().find((item) => String(item.code) === String(id));
      if (!seller) { showToast("Ese código de vendedor ya tiene una cuenta."); break; }
      openModal("Nueva cuenta Comercial", renderUserForm(null, { fullName: seller.name, sellerCode: seller.code }), `Vendedor ${seller.code} · completa correo y contraseña inicial.`);
      break;
    }
    case "bulk-import-users":
      requireFileUploader();
      openModal("Crear cuentas desde CSV", renderBulkUserImportForm(), "Carga masiva con contraseñas temporales");
      break;
    case "download-user-template": {
      fetch("./src/data/plantilla-usuarios.csv", { cache: "no-store" })
        .then(async (response) => {
          if (!response.ok) throw new Error("No se pudo descargar la plantilla.");
          const blob = await response.blob();
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = "plantilla-usuarios.csv";
          document.body.appendChild(link);
          link.click();
          link.remove();
          URL.revokeObjectURL(url);
        })
        .catch((error) => showToast(error.message));
      break;
    }
    case "edit-user": {
      requireRole(userManagerRoles);
      const user = getState().adminUsers.find((item) => String(item.id) === String(id));
      if (!user) { showToast("Usuario no encontrado."); break; }
      openModal("Editar cuenta", renderUserForm(user), "Correo, nombre, rol y estado.");
      break;
    }
    case "reset-user-password": {
      requireRole(userManagerRoles);
      const user = getState().adminUsers.find((item) => String(item.id) === String(id));
      if (!user) { showToast("Usuario no encontrado."); break; }
      openModal("Restablecer contraseña", renderResetUserPasswordForm(user), "Se cerrarán las sesiones del usuario.");
      break;
    }
    case "deactivate-user": {
      requireRole(userManagerRoles);
      if (!confirm("¿Dar de baja esta cuenta? La sesión activa será cerrada.")) break;
      apiFetch(`/api/admin/users/${encodeURIComponent(id)}`, { method: "DELETE" })
        .then(async (response) => {
          const payload = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(payload.error || "No se pudo dar de baja.");
          await loadUsers();
          showToast("Cuenta dada de baja.");
        })
        .catch((error) => showToast(error.message));
      break;
    }
    case "refresh-stock":
      loadStock(true);
      break;
    case "refresh-imports":
      loadImports();
      break;
    case "inventory-page":
      inventoryFilters.page = Number(button.dataset.page);
      renderApp();
      break;
    case "logout":
      logoutAdmin();
      break;
    case "refresh-sales-notes":
      requireRole(commercialRoles);
      loadSalesNotes("/api/notas-pendientes/refrescar", { method: "POST" }, "Pendientes actualizados desde la última carga de Compudata.");
      break;
    case "upload-sales-notes":
      requireFileUploader();
      document.getElementById("sales-notes-file")?.click();
      break;
    case "upload-stock":
      requireFileUploader();
      document.getElementById("stock-file")?.click();
      break;
    case "upload-oc":
      requireFileUploader();
      document.getElementById("oc-file")?.click();
      break;
    case "toggle-sidebar":
      document.body.classList.toggle("nav-open");
      break;
    case "close-sidebar":
      document.body.classList.remove("nav-open");
      break;
    case "close-modal":
      closeModal();
      break;
    case "backdrop-close":
      if (button === event.target) closeModal();
      break;
    case "new-request":
      requireRole(commercialRoles);
      openModal("Crear solicitud de despacho", renderRequestForm(), "Referencia NV");
      break;
    case "new-request-from-note":
      requireRole(commercialRoles);
      openModal("Crear solicitud desde Nota de Venta", renderRequestForm(id), "La NV se conserva como referencia de origen");
      break;
    case "new-supply-request":
      requireRole(["Abastecimiento", "Gerencia"]);
      openModal("Crear solicitud de abastecimiento", renderSupplyForm(), "Solicitud independiente · datos capturados manualmente");
      break;
    case "new-supply-from-order":
      requireRole(["Abastecimiento", "Gerencia"]);
      openModal("Crear solicitud de abastecimiento", renderSupplyForm(id), "Referencia opcional a OC · datos capturados manualmente");
      break;
    case "add-request-line": {
      const container = document.getElementById("request-lines");
      const nvId = document.getElementById("request-nv")?.value;
      if (container && nvId) container.insertAdjacentHTML("beforeend", requestLineRow(nvId, container.children.length));
      break;
    }
    case "add-supply-line": {
      const container = document.getElementById("supply-lines");
      if (container) container.insertAdjacentHTML("beforeend", supplyLineRow(container.children.length));
      break;
    }
    case "remove-request-line":
      button.closest(".request-line")?.remove();
      break;
    case "view-request":
      showDetailModal("Detalle de solicitud", renderRequestDetail, id);
      break;
    case "view-sales-note":
      showDetailModal("Detalle de Nota de Venta", renderSalesNoteDetail, id);
      break;
    case "toggle-sales-note-details": {
      const row = button.closest(".sales-note-row");
      const detail = row?.nextElementSibling?.matches("[data-detail-for]")
        ? row.nextElementSibling
        : null;
      if (!row || !detail) break;
      const expanded = row.getAttribute("aria-expanded") === "true";
      row.setAttribute("aria-expanded", String(!expanded));
      detail.hidden = expanded;
      row.classList.toggle("is-expanded", !expanded);
      break;
    }
    case "toggle-seller-notes": {
      const row = button.closest(".seller-note-row");
      const detail = row?.nextElementSibling?.matches(".seller-note-detail")
        ? row.nextElementSibling
        : null;
      if (!row || !detail) break;
      const expanded = row.getAttribute("aria-expanded") === "true";
      row.setAttribute("aria-expanded", String(!expanded));
      detail.hidden = expanded;
      row.classList.toggle("is-expanded", !expanded);
      break;
    }
    case "reset-nav-order":
      resetNavOrder();
      renderApp();
      break;
    case "view-commitment":
      openModal("Notas de Venta asociadas", renderCommitmentDetail(id), "Comprometido y OC en tránsito por producto");
      break;
    case "view-oc":
      openModal("Orden de Compra " + id, renderOcDetail(id), "Líneas con saldo por recibir");
      break;
    case "view-supplier":
      openModal(id, renderSupplierDetail(id), "Notas de Venta asociadas a sus OC en tránsito");
      break;
    case "note-follow-up":
      requireRole(commercialRoles);
      openModal(`Seguimiento ${id}`, renderFollowUpForm(id), "Comentario y fecha próxima de entrega");
      break;
    case "view-aging":
      openModal(agingTitle(id), renderAgingDetail(id), "Compudata · MySQL VGV · antigüedad según fecha de emisión");
      break;
    case "export-aging": {
      const seller = button.closest(".panel")?.querySelector("[data-filter-seller-exact]")?.value || "";
      const { csv, filename, count } = agingCsv(id, seller);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      button.textContent = `Exportadas ${count} NV`;
      break;
    }
    case "view-quotation":
      showDetailModal("Antecedente de cotización", renderQuotationDetail, id);
      break;
    case "view-purchase-order":
      showDetailModal("Orden de Compra", renderPurchaseOrderDetail, id);
      break;
    case "validate-request":
      requireRole(["Logística", "Gerencia"]);
      openModal("Validar materiales", renderValidationForm(id), "Disponibilidad por línea");
      break;
    case "return-request":
      requireRole(["Logística", "Gerencia"]);
      openModal("Devolver solicitud a Comercial", renderReturnRequestForm(id), "Revierte la validación y deja comentarios");
      break;
    case "respond-request":
      requireRole(commercialRoles);
      openModal("Responder a Logística", renderRespondRequestForm(id), "Corregir y reenviar, o anular");
      break;
    case "print-request":
      openModal("Impresión de solicitud", renderRequestPrint(id), "Vista previa para imprimir");
      break;
    case "print-modal":
      window.print();
      break;
    case "confirm-maquila":
      requireRole(["Logística", "Gerencia"]);
      confirmMaquila(id, button.dataset.lineId, getState().activeRole);
      renderApp();
      showToast("Maquila confirmada.");
      break;
    case "new-plan":
      requireRole(["Logística", "Gerencia"]);
      openModal("Crear planificación", renderPlanForm(), "La planificación representa el recorrido");
      break;
    case "assign-plan":
      requireRole(["Logística", "Gerencia"]);
      openModal("Asignación de recursos", renderAssignmentForm(id), "Camión y conductor a nivel de planificación");
      break;
    case "edit-plan":
      requireRole(["Logística", "Gerencia"]);
      openModal("Editar planificación", renderPlanEditForm(id), "Nombre, fecha y solicitudes incluidas");
      break;
    case "cancel-plan":
      requireRole(["Logística", "Gerencia"]);
      openModal("Dar de baja planificación", renderPlanCancelForm(id), "Libera solicitudes y recursos");
      break;
    case "go-plans":
      navigate("plans");
      break;
    case "view-plan":
      showDetailModal("Detalle de planificación", renderPlanDetail, id);
      break;
    case "new-stop":
      requireRole(["Logística", "Gerencia"]);
      openModal("Agregar punto al recorrido", renderStopForm(id), "El punto pertenece a una planificación");
      break;
    case "add-stop":
      requireRole(["Logística", "Gerencia"]);
      openModal("Agregar punto al recorrido", renderStopForm(id), "El punto pertenece a una planificación");
      break;
    case "record-pickup":
      requireRole(["Conductor", "Gerencia"]);
      openModal("Registrar retiro", renderPickupForm(id), "Estado y fotografía de respaldo");
      break;
    case "new-guide":
      requireRole(["Facturación", "Logística", "Gerencia"]);
      openModal("Incorporar guía emitida", renderGuideForm(), "Referencia manual; sin consulta directa a Compudata");
      break;
    case "new-guide-for-request":
      requireRole(["Facturación", "Logística", "Gerencia"]);
      openModal("Incorporar guía emitida", renderGuideForm(id), "Referencia manual; sin consulta directa a Compudata");
      break;
    case "view-guide":
      showDetailModal("Detalle documental", renderGuideDetail, id);
      break;
    case "record-delivery":
      requireRole(["Conductor", "Gerencia"]);
      openModal("Registrar entrega", renderDeliveryForm(id), "Resultado por guía");
      updateDeliveryRequirements(document.querySelector('form[data-form="delivery"]'));
      break;
    case "reopen-guide":
      requireRole(["Administrativo", "Gerencia"]);
      openModal("Reabrir guía", renderReopenGuideForm(id), "Disconformidad documental");
      break;
    case "resolve-case":
      requireRole(["Logística", "Gerencia"]);
      openModal("Resolver caso de revisión", renderResolveCaseForm(id), "El caso puede continuar después del cierre");
      break;
    case "new-incident":
      requireRole(["Conductor", "Logística", "Gerencia"]);
      openModal("Registrar incidencia", renderIncidentForm(), "Evidencia opcional");
      break;
    case "view-maintenance":
      openModal("Ficha de mantenimiento", renderMaintenanceDetail(id), "Historial vinculado al registro del vehículo");
      break;
    case "new-maintenance":
      requireRole(MAINTENANCE_EDIT_ROLES);
      openModal("Registrar mantención o reparación", renderMaintenanceForm(id), "Registro operativo");
      break;
    case "import-tolls":
      requireFileUploader();
      openModal("Cargar consolidado de autopistas", renderTollImportForm(), "Detalle por patente y mes · resumen anual");
      break;
    case "import-fuel":
      requireFileUploader();
      openModal("Cargar gasto de combustible", renderFuelImportForm(), "Consumo PD por patente y mes");
      break;
    case "refresh-gps-odometers":
      requireRole(["Gerencia", "Logística", "Administrativo"]);
      loadGpsOdometers(true);
      break;
    default:
      break;
  }
}

document.addEventListener("click", (event) => {
  const navToggle = event.target.closest("[data-nav-toggle]");
  if (navToggle) {
    toggleNavGroup(navToggle.dataset.navToggle);
    const group = navToggle.closest(".nav-group");
    const collapsed = group.classList.toggle("is-collapsed");
    navToggle.setAttribute("aria-expanded", String(!collapsed));
    return;
  }
  const routeButton = event.target.closest("[data-route]");
  if (routeButton) {
    document.body.classList.remove("nav-open");
    navigate(routeButton.dataset.route);
    return;
  }
  const actionButton = event.target.closest("[data-action]");
  if (!actionButton) return;
  try {
    handleAction(actionButton, event);
  } catch (error) {
    showToast(error.message);
  }
});

document.addEventListener("submit", (event) => {
  const form = event.target.closest('form[data-form="admin-login"]');
  if (form) {
    event.preventDefault();
    submitAdminLogin(form);
    return;
  }
  handleSubmit(event);
});

document.addEventListener("change", (event) => {
  const target = event.target;
  if (target.matches('form[data-form$="-user"] select[name="role"]')) {
    toggleUserRoleFields(target.form);
    return;
  }
  if (target.matches('input[name="portfolio[]"]') && target.checked
    && target.form.querySelectorAll('input[name="portfolio[]"]:checked').length > MAX_PORTFOLIO_SELLERS) {
    target.checked = false;
    showToast(`Un Administrativo puede tener hasta ${MAX_PORTFOLIO_SELLERS} comerciales asignados.`);
    return;
  }
  if (target.matches("[data-maint-period]")) {
    setMaintenancePeriod(target.value);
    renderApp();
    return;
  }
  if (target.matches("[data-maintenance-kind]")) {
    const isMaintenance = target.value === "Mantención";
    target.closest("form").querySelectorAll("[data-next-field]").forEach((field) => {
      field.hidden = !isMaintenance;
      field.querySelector("input").disabled = !isMaintenance;
    });
    return;
  }
  if (target.id === "request-nv") {
    requestProductsChanged(target.value);
    return;
  }
  if (target.matches("[data-delivery-result]")) {
    updateDeliveryRequirements(target.closest("form"));
    return;
  }
  if (target.matches("[data-guide-request]")) {
    syncGuideParty(target.closest("form"));
    return;
  }
  if (target.matches("[data-guide-plan]")) {
    updateGuideRequestOptions(target.closest("form"));
    return;
  }
  if (target.matches('input[name="requestIds"]')) {
    updatePlanSelectionReview(target.closest("form"));
  }
});

document.addEventListener("input", (event) => {
  const input = event.target;
  if (input.matches("[data-search-table], [data-filter-party], [data-filter-date], [data-filter-seller], [data-filter-nv], [data-filter-product], [data-filter-from], [data-filter-to]")) {
    const panel = input.closest(".panel");
    if (panel) filterPanelRows(panel);
  }
});

document.addEventListener("change", (event) => {
  const select = event.target;
  if (!select.matches("[data-filter-status], [data-filter-request], [data-filter-party], [data-filter-date], [data-filter-from], [data-filter-to], [data-filter-seller-exact]")) return;
  const panel = select.closest(".panel");
  if (panel) filterPanelRows(panel);
});

// Reordenar el menú lateral arrastrando grupos o ítems (dentro de su grupo).
let navDrag = null;
const clearDropMarks = () => document.querySelectorAll(".nav-drop-target").forEach((el) => el.classList.remove("nav-drop-target"));
document.addEventListener("dragstart", (event) => {
  const group = event.target.closest?.("[data-drag-group]");
  const item = event.target.closest?.("[data-drag-item]");
  if (item) navDrag = { type: "item", from: item.dataset.dragItem, group: item.dataset.itemGroup };
  else if (group) navDrag = { type: "group", from: group.dataset.dragGroup };
  else return;
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", navDrag.from);
});
document.addEventListener("dragover", (event) => {
  if (!navDrag) return;
  const target = navDrag.type === "item" ? event.target.closest("[data-drag-item]") : event.target.closest("[data-drop-group]");
  if (!target) return;
  if (navDrag.type === "item" && target.dataset.itemGroup !== navDrag.group) return;
  event.preventDefault();
  clearDropMarks();
  target.classList.add("nav-drop-target");
});
document.addEventListener("drop", (event) => {
  if (!navDrag) return;
  const target = navDrag.type === "item" ? event.target.closest("[data-drag-item]") : event.target.closest("[data-drop-group]");
  const drag = navDrag;
  navDrag = null;
  clearDropMarks();
  if (!target) return;
  event.preventDefault();
  moveNavItem({ ...drag, to: drag.type === "item" ? target.dataset.dragItem : target.dataset.dropGroup });
  renderApp();
});
document.addEventListener("dragend", () => {
  navDrag = null;
  clearDropMarks();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeModal();
    document.body.classList.remove("nav-open");
  }
});

const SORT_MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const sortCollator = new Intl.Collator("es", { numeric: true, sensitivity: "base" });

function sortDateKey(text) {
  let match = text.match(/^(\d{1,2})\s+([a-záéíóú]{3})\.?\s+(\d{4})/i);
  if (match && SORT_MONTHS.includes(match[2].toLowerCase())) return Number(`${match[3]}${String(SORT_MONTHS.indexOf(match[2].toLowerCase()) + 1).padStart(2, "0")}${match[1].padStart(2, "0")}`);
  match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return Number(`${match[1]}${match[2]}${match[3]}`);
  match = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (match) return Number(`${match[3]}${match[2].padStart(2, "0")}${match[1].padStart(2, "0")}`);
  return null;
}

function sortTableByColumn(th) {
  const table = th.closest("table");
  const index = th.cellIndex;
  const direction = th.dataset.sortDir === "asc" ? "desc" : "asc";
  table.querySelectorAll("th[data-sort]").forEach((other) => {
    delete other.dataset.sortDir;
    other.removeAttribute("aria-sort");
  });
  th.dataset.sortDir = direction;
  th.setAttribute("aria-sort", direction === "asc" ? "ascending" : "descending");
  const tbody = table.tBodies[0];
  const mainRows = [...tbody.rows].filter((row) =>
    !row.classList.contains("sales-note-detail")
    && !row.classList.contains("seller-note-detail")
  );
  const rows = mainRows.map((row) => {
    const text = (row.cells[index]?.textContent || "").trim();
    return { row, text, date: sortDateKey(text) };
  });
  rows.sort((a, b) => {
    const result = a.date !== null && b.date !== null ? a.date - b.date : sortCollator.compare(a.text, b.text);
    return direction === "asc" ? result : -result;
  });
  rows.forEach(({ row }) => {
    tbody.appendChild(row);
    if (row.classList.contains("sales-note-row") && row.nextElementSibling?.classList.contains("sales-note-detail")) {
      tbody.appendChild(row.nextElementSibling);
    } else if (row.classList.contains("sales-note-row")) {
      const detail = [...tbody.rows].find((candidate) => candidate.dataset.detailFor === row.dataset.id);
      if (detail) tbody.appendChild(detail);
    } else if (row.classList.contains("seller-note-row") && row.nextElementSibling?.classList.contains("seller-note-detail")) {
      tbody.appendChild(row.nextElementSibling);
    }
  });
}

document.addEventListener("click", (event) => {
  const th = event.target.closest("th[data-sort]");
  if (th) sortTableByColumn(th);
});

document.addEventListener("keydown", (event) => {
  if ((event.key === "Enter" || event.key === " ") && event.target.matches?.("th[data-sort]")) {
    event.preventDefault();
    sortTableByColumn(event.target);
  }
});

window.addEventListener("hashchange", renderApp);
window.addEventListener("hashchange", () => {
  if (mustChangePassword()) return;
  if (currentRoute() === "audit" && adminSession && !isPreview) loadImports();
  if (usersRoutes.includes(currentRoute()) && adminSession && !isPreview) loadUsers();
  if (!loggingOut && !restoring) loadGpsOdometers();
});

// Firma de una carga sin la hora de lectura: solo cambia cuando entra un informe nuevo.
const metaKey = (meta) => JSON.stringify(meta ?? null, (key, value) => (key === "readAt" ? undefined : value));
// Las actualizaciones automáticas no redibujan si hay un formulario abierto o el usuario está escribiendo.
const canBackgroundRender = () => !document.getElementById("modal-root")?.hasChildNodes()
  && !document.activeElement?.matches?.("input, textarea, select");

async function loadSalesNotesInBackground() {
  try {
    const response = await apiFetch("/api/notas-pendientes");
    if (!response.ok) return;
    const payload = await response.json();
    if (!Array.isArray(payload.notes)) return;
    const changed = getState().salesSource.status !== "ok" || metaKey(payload.meta) !== metaKey(getState().salesSource.meta);
    setSalesNotes(payload.notes, payload.meta);
    if (changed && canBackgroundRender()) renderApp();
  } catch {
    // Se reintenta en el siguiente ciclo sin borrar los datos vigentes.
  }
}

async function loadSalesNotes(url = "/api/notas-pendientes", options = {}, successMessage = "") {
  setSalesSourceLoading();
  renderApp();
  try {
    const response = await apiFetch(url, options);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      if ((response.status === 403 || response.status === 406) && !payload.error) {
        throw new Error("El servidor bloqueó el archivo antes de procesarlo (HTTP " + response.status + "). Solicita revisar ModSecurity para esta ruta.");
      }
      throw new Error(payload.error || "No se pudieron cargar los pendientes.");
    }
    setSalesNotes(payload.notes, payload.meta);
    if (payload.import?.status === "duplicate") {
      showToast("Este archivo ya fue importado. Se muestran los pendientes vigentes de MySQL.");
      return;
    }
    if (payload.import?.status === "imported") {
      showToast(`Carga guardada en MySQL: ${payload.import.received} filas de notas de venta.`);
      return;
    }
    if (successMessage) {
      showToast(successMessage);
      return;
    }
  } catch (error) {
    setSalesSourceError(error.message === "Failed to fetch" ? "No hay conexión con el servicio de Intranet VGV." : error.message);
  }
  renderApp();
}

function updateStockAlert(line) {
  const qty = line.querySelector("[data-avail-qty]");
  const alert = line.querySelector("[data-stock-alert]");
  if (!qty || !alert || qty.dataset.stock === undefined) return;
  const own = Number(qty.dataset.stock);
  const value = Number(qty.value);
  const over = value > own;
  alert.hidden = !over;
  alert.textContent = over ? `Atención: declaras ${value} disponibles pero el inventario de la bodega indica ${own}.` : "";
}

document.addEventListener("change", (event) => {
  const select = event.target.closest?.("[data-avail-status]");
  if (!select) return;
  const qty = select.closest(".validation-line").querySelector("[data-avail-qty]");
  qty.readOnly = select.value !== "partial";
  if (select.value === "all") qty.value = qty.dataset.requested;
  if (select.value === "none") qty.value = 0;
  if (select.value === "partial") { qty.value = ""; qty.focus(); }
  updateStockAlert(select.closest(".validation-line"));
});

document.addEventListener("input", (event) => {
  if (event.target.matches?.("[data-avail-qty]")) updateStockAlert(event.target.closest(".validation-line"));
});

document.addEventListener("change", async (event) => {
  const uploads = {
    "sales-notes-file": { label: "notas de venta", url: "/api/notas-pendientes/archivo" },
    "stock-file": { label: "inventario por bodega", url: "/api/stock/archivo", update: (payload) => setStock(payload.items, payload.meta) },
    "oc-file": { label: "órdenes de compra", url: "/api/oc/archivo", update: (payload) => setOc(payload.lines, payload.meta) },
  };
  if (!event.target.files?.length || !Object.hasOwn(uploads, event.target.id)) return;
  const { label, url, update } = uploads[event.target.id];
  const file = event.target.files[0];
  event.target.value = "";
  if (!window.confirm(`Importa solo el reporte completo de Compudata. Si se valida, reemplazará los datos vigentes de ${label} en MySQL.`)) return;
  const body = new FormData();
  body.append("file", file);
  body.append("modified_at", new Date(file.lastModified).toISOString());
  if (!update) {
    await loadSalesNotes(url, { method: "POST", body });
    return;
  }
  try {
    const response = await apiFetch(url, { method: "POST", body });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || `No se pudo importar el reporte de ${label}.`);
    update(payload);
    showToast(payload.import?.status === "duplicate"
      ? "El archivo ya fue importado. Se muestran los datos vigentes de MySQL."
      : `Carga de ${label} guardada en MySQL: ${payload.import.received} filas.`);
  } catch (error) {
    showToast(error.message === "Failed to fetch" ? "No hay conexión con el servicio de Intranet VGV." : error.message);
  }
});

async function loadOc(refresh = false, background = false) {
  const previous = getState().oc;
  try {
    const response = await apiFetch(refresh ? "/api/oc/refrescar" : "/api/oc", refresh ? { method: "POST" } : {});
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "No se pudo leer el archivo de OC.");
    setOc(payload.lines, payload.meta);
    if (background && (previous.status === "ok" && metaKey(payload.meta) === metaKey(previous.meta) || !canBackgroundRender())) return;
  } catch (error) {
    if (background) return;
    setOcError(error.message);
  }
  renderApp();
}

let tollsLoading = false;
async function loadTolls(background = false) {
  if (tollsLoading || !adminSession) return;
  tollsLoading = true;
  try {
    const response = await apiFetch("/api/autopistas");
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "No se pudo leer el consolidado de autopistas.");
    setTollRecords(payload.rows, payload.meta);
  } catch (error) {
    if (!isPreview && !background) showToast(error.message === "Failed to fetch" ? "No hay conexión con el servidor." : error.message);
  } finally {
    tollsLoading = false;
  }
  if (currentRoute() === "control-dashboard" && !document.getElementById("modal-root")?.hasChildNodes()) renderApp();
}

let fuelLoading = false;
async function loadFuel(background = false) {
  if (fuelLoading || !adminSession) return;
  fuelLoading = true;
  try {
    const response = await apiFetch("/api/combustible");
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "No se pudo leer el combustible.");
    setFuelRecords(payload.rows, payload.meta);
  } catch (error) {
    if (!isPreview && !background) showToast(error.message === "Failed to fetch" ? "No hay conexión con el servidor." : error.message);
  } finally {
    fuelLoading = false;
  }
  if (currentRoute() === "control-dashboard" && !document.getElementById("modal-root")?.hasChildNodes()) renderApp();
}

let gpsOdometersLoading = false;
const gpsTelemetryRoutes = ["gps", "control-dashboard"];
async function loadGpsOdometers(manual = false) {
  if (gpsOdometersLoading || !adminSession || isPreview) return;
  const route = currentRoute();
  if (!gpsTelemetryRoutes.includes(route) || !routesForRole(getState().activeRole).has(route)) return;
  const session = adminSession;
  gpsOdometersLoading = true;
  try {
    const response = await apiFetch("/api/gps/odometros", manual ? { method: "POST", body: "{}" } : {});
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !Array.isArray(payload.records)) throw new Error(payload.error || "No se pudo consultar la telemetría.");
    if (adminSession === session) setVehicleGpsOdometers(payload.records, payload.queriedAt, payload);
  } catch (error) {
    if (adminSession === session) setVehicleGpsError(error.message === "Failed to fetch" ? "No hay conexión con el servidor." : error.message);
  } finally {
    gpsOdometersLoading = false;
  }
  if (gpsTelemetryRoutes.includes(currentRoute()) && !document.getElementById("modal-root")?.hasChildNodes()) {
    renderApp();
  }
}

let stockLoading = false;
let importsLoading = false;
async function loadImports() {
  if (importsLoading || !adminSession) return;
  importsLoading = true;
  try {
    const response = await apiFetch("/api/integraciones/importaciones?limite=50");
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "No se pudo leer el historial de importaciones.");
    setImports(payload.summary, payload.imports, payload.readAt);
  } catch (error) {
    setImportsError(error.message === "Failed to fetch" ? "No hay conexión con el servidor." : error.message);
  } finally {
    importsLoading = false;
  }
  if (currentRoute() === "audit" && !document.getElementById("modal-root")?.hasChildNodes()) renderApp();
}
async function loadStock(refresh = false, background = false) {
  if (stockLoading || !adminSession) return;
  stockLoading = true;
  try {
    const response = await apiFetch(refresh ? "/api/stock/refrescar" : "/api/stock", refresh ? { method: "POST" } : {});
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "No se pudo leer el inventario.");
    setStock(payload.items, payload.meta);
  } catch (error) {
    setStockError(error.message);
  } finally {
    stockLoading = false;
  }
  if (background && (currentRoute() !== "inventory" || document.getElementById("modal-root")?.hasChildNodes() || document.activeElement?.closest('[data-form="inventory-filter"]'))) return;
  renderApp();
}

window.setInterval(() => {
  if (!isPreview && adminSession && !mustChangePassword() && !loggingOut && !restoring && stockReaderRoles.includes(apiRole())) loadStock(false, true);
}, 60 * 1000);

// Consulta periódica al backend (máximo 2 minutos entre actualizaciones). Solicitudes e inventario
// tienen su propio ciclo de 60 s; Onway se protege en el servidor con su caché de odómetros.
const BACKEND_POLL_MS = 2 * 60 * 1000;
let lastBackendPoll = 0;
function pollBackendData() {
  if (isPreview || !adminSession || mustChangePassword() || loggingOut || restoring) return;
  lastBackendPoll = Date.now();
  const role = apiRole();
  const viewRole = getState().activeRole;
  if (salesReaderRoles.includes(role)) loadSalesNotesInBackground();
  if (ocReaderRoles.includes(role)) loadOc(false, true);
  if (["Gerencia", "Administrativo"].includes(viewRole)) loadImports();
  if (fleetCostRoles.includes(viewRole)) {
    loadTolls(true);
    loadFuel(true);
  }
  loadGpsOdometers(false);
}
window.setInterval(pollBackendData, BACKEND_POLL_MS);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  // Al volver a la pestaña se actualiza de inmediato si el último ciclo quedó atrás.
  if (Date.now() - lastBackendPoll >= 30 * 1000) {
    pollBackendData();
    refreshRemoteRequests();
  }
});

// Persistencia: el servidor guarda el estado operativo en MySQL.
let saveTimer = null;
let restoring = true;
// Deben coincidir con los roles de PUT /api/estado y GET /api/autopistas|combustible en api/routes/api.php.
const stateWriterRoles = ["Gerencia", "Logística", "Administrativo", "Gerencia Comercial"];
const fleetCostRoles = ["Gerencia", "Administrativo"];
// Deben coincidir con GET /api/notas-pendientes, /api/stock y /api/oc en api/routes/api.php.
const salesReaderRoles = ["Administrador", "Gerencia", "Comercial", "Abastecimiento", "Administrativo", "Gerencia Comercial"];
// Administrativo actúa como Comercial sobre su cartera asignada; Gerencia Comercial, sobre todo el equipo.
const commercialRoles = ["Comercial", "Gerencia", "Administrativo", "Gerencia Comercial"];
// Deben coincidir con /api/admin/users en UserAdminController::MANAGER_ROLES.
const userManagerRoles = ["Gerencia", "Administrativo", "Gerencia Comercial"];
// Vistas que muestran cuentas y deben pedir la lista al servidor.
const usersRoutes = ["users", "commercial-management"];
const stockReaderRoles = ["Administrador", "Gerencia", "Abastecimiento", "Comercial", "Logística", "Gerencia Comercial"];
const ocReaderRoles = ["Administrador", "Gerencia", "Abastecimiento", "Comercial", "Logística", "Gerencia Comercial"];
// La API autoriza por el rol de la cuenta, no por la vista activa.
const apiRole = () => adminSession?.role || getState().activeRole;
// Toda solicitud nueva se envía sola al servidor, que asigna el ID definitivo y evita choques entre terminales.
async function persistNewRequest(request) {
  if (isPreview || !adminSession) return request;
  try {
    const response = await apiFetch("/api/estado/solicitudes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ request })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.request) throw new Error(payload.error || "No se pudo enviar la solicitud a Logística.");
    return applyServerRequest(request.id, payload.request, payload.nextRequest);
  } catch (error) {
    discardLocalRequest(request.id);
    throw new Error(error.message === "Failed to fetch" ? "No hay conexión con el servidor; la solicitud no se envió." : error.message);
  }
}

const requestInboxRoutes = ["planning-inbox", "validation", "commercial-requests", "commercial-dashboard", "supply-requests", "plans"];

// Sincronización entre terminales: el servidor incrementa syncVersion en cada escritura. Cada terminal
// consulta la versión cada SYNC_POLL_MS y, si cambi?, trae el estado y combina sus cambios sin guardar.
const SYNC_POLL_MS = 15 * 1000;
let syncVersion = null;
let syncBase = null;
let syncQueue = Promise.resolve();
let pendingRender = false;
const enqueueSync = (task) => (syncQueue = syncQueue.then(task, task).catch(() => {}));
const canSync = () => !isPreview && !restoring && adminSession && !mustChangePassword() && !loggingOut;
const isStateWriter = () => stateWriterRoles.includes(getState().activeRole);

function setSyncBase(snapshot, version) {
  syncBase = JSON.stringify({ collections: snapshot.collections, vehicles: snapshot.vehicles, drivers: snapshot.drivers, maintenancePeriod: snapshot.maintenancePeriod, counters: snapshot.counters });
  syncVersion = Number.isInteger(version) ? version : 0;
}
const hasLocalChanges = () => syncBase !== null && JSON.stringify(exportSnapshot()) !== syncBase;

function renderAfterSync(message) {
  if (canBackgroundRender()) {
    pendingRender = false;
    renderApp();
    if (message) showToast(message);
  } else {
    pendingRender = true;
  }
}

async function pullRemoteState() {
  if (!canSync()) return;
  const response = await apiFetch("/api/estado");
  if (!response.ok) return;
  const remote = await response.json();
  const before = JSON.stringify(getState().requests);
  if (isStateWriter() && hasLocalChanges()) {
    importSnapshot(mergeSnapshots(JSON.parse(syncBase), exportSnapshot(), remote));
    setSyncBase(remote, remote.syncVersion);
    enqueueSync(saveState);
  } else {
    importSnapshot(remote);
    setSyncBase(exportSnapshot(), remote.syncVersion);
  }
  const requestsChanged = before !== JSON.stringify(getState().requests);
  renderAfterSync(requestsChanged && requestInboxRoutes.includes(currentRoute()) ? "Solicitudes actualizadas desde otra terminal." : "");
}

async function checkRemoteVersion() {
  if (!canSync() || saveTimer) return;
  const response = await apiFetch("/api/estado/version");
  if (!response.ok) return;
  const { syncVersion: remoteVersion } = await response.json();
  if (Number.isInteger(remoteVersion) && remoteVersion !== syncVersion) await pullRemoteState();
}

function refreshRemoteRequests() {
  if (!canSync()) return;
  enqueueSync(checkRemoteVersion);
}

async function saveState(attempt = 0) {
  if (!canSync() || !isStateWriter()) return;
  const snapshot = exportSnapshot();
  if (syncBase !== null && JSON.stringify(snapshot) === syncBase) return;
  try {
    const response = await apiFetch("/api/estado", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...snapshot, ...(syncVersion !== null ? { baseVersion: syncVersion } : {}) })
    });
    const payload = await response.json().catch(() => ({}));
    if (response.status === 409 && attempt < 3) {
      await pullRemoteState();
      return saveState(attempt + 1);
    }
    if (!response.ok) throw new Error(payload.error || "No se pudo guardar el estado en la base de datos.");
    setSyncBase(snapshot, payload.syncVersion);
  } catch (error) {
    showToast(error.message === "Failed to fetch" ? "No hay conexión con el servidor; el estado no se guard?." : error.message);
  }
}

window.setInterval(() => {
  if (pendingRender && canBackgroundRender()) renderAfterSync("");
  refreshRemoteRequests();
}, SYNC_POLL_MS);
window.addEventListener("hashchange", () => {
  if (requestInboxRoutes.includes(currentRoute())) refreshRemoteRequests();
});

function scheduleSave() {
  if (!canSync() || !isStateWriter()) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    enqueueSync(saveState);
  }, 300);
}
["click", "submit", "change"].forEach((type) => document.addEventListener(type, scheduleSave));

async function restoreAdminApp(admin, expiresInSeconds) {
  const sessionLifetime = Number(expiresInSeconds);
  if (!admin || typeof admin.username !== "string" || !Number.isInteger(sessionLifetime) || sessionLifetime <= 0) {
    throw new Error("El servidor no devolvió una cuenta administradora válida.");
  }
  setVehicleGpsOdometers([], null);
  adminSession = admin;
  if (admin.mustChangePassword) {
    restoring = false;
    renderApp();
    return;
  }
  window.clearTimeout(sessionTimer);
  sessionTimer = window.setTimeout(
    () => expireAdminSession("Tu sesión expiró. Inicia sesión nuevamente."),
    sessionLifetime * 1000
  );
  setActiveUserName(admin.fullName || admin.username);
  setActiveSellerCode(admin.role === "Comercial" && Number.isInteger(admin.sellerCode) ? admin.sellerCode : null, admin.sellerCodes);
  setPortfolioSellers(admin.role === "Administrativo" ? admin.portfolio : []);
  if (typeof admin.role === "string" && [
    "Administrador", "Gerencia", "Comercial", "Abastecimiento", "Logística", "Facturación", "Conductor", "Administrativo", "Gerencia Comercial",
  ].includes(admin.role)) {
    setActiveRole(admin.role);
  }
  if (getState().activeRole === "Comercial" && (!window.location.hash || currentRoute() === "dashboard")) {
    window.location.hash = "/commercial-dashboard";
  } else if (getState().activeRole === "Abastecimiento" && (!window.location.hash || currentRoute() === "dashboard")) {
    window.location.hash = "/supply-dashboard";
  } else if (getState().activeRole === "Logística" && (!window.location.hash || ["dashboard", "control-dashboard", "maintenance"].includes(currentRoute()))) {
    window.location.hash = "/planning-inbox";
  } else if (getState().activeRole === "Gerencia Comercial" && (!window.location.hash || currentRoute() === "dashboard")) {
    window.location.hash = "/commercial-management";
  }
  restoring = true;
  try {
    const response = await apiFetch("/api/estado");
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "No se pudo restaurar el estado guardado.");
    importSnapshot(payload);
    setSyncBase(exportSnapshot(), payload.syncVersion);
  } catch (error) {
    if (!adminSession) return;
    toastMessage = error.message === "Failed to fetch"
      ? "No hay conexión con el servidor; no se pudo restaurar el estado guardado."
      : error.message;
  }
  if (!adminSession) return;
  restoring = false;
  renderApp();
  const role = apiRole();
  if (salesReaderRoles.includes(role)) loadSalesNotes();
  if (stockReaderRoles.includes(role)) loadStock();
  if (ocReaderRoles.includes(role)) loadOc();
  if (["Gerencia", "Administrativo"].includes(getState().activeRole)) loadImports();
  if (fleetCostRoles.includes(getState().activeRole)) {
    loadTolls();
    loadFuel();
  }
  loadGpsOdometers();
  if (usersRoutes.includes(currentRoute())) loadUsers();
}

async function initializeAdminApp() {
  if (isPreview) {
    const previewParams = new URLSearchParams(window.location.search);
    const previewRole = previewParams.get("role");
    const previewUser = previewParams.get("user");
    const allowedPreviewRoles = ["Administrador", "Gerencia", "Comercial", "Abastecimiento", "Logística", "Facturación", "Conductor", "Administrativo", "Gerencia Comercial"];
    adminSession = { username: previewUser || "Vista previa", preview: true };
    setAdminUsersStatus("preview");
    setActiveUserName(adminSession.username);
    if (allowedPreviewRoles.includes(previewRole)) setActiveRole(previewRole);
    const previewSellerCode = Number(previewParams.get("sellerCode"));
    setActiveSellerCode(previewRole === "Comercial" && Number.isInteger(previewSellerCode) ? previewSellerCode : null);
    if (previewRole === "Administrativo") {
      setPortfolioSellers((previewParams.get("portfolio") || "").split(",").filter(Boolean).map(Number).filter(Number.isInteger)
        .slice(0, MAX_PORTFOLIO_SELLERS).map((sellerCode) => ({ id: sellerCode, fullName: `Vendedor ${sellerCode}`, sellerCode })));
    }
    if (previewRole === "Comercial" && !window.location.hash) {
      window.history.replaceState(null, "", "#/commercial-requests");
    } else if (!window.location.hash && previewParams.get("control") === "1") {
      window.history.replaceState(null, "", "#/control-dashboard");
    }
    setImportsError("Vista previa: el historial de importaciones solo está disponible con sesión en el servidor.");
    restoring = false;
    toastMessage = "Modo vista previa: los cambios son temporales y no se guardan.";
    try {
      const simulationResponse = await fetch("./src/data/simulated-data.json", { cache: "no-store" });
      if (simulationResponse.ok) {
        const simulation = await simulationResponse.json();
        setSalesNotes(simulation.notes || [], simulation.meta || null);
        setStock(simulation.stock || {}, simulation.meta || null);
        setOc(simulation.oc || [], simulation.meta || null);
        toastMessage = "Simulación local cargada desde los archivos Compudata adjuntos.";
      }
      const tollSimulationResponse = await fetch("./src/data/simulated-tolls.json", { cache: "no-store" });
      if (tollSimulationResponse.ok) {
        const tollSimulation = await tollSimulationResponse.json();
        setTollRecords(tollSimulation.rows || [], tollSimulation.meta || null);
        setMaintenancePeriod("all");
        toastMessage = "Simulación local cargada: notas, inventario, OC y peajes.";
      }
      const gpsOdometerSimulationResponse = await fetch("./src/data/simulated-gps-odometers.json", { cache: "no-store" });
      if (gpsOdometerSimulationResponse.ok) {
        const gpsOdometers = await gpsOdometerSimulationResponse.json();
        setVehicleGpsOdometers(gpsOdometers.records || [], gpsOdometers.queriedAt, { simulated: true });
      }
      const fuelSimulationResponse = await fetch("./src/data/simulated-fuel.json", { cache: "no-store" });
      if (fuelSimulationResponse.ok) {
        const fuelSimulation = await fuelSimulationResponse.json();
        setFuelRecords(fuelSimulation.rows || [], fuelSimulation.meta || null);
      }
    } catch (error) {
      setSalesSourceError("No se pudo cargar la simulación local.");
      setStockError("No se pudo cargar la simulación local.");
      setOcError("No se pudo cargar la simulación local.");
    }
    renderApp();
    return;
  }
  renderAuthLoading();
  try {
    const response = await fetch(apiUrl("/api/auth/session"), { cache: "no-store", credentials: "include" });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "No se pudo comprobar la sesión.");
    if (!payload.authenticated) {
      adminSession = null;
      renderLogin();
      return;
    }
    setCsrfToken(payload.csrfToken);
    await restoreAdminApp(payload.admin, payload.expiresInSeconds);
  } catch (error) {
    adminSession = null;
    authMessage = error.message === "Failed to fetch"
      ? "No se pudo conectar con el servidor."
      : error.message;
    renderLogin(authMessage);
  }
}

initializeAdminApp();
