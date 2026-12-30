import { getState, canPlanRequest } from "../data/store.js";
import { badge, button, dataTable, notice, pageHeading, searchBar, sectionHeader, escapeHtml } from "../components/ui.js";

function requestReadiness(request) {
  if (request.type === "Abastecimiento") return canPlanRequest(request)
    ? badge("Elegible · regla pendiente", "warning")
    : badge("Preparación pendiente", "neutral");
  if (request.status === "Pendiente de validación") return badge("Pendiente de validación", "warning");
  if (request.status === "Sin disponibilidad") return badge("Sin disponibilidad", "danger");
  return canPlanRequest(request) ? badge("Disponible para planificación", "positive") : badge(request.status, "neutral");
}

export function renderPlanningInbox() {
  const state = getState();
  const canView = ["Logística", "Gerencia"].includes(state.activeRole);
  const requests = canView ? state.requests.filter((request) => !request.planId && !["Devuelta a Comercial", "Anulada"].includes(request.status)) : [];
  const canPlan = ["Logística", "Gerencia"].includes(state.activeRole);
  const statuses = Array.from(new Set(requests.map((request) => request.status))).sort();
  const rows = requests.map((request) => {
    const purchaseOrder = state.purchaseOrders.find((item) => item.id === request.purchaseOrderId);
    const party = request.type === "Abastecimiento"
      ? request.supplier || request.purchaseOrderSnapshot?.supplier || purchaseOrder?.supplier || ""
      : request.client || "";
    const sourceReference = request.type === "Abastecimiento"
      ? request.purchaseOrderNumber || request.purchaseOrderSnapshot?.number || purchaseOrder?.number || "Solicitud independiente"
      : request.nvId || "NV sin referencia";
    return `<tr data-search-row data-status="${escapeHtml(request.status)}"
      data-request-type="${escapeHtml(request.type || "Comercial")}" data-planning-ready="${canPlanRequest(request)}"
      data-party="${escapeHtml(party.toLowerCase())}" data-request-date="${escapeHtml(request.createdOn || "")}">
    <td>${badge(request.type || "Comercial", request.type === "Abastecimiento" ? "neutral" : "positive")}</td>
    <td><button class="link-button" data-action="view-request" data-id="${escapeHtml(request.id)}">${escapeHtml(request.id)}</button>
      <small class="cell-subtitle">${escapeHtml(sourceReference)} · ${escapeHtml(request.originArea || request.type || "Comercial")}</small>
      <small class="cell-subtitle">${escapeHtml(party || request.createdBy || "—")} · ${escapeHtml(request.createdBy || request.seller || "—")}</small>
      <small class="cell-subtitle">${escapeHtml(request.createdAt || "—")}</small></td>
    <td>${request.lines.map((line) => `${escapeHtml(line.product)} · ${line.requested}${line.unit ? ` ${escapeHtml(line.unit)}` : ""}`).join("<br>")}</td>
    <td>${request.type === "Abastecimiento" ? `<small>${escapeHtml(request.operationType || "Tipo pendiente de definición")}</small><br>${escapeHtml(request.originLocation || "—")} → ${escapeHtml(request.destination || "—")}` : escapeHtml(request.destination || request.client || "—")}</td>
    <td>${badge(request.status)}</td><td>${requestReadiness(request)}</td>
    <td><button class="button button--small button--secondary" data-action="view-request" data-id="${escapeHtml(request.id)}">Detalle</button></td>
  </tr>`;
  });

  return `
    ${pageHeading("Área Logística · Bandeja unificada", "Solicitudes pendientes de planificación", "Una sola bandeja reúne solicitudes comerciales y de abastecimiento.", canPlan ? button("Crear planificación", "new-plan", "primary") : "")}
    ${canView
      ? notice("Distinción de origen", "Las solicitudes comerciales conservan NV y validación comercial. Abastecimiento conserva origen/destino propios; su estado y regla de preparación siguen pendientes de definición.", "warning")
      : notice("Acceso de área", "La bandeja unificada corresponde a Logística. El perfil actual puede consultar sus solicitudes en la vista de su área.", "warning")}
    <section class="panel">
      ${sectionHeader("Bandeja de solicitudes", "Los estados se muestran tal como están definidos o se identifican explícitamente como pendientes.", searchBar("Buscar ID, creador, producto o destino"))}
      <div class="table-toolbar">
        <label class="select-filter">Filtro
          <select data-filter-request>
            <option value="all">Todas</option>
            <option value="Comercial">Comerciales</option>
            <option value="Abastecimiento">Abastecimiento</option>
            <option value="pending-validation">Pendientes de validación</option>
            <option value="planning-ready">Disponibles para planificación</option>
          </select>
        </label>
        <label class="select-filter">Estado
          <select data-filter-status><option value="">Todos</option>${statuses.map((status) => `<option value="${escapeHtml(status)}">${escapeHtml(status)}</option>`).join("")}</select>
        </label>
        <label class="select-filter">Cliente / proveedor
          <input type="search" data-filter-party placeholder="Nombre o parte del nombre">
        </label>
        <label class="select-filter">Fecha de solicitud
          <input type="date" data-filter-date>
        </label>
        <span class="record-count">${requests.length} solicitudes sin planificación</span>
      </div>
      ${dataTable(["Origen", "Solicitud / creador / fecha", "Productos y cantidades", "Destino / trayecto", "Estado", "Preparación", "Acciones"], rows, "No hay solicitudes pendientes de planificación.")}
    </section>
    <p class="form-note">Las solicitudes de Abastecimiento se pueden incluir en recorridos operativos si tienen productos y origen/destino. Esto no establece una regla de disponibilidad definitiva.</p>
  `;
}
