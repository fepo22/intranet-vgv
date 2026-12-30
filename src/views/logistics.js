import { getState, canPlanRequest, getLineStock, getLineTransit, canReturnRequest, REQUEST_RETURNED, REQUEST_CANCELLED } from "../data/store.js";
import { badge, button, dataTable, notice, pageHeading, searchBar, sectionHeader, stockInfo, escapeHtml } from "../components/ui.js";

const qtyLabel = (value) => String(Math.round(Number(value) * 1000) / 1000);

function transitInfo(line) {
  const transit = getLineTransit(line);
  if (!transit) return `<small class="stock-info stock-info--warn">OC en tránsito no disponibles.</small>`;
  if (!transit.total) return `<small class="stock-info">En tránsito (OC): 0 ${escapeHtml(line.unit || "")}</small>`;
  return `<small class="stock-info stock-info--ok">En tránsito (OC): <b>${qtyLabel(transit.total)}</b> ${escapeHtml(line.unit || "")} · ${transit.orders.length} OC</small>`;
}

function transitDetail(request, line) {
  const transit = getLineTransit(line);
  if (!transit) return `<div class="transit-block"><strong>Mercadería en tránsito / OC pendientes</strong><p class="muted">No se pudieron cargar las OC pendientes; coteja con Abastecimiento.</p></div>`;
  if (!transit.orders.length) return `<div class="transit-block"><strong>Mercadería en tránsito / OC pendientes</strong><p class="muted">Sin OC con saldo por recibir para el código ${escapeHtml(line.code || "—")}.</p></div>`;
  const rows = transit.orders.map((order) => {
    const reserved = order.client && request.client && order.client.trim().toUpperCase() !== request.client.trim().toUpperCase();
    return `<tr>
      <td>${escapeHtml(order.oc)}<small class="cell-subtitle">${escapeHtml(order.issuedOn || "—")}</small></td>
      <td>${escapeHtml(order.supplier || "—")}</td>
      <td><b>${qtyLabel(order.pending)}</b> ${escapeHtml(order.unit || line.unit || "")}<small class="cell-subtitle">pedido ${qtyLabel(order.ordered)} · recibido ${qtyLabel(order.received)}</small></td>
      <td>${escapeHtml(order.warehouse || "—")}</td>
      <td>${order.client ? `${escapeHtml(order.client)}${reserved ? ` ${badge("Otro cliente", "warning")}` : ` ${badge("Este cliente", "positive")}`}` : '<span class="muted">Stock general</span>'}</td>
    </tr>`;
  }).join("");
  return `<details class="transit-block" open><summary><strong>Mercadería en tránsito / OC pendientes · ${qtyLabel(transit.total)} ${escapeHtml(line.unit || "")}</strong></summary>
    <div class="table-wrap"><table class="data-table"><thead><tr><th>OC / emisión</th><th>Proveedor</th><th>Por recibir</th><th>Bodega destino</th><th>Cliente asociado</th></tr></thead><tbody>${rows}</tbody></table></div>
    <small class="muted">Lo en tránsito no se suma a la disponibilidad: confirma solo lo que está físicamente en bodega.</small>
  </details>`;
}

function lastComment(request) {
  const comment = (request.comments || []).at(-1);
  return comment ? `<small class="cell-subtitle">${escapeHtml(comment.kind)} · ${escapeHtml(comment.user)}: ${escapeHtml(comment.text)}</small>` : "";
}

export function renderValidation() {
  const { requests, activeRole } = getState();
  const commercialRequests = requests.filter((request) => (request.type || "Comercial") === "Comercial");
  const pending = commercialRequests.filter((request) => !request.validation && ![REQUEST_RETURNED, REQUEST_CANCELLED].includes(request.status));
  const returned = commercialRequests.filter((request) => request.status === REQUEST_RETURNED);
  const canEdit = ["Logística", "Gerencia"].includes(activeRole);
  const returnButton = (request) => canEdit && canReturnRequest(request) ? `<button class="button button--small button--secondary" data-action="return-request" data-id="${request.id}">Devolver a Comercial</button>` : "";
  const rows = pending.map((request) => `<tr data-search-row data-status="${escapeHtml(request.status)}">
    <td><button class="link-button" data-action="view-request" data-id="${request.id}">${escapeHtml(request.id)}</button><small class="cell-subtitle">${escapeHtml(request.nvId)}</small>${request.comments?.length ? badge("Reenviada por Comercial", "warning") : ""}</td>
    <td>${escapeHtml(request.client)}${lastComment(request)}</td>
    <td>${request.lines.map((line) => `${escapeHtml(line.product)} · ${line.requested} ${escapeHtml(line.unit)}${stockInfo(getLineStock(request, line), line)}${transitInfo(line)}`).join("<br>")}</td>
    <td>${badge(request.status)}</td>
    <td><div class="table-actions">${canEdit ? `<button class="button button--small button--primary" data-action="validate-request" data-id="${request.id}">Validar materiales</button>` : '<span class="muted">Solo consulta</span>'}${returnButton(request)}<button class="button button--small button--secondary" data-action="print-request" data-id="${request.id}">Imprimir</button></div></td>
  </tr>`);
  const maquilaCell = (request, line) => {
    const base = `${escapeHtml(line.product)}: ${line.available}/${line.requested} ${escapeHtml(line.unit)}${stockInfo(getLineStock(request, line), line)}`;
    if (!line.maquila) return base;
    if (line.maquilaStatus === "Confirmada") return `${base} ${badge("Maquila confirmada", "positive")}`;
    return `${base} ${badge("Maquila pendiente", "warning")}${canEdit && !request.planId && Number(line.available) > 0 ? ` <button class="button button--small button--secondary" data-action="confirm-maquila" data-id="${request.id}" data-line-id="${line.id}">Confirmar maquila</button>` : ""}`;
  };
  const validatedRows = commercialRequests.filter((request) => request.validation).map((request) => `<tr data-search-row>
    <td><span class="table-primary">${escapeHtml(request.id)}</span><small class="cell-subtitle">${escapeHtml(request.nvId)}</small></td>
    <td>${escapeHtml(request.client)}</td>
    <td>${request.lines.map((line) => maquilaCell(request, line)).join("<br>")}</td>
    <td>${badge(request.status)}</td>
    <td>${request.planId ? `<span class="link-button">${escapeHtml(request.planId)}</span>` : canPlanRequest(request) ? '<span class="badge badge--positive">Lista para planificar</span>' : request.lines.some((line) => line.maquila && line.maquilaStatus !== "Confirmada" && Number(line.available) > 0) ? '<span class="muted">Maquila por confirmar</span>' : '<span class="muted">Sin material confirmado</span>'}<br><div class="table-actions">${returnButton(request)}<button class="button button--small button--secondary" data-action="print-request" data-id="${request.id}">Imprimir</button></div></td>
  </tr>`);
  const returnedRows = returned.map((request) => `<tr data-search-row>
    <td><button class="link-button" data-action="view-request" data-id="${request.id}">${escapeHtml(request.id)}</button><small class="cell-subtitle">${escapeHtml(request.nvId)}</small></td>
    <td>${escapeHtml(request.client)}<small class="cell-subtitle">${escapeHtml(request.seller || request.createdBy || "")}</small></td>
    <td>${lastComment(request)}</td>
    <td>${badge(request.status, "warning")}</td>
  </tr>`);

  return `
    ${pageHeading("Módulo E · Logística", "Validación de materiales", "Disponibilidad revisada por producto, sin modificar saldos comerciales.")}
    ${notice("Regla de disponibilidad", "Solo las cantidades confirmadas continúan a la guía. Lo no disponible queda fuera; no se crea una solicitud adicional automáticamente.", "warning")}
    <section class="panel">
      ${sectionHeader("Pendientes de validación", "Ingresa la cantidad disponible para cada línea.", searchBar("Buscar solicitud, NV o cliente"))}
      ${dataTable(["Solicitud / NV", "Cliente", "Líneas", "Estado", "Acción"], rows, "No hay solicitudes pendientes de validación.")}
    </section>
    <section class="panel">
      ${sectionHeader("Validaciones registradas", "Las cantidades disponibles y no disponibles se muestran por línea.")}
      ${dataTable(["Solicitud / NV", "Cliente", "Materiales · disponible / solicitado", "Resultado", "Planificación"], validatedRows, "Aún no hay validaciones registradas.")}
    </section>
    <section class="panel">
      ${sectionHeader("Devueltas a Comercial", "Esperan corrección o anulación del vendedor; vuelven a Pendientes de validación al reenviarse.")}
      ${dataTable(["Solicitud / NV", "Cliente / vendedor", "Último comentario", "Estado"], returnedRows, "No hay solicitudes devueltas.")}
    </section>
  `;
}

export function renderReturnRequestForm(requestId) {
  const request = getState().requests.find((item) => item.id === requestId);
  if (!canReturnRequest(request)) return `<div class="empty-state">La solicitud no se puede devolver (está planificada, anulada o ya devuelta).</div>`;
  return `
    <form class="stack-form" data-form="return-request" data-request-id="${escapeHtml(request.id)}">
      <div class="form-context"><span class="context-id">${escapeHtml(request.id)}</span><strong>${escapeHtml(request.client)}</strong><small>NV ${escapeHtml(request.nvId)} · ${badge(request.status)}</small></div>
      <div class="notice notice--warning"><span class="notice__symbol">!</span><div><strong>Se revierte la validación</strong><p>Las cantidades disponibles, maquilas y observaciones se borran (quedan como antecedente). La solicitud pasa a "Devuelta a Comercial" para que el vendedor corrija y reenvíe, o la anule.</p></div></div>
      <label class="field field--full"><span>Comentario para revisión comercial (obligatorio)</span><textarea name="comment" rows="4" required placeholder="Ej. Producto sin stock hasta llegada de OC 27634; confirmar si el cliente acepta despacho parcial."></textarea></label>
      <div class="modal-actions"><button class="button button--secondary" type="button" data-action="close-modal">Cancelar</button><button class="button button--primary" type="submit">Devolver a Comercial</button></div>
    </form>
  `;
}

export function renderRequestPrint(requestId) {
  const request = getState().requests.find((item) => item.id === requestId);
  if (!request) return `<div class="empty-state">No se encontró la solicitud.</div>`;
  const rows = request.lines.map((line) => `<tr>
    <td>${escapeHtml(line.code)}</td><td>${escapeHtml(line.product)}</td><td>${escapeHtml(line.unit)}</td>
    <td>${line.requested}</td><td>${line.available ?? "—"}</td><td>${line.notAvailable ?? "—"}</td>
    <td>${line.maquila ? escapeHtml(line.maquilaStatus || "Pendiente") : "No aplica"}</td><td>${escapeHtml(line.validationNote || "")}</td>
  </tr>`).join("");
  return `
    <div class="print-sheet">
      <div class="print-sheet__head"><div><h3>Solicitud de despacho ${escapeHtml(request.id)}</h3><p>${escapeHtml(request.status)}${request.validation ? ` · Validada por ${escapeHtml(request.validation.user)} · ${escapeHtml(request.validation.updatedAt)}` : " · Sin validar"}</p></div></div>
      <div class="detail-grid">
        <div class="detail-item"><small>Nota de Venta</small><strong>${escapeHtml(request.nvId || "—")}</strong></div>
        <div class="detail-item"><small>Cliente / RUT</small><strong>${escapeHtml(request.client)} · ${escapeHtml(request.clientRut || "—")}</strong></div>
        <div class="detail-item"><small>Vendedor</small><strong>${escapeHtml(request.seller || "—")}</strong></div>
        <div class="detail-item"><small>Fecha requerida</small><strong>${escapeHtml(request.requiredDate || "—")}</strong></div>
        <div class="detail-item"><small>Destino</small><strong>${escapeHtml(request.destination || "—")}</strong></div>
        <div class="detail-item"><small>Observaciones</small><strong>${escapeHtml(request.notes || "—")}</strong></div>
      </div>
      <table class="print-table"><thead><tr><th>Código</th><th>Material</th><th>UM</th><th>Solicitado</th><th>Disponible</th><th>No disp.</th><th>Maquila</th><th>Observación</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="print-signatures"><span>Logística</span><span>Bodega</span><span>Recibe</span></div>
    </div>
    <div class="modal-actions no-print"><button class="button button--secondary" type="button" data-action="close-modal">Cerrar</button><button class="button button--primary" type="button" data-action="print-modal">Imprimir</button></div>
  `;
}

export function renderValidationForm(requestId) {
  const request = getState().requests.find((item) => item.id === requestId);
  if (!request) return `<div class="empty-state">No se encontró la solicitud.</div>`;
  return `
    <form class="stack-form" data-form="validation" data-request-id="${request.id}">
      <div class="form-context"><span class="context-id">${escapeHtml(request.id)}</span><strong>${escapeHtml(request.client)}</strong><small>NV ${escapeHtml(request.nvId)}</small></div>
      ${request.comments?.length ? `<div class="notice notice--info"><span class="notice__symbol">i</span><div><strong>Comentarios de revisión</strong>${request.comments.map((item) => `<p><b>${escapeHtml(item.kind)}</b> · ${escapeHtml(item.user)} (${escapeHtml(item.date)}): ${escapeHtml(item.text)}</p>`).join("")}</div></div>` : ""}
      <div class="notice notice--warning"><span class="notice__symbol">!</span><div><strong>La validación es por material</strong><p>La cantidad no disponible queda fuera de esta guía.</p></div></div>
      <div class="validation-lines">
        ${request.lines.map((line) => {
          const stock = getLineStock(request, line);
          const current = line.available ?? stock?.suggested ?? line.requested;
          const status = current <= 0 ? "none" : current >= line.requested ? "all" : "partial";
          return `
          <div class="validation-line" data-line-id="${line.id}">
            <div class="validation-line__title"><strong>${escapeHtml(line.product)}</strong><small>${escapeHtml(line.code)} · Solicitado: ${line.requested} ${escapeHtml(line.unit)}</small>${stockInfo(stock, line)}</div>
            ${transitDetail(request, line)}
            <label class="field"><span>Disponible para despachar</span><select name="status_${line.id}" data-avail-status data-line="${line.id}">
              <option value="all" ${status === "all" ? "selected" : ""}>Sí, disponible</option>
              <option value="none" ${status === "none" ? "selected" : ""}>No disponible</option>
              <option value="partial" ${status === "partial" ? "selected" : ""}>Parcial</option>
            </select></label>
            <label class="field"><span>Cantidad disponible</span><div class="input-with-suffix"><input name="available_${line.id}" data-avail-qty data-requested="${line.requested}" ${stock?.found ? `data-stock="${stock.own}"` : ""} type="number" min="0" max="${line.requested}" step="any" value="${current}" ${status === "partial" ? "" : "readonly"} required><small>${escapeHtml(line.unit)}</small></div></label>
            <label class="checkbox-field"><input name="maquila_${line.id}" type="checkbox" ${line.maquila ? "checked" : ""}><span>Maquila aplica</span></label>
            <label class="field field--full"><span>Observación de línea</span><input name="note_${line.id}" value="${escapeHtml(line.validationNote || "")}" placeholder="Opcional"></label>
            <div class="stock-alert" data-stock-alert hidden></div>
          </div>
        `;
        }).join("")}
      </div>
      <div class="modal-actions"><button class="button button--secondary" type="button" data-action="close-modal">Cancelar</button><button class="button button--primary" type="submit">Guardar validación</button></div>
    </form>
  `;
}

export function renderAssignments() {
  const state = getState();
  const canEdit = ["Logística", "Gerencia"].includes(state.activeRole);
  const rows = state.plans.map((plan) => {
    const vehicle = state.vehicles.find((item) => item.id === plan.vehicleId);
    const driver = state.drivers.find((item) => item.id === plan.driverId);
    const latest = plan.history[0];
    return `<tr data-search-row>
      <td><button class="link-button" data-action="view-plan" data-id="${plan.id}">${escapeHtml(plan.id)}</button><small class="cell-subtitle">${escapeHtml(plan.name)}</small></td>
      <td>${vehicle ? `<span class="plate">${escapeHtml(vehicle.plate)}</span>` : '<span class="muted">Sin camión</span>'}</td>
      <td>${driver ? `${escapeHtml(driver.name)}<small class="cell-subtitle">${escapeHtml(driver.rut)}</small>` : '<span class="muted">Sin conductor</span>'}</td>
      <td>${plan.requestIds.length} solicitudes · ${plan.guideIds.length} guías</td>
      <td>${latest ? `<span>${escapeHtml(latest.date)}</span><small class="cell-subtitle">${escapeHtml(latest.user)}</small>` : '<span class="muted">Sin historial</span>'}</td>
      <td>${canEdit && plan.status !== "Anulada" ? `<button class="button button--small button--secondary" data-action="assign-plan" data-id="${plan.id}">${plan.vehicleId ? "Cambiar recursos" : "Asignar recursos"}</button>` : plan.status === "Anulada" ? badge("Anulada") : '<span class="muted">Solo consulta</span>'}</td>
    </tr>`;
  });
  const history = state.plans.flatMap((plan) => plan.history.map((entry) => ({ ...entry, planId: plan.id })))
    .sort((a, b) => b.date.localeCompare(a.date));
  const historyRows = history.slice(0, 6).map((entry) => `<tr data-search-row>
    <td>${escapeHtml(entry.date)}</td><td>${escapeHtml(entry.planId)}</td>
    <td>${escapeHtml(entry.oldVehicle)} / ${escapeHtml(entry.oldDriver)}</td>
    <td>${escapeHtml(entry.newVehicle)} / ${escapeHtml(entry.newDriver)}</td>
    <td>${escapeHtml(entry.user)}</td><td>${escapeHtml(entry.reason)}</td>
  </tr>`);

  return `
    ${pageHeading("Módulo F · Logística", "Asignación de recursos", "Camión y conductor vigentes para toda la planificación.", canEdit ? button("Ir a planificaciones", "go-plans", "secondary") : "")}
    ${notice("Asignación integral", "Un cambio afecta la planificación completa y todas sus guías asociadas. No existen asignaciones individuales de camión por guía.", "info")}
    <section class="panel">
      ${sectionHeader("Planificaciones y recursos", "La asignación se realiza antes de emitir las guías.", searchBar("Buscar planificación, patente o conductor"))}
      ${dataTable(["Planificación", "Camión", "Conductor", "Contenido", "Último cambio", "Acción"], rows, "No hay planificaciones.")}
    </section>
    <section class="panel">
      ${sectionHeader("Historial de asignaciones", "Se conservan recursos anteriores/nuevos, actor, fecha y motivo.")}
      ${dataTable(["Fecha y hora", "Planificación", "Recursos anteriores", "Recursos nuevos", "Usuario", "Motivo"], historyRows, "Sin cambios de recursos.")}
    </section>
  `;
}

export function renderAssignmentForm(planId) {
  const state = getState();
  const plan = state.plans.find((item) => item.id === planId);
  if (!plan) return `<div class="empty-state">No se encontró la planificación.</div>`;
  const currentVehicle = state.vehicles.find((item) => item.id === plan.vehicleId);
  const currentDriver = state.drivers.find((item) => item.id === plan.driverId);
  const vehicleOptions = state.vehicles
    .map((item) => `<option value="${item.id}" ${item.id === plan.vehicleId ? "selected" : ""}>${escapeHtml(item.plate)} · ${escapeHtml(item.model)} · ${escapeHtml(item.status)}${item.assignment && item.assignment !== plan.id ? " · Asignado" : ""}</option>`).join("");
  const driverOptions = state.drivers.map((item) => `<option value="${item.id}" ${item.id === plan.driverId ? "selected" : ""}>${escapeHtml(item.name)} · ${escapeHtml(item.rut)}${item.assignment && item.assignment !== plan.id ? " · Asignado" : ""}</option>`).join("");
  return `
    <form class="stack-form" data-form="assignment" data-plan-id="${plan.id}">
      <div class="form-context"><span class="context-id">${escapeHtml(plan.id)}</span><strong>${escapeHtml(plan.name)}</strong><small>${plan.requestIds.length} solicitudes · ${plan.guideIds.length} guías</small></div>
      ${plan.vehicleId ? `<div class="transfer-summary"><span>El cambio aplica a</span><strong>la planificación completa</strong><small>${plan.guideIds.length} guía(s) y ${plan.requestIds.length} solicitud(es) asociadas</small></div>` : ""}
      <div class="form-grid">
        <label class="field"><span>Camión · patente</span><select name="vehicleId" required>${vehicleOptions}</select></label>
        <label class="field"><span>Conductor · RUT</span><select name="driverId" required>${driverOptions}</select></label>
        <label class="field field--full"><span>Motivo ${plan.vehicleId ? "(obligatorio para el cambio)" : ""}</span><input name="reason" ${plan.vehicleId ? "required" : ""} placeholder="${plan.vehicleId ? "Describe el motivo del traspaso" : "Asignación inicial (opcional)"}"></label>
      </div>
      <div class="resource-current">Actual: ${escapeHtml(currentVehicle?.plate || "Sin camión")} · ${escapeHtml(currentDriver?.name || "Sin conductor")}</div>
      <div class="modal-actions"><button class="button button--secondary" type="button" data-action="close-modal">Cancelar</button><button class="button button--primary" type="submit">${plan.vehicleId ? "Confirmar cambio" : "Asignar recursos"}</button></div>
    </form>
  `;
}

export function renderStops() {
  const state = getState();
  const canEdit = ["Logística", "Gerencia"].includes(state.activeRole);
  const canRecordPickup = ["Conductor", "Gerencia"].includes(state.activeRole);
  const rows = state.stops.map((stop) => {
    const plan = state.plans.find((item) => item.id === stop.planId);
    const action = stop.type === "Retiro" && stop.status === "Pendiente" && canRecordPickup
      ? `<button class="button button--small button--secondary" data-action="record-pickup" data-id="${stop.id}">Registrar retiro</button>`
      : stop.photo ? `<span class="file-reference">${escapeHtml(stop.photo)}</span>` : '<span class="muted">—</span>';
    return `<tr data-search-row data-status="${escapeHtml(stop.status)}">
      <td><span class="order-pill">${String(stop.order).padStart(2, "0")}</span><span class="table-primary">${escapeHtml(stop.name)}</span><small class="cell-subtitle">${escapeHtml(stop.id)}</small></td>
      <td>${escapeHtml(stop.type)}</td><td>${escapeHtml(plan?.id || "—")}</td><td>${escapeHtml(stop.address)}</td><td>${badge(stop.status)}</td><td>${action}</td>
    </tr>`;
  });
  return `
    ${pageHeading("Módulo G · Recorrido", "Puntos de retiro y entrega", "Paradas y secuencia dentro de la planificación; no se crea una ruta separada.", canEdit ? button("Agregar punto", "new-stop", "primary") : "")}
    ${notice("Puntos de recorrido", "Los puntos de retiro y entrega pertenecen a la planificación.", "info")}
    <section class="panel">
      ${sectionHeader("Secuencia de puntos", "Vista agregada de las planificaciones.", searchBar("Buscar parada, planificación o dirección"))}
      ${dataTable(["Punto", "Tipo", "Planificación", "Dirección", "Estado", "Acción"], rows, "No hay puntos registrados.")}
    </section>
  `;
}

export function renderStopForm(planId = "") {
  const state = getState();
  const plans = state.plans.filter((plan) => plan.status !== "Anulada").map((plan) => `<option value="${plan.id}" ${plan.id === planId ? "selected" : ""}>${escapeHtml(plan.id)} · ${escapeHtml(plan.name)}</option>`).join("");
  return `
    <form class="stack-form" data-form="stop">
      <div class="form-grid">
        <label class="field field--full"><span>Planificación</span><select name="planId" required>${plans}</select></label>
        <label class="field"><span>Tipo de punto</span><select name="type"><option>Retiro</option><option>Entrega</option></select></label>
        <label class="field"><span>Proveedor / cliente</span><input name="name" required placeholder="Nombre"></label>
        <label class="field field--full"><span>Dirección o destino</span><input name="address" required placeholder="Dirección o destino"></label>
      </div>
      <div class="form-note">La secuencia se asigna al final de los puntos existentes. Reglas de edición durante ejecución siguen pendientes.</div>
      <div class="modal-actions"><button class="button button--secondary" type="button" data-action="close-modal">Cancelar</button><button class="button button--primary" type="submit">Agregar punto</button></div>
    </form>
  `;
}

export function renderPickupForm(stopId) {
  const stop = getState().stops.find((item) => item.id === stopId);
  if (!stop) return `<div class="empty-state">No se encontró el punto de retiro.</div>`;
  return `
    <form class="stack-form" data-form="pickup" data-stop-id="${stop.id}">
      <div class="form-context"><span class="context-id">${escapeHtml(stop.planId)}</span><strong>${escapeHtml(stop.name)}</strong><small>${escapeHtml(stop.address)}</small></div>
      <label class="field"><span>Resultado del retiro</span><select name="result" required><option>Completo</option><option>Parcial</option></select></label>
      <label class="field"><span>Fotografía de respaldo (simulada)</span><input type="file" name="evidence" accept="image/*" required></label>
      <div class="form-note">No se ingresan cantidades retiradas. El archivo no se carga ni se almacena; solo se muestra su nombre.</div>
      <div class="modal-actions"><button class="button button--secondary" type="button" data-action="close-modal">Cancelar</button><button class="button button--primary" type="submit">Registrar retiro</button></div>
    </form>
  `;
}
