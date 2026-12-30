import { getState, getCommitmentVsStock, getNoteFollowUp, getCommercialSalesNotes, getCommercialRequests } from "../data/store.js";
import { badge, dataTable, escapeHtml, metricCard, pageHeading, sectionHeader } from "../components/ui.js";
import { icon } from "../components/layout.js";

const clp = (value) => new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 }).format(value);
const qty = (value) => Number(value || 0).toLocaleString("es-CL", { maximumFractionDigits: 2 });
const pct = (part, total) => (total ? `${Math.round((part / total) * 100)}%` : "—");
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export const UNMANAGED_DAYS = 7;

// Fechas de comentarios: "20 nov 2026, 14:30" (navegador es-CL) o "20-11-2026 14:30" (API).
export function parseLabelDate(text) {
  const match = String(text || "").toLowerCase().match(/(\d{1,2})[\s.\-/]+([a-z]{3})[a-z.]*[\s.\-/]+(\d{4}),?\s+(\d{1,2}):(\d{2})|(\d{1,2})-(\d{1,2})-(\d{4})\s+(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const [day, month, year, hour, minute] = match[1]
    ? [match[1], MONTHS.indexOf(match[2]), match[3], match[4], match[5]]
    : [match[6], Number(match[7]) - 1, match[8], match[9], match[10]];
  if (month < 0) return null;
  const date = new Date(Number(year), month, Number(day), Number(hour), Number(minute));
  return Number.isNaN(date.getTime()) ? null : date;
}

const isActiveAccount = (user) => user.active === true || Number(user.active) === 1;
const accountName = (user) => user.fullName || user.full_name || user.email || user.username || String(user.id);
const ACTIVE_REQUEST = (status) => !["Anulada", "Guía incorporada"].includes(status);

/** Indicadores de Gerencia Comercial; puro para poder probarlo sin DOM. */
export function commercialManagementData({ notes, requests, guides, followUpFor, adminUsers, commitment, today = new Date() }) {
  const day0 = new Date(today);
  day0.setHours(0, 0, 0, 0);
  const noteById = new Map(notes.map((note) => [note.id, note]));
  const sellerKey = (code, name) => (Number.isInteger(Number(code)) && code !== null && code !== undefined && code !== "" ? `#${Number(code)}` : `n:${name || "Sin vendedor"}`);
  const sellers = new Map();
  const seller = (code, name) => {
    const key = sellerKey(code, name);
    if (!sellers.has(key)) sellers.set(key, {
      key, sellerCode: Number.isInteger(Number(code)) && code !== null && code !== "" ? Number(code) : null, seller: name || "Sin vendedor",
      notes: 0, amount: 0, unmanaged: 0, requests: 0, toValidate: 0, returned: 0, planned: 0, guided: 0, cancelled: 0,
      delivered: 0, partial: 0, notReceived: 0, responseHours: [],
    });
    const entry = sellers.get(key);
    if (name && entry.seller === "Sin vendedor") entry.seller = name;
    return entry;
  };

  const requestedNotes = new Set(requests.map((request) => request.nvId));
  const alerts = [];
  for (const note of notes) {
    const amount = (note.lines || []).reduce((sum, line) => sum + (Number(line.pendingAmount) || 0), 0);
    const entry = seller(note.sellerCode, note.seller);
    entry.notes += 1;
    entry.amount += amount;
    const issued = note.issueDate ? new Date(`${note.issueDate}T00:00:00`) : null;
    const days = issued && !Number.isNaN(issued.getTime()) ? Math.max(0, Math.floor((day0 - issued) / DAY_MS)) : null;
    if (!requestedNotes.has(note.id) && !followUpFor(note.id)) {
      if (days === null || days >= UNMANAGED_DAYS) {
        entry.unmanaged += 1;
        alerts.push({ note, days, amount });
      }
    }
  }

  const guideById = new Map(guides.map((guide) => [guide.id, guide]));
  const returnedNow = [];
  const statusCounts = new Map();
  const allResponseHours = [];
  let returnsTotal = 0;
  for (const request of requests) {
    const note = noteById.get(request.nvId);
    const entry = seller(request.sellerCode ?? note?.sellerCode, note?.seller || request.seller);
    entry.requests += 1;
    statusCounts.set(request.status, (statusCounts.get(request.status) || 0) + 1);
    if (request.status === "Pendiente de validación") entry.toValidate += 1;
    if (request.status === "Devuelta a Comercial") entry.returned += 1;
    if (request.status === "Anulada") entry.cancelled += 1;
    if (request.planId && ACTIVE_REQUEST(request.status)) entry.planned += 1;
    const guide = request.guideId ? guideById.get(request.guideId) : null;
    if (guide) {
      const result = guide.delivery?.result;
      if (result === "Completa") entry.delivered += 1;
      else if (result === "Parcial") entry.partial += 1;
      else if (result === "No recepcionada") entry.notReceived += 1;
      else entry.guided += 1;
    }
    returnsTotal += (request.returns || []).length;

    // Tiempo de respuesta comercial: desde cada devolución de Logística hasta el siguiente reenvío o anulación.
    const comments = request.comments || [];
    comments.forEach((comment, index) => {
      if (comment.kind !== "Devolución") return;
      const reply = comments.slice(index + 1).find((item) => item.area === "Comercial");
      const from = parseLabelDate(comment.date);
      const to = reply ? parseLabelDate(reply.date) : null;
      if (from && to && to >= from) {
        const hours = (to - from) / HOUR_MS;
        entry.responseHours.push(hours);
        allResponseHours.push(hours);
      }
    });
    if (request.status === "Devuelta a Comercial") {
      const lastReturn = [...comments].reverse().find((item) => item.kind === "Devolución");
      const since = parseLabelDate(lastReturn?.date || (request.returns || []).at(-1)?.date);
      returnedNow.push({
        request,
        seller: entry.seller,
        comment: lastReturn?.text || (request.returns || []).at(-1)?.comment || "",
        waitingHours: since ? Math.max(0, (today - since) / HOUR_MS) : null,
      });
    }
  }

  const average = (list) => (list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null);
  const sellerRows = [...sellers.values()]
    .map((entry) => ({ ...entry, avgResponseHours: average(entry.responseHours) }))
    .sort((a, b) => b.amount - a.amount || b.requests - a.requests);

  const sellerByCode = new Map(sellerRows.filter((row) => row.sellerCode !== null).map((row) => [row.sellerCode, row]));
  const accountsById = new Map(adminUsers.map((user) => [String(user.id), user]));
  const workload = adminUsers
    .filter((user) => user.role === "Administrativo" && isActiveAccount(user))
    .map((user) => {
      const portfolio = (user.portfolio || []).map((id) => accountsById.get(String(id))).filter(Boolean);
      const rows = portfolio.flatMap((account) => [account.sellerCode ?? account.seller_code, ...(account.extraSellerCodes || [])]).map((code) => sellerByCode.get(Number(code))).filter(Boolean);
      const sum = (field) => rows.reduce((total, row) => total + row[field], 0);
      return {
        name: accountName(user),
        sellers: portfolio.map(accountName),
        notes: sum("notes"), amount: sum("amount"), activeRequests: sum("toValidate") + sum("returned") + sum("planned"),
        returned: sum("returned"), unmanaged: sum("unmanaged"),
      };
    })
    .sort((a, b) => b.amount - a.amount);

  const coverage = { stock: 0, transit: 0, short: 0, unknown: 0 };
  const shortages = [];
  for (const row of commitment) {
    if (row.balance === null || row.balance === undefined) coverage.unknown += 1;
    else if (row.balance >= 0) coverage.stock += 1;
    else if (row.projected >= 0) coverage.transit += 1;
    else {
      coverage.short += 1;
      shortages.push(row);
    }
  }
  shortages.sort((a, b) => a.projected - b.projected);

  const deliveries = sellerRows.reduce((total, row) => ({
    planned: total.planned + row.planned, guided: total.guided + row.guided, delivered: total.delivered + row.delivered,
    partial: total.partial + row.partial, notReceived: total.notReceived + row.notReceived,
  }), { planned: 0, guided: 0, delivered: 0, partial: 0, notReceived: 0 });

  return {
    totals: {
      notes: notes.length,
      amount: sellerRows.reduce((sum, row) => sum + row.amount, 0),
      requests: requests.length,
      returned: returnedNow.length,
      returnsTotal,
      avgResponseHours: average(allResponseHours),
      unmanaged: alerts.length,
      unmanagedAmount: alerts.reduce((sum, alert) => sum + alert.amount, 0),
    },
    sellers: sellerRows,
    statusCounts: [...statusCounts.entries()].sort((a, b) => b[1] - a[1]),
    returnedNow: returnedNow.sort((a, b) => (b.waitingHours ?? 0) - (a.waitingHours ?? 0)),
    workload,
    alerts: alerts.sort((a, b) => (b.days ?? 0) - (a.days ?? 0) || b.amount - a.amount),
    coverage,
    shortages,
    deliveries,
  };
}

const hoursLabel = (hours) => (hours === null || hours === undefined ? "—" : hours < 48 ? `${Math.round(hours)} h` : `${Math.round(hours / 24)} días`);

export function renderCommercialManagement() {
  const state = getState();
  const data = commercialManagementData({
    notes: getCommercialSalesNotes(),
    requests: getCommercialRequests(),
    guides: state.guides || [],
    followUpFor: getNoteFollowUp,
    adminUsers: state.adminUsers || [],
    commitment: getCommitmentVsStock(),
  });
  const { totals, deliveries, coverage } = data;
  const deliveredTotal = deliveries.delivered + deliveries.partial + deliveries.notReceived;
  const inProgress = deliveries.planned;

  const sellerRows = data.sellers.map((row) => `<tr>
    <td><span class="table-primary">${escapeHtml(row.seller)}</span>${row.sellerCode !== null ? `<small class="cell-subtitle">Vendedor ${row.sellerCode}</small>` : ""}</td>
    <td>${row.notes}</td><td>${clp(row.amount)}</td><td>${row.requests}</td><td>${row.toValidate}</td>
    <td>${row.returned ? badge(String(row.returned), "warning") : "0"}</td><td>${row.planned}</td>
    <td>${row.delivered}${row.partial || row.notReceived ? ` <small class="muted">(+${row.partial} parc. · ${row.notReceived} no recep.)</small>` : ""}</td>
    <td>${row.unmanaged ? badge(String(row.unmanaged), "danger") : "0"}</td><td>${hoursLabel(row.avgResponseHours)}</td>
  </tr>`);
  const statusList = data.statusCounts.map(([status, count]) => `<div class="queue-item"><span class="queue-label"><strong>${escapeHtml(status)}</strong><small>${pct(count, totals.requests)} del total</small></span><b>${String(count).padStart(2, "0")}</b></div>`).join("");
  const returnedRows = data.returnedNow.map((item) => `<tr>
    <td><button class="link-button" data-action="view-request" data-id="${escapeHtml(item.request.id)}">${escapeHtml(item.request.id)}</button><small class="cell-subtitle">${escapeHtml(item.request.nvId || "")}</small></td>
    <td>${escapeHtml(item.request.client || "—")}</td><td>${escapeHtml(item.seller)}</td><td>${escapeHtml(item.comment || "—")}</td>
    <td>${item.waitingHours !== null && item.waitingHours >= 48 ? badge(hoursLabel(item.waitingHours), "danger") : hoursLabel(item.waitingHours)}</td>
  </tr>`);
  const workloadRows = data.workload.map((row) => `<tr>
    <td><span class="table-primary">${escapeHtml(row.name)}</span><small class="cell-subtitle">${row.sellers.length ? escapeHtml(row.sellers.join(", ")) : "Sin cartera"}</small></td>
    <td>${row.sellers.length}</td><td>${row.notes}</td><td>${clp(row.amount)}</td><td>${row.activeRequests}</td><td>${row.returned}</td><td>${row.unmanaged}</td>
  </tr>`);
  const alertRows = data.alerts.slice(0, 15).map((alert) => `<tr>
    <td><button class="link-button" data-action="view-sales-note" data-id="${escapeHtml(alert.note.id)}">${escapeHtml(alert.note.id)}</button></td>
    <td>${escapeHtml(alert.note.client || "—")}</td><td>${escapeHtml(alert.note.seller || "—")}</td>
    <td>${alert.days === null ? "—" : `${alert.days} días`}</td><td>${clp(alert.amount)}</td>
  </tr>`);
  const shortageRows = data.shortages.slice(0, 10).map((row) => `<tr>
    <td><span class="table-primary">${escapeHtml(row.product || row.code)}</span><small class="cell-subtitle">${escapeHtml(row.code)}</small></td>
    <td>${row.noteCount}</td><td>${qty(row.committed)} ${escapeHtml(row.unit || "")}</td><td>${qty(row.stockTotal)}</td><td>${qty(row.inTransit)}</td>
    <td>${badge(qty(row.projected), "danger")}</td>
  </tr>`);
  const usersNote = state.adminUsersStatus === "ready" ? "Cuentas Administrativo activas." : "Cargando cuentas…";

  return `
    ${pageHeading("Gerencia Comercial", "Panel de gestión comercial", "Seguimiento del equipo Comercial y Administrativo: cartera, solicitudes, devoluciones, cobertura y entregas.",
      `<div class="table-actions"><button type="button" class="button button--secondary" data-route="commercial-requests">Solicitudes comerciales</button><button type="button" class="button button--secondary" data-route="users">Equipo</button></div>`)}
    <section class="panel">
      <div class="metric-grid">
        ${metricCard("NV pendientes", String(totals.notes), clp(totals.amount), icon("request"))}
        ${metricCard("Solicitudes comerciales", String(totals.requests), `${data.statusCounts.find(([status]) => status === "Pendiente de validación")?.[1] || 0} por validar en Logística`, icon("check"))}
        ${metricCard("Devueltas a Comercial", String(totals.returned), `Respuesta promedio ${hoursLabel(totals.avgResponseHours)} · ${totals.returnsTotal} devoluciones históricas`, icon("alert"))}
        ${metricCard("NV sin gestión", String(totals.unmanaged), `${clp(totals.unmanagedAmount)} · ${UNMANAGED_DAYS}+ días sin solicitud ni seguimiento`, icon("alert"))}
        ${metricCard("Cobertura de materiales", `${coverage.stock + coverage.transit}/${coverage.stock + coverage.transit + coverage.short}`, `${coverage.transit} cubiertos con tránsito/OC · ${coverage.short} sin cobertura`, icon("guide"))}
        ${metricCard("Entregas", `${deliveries.delivered}/${inProgress + deliveredTotal + deliveries.guided || 0}`, `${inProgress} planificadas · ${deliveries.guided} en ruta · ${deliveries.partial} parciales · ${deliveries.notReceived} no recepcionadas`, icon("truck"))}
      </div>
    </section>
    <section class="panel panel--table">
      ${sectionHeader("Desempeño por comercial", "NV pendientes, monto, solicitudes por estado, entregas y tiempo de respuesta a devoluciones.")}
      ${dataTable(["Comercial", "NV", "Monto pendiente", "Solicitudes", "Por validar", "Devueltas", "Planificadas", "Entregadas", "NV sin gestión", "Resp. promedio"], sellerRows, "Sin notas de venta ni solicitudes cargadas.")}
    </section>
    <div class="dashboard-grid">
      <section class="panel panel--table">
        ${sectionHeader("Devoluciones de Logística pendientes", "Solicitudes que esperan respuesta de Comercial; en rojo, más de 48 h.")}
        ${dataTable(["Solicitud / NV", "Cliente", "Comercial", "Motivo de Logística", "Esperando"], returnedRows, "No hay solicitudes devueltas pendientes.")}
      </section>
      <section class="panel queue-panel">
        ${sectionHeader("Solicitudes por estado", "Todas las solicitudes comerciales.")}
        <div class="queue-list">${statusList || '<p class="muted">Aún no hay solicitudes comerciales.</p>'}</div>
      </section>
    </div>
    <section class="panel panel--table">
      ${sectionHeader("Carga de trabajo por Administrativo", usersNote)}
      ${dataTable(["Administrativo / cartera", "Comerciales", "NV", "Monto pendiente", "Solicitudes activas", "Devueltas", "NV sin gestión"], workloadRows, state.adminUsersStatus === "ready" ? "No hay cuentas Administrativo activas." : "Cargando cuentas…")}
    </section>
    <section class="panel panel--table">
      ${sectionHeader("Alertas: NV sin solicitud ni seguimiento", `${data.alerts.length} NV con ${UNMANAGED_DAYS} o más días sin gestión; se muestran las 15 más antiguas.`)}
      ${dataTable(["NV", "Cliente", "Comercial", "Antigüedad", "Monto pendiente"], alertRows, "Todas las NV tienen solicitud o seguimiento.")}
    </section>
    <section class="panel panel--table">
      ${sectionHeader("Materiales sin cobertura", `Stock + tránsito/OC no alcanzan a cubrir lo comprometido en NV pendientes.${coverage.unknown ? ` ${coverage.unknown} códigos sin dato de stock.` : ""}`)}
      ${dataTable(["Material", "NV", "Comprometido", "Stock", "Tránsito / OC", "Proyectado"], shortageRows, "Todos los materiales comprometidos tienen cobertura.")}
    </section>
  `;
}
