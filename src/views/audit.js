import { getState } from "../data/store.js";
import { badge, dataTable, pageHeading, searchBar, sectionHeader, escapeHtml } from "../components/ui.js";

export function renderAudit() {
  const state = getState();
  const requestRows = state.requests.map((request) => {
    const purchaseOrder = state.purchaseOrders.find((item) => item.id === request.purchaseOrderId);
    const sourceReference = request.type === "Abastecimiento"
      ? request.purchaseOrderNumber || request.purchaseOrderSnapshot?.number || purchaseOrder?.number || request.captureMode || "Solicitud independiente · demo"
      : request.nvId || "NV sin referencia";
    return `<tr data-search-row data-status="${escapeHtml(request.status)}">
      <td><button class="link-button" data-action="view-request" data-id="${escapeHtml(request.id)}">${escapeHtml(request.id)}</button></td>
      <td>${badge(request.type || "Comercial", request.type === "Abastecimiento" ? "neutral" : "positive")}</td>
      <td>${escapeHtml(sourceReference)}</td>
      <td>${escapeHtml(request.originArea || request.type || "Comercial")}</td>
      <td>${escapeHtml(request.createdBy || request.seller || "—")}</td>
      <td>${escapeHtml(request.createdAt || "—")}</td>
      <td>${badge(request.status)}</td>
      <td>${escapeHtml(request.planId || "Sin planificación")}</td>
    </tr>`;
  });
  const rows = state.audit.map((entry) => `<tr data-search-row>
    <td>${escapeHtml(entry.date)}</td><td>${escapeHtml(entry.user)}</td><td><span class="table-primary">${escapeHtml(entry.action)}</span></td>
    <td>${escapeHtml(entry.entity)}</td><td>${escapeHtml(entry.detail)}</td><td>${badge("Demostración", "neutral")}</td>
  </tr>`);
  return `
    ${pageHeading("Módulo N · Trazabilidad", "Historial y auditoría", "Eventos visuales de esta sesión; no constituyen una auditoría persistente.")}
    <div class="notice notice--warning"><span class="notice__symbol">!</span><div><strong>Solo memoria de sesión</strong><p>El historial se reinicia al recargar la página. No se almacenan credenciales ni se conecta con un servidor.</p></div></div>
    <section class="panel">
      ${sectionHeader("Trazabilidad de solicitudes", "Conserva la referencia de origen cuando existe, tipo, área, creador, fecha, estado y planificación.", searchBar("Buscar solicitud, NV, OC, origen o planificación"))}
      ${dataTable(["Identificador", "Tipo", "Referencia (opcional)", "Área de origen", "Creador", "Creada", "Estado", "Planificación"], requestRows, "No hay solicitudes.")}
    </section>
    <section class="panel">
      ${sectionHeader("Eventos recientes", "Cambios ficticios de solicitudes, recursos, documentos y entregas.", searchBar("Buscar actor, acción o entidad"))}
      ${dataTable(["Fecha y hora", "Usuario", "Acción", "Entidad", "Detalle", "Origen"], rows, "Aún no hay eventos registrados.")}
    </section>
  `;
}
