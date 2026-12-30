import { getState } from "../data/store.js";
import { badge, button, dataTable, pageHeading, searchBar, sectionHeader, escapeHtml } from "../components/ui.js";

export function renderIncidents() {
  const state = getState();
  const canCreate = ["Conductor", "Logística", "Gerencia"].includes(state.activeRole);
  const rows = state.incidents.map((incident) => `<tr data-search-row data-status="${escapeHtml(incident.status)}">
    <td><span class="table-primary">${escapeHtml(incident.id)}</span><small class="cell-subtitle">${escapeHtml(incident.date)}</small></td>
    <td>${escapeHtml(incident.type)}</td><td>${escapeHtml(incident.planId)}</td><td>${escapeHtml(incident.guideId || "—")}</td>
    <td><span class="cell-ellipsis" title="${escapeHtml(incident.description)}">${escapeHtml(incident.description)}</span></td>
    <td>${badge(incident.status)}</td><td>${incident.evidence ? `<span class="file-reference">${escapeHtml(incident.evidence)}</span>` : '<span class="muted">Sin archivo</span>'}</td>
  </tr>`);
  return `
    ${pageHeading("Módulo L · Seguimiento", "Incidencias y evidencias", "Seguimiento operativo de incidencias.", canCreate ? button("Registrar incidencia", "new-incident", "primary") : "")}
    <section class="panel">
      ${sectionHeader("Incidencias", "Las categorías, severidad y SLA no se presuponen.", searchBar("Buscar incidencia, recorrido o descripción"))}
      ${dataTable(["Incidencia / fecha", "Tipo", "Planificación", "Guía", "Descripción", "Estado", "Evidencia"], rows, "No hay incidencias.")}
    </section>
  `;
}

export function renderIncidentForm() {
  const state = getState();
  const planOptions = state.plans.filter((plan) => plan.status !== "Anulada").map((plan) => `<option value="${plan.id}">${escapeHtml(plan.id)} · ${escapeHtml(plan.name)}</option>`).join("");
  const guideOptions = state.guides.map((guide) => `<option value="${guide.id}">${escapeHtml(guide.externalId)} · ${escapeHtml(guide.client)}</option>`).join("");
  return `
    <form class="stack-form" data-form="incident">
      <div class="form-grid">
        <label class="field"><span>Planificación</span><select name="planId" required>${planOptions}</select></label>
        <label class="field"><span>Guía relacionada (opcional)</span><select name="guideId"><option value="">Sin guía</option>${guideOptions}</select></label>
        <label class="field field--full"><span>Tipo informativo</span><select name="type"><option>Acceso al destino</option><option>Material</option><option>Seguridad</option><option>Otro</option></select></label>
        <label class="field field--full"><span>Descripción</span><textarea name="description" rows="3" required placeholder="Describe la incidencia"></textarea></label>
        <label class="field field--full"><span>Evidencia (simulada, opcional)</span><input type="file" name="evidence" accept="image/*"></label>
      </div>
      <div class="form-note">Solo se guarda el nombre del archivo en memoria. Categorías y flujo final siguen pendientes.</div>
      <div class="modal-actions"><button class="button button--secondary" type="button" data-action="close-modal">Cancelar</button><button class="button button--primary" type="submit">Guardar incidencia</button></div>
    </form>
  `;
}
