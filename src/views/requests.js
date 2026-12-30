import { getState, canUploadFiles, getRequestableQty, getLineStock, getNoteFollowUp, getNoteFollowUps, getCommercialSalesNotes, getCommercialRequests, canReturnRequest } from "../data/store.js";
import { isReportStale } from "../data/report-freshness.js";
import { badge, button, dataTable, notice, pageHeading, searchBar, sectionHeader, stockInfo, escapeHtml, formatDate } from "../components/ui.js";

const todayIso = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export function followUpCell(note, canEdit) {
  const last = getNoteFollowUp(note.id);
  const action = canEdit ? `<button class="button button--small button--secondary" data-action="note-follow-up" data-id="${escapeHtml(note.id)}">${last ? "Actualizar" : "Comentar"}</button>` : "";
  if (!last) return `<span class="muted">Sin seguimiento</span>${action ? `<div>${action}</div>` : ""}`;
  const overdue = last.nextDelivery && last.nextDelivery < todayIso();
  const delivery = last.nextDelivery ? badge(`Entrega ${formatDate(last.nextDelivery)}`, overdue ? "danger" : "positive") : '<span class="muted">Sin fecha</span>';
  return `<div class="follow-up-cell">${delivery}
    <span class="cell-ellipsis" title="${escapeHtml(last.comment)}">${escapeHtml(last.comment)}</span>
    <small class="cell-subtitle">${escapeHtml(last.user)} · ${escapeHtml(new Date(last.date).toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" }))}</small>
    ${action}</div>`;
}

export function renderFollowUpForm(nvId) {
  const note = getState().salesNotes.find((item) => item.id === nvId);
  if (!note) return notice("NV no disponible", "La NV ya no está en los pendientes cargados.", "warning");
  const history = getNoteFollowUps(nvId).map((entry) => `<tr>
    <td>${escapeHtml(new Date(entry.date).toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" }))}<small class="cell-subtitle">${escapeHtml(entry.user)}</small></td>
    <td>${entry.nextDelivery ? escapeHtml(formatDate(entry.nextDelivery)) : "—"}</td>
    <td>${escapeHtml(entry.comment)}</td>
  </tr>`);
  const last = history.length ? getNoteFollowUp(nvId) : null;
  return `
    <form class="stack-form" data-form="note-follow-up" data-nv-id="${escapeHtml(nvId)}">
      <div class="detail-grid">
        <div class="detail-item"><small>Cliente</small><strong>${escapeHtml(note.client)}</strong></div>
        <div class="detail-item"><small>Vendedor · emisión</small><strong>${escapeHtml(note.seller)} · ${escapeHtml(note.date)}</strong></div>
      </div>
      <div class="form-grid">
        <label class="field"><span>Fecha próxima de entrega</span><input type="date" name="nextDelivery" value="${escapeHtml(last?.nextDelivery || "")}"></label>
        <label class="field field--full"><span>Comentario</span><textarea name="comment" rows="3" required maxlength="1000" placeholder="Estado de la entrega, acuerdos con el cliente, motivo del atraso…"></textarea></label>
      </div>
      <div class="form-note">Se guarda en la intranet con tu usuario y la fecha; no modifica Compudata. Cada actualización queda en el historial.</div>
      <div class="modal-actions"><button class="button button--secondary" type="button" data-action="close-modal">Cancelar</button><button class="button button--primary" type="submit">Guardar seguimiento</button></div>
    </form>
    ${history.length ? `<section class="panel panel--table">${sectionHeader("Historial de seguimiento", `${history.length} registro(s)`)}${dataTable(["Registrado", "Próxima entrega", "Comentario"], history)}</section>` : ""}`;
}

export function requestLineRow(nvId, index = 0) {
  const note = getState().salesNotes.find((item) => item.id === nvId);
  const options = (Array.isArray(note?.lines) ? note.lines : []).map((line) => `<option value="${escapeHtml(line.code)}">${escapeHtml(line.product)} · ${escapeHtml(line.code)}</option>`).join("");
  return `
    <div class="request-line">
      <label class="field field--wide"><span>Material</span><select name="productCode[]" data-product-select required>${options}</select></label>
      <label class="field"><span>Cantidad</span><input name="quantity[]" type="number" min="0.01" step="any" placeholder="0" required></label>
      ${index > 0 ? '<button class="icon-button remove-line" type="button" data-action="remove-request-line" aria-label="Quitar material">×</button>' : ""}
    </div>
  `;
}

function lockedLineRow(nvId, line) {
  const pending = getRequestableQty(nvId, line.code);
  const stock = getLineStock({ nvId }, { ...line, requested: pending });
  return `
    <div class="request-line">
      <label class="field field--wide"><span>Material · pendiente ${pending} ${escapeHtml(line.unit)}</span><input value="${escapeHtml(line.product)} · ${escapeHtml(line.code)}" readonly><input type="hidden" name="productCode[]" value="${escapeHtml(line.code)}">${stockInfo(stock, { ...line, requested: pending })}</label>
      <label class="field"><span>Cantidad</span><input name="quantity[]" type="number" min="0.01" max="${pending}" step="any" value="${pending}" required></label>
      <button class="icon-button remove-line" type="button" data-action="remove-request-line" aria-label="Quitar material">×</button>
    </div>
  `;
}

export function renderRequestForm(nvId = "") {
  const salesNotes = getCommercialSalesNotes();
  const availableNotes = salesNotes.filter((note) => note.status === "Abierta");
  const selectedNote = availableNotes.find((note) => note.id === nvId) || availableNotes[0];
  if (!selectedNote || !selectedNote.lines?.length) {
    return `<div class="notice notice--warning"><span class="notice__symbol">!</span><div><strong>Detalle de productos no disponible</strong><p>No se puede completar la solicitud con esta referencia hasta contar con productos y cantidades. No se inventan líneas a partir de otros documentos.</p></div></div>`;
  }
  const locked = Boolean(nvId) && selectedNote.id === nvId;
  const lockedLines = locked ? selectedNote.lines.filter((line) => getRequestableQty(selectedNote.id, line.code) > 0) : [];
  if (locked && !lockedLines.length) {
    return `<div class="notice notice--warning"><span class="notice__symbol">!</span><div><strong>Sin cantidades por solicitar</strong><p>Todo lo pendiente de ${escapeHtml(selectedNote.id)} ya fue incluido en solicitudes anteriores.</p></div></div>`;
  }
  return `
    <form class="stack-form" data-form="request">
      <div class="form-context"><span class="context-id">${escapeHtml(selectedNote.id)} · Nota de Venta</span><strong>${escapeHtml(selectedNote.client)} · RUT ${escapeHtml(selectedNote.clientRut || "Pendiente")}</strong><small>Vendedor: ${escapeHtml(selectedNote.seller)} · Fecha: ${escapeHtml(selectedNote.date)} · Estado: ${escapeHtml(selectedNote.status)}</small></div>
      <div class="form-grid">
        ${nvId && selectedNote.id === nvId
          ? `<label class="field field--full"><span>Nota de venta de origen</span>
          <input value="${escapeHtml(selectedNote.id)} · ${escapeHtml(selectedNote.client)} · ${escapeHtml(selectedNote.status)}" readonly>
          <input type="hidden" name="nvId" id="request-nv" value="${escapeHtml(selectedNote.id)}">
          <small>La solicitud queda asociada a esta nota de venta y no puede cambiarse.</small>
        </label>`
          : `<label class="field field--full"><span>Nota de venta de origen</span>
          <select name="nvId" id="request-nv" required>
            ${availableNotes.filter((note) => note.lines?.length).map((note) => `<option value="${note.id}" ${selectedNote.id === note.id ? "selected" : ""}>${escapeHtml(note.id)} · ${escapeHtml(note.client)} · ${escapeHtml(note.status)}</option>`).join("")}
          </select>
          <small>Cargada desde el Excel de artículos pendientes por nota de venta.</small>
        </label>`}
        <label class="field"><span>Cliente / RUT</span><input id="request-client" value="${escapeHtml(selectedNote.client)} · ${escapeHtml(selectedNote.clientRut || "RUT pendiente")}" readonly></label>
        <label class="field"><span>Vendedor responsable</span>
          <input name="seller" id="request-seller" value="${escapeHtml(selectedNote.seller)}" readonly>
        </label>
        <div class="field field--full"><span>Materiales solicitados</span>
          <div class="line-list" id="request-lines">${locked ? lockedLines.map((line) => lockedLineRow(selectedNote.id, line)).join("") : requestLineRow(selectedNote.id)}</div>
          ${locked ? '<small>Las cantidades vienen de lo pendiente en la nota de venta. Puedes reducirlas o quitar materiales si se revisa o despacha menos.</small>' : ""}
        </div>
        <label class="field"><span>Fecha requerida</span><input type="date" name="requiredDate" value="2026-11-21" required></label>
        <label class="field"><span>Destino de entrega</span><input name="destination" placeholder="Dirección o destino" required></label>
        <label class="field field--full"><span>Observaciones</span><textarea name="notes" rows="2" placeholder="Información útil para la operación"></textarea></label>
      </div>
      <div class="form-note">Las líneas provienen del archivo de artículos pendientes por nota de venta.</div>
      <div class="modal-actions"><button class="button button--secondary" type="button" data-action="close-modal">Cancelar</button><button class="button button--primary" type="submit">Crear solicitud</button></div>
    </form>
  `;
}

export function availabilityBadge(line) {
  if (line.available == null) return badge("Pendiente", "neutral");
  if (Number(line.available) <= 0) return badge("No disponible", "danger");
  if (Number(line.available) < Number(line.requested)) return badge("Parcial", "warning");
  return badge("Disponible", "positive");
}

export function renderRequestDetail(requestId) {
  const state = getState();
  const request = state.requests.find((item) => item.id === requestId);
  if (!request) return `<div class="empty-state">No se encontró la solicitud.</div>`;
  const type = request.type || "Comercial";
  const isCommercial = type === "Comercial";
  const note = request.salesNoteSnapshot || state.salesNotes.find((item) => item.id === request.nvId);
  const purchaseOrder = request.purchaseOrderSnapshot || state.purchaseOrders.find((item) => item.id === request.purchaseOrderId);
  const originDetails = isCommercial
    ? `<div class="detail-item"><small>Nota de Venta / referencia origen</small><strong>${escapeHtml(request.nvId || "Sin referencia")}</strong></div>
       <div class="detail-item"><small>Cliente / RUT</small><strong>${escapeHtml(request.client || "—")} · ${escapeHtml(request.clientRut || note?.clientRut || "Pendiente")}</strong></div>
       <div class="detail-item"><small>Vendedor</small><strong>${escapeHtml(request.seller || note?.seller || "—")}</strong></div>
       <div class="detail-item"><small>Fecha / estado de Nota de Venta</small><strong>${escapeHtml(note?.date || note?.issueDate || "—")} · ${escapeHtml(note?.status || "—")}</strong></div>`
    : `<div class="detail-item"><small>Necesidad / tipo de operación</small><strong>${escapeHtml(request.supplyType || "Pendiente de definición")} · ${escapeHtml(request.operationType || "Pendiente de definición")}</strong></div>
       <div class="detail-item"><small>Origen / destino</small><strong>${escapeHtml(request.originLocation || "—")} → ${escapeHtml(request.destination || "—")}</strong></div>
       <div class="detail-item"><small>OC opcional / proveedor</small><strong>${escapeHtml(request.purchaseOrderNumber || request.purchaseOrderSnapshot?.number || request.captureMode || "Solicitud independiente")} · ${escapeHtml(request.supplier || request.purchaseOrderSnapshot?.supplier || "—")}</strong></div>
       <div class="detail-item"><small>Proveedor RUT</small><strong>${escapeHtml(request.supplierRut || purchaseOrder?.supplierRut || "—")}</strong></div>
       <div class="detail-item"><small>Emisión / vencimiento de OC</small><strong>${escapeHtml(purchaseOrder?.issueDate || "—")} · ${escapeHtml(purchaseOrder?.expiryDate || "—")}</strong></div>
       <div class="detail-item"><small>Solicitante</small><strong>${escapeHtml(purchaseOrder?.requester || request.createdBy || "—")}</strong></div>
       <div class="detail-item detail-item--full"><small>Encabezados del Excel antecedente (sin interpretación)</small><strong>RUT REF: ${escapeHtml(purchaseOrder?.sourceFields?.["RUT REF"] || "—")} · OBS REF: ${escapeHtml(purchaseOrder?.sourceFields?.["OBS REF"] || "—")}</strong></div>`;
  return `
    <div class="detail-grid">
      <div class="detail-item"><small>Solicitud</small><strong>${escapeHtml(request.id)}</strong></div>
      <div class="detail-item"><small>Tipo / área de origen</small><strong>${escapeHtml(type)} · ${escapeHtml(request.originArea || type)}</strong></div>
      <div class="detail-item"><small>Creada por</small><strong>${escapeHtml(request.createdBy || request.seller || "—")}</strong></div>
      <div class="detail-item"><small>Fecha de creación</small><strong>${escapeHtml(request.createdAt || "—")}</strong></div>
      <div class="detail-item"><small>Estado</small><strong>${badge(request.status)}</strong></div>
      <div class="detail-item"><small>Planificación</small><strong>${escapeHtml(request.planId || "Sin planificación")}</strong></div>
      ${originDetails}
      <div class="detail-item"><small>Fecha de solicitud / requerida</small><strong>${escapeHtml(request.createdOn || request.createdAt || "—")} · ${escapeHtml(request.requiredDate || "—")}</strong></div>
      ${request.destination && isCommercial ? `<div class="detail-item detail-item--full"><small>Destino</small><strong>${escapeHtml(request.destination)}</strong></div>` : ""}
    </div>
    <div class="detail-section">
      <h3>Productos de la solicitud</h3>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Producto</th><th>Código</th><th>Cantidad solicitada</th>${isCommercial ? "<th>Despacho</th><th>Disponible</th><th>No disponible</th>" : ""}</tr></thead><tbody>
      ${request.lines.map((line) => `<tr><td>${escapeHtml(line.product)}${isCommercial ? stockInfo(getLineStock(request, line), line) : ""}</td><td>${escapeHtml(line.code || "No informado")}</td><td>${line.requested}${line.unit ? ` ${escapeHtml(line.unit)}` : ""}</td>${isCommercial ? `<td>${availabilityBadge(line)}</td><td>${line.available == null ? "Pendiente" : `${line.available} ${escapeHtml(line.unit)}`}</td><td>${line.notAvailable == null ? "Pendiente" : `${line.notAvailable} ${escapeHtml(line.unit)}`}</td>` : ""}</tr>`).join("")}
      </tbody></table></div>
      ${isCommercial && ["Logística", "Gerencia"].includes(state.activeRole) && !request.planId && !request.guideId && !["Devuelta a Comercial", "Anulada"].includes(request.status) ? `<div class="modal-actions">${canReturnRequest(request) ? `<button class="button button--secondary" type="button" data-action="return-request" data-id="${request.id}">Devolver a Comercial</button>` : ""}<button class="button button--primary" type="button" data-action="validate-request" data-id="${request.id}">${request.validation ? "Editar disponibilidad" : "Marcar disponibilidad"}</button></div>` : ""}
      ${request.status === "Devuelta a Comercial" && ["Comercial", "Gerencia", "Administrativo", "Gerencia Comercial"].includes(state.activeRole) ? `<div class="modal-actions"><button class="button button--primary" type="button" data-action="respond-request" data-id="${request.id}">Responder a Logística</button></div>` : ""}
    </div>
    ${request.comments?.length ? `<div class="detail-section"><h3>Comentarios de revisión</h3><ul class="comment-thread">${request.comments.map((item) => `<li><strong>${escapeHtml(item.kind)} · ${escapeHtml(item.user)}</strong> <small class="muted">${escapeHtml(item.area || "")} · ${escapeHtml(item.date)}</small><p>${escapeHtml(item.text)}</p></li>`).join("")}</ul></div>` : ""}
    ${request.notes ? `<div class="detail-item detail-item--full"><small>Observaciones</small><strong>${escapeHtml(request.notes)}</strong></div>` : ""}
    ${isCommercial ? '<div class="form-note">Las líneas provienen del archivo de artículos pendientes por nota de venta.</div>' : '<div class="form-note">La solicitud es independiente. Los datos ingresados no se derivan de la OC ni de los Excel estructurales.</div>'}
  `;
}

export function renderRespondRequestForm(requestId) {
  const request = getState().requests.find((item) => item.id === requestId);
  if (!request || request.status !== "Devuelta a Comercial") return `<div class="empty-state">La solicitud ya no está devuelta a Comercial.</div>`;
  const last = (request.comments || []).at(-1);
  return `
    <form class="stack-form" data-form="request-response" data-request-id="${escapeHtml(request.id)}">
      <div class="form-context"><span class="context-id">${escapeHtml(request.id)}</span><strong>${escapeHtml(request.client)}</strong><small>NV ${escapeHtml(request.nvId)}</small></div>
      ${last ? `<div class="notice notice--warning"><span class="notice__symbol">!</span><div><strong>Comentario de ${escapeHtml(last.user)} (${escapeHtml(last.date)})</strong><p>${escapeHtml(last.text)}</p></div></div>` : ""}
      <fieldset class="field field--full"><span>Respuesta</span>
        <label><input type="radio" name="action" value="resend" checked> Corregir y reenviar a Logística</label>
        <label><input type="radio" name="action" value="cancel"> Anular la solicitud (libera el saldo de la NV)</label>
      </fieldset>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Producto</th><th>Solicitado</th><th>Nueva cantidad (0 = quitar)</th></tr></thead><tbody>
        ${request.lines.map((line) => `<tr><td>${escapeHtml(line.product)}<small class="cell-subtitle">${escapeHtml(line.code || "")}</small></td><td>${line.requested} ${escapeHtml(line.unit || "")}</td><td><input type="number" name="qty-${escapeHtml(line.id)}" min="0" max="${line.requested}" step="any" value="${line.requested}"></td></tr>`).join("")}
      </tbody></table></div>
      <label class="field field--full"><span>Comentario para Logística (obligatorio)</span><textarea name="comment" rows="3" required placeholder="Ej. Cliente acepta despacho parcial; se reduce la cantidad."></textarea></label>
      <div class="modal-actions"><button class="button button--secondary" type="button" data-action="close-modal">Cancelar</button><button class="button button--primary" type="submit">Enviar respuesta</button></div>
    </form>
  `;
}

export function renderSalesNoteDetail(noteId) {
  const note = getState().salesNotes.find((item) => item.id === noteId);
  if (!note) return `<div class="empty-state">No se encontró la Nota de Venta.</div>`;
  const alerts = (note.lines || []).flatMap((line) => (line.alerts || []).map((alert) => `<li><b>${escapeHtml(line.code)}</b> · ${escapeHtml(alert)}</li>`));
  return `
    <div class="detail-grid">
      <div class="detail-item"><small>Nota de Venta</small><strong>${escapeHtml(note.id)}</strong></div>
      <div class="detail-item"><small>Estado / fecha</small><strong>${escapeHtml(note.status)} · ${escapeHtml(note.date)}</strong></div>
      <div class="detail-item"><small>Cliente / RUT</small><strong>${escapeHtml(note.client)} · ${escapeHtml(note.clientRut || "Pendiente")}</strong></div>
      <div class="detail-item"><small>Vendedor</small><strong>${escapeHtml(note.seller)}</strong></div>
      ${note.site ? `<div class="detail-item"><small>Obra</small><strong>${escapeHtml(note.site)}</strong></div>` : ""}
      ${note.purchaseOrder ? `<div class="detail-item"><small>OC del cliente</small><strong>${escapeHtml(note.purchaseOrder)}</strong></div>` : ""}
    </div>
    ${alerts.length ? `<div class="notice notice--warning"><span class="notice__symbol">!</span><div><strong>Inconsistencias detectadas en el origen</strong><ul>${alerts.join("")}</ul></div></div>` : ""}
    <div class="detail-section"><h3>Artículos pendientes</h3>
      ${note.lines?.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Producto</th><th>Código</th><th>Pedido</th><th>Entregado</th><th>Pendiente</th><th>Unidad</th><th>Bodega</th><th>Entrega</th></tr></thead><tbody>${note.lines.map((line) => `<tr><td>${escapeHtml(line.product)}${line.alerts?.length ? ` ${badge("Alerta", "warning")}` : ""}</td><td>${escapeHtml(line.code)}</td><td>${escapeHtml(line.orderedQty ?? "")}</td><td>${escapeHtml(line.deliveredQty ?? "")}</td><td>${escapeHtml(line.noteQty)}</td><td>${escapeHtml(line.unit)}</td><td>${escapeHtml(line.warehouse || "—")}</td><td>${escapeHtml(line.deliveryDate || "—")}</td></tr>`).join("")}</tbody></table></div>` : '<p class="muted">La fuente no informa detalle de productos.</p>'}
    </div>
    <div class="form-note">Origen: ${escapeHtml(note.sourceFile || "carga manual")}. La cantidad pendiente es la base para crear solicitudes.</div>
  `;
}

function noteAlertCount(note) {
  return (note.lines || []).reduce((sum, line) => sum + (line.alerts?.length || 0), 0);
}

export function renderQuotationDetail(quotationId) {
  const quotation = getState().quotations.find((item) => item.id === quotationId);
  if (!quotation) return `<div class="empty-state">No se encontró la cotización.</div>`;
  return `
    <div class="detail-grid">
      <div class="detail-item"><small>N° COTI</small><strong>${escapeHtml(quotation.id)}</strong></div>
      <div class="detail-item"><small>Fecha emisión / validez</small><strong>${escapeHtml(quotation.issueDate)} · ${escapeHtml(quotation.validity)}</strong></div>
      <div class="detail-item"><small>Cliente / RUT cliente</small><strong>${escapeHtml(quotation.client)} · ${escapeHtml(quotation.clientRut)}</strong></div>
      <div class="detail-item"><small>Estado</small><strong>${escapeHtml(quotation.status)}</strong></div>
      <div class="detail-item"><small>Cotizado por / hora</small><strong>${escapeHtml(quotation.quotedBy)} · ${escapeHtml(quotation.time)}</strong></div>
      <div class="detail-item"><small>Teléfono / forma de pago</small><strong>${escapeHtml(quotation.phone)} · ${escapeHtml(quotation.paymentMethod)}</strong></div>
      <div class="detail-item"><small>Total</small><strong>${escapeHtml(quotation.total)}</strong></div>
    </div>
    <div class="form-note">Antecedente comercial registrado. No se establece relación automática con una Nota de Venta ni se consulta Compudata en tiempo real.</div>
  `;
}

function salesSourceNotice(source) {
  if (source.status === "error") return notice("No se pudieron cargar los pendientes", source.error, "warning");
  if (source.status === "loading" || !source.meta) return notice("Cargando pendientes", "Leyendo la última carga de artículos pendientes por nota de venta…", "info");
  const { meta } = source;
  const when = new Intl.DateTimeFormat("es-CL", { dateStyle: "short", timeStyle: "short" }).format(new Date(meta.fileModified || meta.readAt));
  const origin = meta.origin === "mysql"
    ? `Compudata (MySQL VGV): carga #${meta.importId} (${meta.source}) · exportado ${when}${meta.issuedFrom ? ` · NV emitidas desde ${meta.issuedFrom}` : ""}`
    : meta.origin === "ruta" ? `Ruta: ${meta.source} · archivo modificado ${when}` : `Archivo cargado manualmente: ${meta.source}`;
  const text = `${origin}. ${meta.noteCount} notas, ${meta.lineCount} líneas${meta.alertCount ? `, ${meta.alertCount} inconsistencias a revisar` : ""}.`;
  const stale = meta.origin === "mysql" && isReportStale(meta);
  return notice(stale ? "Copia de notas de venta desactualizada" : "Origen de datos", text, stale || meta.alertCount ? "warning" : "success");
}

function filterToolbar(dateLabel, count, extra = "") {
  return `<div class="table-toolbar">
    <label class="select-filter">Cliente / RUT<input type="search" data-filter-party placeholder="Nombre o RUT"></label>
    <label class="select-filter">Vendedor<input type="search" data-filter-seller placeholder="Nombre del vendedor"></label>
    <label class="select-filter">Nota de venta<input type="search" data-filter-nv placeholder="N° de NV"></label>
    <label class="select-filter">${dateLabel} desde<input type="date" data-filter-from></label>
    <label class="select-filter">Hasta<input type="date" data-filter-to></label>
    ${extra}<span class="record-count"><span data-visible-count>${count} de ${count}</span> registros</span>
  </div>`;
}

const rowFilterAttrs = ({ client, clientRut, seller, nv, date }) =>
  `data-party="${escapeHtml(`${client || ""} ${clientRut || ""}`.toLowerCase())}" data-seller="${escapeHtml((seller || "").toLowerCase())}" data-nv="${escapeHtml((nv || "").toLowerCase())}" data-request-date="${escapeHtml(date || "")}"`;

export function renderRequests() {
  const state = getState();
  const { activeRole, quotations } = state;
  const salesNotes = getCommercialSalesNotes();
  const requests = getCommercialRequests();
  const canView = ["Comercial", "Gerencia", "Administrativo", "Gerencia Comercial"].includes(activeRole);
  const commercialRequests = canView ? requests.filter((request) => (request.type || "Comercial") === "Comercial") : [];
  const canCreate = ["Comercial", "Gerencia", "Administrativo", "Gerencia Comercial"].includes(activeRole);
  const canValidate = ["Logística", "Gerencia"].includes(activeRole);
  const noteRequestStatus = (note) => {
    const linked = requests.filter((request) => request.nvId === note.id && request.status !== "Anulada");
    if (!linked.length) return { label: note.status, tone: undefined, ids: "" };
    const remaining = (note.lines || []).some((line) => getRequestableQty(note.id, line.code) > 0);
    return { label: remaining ? "Solicitud parcial" : "Con solicitud", tone: remaining ? "warning" : "positive", ids: linked.map((request) => request.id).join(", ") };
  };
  const noteRows = (canView ? salesNotes : []).map((note) => {
    const rs = noteRequestStatus(note);
    const lineRows = (note.lines || []).map((line) => `<tr>
      <td>${escapeHtml(line.product)}${line.alerts?.length ? ` ${badge("Alerta", "warning")}` : ""}</td>
      <td>${escapeHtml(line.code || "—")}</td>
      <td>${escapeHtml(line.orderedQty ?? "—")}</td>
      <td>${escapeHtml(line.deliveredQty ?? "—")}</td>
      <td><strong>${escapeHtml(line.noteQty ?? "—")}</strong></td>
      <td>${escapeHtml(line.unit || "—")}</td>
      <td>${escapeHtml(line.warehouse || "—")}</td>
      <td>${escapeHtml(line.deliveryDate || "—")}</td>
    </tr>`).join("");
    const detailRows = lineRows
      ? `<div class="sales-note-detail__header"><strong>Artículos pendientes</strong><span>${note.lines.length} línea(s)</span></div><div class="table-wrap"><table class="data-table sales-note-lines"><thead><tr><th>Producto</th><th>Código</th><th>Pedido</th><th>Entregado</th><th>Pendiente</th><th>Unidad</th><th>Bodega</th><th>Entrega</th></tr></thead><tbody>${lineRows}</tbody></table></div>`
      : '<p class="muted">La fuente no informa detalle de productos.</p>';
    return `<tr class="row-clickable sales-note-row" data-action="toggle-sales-note-details" data-id="${escapeHtml(note.id)}" aria-expanded="false" data-search-row ${rowFilterAttrs({ client: note.client, clientRut: note.clientRut, seller: note.seller, nv: note.id, date: note.issueDate })}>
    <td><span class="sales-note-toggle" aria-hidden="true">›</span><button class="link-button" data-action="view-sales-note" data-id="${escapeHtml(note.id)}">${escapeHtml(note.id)}</button></td>
    <td>${escapeHtml(note.client)}<small class="cell-subtitle">RUT ${escapeHtml(note.clientRut || "Pendiente")}</small></td>
    <td>${note.purchaseOrder ? escapeHtml(note.purchaseOrder) : '<span class="muted">—</span>'}</td>
    <td>${escapeHtml(note.seller)}</td><td>${escapeHtml(note.date)}</td><td>${badge(rs.label, rs.tone)}${rs.ids ? `<small class="cell-subtitle">${escapeHtml(rs.ids)}</small>` : ""}</td>
    <td>${note.lines?.length ? `${note.lines.length} líneas${noteAlertCount(note) ? ` ${badge(`${noteAlertCount(note)} alerta(s)`, "warning")}` : ""}` : "Detalle no disponible"}</td>
    <td>${followUpCell(note, canCreate)}</td>
    <td>${canCreate && note.status === "Abierta" && note.lines?.length
      ? (rs.label === "Con solicitud" ? '<span class="muted">Totalmente solicitada</span>' : `<button class="button button--small button--primary" data-action="new-request-from-note" data-id="${escapeHtml(note.id)}">${rs.label === "Solicitud parcial" ? "Solicitar saldo" : "Crear solicitud"}</button>`)
      : '<span class="muted">Detalle pendiente / solo consulta</span>'}</td>
  </tr><tr class="sales-note-detail" data-detail-for="${escapeHtml(note.id)}" hidden>
    <td colspan="9"><div class="sales-note-detail__content">${detailRows}</div></td>
  </tr>`;
  });
  const quotationRows = (canView ? quotations : []).map((quotation) => `<tr data-search-row>
    <td><button class="link-button" data-action="view-quotation" data-id="${escapeHtml(quotation.id)}">${escapeHtml(quotation.id)}</button></td>
    <td>${escapeHtml(quotation.client)}<small class="cell-subtitle">RUT ${escapeHtml(quotation.clientRut)}</small></td>
    <td>${escapeHtml(quotation.issueDate)}</td><td>${escapeHtml(quotation.validity)}</td>
    <td>${badge(quotation.status)}</td><td>${escapeHtml(quotation.quotedBy)}</td>
    <td><button class="button button--small button--secondary" data-action="view-quotation" data-id="${escapeHtml(quotation.id)}">Antecedente</button></td>
  </tr>`);
  const rows = commercialRequests.map((request) => {
    const note = salesNotes.find((item) => item.id === request.nvId);
    return `<tr data-search-row data-status="${escapeHtml(request.status)}" ${rowFilterAttrs({ client: request.client, clientRut: request.clientRut || note?.clientRut, seller: request.seller, nv: request.nvId, date: request.createdOn })}>
    <td><button class="link-button" data-action="view-request" data-id="${request.id}">${escapeHtml(request.id)}</button><small class="cell-subtitle">${request.lines.length} materiales</small></td>
    <td><span class="table-primary">${escapeHtml(request.nvId)}</span><small class="cell-subtitle">${escapeHtml(request.seller)} · ${escapeHtml(request.createdBy || request.seller)}</small></td>
    <td>${escapeHtml(request.client)}<small class="cell-subtitle">RUT ${escapeHtml(request.clientRut || note?.clientRut || "Pendiente")}</small></td>
    <td>${escapeHtml(request.requiredDate || "—")}</td>
    <td>${badge(request.status)}</td>
    <td>${request.guideId ? escapeHtml(request.guideId) : request.planId ? "Planificada" : "—"}</td>
    <td><div class="table-actions"><button class="button button--small button--secondary" data-action="view-request" data-id="${request.id}">Detalle</button>${request.status === "Devuelta a Comercial" && canCreate ? `<button class="button button--small button--primary" data-action="respond-request" data-id="${request.id}">Responder</button>` : ""}${canValidate && !request.validation && !["Sin disponibilidad", "Devuelta a Comercial", "Anulada"].includes(request.status) ? `<button class="button button--small button--primary" data-action="validate-request" data-id="${request.id}">Validar</button>` : ""}</div>${request.status === "Devuelta a Comercial" && request.comments?.length ? `<small class="cell-subtitle">${escapeHtml(request.comments.at(-1).user)}: ${escapeHtml(request.comments.at(-1).text)}</small>` : ""}</td>
  </tr>`;
  });
  const returnedCount = commercialRequests.filter((request) => request.status === "Devuelta a Comercial").length;
  return `
    ${pageHeading("Área Comercial · Solicitudes", "Solicitudes comerciales", "Coordinación de entregas a clientes u obras con referencia comercial de origen.")}
    ${canView ? salesSourceNotice(state.salesSource) : notice("Acceso de área", "Esta vista corresponde a Comercial. Usa la bandeja unificada si el perfil es Logística.", "warning")}
    ${returnedCount ? notice(`${returnedCount} solicitud(es) devuelta(s) por Logística`, "Revisa los comentarios en \"Mis solicitudes\" y responde: corrige cantidades y reenvía, o anula la solicitud para liberar el saldo de la NV.", "warning") : ""}
    ${canView ? `<section class="panel">
      ${sectionHeader("Mis solicitudes", "Estado de las solicitudes enviadas a Logística.", searchBar("Buscar solicitud, NV o cliente"))}
      ${dataTable(["Solicitud", "NV / vendedor", "Cliente / RUT", "Fecha requerida", "Estado", "Despacho", "Acciones"], rows, "Aún no hay solicitudes enviadas.")}
    </section>` : ""}
    <section class="panel">
      ${sectionHeader("Notas de Venta · artículos pendientes", "Origen de solicitudes comerciales. Las cantidades pendientes provienen del informe de artículos pendientes por nota de venta de Compudata, importado en MySQL VGV.", `${searchBar("Buscar NV, cliente, RUT u OC")}${canCreate ? `<div class="table-actions">${button("Actualizar", "refresh-sales-notes", "secondary")}${canUploadFiles() ? `${button("Cargar archivo", "upload-sales-notes", "secondary")}<input type="file" id="sales-notes-file" accept=".csv,.xls,.xlsx" hidden>` : ""}</div>` : ""}`)}
      ${filterToolbar("Fecha de emisión", noteRows.length)}
      ${dataTable(["Nota de Venta", "Cliente / RUT", "N° Ord. compra", "Vendedor", "Fecha", "Estado", "Detalle productos", "Seguimiento", "Acciones"], noteRows, state.salesSource.status === "loading" ? "Cargando pendientes…" : "No hay Notas de Venta cargadas.")}
    </section>
    <section class="panel">
      ${sectionHeader("Cotizaciones · antecedentes comerciales", "Antecedentes disponibles para consulta; no se infiere una asociación automática con Notas de Venta.", searchBar("Buscar cotización, cliente o RUT"))}
    </section>
  `;
}
