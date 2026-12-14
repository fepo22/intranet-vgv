export function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

export function stockInfo(stock, line) {
  if (!stock) return `<small class="stock-info stock-info--warn">Inventario no disponible.</small>`;
  if (!stock.found) return `<small class="stock-info stock-info--warn">Código ${escapeHtml(line.code)} no existe en el inventario.</small>`;
  const others = stock.others.map((item) => `${escapeHtml(item.warehouse)}: ${item.qty}`).join(" · ");
  const tone = stock.own <= 0 ? "stock-info--bad" : stock.own < line.requested ? "stock-info--warn" : "stock-info--ok";
  return `<small class="stock-info ${tone}">Stock ${escapeHtml(stock.warehouse || "sin bodega en NV")}: <b>${stock.own}</b> ${escapeHtml(line.unit)}${others ? ` · Otras bodegas → ${others}` : ""}</small>`;
}

export function badge(value = "—", tone = "") {
  const status = String(value).toLowerCase();
  let stateTone = tone;
  if (!stateTone) {
    if (["activo", "disponible", "validada", "completa", "resuelto", "cerrada", "incorporada", "confirmado"].some((item) => status.includes(item))) stateTone = "positive";
    else if (["pendiente", "preparación", "parcial", "abierto", "revisión", "en seguimiento"].some((item) => status.includes(item))) stateTone = "warning";
    else if (["sin disponibilidad", "mantenimiento", "no recepcionada", "observada", "error"].some((item) => status.includes(item))) stateTone = "danger";
    else stateTone = "neutral";
  }
  return `<span class="badge badge--${stateTone}">${escapeHtml(value)}</span>`;
}

export function pageHeading(eyebrow, title, description, actions = "") {
  return `
    <div class="page-heading">
      <div>
        <div class="eyebrow">${escapeHtml(eyebrow)}</div>
        <h1>${escapeHtml(title)}</h1>
        <p>${escapeHtml(description)}</p>
      </div>
      ${actions ? `<div class="page-actions">${actions}</div>` : ""}
    </div>
  `;
}

export function searchBar(placeholder = "Buscar en esta vista") {
  return `<label class="search-control"><span class="sr-only">${escapeHtml(placeholder)}</span><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"></circle><path d="m16 16 4 4"></path></svg><input type="search" data-search-table placeholder="${escapeHtml(placeholder)}"></label>`;
}

export function emptyState(title, message) {
  return `<div class="empty-state"><span class="empty-state__icon">—</span><strong>${escapeHtml(title)}</strong><p>${escapeHtml(message)}</p></div>`;
}

export function metricCard(label, value, note, icon) {
  return `
    <article class="metric-card">
      <div class="metric-card__top"><span>${escapeHtml(label)}</span><span class="metric-card__icon">${icon}</span></div>
      <strong>${escapeHtml(value)}</strong>
      <small>${escapeHtml(note)}</small>
    </article>
  `;
}

export function sectionHeader(title, subtitle = "", action = "") {
  return `
    <div class="section-header">
      <div><h2>${escapeHtml(title)}</h2>${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ""}</div>
      ${action}
    </div>
  `;
}

export function dataTable(headers, rows, emptyMessage = "No hay registros para mostrar.") {
  if (!rows.length) return emptyState("Sin resultados", emptyMessage);
  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr>${headers.map((header) => /^acci/i.test(header) ? `<th scope="col">${escapeHtml(header)}</th>` : `<th scope="col" class="sortable" data-sort tabindex="0" title="Ordenar">${escapeHtml(header)}</th>`).join("")}</tr></thead>
        <tbody>${rows.join("")}</tbody>
      </table>
    </div>
  `;
}

export function notice(title, text, tone = "info") {
  const symbol = tone === "warning" ? "!" : tone === "success" ? "✓" : "i";
  return `<aside class="notice notice--${tone}"><span class="notice__symbol">${symbol}</span><div><strong>${escapeHtml(title)}</strong><p>${escapeHtml(text)}</p></div></aside>`;
}

export function formatDate(value = "") {
  if (!value) return "—";
  if (value.includes(" ")) return escapeHtml(value);
  const date = new Date(`${value}T12:00:00`);
  return new Intl.DateTimeFormat("es-CL", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

export function button(label, action, style = "secondary", extra = "") {
  return `<button type="button" class="button button--${style}" data-action="${escapeHtml(action)}" ${extra}>${escapeHtml(label)}</button>`;
}
