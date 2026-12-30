import { getState, canPlanRequest, isPlanEditable } from "../data/store.js";
import { badge, button, dataTable, notice, pageHeading, searchBar, sectionHeader, escapeHtml } from "../components/ui.js";

export function renderPlans() {
  const state = getState();
  const canEdit = ["Logística", "Gerencia"].includes(state.activeRole);
  const rows = state.plans.map((plan) => {
    const vehicle = state.vehicles.find((item) => item.id === plan.vehicleId);
    const driver = state.drivers.find((item) => item.id === plan.driverId);
    const requestTypes = new Set(plan.requestIds.map((id) => state.requests.find((item) => item.id === id)?.type || "Comercial"));
    return `<tr data-search-row data-status="${escapeHtml(plan.status)}">
      <td><button class="link-button" data-action="view-plan" data-id="${plan.id}">${escapeHtml(plan.id)}</button><small class="cell-subtitle">${escapeHtml(plan.name)}</small></td>
      <td>${escapeHtml(plan.date)}</td>
      <td>${plan.requestIds.length} solicitudes</td>
      <td><div class="role-list">${Array.from(requestTypes).map((type) => badge(type, type === "Abastecimiento" ? "neutral" : "positive")).join("") || '<span class="muted">Sin solicitudes</span>'}</div></td>
      <td>${plan.guideIds.length} guías</td>
      <td>${vehicle ? `<span class="plate">${escapeHtml(vehicle.plate)}</span><small class="cell-subtitle">${escapeHtml(driver?.name || "Sin conductor")}</small>` : '<span class="muted">Recursos por asignar</span>'}</td>
      <td>${badge(plan.status)}</td>
      <td><div class="table-actions"><button class="button button--small button--secondary" data-action="view-plan" data-id="${plan.id}">Detalle</button>${canEdit && isPlanEditable(plan) && (!plan.vehicleId || !plan.driverId) ? `<button class="button button--small button--primary" data-action="assign-plan" data-id="${plan.id}">Asignar</button>` : ""}${canEdit && isPlanEditable(plan) ? `<button class="button button--small button--secondary" data-action="edit-plan" data-id="${plan.id}">Editar</button><button class="button button--small button--secondary" data-action="cancel-plan" data-id="${plan.id}">Dar de baja</button>` : ""}</div></td>
    </tr>`;
  });
  return `
    ${pageHeading("Módulo I · Logística", "Planificaciones y recorridos", "Cada planificación representa el recorrido y puede agrupar varias solicitudes y guías.", canEdit ? button("Crear planificación", "new-plan", "primary") : "")}
    ${notice("Planificación unificada", "La planificación agrupa solicitudes de ambos orígenes y asigna recursos al recorrido completo. La emisión e incorporación de guías aplica a solicitudes comerciales; la relación de Abastecimiento con guías sigue pendiente de definición.", "info")}
    <section class="panel">
      ${sectionHeader("Recorridos", "Las solicitudes mantienen su identidad dentro de la planificación.", searchBar("Buscar planificación, cliente o patente"))}
      ${dataTable(["Planificación", "Fecha", "Solicitudes", "Origen", "Guías", "Recursos vigentes", "Estado", "Acciones"], rows, "No hay planificaciones.")}
    </section>
    <div class="notice notice--warning"><span class="notice__symbol">!</span><div><strong>Cardinalidad de preparación</strong><p>La planificación permite seleccionar varias solicitudes. La reasignación entre planes requiere una regla definitiva.</p></div></div>
  `;
}

export function renderPlanForm() {
  const state = getState();
  const requests = state.requests.filter(canPlanRequest);
  if (!requests.length) {
    return `${notice("No hay solicitudes listas", "Primero registra una validación con material confirmado. Las solicitudes sin material confirmado se mantienen fuera del flujo operativo.", "warning")}`;
  }
  return `
    <form class="stack-form" data-form="plan">
      <div class="form-grid">
        <label class="field field--full"><span>Nombre de recorrido</span><input name="name" placeholder="Ej. Recorrido norte · 21 nov"></label>
        <label class="field"><span>Fecha programada</span><input type="date" name="date" value="2026-11-21" required></label>
      </div>
      <div class="field"><span>Solicitudes que se incorporarán al recorrido</span><small>Selecciona solicitudes de uno o ambos orígenes para revisar el conjunto.</small></div>
      <div class="selectable-list">
        ${requests.map((request) => `<label class="selectable-row">
          <input type="checkbox" name="requestIds" value="${request.id}">
          <span class="selectable-row__body">
            <strong>${escapeHtml(request.id)} · ${escapeHtml(request.type || "Comercial")}</strong>
            <small>${escapeHtml(request.originArea || request.type || "Comercial")} · ${escapeHtml(request.createdBy || request.seller || "—")} · ${escapeHtml(request.status)}</small>
            <small>${request.type === "Abastecimiento" ? `${escapeHtml(request.originLocation)} → ${escapeHtml(request.destination)}` : `${escapeHtml(request.nvId)} · ${escapeHtml(request.client)} · ${escapeHtml(request.destination || "—")}`}</small>
            <small>${request.lines.map((line) => `${escapeHtml(line.product)} ${line.requested}${line.unit ? ` ${escapeHtml(line.unit)}` : ""}`).join(" · ")}</small>
          </span>
          ${badge(request.type === "Abastecimiento" ? "Preparación pendiente de definición" : request.status, request.type === "Abastecimiento" ? "warning" : "")}
        </label>`).join("")}
      </div>
      <div class="plan-selection-review" id="plan-selection-review" aria-live="polite"><strong>Revisión previa</strong><span>Selecciona solicitudes para revisar el conjunto antes de confirmar.</span></div>
      <div class="form-note">Una planificación unifica ambos orígenes y representa el recorrido. La preparación de Abastecimiento sigue sujeta a validación; no se aplican reglas definitivas de compatibilidad entre destinos.</div>
      <div class="modal-actions"><button class="button button--secondary" type="button" data-action="close-modal">Cancelar</button><button class="button button--primary" type="submit">Crear planificación</button></div>
    </form>
  `;
}

export function renderPlanDetail(planId) {
  const state = getState();
  const plan = state.plans.find((item) => item.id === planId);
  if (!plan) return `<div class="empty-state">No se encontró la planificación.</div>`;
  const vehicle = state.vehicles.find((item) => item.id === plan.vehicleId);
  const driver = state.drivers.find((item) => item.id === plan.driverId);
  const guides = plan.guideIds.map((id) => state.guides.find((guide) => guide.id === id)).filter(Boolean);
  const requests = plan.requestIds.map((id) => state.requests.find((request) => request.id === id)).filter(Boolean);
  const stops = state.stops.filter((stop) => stop.planId === plan.id);
  const rolesCanEdit = ["Logística", "Gerencia"].includes(state.activeRole);

  return `
    <div class="detail-grid">
      <div class="detail-item"><small>Identificador</small><strong>${escapeHtml(plan.id)}</strong></div>
      <div class="detail-item"><small>Fecha programada</small><strong>${escapeHtml(plan.date)}</strong></div>
      <div class="detail-item"><small>Estado</small><strong>${badge(plan.status)}</strong></div>
      <div class="detail-item"><small>Recursos de toda la planificación</small><strong>${escapeHtml(vehicle?.plate || "Sin camión")} · ${escapeHtml(driver?.name || "Sin conductor")}</strong></div>
    </div>
    <div class="detail-section">
      <h3>Solicitudes incluidas <span class="count-tag">${requests.length}</span></h3>
      ${requests.length ? `<div class="plan-request-list">${requests.map((request) => `<article class="plan-request-card">
        <div class="plan-request-card__top">${badge(request.type || "Comercial", request.type === "Abastecimiento" ? "neutral" : "positive")}<strong>${escapeHtml(request.id)}</strong>${badge(request.status)}</div>
        <small>${escapeHtml(request.originArea || request.type || "Comercial")} · ${escapeHtml(request.createdBy || request.seller || "—")}</small>
        <p>${request.type === "Abastecimiento" ? `${escapeHtml(request.purchaseOrderNumber || request.captureMode || "Solicitud independiente")} · ${escapeHtml(request.originLocation)} → ${escapeHtml(request.destination)}` : `${escapeHtml(request.nvId)} · ${escapeHtml(request.client)} · ${escapeHtml(request.destination || "—")}`}</p>
        <small>${request.lines.map((line) => `${escapeHtml(line.product)} · ${line.requested}${line.unit ? ` ${escapeHtml(line.unit)}` : ""}`).join(" / ")}</small>
        <button class="text-action" data-action="view-request" data-id="${escapeHtml(request.id)}">Consultar solicitud</button>
      </article>`).join("")}</div>` : '<p class="muted">Sin solicitudes asociadas.</p>'}
    </div>
    <div class="detail-section">
      <h3>Guías incorporadas <span class="count-tag">${guides.length}</span></h3>
      ${guides.length ? `<div class="compact-record-list">${guides.map((guide) => `<div><span class="record-dot record-dot--green"></span><strong>${escapeHtml(guide.externalId)}</strong><span>${escapeHtml(guide.client)}</span>${badge(guide.delivery?.result || "Entrega pendiente")}</div>`).join("")}</div>` : '<p class="muted">Las guías se incorporan después de emitirse en Compudata.</p>'}
    </div>
    <div class="detail-section">
      <h3>Puntos del recorrido <span class="count-tag">${stops.length}</span></h3>
      ${stops.length ? `<div class="timeline">${stops.map((stop) => `<div class="timeline-item"><span class="timeline-item__dot"></span><div><small>${String(stop.order).padStart(2, "0")} · ${escapeHtml(stop.type)}</small><strong>${escapeHtml(stop.name)}</strong><p>${escapeHtml(stop.address)}</p></div>${badge(stop.status)}</div>`).join("")}</div>` : '<p class="muted">No hay puntos registrados.</p>'}
    </div>
    <div class="detail-section">
      <h3>Historial de recursos</h3>
      ${plan.history?.length ? `<div class="timeline">${plan.history.map((item) => `<div class="timeline-item"><span class="timeline-item__dot"></span><div><small>${escapeHtml(item.date)} · ${escapeHtml(item.user)}</small><strong>${escapeHtml(item.oldVehicle)} / ${escapeHtml(item.oldDriver)} → ${escapeHtml(item.newVehicle)} / ${escapeHtml(item.newDriver)}</strong><p>${escapeHtml(item.reason)}</p></div></div>`).join("")}</div>` : '<p class="muted">Sin cambios registrados.</p>'}
    </div>
    ${plan.cancellation ? `<div class="detail-section"><h3>Baja</h3><p><strong>${escapeHtml(plan.cancellation.date)} · ${escapeHtml(plan.cancellation.user)}</strong></p><p>${escapeHtml(plan.cancellation.reason)}</p><small class="muted">Solicitudes liberadas: ${escapeHtml(plan.cancellation.releasedRequestIds.join(", ") || "—")}${plan.cancellation.removedGuides.length ? ` · Guías retiradas: ${escapeHtml(plan.cancellation.removedGuides.join(", "))}` : ""}</small></div>` : ""}
    ${plan.edits?.length ? `<div class="detail-section"><h3>Ediciones</h3><div class="timeline">${plan.edits.map((item) => `<div class="timeline-item"><span class="timeline-item__dot"></span><div><small>${escapeHtml(item.date)} · ${escapeHtml(item.user)}</small><strong>${escapeHtml(item.changes.join(" · "))}</strong><p>${escapeHtml(item.reason)}</p></div></div>`).join("")}</div></div>` : ""}
    ${rolesCanEdit && isPlanEditable(plan) ? `<div class="detail-actions"><button class="button button--secondary" data-action="assign-plan" data-id="${plan.id}">${plan.vehicleId ? "Cambiar recursos" : "Asignar recursos"}</button><button class="button button--secondary" data-action="add-stop" data-id="${plan.id}">Agregar punto</button><button class="button button--secondary" data-action="edit-plan" data-id="${plan.id}">Editar planificación</button><button class="button button--secondary" data-action="cancel-plan" data-id="${plan.id}">Dar de baja</button></div>` : ""}
    <p class="form-note">El cambio de recursos aplica a todas las guías. Los datos que Compudata registró por guía se conservan como antecedente y no se reescriben aquí.</p>
  `;
}

export function renderPlanEditForm(planId) {
  const state = getState();
  const plan = state.plans.find((item) => item.id === planId);
  if (!isPlanEditable(plan)) return `<div class="empty-state">La planificación no se puede editar.</div>`;
  const requestRow = (request, checked) => `<label class="selectable-row">
    <input type="checkbox" name="requestIds" value="${escapeHtml(request.id)}" ${checked ? "checked" : ""} ${request.guideId ? "checked disabled" : ""}>
    ${request.guideId ? `<input type="hidden" name="requestIds" value="${escapeHtml(request.id)}">` : ""}
    <span class="selectable-row__body">
      <strong>${escapeHtml(request.id)} · ${escapeHtml(request.type || "Comercial")}</strong>
      <small>${request.type === "Abastecimiento" ? `${escapeHtml(request.originLocation)} → ${escapeHtml(request.destination)}` : `${escapeHtml(request.nvId)} · ${escapeHtml(request.client)} · ${escapeHtml(request.destination || "—")}`}</small>
      <small>${request.lines.map((line) => `${escapeHtml(line.product)} ${line.requested}${line.unit ? ` ${escapeHtml(line.unit)}` : ""}`).join(" · ")}</small>
    </span>
    ${request.guideId ? badge("Con guía · no se puede quitar", "warning") : badge(checked ? "En la planificación" : "Disponible", checked ? "positive" : "neutral")}
  </label>`;
  const current = plan.requestIds.map((id) => state.requests.find((request) => request.id === id)).filter(Boolean);
  const eligible = state.requests.filter(canPlanRequest);
  return `
    <form class="stack-form" data-form="plan-edit" data-plan-id="${escapeHtml(plan.id)}">
      <div class="form-context"><span class="context-id">${escapeHtml(plan.id)}</span><strong>${escapeHtml(plan.name)}</strong><small>${badge(plan.status)}</small></div>
      <div class="form-grid">
        <label class="field field--full"><span>Nombre de recorrido</span><input name="name" value="${escapeHtml(plan.name)}"></label>
        <label class="field"><span>Fecha programada</span><input type="date" name="date" value="${escapeHtml(plan.date)}" required></label>
      </div>
      <div class="field"><span>Solicitudes de la planificación</span><small>Desmarca para devolver una solicitud a la bandeja de planificación.</small></div>
      <div class="selectable-list">${current.map((request) => requestRow(request, true)).join("")}</div>
      ${eligible.length ? `<div class="field"><span>Agregar solicitudes disponibles</span></div><div class="selectable-list">${eligible.map((request) => requestRow(request, false)).join("")}</div>` : ""}
      <label class="field field--full"><span>Motivo de la edición (obligatorio)</span><input name="reason" required placeholder="Ej. Ajuste de productos de prueba"></label>
      <div class="modal-actions"><button class="button button--secondary" type="button" data-action="close-modal">Cancelar</button><button class="button button--primary" type="submit">Guardar cambios</button></div>
    </form>
  `;
}

export function renderPlanCancelForm(planId) {
  const state = getState();
  const plan = state.plans.find((item) => item.id === planId);
  if (!isPlanEditable(plan)) return `<div class="empty-state">La planificación no se puede dar de baja.</div>`;
  const guides = plan.guideIds.map((id) => state.guides.find((guide) => guide.id === id)).filter(Boolean);
  const delivered = guides.filter((guide) => guide.delivery);
  if (delivered.length) {
    return notice("No se puede dar de baja", `La planificación tiene entregas registradas (${delivered.map((guide) => guide.externalId).join(", ")}). Gestiona el caso desde Entregas y revisión.`, "warning");
  }
  return `
    <form class="stack-form" data-form="plan-cancel" data-plan-id="${escapeHtml(plan.id)}">
      <div class="form-context"><span class="context-id">${escapeHtml(plan.id)}</span><strong>${escapeHtml(plan.name)}</strong><small>${plan.requestIds.length} solicitud(es) · ${guides.length} guía(s)</small></div>
      <div class="notice notice--warning"><span class="notice__symbol">!</span><div><strong>Efectos de la baja</strong><p>Las solicitudes vuelven a la bandeja de planificación, se liberan camión y conductor, y se retiran los puntos del recorrido${guides.length ? ` y las referencias de guía (${guides.map((guide) => escapeHtml(guide.externalId)).join(", ")})` : ""}. La planificación queda como Anulada en el historial.</p></div></div>
      <label class="field field--full"><span>Motivo de la baja (obligatorio)</span><input name="reason" required placeholder="Ej. Planificación de prueba"></label>
      <div class="modal-actions"><button class="button button--secondary" type="button" data-action="close-modal">Cancelar</button><button class="button button--primary" type="submit">Dar de baja</button></div>
    </form>
  `;
}

export function renderGuides() {
  const state = getState();
  const canIncorporate = ["Facturación", "Logística", "Gerencia"].includes(state.activeRole);
  const eligiblePlans = state.plans.filter((plan) => plan.vehicleId && plan.driverId);
  const rows = state.guides.map((guide) => {
    const plan = state.plans.find((item) => item.id === guide.planId);
    return `<tr data-search-row>
      <td><button class="link-button" data-action="view-guide" data-id="${guide.id}">${escapeHtml(guide.guideNumber || guide.externalId)}</button><small class="cell-subtitle">${escapeHtml(guide.issueDate || "Fecha no informada")}</small></td>
      <td>${escapeHtml(guide.client)}<small class="cell-subtitle">RUT ${escapeHtml(guide.clientRut || "No informado")}</small></td>
      <td>${escapeHtml(guide.reference || "No informada")}</td>
      <td>${escapeHtml(guide.issuedBy || "No informado")}</td>
      <td>${escapeHtml(plan?.id || "—")}</td>
      <td>${badge(guide.status)}</td>
      <td>${badge(guide.delivery?.result || "Pendiente")}</td>
      <td><button class="button button--small button--secondary" data-action="view-guide" data-id="${guide.id}">Detalle</button></td>
    </tr>`;
  });
  const pending = state.requests.filter((request) => request.type !== "Abastecimiento" && request.planId && !request.guideId);
  const allowedPending = pending.filter((request) => {
    const plan = state.plans.find((item) => item.id === request.planId);
    return Boolean(plan?.vehicleId && plan?.driverId);
  });

  return `
    ${pageHeading("Módulo H · Facturación", "Guías de despacho", "Incorporación manual de referencias emitidas.", canIncorporate && eligiblePlans.length ? button("Incorporar guía emitida", "new-guide", "primary") : "")}
    ${notice("Compudata es la fuente oficial", "Las referencias se incorporan mediante registros manuales mientras se implementa la consulta automática al MySQL de Compudata.", "warning")}
    <section class="panel">
      ${sectionHeader("Guías incorporadas", "Referencias emitidas asociadas a planificaciones.", searchBar("Buscar guía, cliente, RUT o referencia"))}
      ${dataTable(["N° guía / fecha emisión", "Cliente / RUT", "Referencia", "Usuario emisor", "Planificación", "Documento", "Entrega", "Acción"], rows, "Aún no hay guías incorporadas.")}
    </section>
    <section class="panel">
      ${sectionHeader("Pendientes de incorporación", "Solicitudes planificadas pendientes de asociar una guía emitida.")}
      ${dataTable(["Solicitud", "NV", "Cliente / RUT", "Planificación", "Materiales confirmados", "Acción"], allowedPending.map((request) => `<tr data-search-row>
        <td>${escapeHtml(request.id)}</td><td>${escapeHtml(request.nvId)}</td><td>${escapeHtml(request.client)} · ${escapeHtml(request.clientRut || "RUT pendiente")}</td><td>${escapeHtml(request.planId)}</td>
        <td>${request.lines.filter((line) => line.available > 0).length} líneas</td>        <td>${canIncorporate ? `<button class="button button--small button--primary" data-action="new-guide-for-request" data-id="${request.id}">Incorporar referencia</button>` : '<span class="muted">Solo consulta</span>'}</td>
      </tr>`), "No hay solicitudes planificadas pendientes de incorporación.")}
    </section>
  `;
}

export function guideRequestOption(request, selected = false) {
  const note = getState().salesNotes.find((item) => item.id === request.nvId);
  const client = note?.client || request.client || "";
  const rut = note?.clientRut || request.clientRut || "";
  return `<option value="${escapeHtml(request.id)}" data-client="${escapeHtml(client)}" data-rut="${escapeHtml(rut)}" ${selected ? "selected" : ""}>${escapeHtml(request.id)} · ${escapeHtml(request.nvId)} · ${escapeHtml(client)}</option>`;
}

export function renderGuideForm(requestId = "") {
  const state = getState();
  const plans = state.plans.filter((plan) => plan.vehicleId && plan.driverId);
  if (!plans.length) return `${notice("Sin planificaciones disponibles", "Para asociar una guía, selecciona una planificación con recursos asignados.", "warning")}`;
  const selectedRequest = state.requests.find((request) => request.id === requestId && request.type !== "Abastecimiento" && !request.guideId);
  const selectedPlan = plans.find((plan) => plan.id === selectedRequest?.planId) || plans[0];
  const requests = state.requests.filter((request) =>
    request.planId === selectedPlan.id && request.type !== "Abastecimiento" && !request.guideId
  );
  return `
    <form class="stack-form" data-form="guide">
      <label class="field"><span>Planificación asociada</span><select name="planId" data-guide-plan required>${plans.map((plan) => `<option value="${escapeHtml(plan.id)}" ${selectedPlan.id === plan.id ? "selected" : ""}>${escapeHtml(plan.id)} · ${escapeHtml(plan.name)}</option>`).join("")}</select></label>
      <label class="field"><span>Solicitud comercial relacionada (opcional, selección manual)</span>
        <select name="requestId" data-guide-request><option value="">Sin solicitud asociada</option>        ${requests.map((request) => guideRequestOption(request, request.id === selectedRequest?.id)).join("")}</select>
      </label>
      <div class="form-grid">
        <label class="field"><span>Número de guía</span><input name="guideNumber" placeholder="Ej. GD-1042" required></label>
        <label class="field"><span>Fecha de emisión</span><input type="date" name="issueDate" required></label>
                <label class="field"><span>Cliente (desde la NV)</span><input name="client" data-guide-client autocomplete="off" required></label>
                <label class="field"><span>RUT (desde la NV)</span><input name="clientRut" data-guide-rut autocomplete="off" required></label>
        <label class="field field--full"><span>Referencia</span><input name="reference" required></label>
        <label class="field field--full"><span>Usuario emisor registrado en Compudata</span><input name="issuedBy" required></label>
      </div>
      <div class="notice notice--info"><span class="notice__symbol">i</span><div><strong>Solo simulación</strong><p>Los datos se ingresan en memoria; no se confirma la existencia de la guía en Compudata. Planificación y solicitud opcional se eligen explícitamente, sin emparejamiento automático. La consulta real futura será de solo lectura.</p></div></div>
      <div class="modal-actions"><button class="button button--secondary" type="button" data-action="close-modal">Cancelar</button><button class="button button--primary" type="submit">Simular incorporación</button></div>
    </form>
  `;
}

export function renderGuideDetail(guideId) {
  const state = getState();
  const guide = state.guides.find((item) => item.id === guideId);
  if (!guide) return `<div class="empty-state">No se encontró la guía.</div>`;
  const request = state.requests.find((item) => item.id === guide.requestId);
  const plan = state.plans.find((item) => item.id === guide.planId);
  const canReopen = ["Administrativo", "Gerencia"].includes(state.activeRole);
  const deliveryHistory = guide.deliveryHistory || (guide.delivery ? [guide.delivery] : []);
  return `
    <div class="detail-grid">
      <div class="detail-item"><small>Número de guía / fecha emisión</small><strong>${escapeHtml(guide.guideNumber || guide.externalId)} · ${escapeHtml(guide.issueDate || "—")}</strong></div>
      <div class="detail-item"><small>Documento</small><strong>${badge(guide.status)}</strong></div>
      <div class="detail-item"><small>Solicitud relacionada (manual)</small><strong>${escapeHtml(request?.id || "Sin asociación")}${request?.nvId ? ` · ${escapeHtml(request.nvId)}` : ""}</strong></div>
      <div class="detail-item"><small>Cliente / RUT</small><strong>${escapeHtml(guide.client)} · ${escapeHtml(guide.clientRut || "—")}</strong></div>
      <div class="detail-item"><small>Referencia</small><strong>${escapeHtml(guide.reference || "—")}</strong></div>
      <div class="detail-item"><small>Usuario emisor</small><strong>${escapeHtml(guide.issuedBy || "—")}</strong></div>
      <div class="detail-item"><small>Planificación vigente</small><strong>${escapeHtml(plan?.id || "—")}</strong></div>
      <div class="detail-item"><small>Entrega</small><strong>${badge(guide.delivery?.result || "Pendiente")}</strong></div>
    </div>
    <div class="detail-section">
      <h3>Recursos anotados en la guía</h3>
      <p class="inline-detail">${escapeHtml(guide.resourceSnapshot?.plate || "Sin snapshot")} · ${escapeHtml(guide.resourceSnapshot?.driverName || "Sin snapshot")} ${guide.resourceSnapshot?.driverRut ? `(${escapeHtml(guide.resourceSnapshot.driverRut)})` : ""}</p>
      <small class="muted">Referencia capturada al incorporar la guía.</small>
    </div>
    ${deliveryHistory.length ? `<div class="detail-section"><h3>Historial de entregas</h3><div class="timeline">${deliveryHistory.map((entry) => `<div class="timeline-item"><span class="timeline-item__dot"></span><div><small>${escapeHtml(entry.date)} · ${escapeHtml(entry.user)}</small><strong>${escapeHtml(entry.result)}</strong>${entry.observation ? `<p>${escapeHtml(entry.observation)}</p>` : ""}${entry.evidenceName ? `<p>Respaldo adjunto: ${escapeHtml(entry.evidenceName)}</p>` : '<p>Sin fotografía requerida</p>'}</div></div>`).join("")}</div></div>` : ""}
    ${guide.reopenHistory.length ? `<div class="detail-section"><h3>Historial de reapertura</h3><div class="timeline">${guide.reopenHistory.map((entry) => `<div class="timeline-item"><span class="timeline-item__dot"></span><div><small>${escapeHtml(entry.date)} · ${escapeHtml(entry.user)}</small><strong>Disconformidad documental</strong><p>${escapeHtml(entry.reason)}</p><p>Referencia original preservada: ${escapeHtml(entry.preservedExternalId)}</p></div></div>`).join("")}</div></div>` : ""}
    ${canReopen ? `<div class="detail-actions"><button class="button button--secondary" data-action="reopen-guide" data-id="${guide.id}">Reabrir por disconformidad</button></div><p class="form-note">El perfil Administrativo habilita la reapertura documental sin modificar asignaciones ni otras operaciones.</p>` : ""}
    <div class="form-note">El historial original de la guía no se sobrescribe.</div>
  `;
}

export function renderReopenGuideForm(guideId) {
  const guide = getState().guides.find((item) => item.id === guideId);
  if (!guide) return `<div class="empty-state">No se encontró la guía.</div>`;
  return `
    <form class="stack-form" data-form="reopen-guide" data-guide-id="${guide.id}">
      <div class="form-context"><span class="context-id">${escapeHtml(guide.externalId)}</span><strong>Reapertura documental</strong><small>Solo por disconformidad de la guía.</small></div>
      <label class="field"><span>Motivo de disconformidad</span><textarea name="reason" rows="3" required placeholder="Describe la disconformidad documental"></textarea></label>
      <div class="form-note">Se preservan la referencia original, entrega, fotografías e historial. Esta acción no modifica la guía de Compudata ni otras operaciones.</div>
      <div class="modal-actions"><button class="button button--secondary" type="button" data-action="close-modal">Cancelar</button><button class="button button--primary" type="submit">Registrar reapertura</button></div>
    </form>
  `;
}
