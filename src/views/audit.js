import { getState } from "../data/store.js";
import { badge, button, dataTable, notice, pageHeading, searchBar, sectionHeader, escapeHtml } from "../components/ui.js";

const REPORT_LABELS = { stock: "Inventario", "notas-venta": "Notas de venta pendientes", "ordenes-compra": "Órdenes de compra pendientes" };
const IMPORT_STATUS = {
  imported: ["Importado", "positive"],
  duplicate: ["Sin cambios (ya importado)", "neutral"],
  stale: ["Descartado: archivo anterior", "warning"],
  rejected: ["Rechazado por validación", "danger"],
  failed: ["Error al importar", "danger"],
  processing: ["En proceso", "warning"]
};
const FRESH_MINUTES = 60;
const when = (value) => value ? new Date(value).toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" }) : "—";
const count = (value) => Number.isFinite(value) ? value.toLocaleString("es-CL") : "—";
const statusBadge = (status) => badge(...(IMPORT_STATUS[status] || [status || "—", "neutral"]));
const shortText = (value, max = 140) => {
  const text = String(value || "—");
  return `<span title="${escapeHtml(text)}">${escapeHtml(text.length > max ? `${text.slice(0, max - 1)}…` : text)}</span>`;
};

function importSummaryRow(type, summary = {}) {
  const { lastAttempt, lastSuccess, lastImport } = summary;
  const fresh = lastSuccess?.fileModified && Date.now() - new Date(lastSuccess.fileModified).getTime() < FRESH_MINUTES * 60 * 1000;
  const update = !lastSuccess ? badge("Sin importaciones", "danger") : badge(fresh ? "Al día" : "Desactualizado", fresh ? "positive" : "warning");
  return `<tr>
    <td><span class="table-primary">${escapeHtml(REPORT_LABELS[type] || type)}</span></td>
    <td>${escapeHtml(when(lastSuccess?.extractedAt))}<br><small>${escapeHtml(lastSuccess?.sourceFile || "—")}</small></td>
    <td>${escapeHtml(when(lastSuccess?.receivedAt))}</td>
    <td>${escapeHtml(when(lastImport?.completedAt))}${lastImport ? `<br><small>${count(lastImport.received)} registros · +${count(lastImport.inserted)} / ~${count(lastImport.updated)} / −${count(lastImport.removed)}</small>` : ""}</td>
    <td>${lastAttempt ? `${statusBadge(lastAttempt.status)}<br><small>${escapeHtml(when(lastAttempt.receivedAt))}</small>` : "—"}</td>
    <td>${update}</td>
  </tr>`;
}

function renderImports(imports) {
  const action = button("Actualizar", "refresh-imports", "secondary");
  const subtitle = "Extracción: el PC generó y validó el Excel de Compudata. Envío: la API VGV recibió el reporte. Importación: los datos reemplazaron la copia vigente en MySQL.";
  if (imports.status !== "ok") {
    return `<section class="panel">
      ${sectionHeader("Importaciones Compudata", subtitle, action)}
      ${notice(imports.status === "loading" ? "Cargando historial" : "Historial no disponible", imports.status === "loading" ? "Consultando el historial de importaciones…" : imports.error, imports.status === "loading" ? "info" : "warning")}
    </section>`;
  }
  const summaryRows = Object.keys(REPORT_LABELS).map((type) => importSummaryRow(type, imports.summary?.[type]));
  const historyRows = (imports.list || []).map((entry) => `<tr data-search-row>
    <td>${escapeHtml(when(entry.receivedAt))}</td>
    <td>${escapeHtml(REPORT_LABELS[entry.reportType] || entry.reportType)}</td>
    <td>${escapeHtml(entry.sourceFile || "—")}<br><small>Archivo: ${escapeHtml(when(entry.fileModified))}</small></td>
    <td>${escapeHtml(when(entry.extractedAt))}</td>
    <td>${count(entry.received)}</td><td>${count(entry.inserted)}</td><td>${count(entry.updated)}</td><td>${count(entry.removed)}</td><td>${count(entry.rejected)}</td>
    <td>${statusBadge(entry.status)}</td>
    <td style="min-width: 18rem">${shortText(entry.error, 120)}</td>
    <td>${shortText(entry.importId, 9)}</td>
  </tr>`);
  return `<section class="panel">
      ${sectionHeader("Importaciones Compudata · estado por reporte", subtitle, action)}
      ${dataTable(["Reporte", "Última extracción", "Último envío recibido", "Última importación con cambios", "Último intento", "Actualización"], summaryRows)}
    </section>
    <section class="panel">
      ${sectionHeader("Historial de importaciones", `Últimos ${historyRows.length} envíos del extractor. Consultado: ${when(imports.readAt)}.`, searchBar("Buscar reporte, archivo, resultado o error"))}
      ${dataTable(["Recepción", "Reporte", "Archivo", "Extracción", "Recibidos", "Insertados", "Actualizados", "Eliminados", "Rechazados", "Resultado", "Mensaje", "Identificador"], historyRows, "Aún no hay importaciones registradas.")}
    </section>`;
}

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
    ${pageHeading("Módulo N · Trazabilidad", "Historial y auditoría", "Importaciones de Compudata registradas en el servidor y eventos visuales de esta sesión.")}
    ${renderImports(state.imports)}
    <div class="notice notice--warning"><span class="notice__symbol">!</span><div><strong>Solicitudes y eventos: solo memoria de sesión</strong><p>El historial de eventos se reinicia al recargar la página. No se almacenan credenciales.</p></div></div>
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
