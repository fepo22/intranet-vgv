import { getState } from "../data/store.js";
import { badge, button, notice, pageHeading, escapeHtml } from "../components/ui.js";
import { icon } from "../components/layout.js";

export function renderDriverView() {
  const state = getState();
  const canExecute = ["Conductor", "Gerencia"].includes(state.activeRole);
  const driver = state.drivers.find((item) => item.id === "DRV-004");
  const plan = state.plans.find((item) => item.driverId === driver?.id && item.status !== "Cerrada");
  const vehicle = state.vehicles.find((item) => item.id === plan?.vehicleId);
  const stops = state.stops.filter((item) => item.planId === plan?.id).sort((a, b) => a.order - b.order);
  const guides = state.guides.filter((item) => item.planId === plan?.id);

  return `
    ${pageHeading("Módulo J · Vista adaptable", "Aplicación del conductor", "Vista móvil de demostración; las acciones se guardan solo en memoria local de esta sesión.", '<span class="demo-pill"><span class="status-dot"></span> Sin sincronización real</span>')}
    ${notice("Captura móvil de demostración", "Los respaldos solo registran el nombre del archivo seleccionado. No se cargan fotografías ni se implementa modo offline o sincronización.", "info")}
    <div class="driver-workspace">
      <div class="driver-context">
        <div class="driver-context__label">Perfil conductor</div>
        <h2>${escapeHtml(driver?.name || "Sin conductor")}</h2>
        <p>RUT ${escapeHtml(driver?.rut || "—")} · Cuenta vinculada ficticia</p>
        <div class="driver-context__chips">${plan ? badge(plan.id, "positive") : badge("Sin planificación", "warning")} ${vehicle ? badge(vehicle.plate, "neutral") : ""}</div>
        <div class="driver-rule"><strong>Resultado y respaldo</strong><span>Completa/parcial: foto · No recepcionada: observación sin foto.</span></div>
      </div>
      <div class="driver-phone">
        <div class="phone-top"><span>09:41</span><span class="phone-camera"></span><span>●●● ▰</span></div>
        <div class="phone-header"><span class="phone-eyebrow">MI RECORRIDO</span><strong>${escapeHtml(plan?.name || "Sin recorrido asignado")}</strong><small>${plan ? `${escapeHtml(plan.id)} · ${escapeHtml(plan.date)}` : "No tienes una planificación activa"}</small></div>
        ${plan ? `
          <div class="phone-resource-card"><div class="vehicle-mini">${icon("truck")}</div><div><small>CAMIÓN ASIGNADO</small><strong>${escapeHtml(vehicle?.plate || "Sin patente")}</strong><span>${escapeHtml(driver?.name || "")} · ${escapeHtml(driver?.rut || "")}</span></div></div>
          <div class="phone-section-title"><strong>Secuencia</strong><span>${stops.length} puntos</span></div>
          <div class="phone-stop-list">${stops.map((stop) => `
            <article class="phone-stop ${stop.status !== "Pendiente" ? "phone-stop--done" : ""}">
              <div class="phone-stop__rail"><span>${String(stop.order).padStart(2, "0")}</span><i></i></div>
              <div class="phone-stop__body">
                <div class="phone-stop__heading"><strong>${escapeHtml(stop.name)}</strong>${badge(stop.status)}</div>
                <small>${escapeHtml(stop.type)} · ${escapeHtml(stop.address)}</small>
                ${stop.type === "Retiro" && stop.status === "Pendiente" && canExecute ? `<button class="button button--small button--primary phone-action" data-action="record-pickup" data-id="${stop.id}">Registrar retiro</button>` : stop.photo ? `<span class="file-reference">Foto demo: ${escapeHtml(stop.photo)}</span>` : ""}
              </div>
            </article>
          `).join("")}</div>
          <div class="phone-section-title"><strong>Guías y entregas</strong><span>${guides.length} guías</span></div>
          <div class="phone-guide-list">${guides.map((guide) => `
            <article class="phone-guide">
              <div class="phone-guide__top"><strong>${escapeHtml(guide.externalId)}</strong>${badge(guide.delivery?.result || "Pendiente")}</div>
              <span>${escapeHtml(guide.client)}${guide.nvId ? ` · NV ${escapeHtml(guide.nvId)}` : " · Sin NV asociada"}</span>
              ${guide.delivery ? `<small>Último registro: ${escapeHtml(guide.delivery.result)} · ${escapeHtml(guide.delivery.date)}</small>` : ""}
              ${canExecute ? `<button class="button button--small ${guide.delivery ? "button--secondary" : "button--primary"} phone-action" data-action="record-delivery" data-id="${guide.id}">${guide.delivery ? "Registrar resultado" : "Registrar entrega"}</button>` : ""}
            </article>
          `).join("") || '<div class="phone-empty">Las guías se mostrarán al incorporarse a la planificación.</div>'}</div>
        ` : '<div class="phone-empty phone-empty--large">Cuando Logística asigne una planificación vigente, aparecerá aquí.</div>'}
        <div class="phone-bottom"><span>⌂<small>Recorrido</small></span><span>▤<small>Guías</small></span><span>◷<small>Historial</small></span></div>
      </div>
    </div>
  `;
}

export function renderDeliveryForm(guideId) {
  const guide = getState().guides.find((item) => item.id === guideId);
  if (!guide) return `<div class="empty-state">No se encontró la guía.</div>`;
  return `
    <form class="stack-form" data-form="delivery" data-guide-id="${guide.id}">
      <div class="form-context"><span class="context-id">${escapeHtml(guide.externalId)}</span><strong>${escapeHtml(guide.client)}</strong><small>${escapeHtml(guide.planId)}${guide.nvId ? ` · NV ${escapeHtml(guide.nvId)}` : " · Sin NV asociada"}</small></div>
      <label class="field"><span>Resultado de entrega</span>
        <select name="result" data-delivery-result required>
          <option value="Completa">Completa</option>
          <option value="Parcial">Parcial</option>
          <option value="No recepcionada">No recepcionada</option>
        </select>
      </label>
      <label class="field" data-delivery-observation><span>Observación <small data-observation-required></small></span>
        <textarea name="observation" rows="3" placeholder="Motivo o detalle de la entrega"></textarea>
      </label>
      <label class="field" data-delivery-evidence><span>Fotografía de respaldo (simulada)</span>
        <input type="file" name="evidence" accept="image/*">
        <small>Completa y parcial requieren fotografía. No recepcionada no requiere archivo.</small>
      </label>
      <div class="delivery-rule-note" data-delivery-rule></div>
      <div class="form-note">La entrega se registra por estado y evidencia. No se capturan cantidades entregadas ni comprobantes.</div>
      <div class="modal-actions"><button class="button button--secondary" type="button" data-action="close-modal">Cancelar</button><button class="button button--primary" type="submit">Guardar resultado</button></div>
    </form>
  `;
}
