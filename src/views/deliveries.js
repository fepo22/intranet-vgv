import { getState, isPlanClosable } from "../data/store.js";
import { badge, dataTable, notice, pageHeading, searchBar, sectionHeader, escapeHtml } from "../components/ui.js";

export function renderDeliveries() {
  const state = getState();
  const canResolve = ["Logística", "Gerencia"].includes(state.activeRole);
  const guideRows = state.guides.map((guide) => {
    const plan = state.plans.find((item) => item.id === guide.planId);
    const delivery = guide.delivery;
    return `<tr data-search-row data-status="${escapeHtml(delivery?.result || "Pendiente")}">
      <td><button class="link-button" data-action="view-guide" data-id="${guide.id}">${escapeHtml(guide.externalId)}</button><small class="cell-subtitle">${escapeHtml(guide.id)}</small></td>
      <td>${escapeHtml(guide.client)}</td><td>${escapeHtml(plan?.id || "—")}</td>
      <td>${badge(delivery?.result || "Pendiente")}</td>
      <td>${delivery?.evidenceName ? `<span class="file-reference">${escapeHtml(delivery.evidenceName)}</span>` : delivery?.result === "No recepcionada" ? '<span class="muted">No requerida</span>' : '<span class="muted">—</span>'}</td>
      <td>${delivery ? `${escapeHtml(delivery.user)}<small class="cell-subtitle">${escapeHtml(delivery.date)}</small>` : '<span class="muted">—</span>'}</td>
      <td>${delivery?.observation ? `<span class="cell-ellipsis" title="${escapeHtml(delivery.observation)}">${escapeHtml(delivery.observation)}</span>` : '<span class="muted">—</span>'}</td>
    </tr>`;
  });
  const caseRows = state.reviewCases.map((review) => {
    const guide = state.guides.find((item) => item.id === review.guideId);
    const plan = state.plans.find((item) => item.id === review.planId);
    return `<tr data-search-row data-status="${escapeHtml(review.status)}">
      <td><span class="table-primary">${escapeHtml(review.id)}</span><small class="cell-subtitle">${escapeHtml(review.createdAt)}</small></td>
      <td>${escapeHtml(guide?.externalId || review.guideId)}</td><td>${escapeHtml(plan?.id || "—")}</td>
      <td>${badge(review.result)}</td><td><span class="cell-ellipsis" title="${escapeHtml(review.reason)}">${escapeHtml(review.reason)}</span></td>
      <td>${badge(review.status)}</td>
      <td>${review.status === "Abierto" && canResolve ? `<button class="button button--small button--secondary" data-action="resolve-case" data-id="${review.id}">Registrar resolución</button>` : review.status !== "Abierto" ? `<span class="muted">${escapeHtml(review.resolution || "Resuelto")}</span>` : '<span class="muted">Solo consulta</span>'}</td>
    </tr>`;
  });
  const planRows = state.plans.map((plan) => `<tr data-search-row data-status="${escapeHtml(plan.status)}">
    <td>${escapeHtml(plan.id)}</td><td>${escapeHtml(plan.name)}</td><td>${plan.guideIds.length}</td>
    <td>${plan.status === "Cerrada" ? badge("Cerrada", "positive") : isPlanClosable(plan) ? badge("Lista para cierre", "positive") : badge(plan.status)}</td>
    <td>${plan.guideIds.filter((id) => !state.guides.find((guide) => guide.id === id)?.delivery).length} sin resultado</td>
    <td>${state.reviewCases.filter((item) => item.planId === plan.id && item.status === "Abierto").length} abiertos</td>
  </tr>`);

  return `
    ${pageHeading("Módulo K · Ejecución", "Entregas y casos de revisión", "El cierre es automático cuando cada guía cumple el respaldo de su resultado.")}
    ${notice("Regla de cierre confirmada", "Completa/parcial: fotografía obligatoria. No recepcionada: observación obligatoria, sin foto. Parcial y No recepcionada generan casos automáticos que pueden seguir abiertos después del cierre.", "info")}
    <section class="panel">
      ${sectionHeader("Estado de entregas", "Registro por guía, sin cantidades entregadas.", searchBar("Buscar guía, cliente o planificación"))}
      ${dataTable(["Guía", "Cliente", "Planificación", "Resultado", "Respaldo", "Registrado por", "Observación"], guideRows, "No hay guías.")}
    </section>
    <section class="panel">
      ${sectionHeader("Casos de revisión", "El estado abierto del caso no impide cerrar una planificación.", `<span class="record-count">${state.reviewCases.filter((item) => item.status === "Abierto").length} abiertos</span>`)}
      ${dataTable(["Caso / fecha", "Guía", "Planificación", "Resultado", "Motivo", "Estado", "Acción"], caseRows, "No hay casos de revisión.")}
    </section>
    <section class="panel">
      ${sectionHeader("Cierre por planificación", "El estado se deriva de resultados y respaldos de todas las guías.")}
      ${dataTable(["Planificación", "Recorrido", "Guías", "Resultado de cierre", "Sin resultado", "Casos abiertos"], planRows, "No hay planificaciones.")}
    </section>
  `;
}

export function renderResolveCaseForm(caseId) {
  const review = getState().reviewCases.find((item) => item.id === caseId);
  if (!review) return `<div class="empty-state">No se encontró el caso.</div>`;
  return `
    <form class="stack-form" data-form="resolve-case" data-case-id="${review.id}">
      <div class="form-context"><span class="context-id">${escapeHtml(review.id)}</span><strong>${escapeHtml(review.result)} · ${escapeHtml(review.guideId)}</strong><small>Puede resolverse después del cierre de la planificación.</small></div>
      <label class="field"><span>Resolución de demostración</span><select name="resolution" required><option value="">Selecciona una resolución</option><option>Coordinar con cliente</option><option>Reprogramar</option><option>Devolver a bodega</option><option>Cerrar sin nueva entrega</option><option>Otra</option></select></label>
      <label class="field"><span>Observación</span><textarea name="note" rows="3" required placeholder="Detalle de la resolución"></textarea></label>
      <div class="form-note">La selección solo demuestra el registro visual. Las reglas de cierre y los ciclos posteriores al caso siguen sujetos a validación.</div>
      <div class="modal-actions"><button class="button button--secondary" type="button" data-action="close-modal">Cancelar</button><button class="button button--primary" type="submit">Guardar resolución</button></div>
    </form>
  `;
}
