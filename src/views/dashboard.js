import { getState, canPlanRequest, getCommitmentVsStock, getNoteFollowUp, getCommercialSalesNotes, getCommercialRequests } from "../data/store.js";
import { isReportStale } from "../data/report-freshness.js";
import { badge, button, dataTable, metricCard, pageHeading, sectionHeader } from "../components/ui.js";
import { icon } from "../components/layout.js";
import { pendingOcValue, renderCommitmentPanel } from "./procurement.js";
import { escapeHtml, formatDate } from "../components/ui.js";

const clp = (value) => new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 }).format(value);
const qty = (value) => Number(value || 0).toLocaleString("es-CL", { maximumFractionDigits: 2 });
const pct = (part, total) => (total ? `${((part / total) * 100).toLocaleString("es-CL", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%` : "—");
const DAY_MS = 24 * 60 * 60 * 1000;

function sourceStatus(label, source, detail) {
  if (source.status === "loading") return `<div class="queue-item"><span class="queue-label"><strong>${label}</strong><small>Cargando…</small></span>${badge("Cargando", "warning")}</div>`;
  if (source.status !== "ok" || !source.meta) return `<div class="queue-item"><span class="queue-label"><strong>${label}</strong><small>${escapeHtml(source.error || "Sin datos")}</small></span>${badge("No disponible", "danger")}</div>`;
  const when = source.meta.fileModified ? new Date(source.meta.fileModified) : null;
  const fresh = when && !isReportStale(source.meta);
  return `<div class="queue-item"><span class="queue-label"><strong>${label}</strong><small>${source.meta.importId ? `Carga #${source.meta.importId} · ` : ""}exportado ${when ? escapeHtml(when.toLocaleString("es-CL")) : "—"}${detail ? ` · ${escapeHtml(detail)}` : ""}</small></span>${badge(fresh ? "Al día" : "Desactualizado", fresh ? "positive" : "warning")}</div>`;
}

const AGING_BUCKETS = [
  { label: "0 – 30 días", min: 0, max: 30 },
  { label: "31 – 60 días", min: 31, max: 60 },
  { label: "61 – 90 días", min: 61, max: 90 },
  { label: "Más de 90 días", min: 91, max: Infinity },
];

function agingNotes(notes) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const rows = [];
  for (const note of notes) {
    const issued = note.issueDate ? new Date(`${note.issueDate}T00:00:00`) : null;
    if (!issued || Number.isNaN(issued.getTime())) continue;
    const days = Math.max(0, Math.floor((today - issued) / DAY_MS));
    const bucket = AGING_BUCKETS.findIndex((entry) => days >= entry.min && days <= entry.max);
    const lines = note.lines || [];
    rows.push({ note, days, bucket, lines: lines.length, amount: lines.reduce((sum, line) => sum + (line.pendingAmount || 0), 0) });
  }
  return rows.sort((a, b) => b.days - a.days || b.amount - a.amount);
}

function agingSelection(bucketId, seller = "") {
  const all = bucketId === "all";
  const index = Number(bucketId);
  const rows = agingNotes(getState().salesNotes || []).filter((row) => all || row.bucket === index);
  return {
    label: all ? "Todas las antigüedades" : AGING_BUCKETS[index]?.label || "",
    rows,
    filtered: seller ? rows.filter((row) => (row.note.seller || "Sin vendedor") === seller) : rows,
  };
}

export function agingTitle(bucketId) {
  return `NV pendientes · ${agingSelection(bucketId).label}`;
}

export function renderAgingDetail(bucketId) {
  const { rows } = agingSelection(bucketId);
  const sellers = new Map();
  for (const row of rows) {
    const name = row.note.seller || "Sin vendedor";
    const entry = sellers.get(name) || { name, notes: 0, amount: 0, oldest: 0 };
    entry.notes += 1;
    entry.amount += row.amount;
    entry.oldest = Math.max(entry.oldest, row.days);
    sellers.set(name, entry);
  }
  const sellerList = [...sellers.values()].sort((a, b) => b.oldest - a.oldest || b.amount - a.amount);
  const total = rows.reduce((sum, row) => sum + row.amount, 0);
  const sellerRows = sellerList.map((entry) => `<tr>
    <td><span class="table-primary">${escapeHtml(entry.name)}</span></td><td>${entry.notes}</td><td>${entry.oldest} días</td><td>${clp(entry.amount)}</td><td>${pct(entry.amount, total)}</td>
  </tr>`);
  const noteRows = rows.map(({ note, days, lines, amount }) => {
    const follow = getNoteFollowUp(note.id);
    return `<tr data-search-row data-seller="${escapeHtml((note.seller || "Sin vendedor").toLowerCase())}">
    <td><span class="table-primary">${escapeHtml(note.id)}</span><small class="cell-subtitle">${escapeHtml(note.date || note.issueDate)}</small></td>
    <td>${badge(`${days} días`, days > 90 ? "danger" : days > 60 ? "warning" : "")}</td>
    <td>${escapeHtml(note.seller || "Sin vendedor")}</td>
    <td>${escapeHtml(note.client)}<small class="cell-subtitle">${escapeHtml(note.clientRut || "")}</small></td>
    <td>${note.purchaseOrder ? escapeHtml(note.purchaseOrder) : "—"}</td>
    <td>${lines}</td><td>${clp(amount)}</td>
    <td>${follow ? `${follow.nextDelivery ? escapeHtml(formatDate(follow.nextDelivery)) : "Sin fecha"}<small class="cell-subtitle cell-ellipsis" title="${escapeHtml(follow.comment)}">${escapeHtml(follow.comment)}</small>` : '<span class="muted">Sin seguimiento</span>'}</td>
  </tr>`;
  });
  return `
    <section class="panel panel--table">
      ${sectionHeader("Resumen por vendedor", `${rows.length} NV · ${clp(total)} pendiente. Ordenado por la NV más antigua de cada vendedor.`)}
      ${dataTable(["Vendedor", "NV", "Más antigua", "Monto pendiente", "% del tramo"], sellerRows, "No hay NV en este tramo.")}
    </section>
    <section class="panel panel--table">
      ${sectionHeader("NV de la más antigua a la más reciente", "", `<div class="table-actions">
        <select data-filter-seller-exact aria-label="Filtrar por vendedor"><option value="">Todos los vendedores</option>${sellerList.map((entry) => `<option value="${escapeHtml(entry.name.toLowerCase())}">${escapeHtml(entry.name)} (${entry.notes})</option>`).join("")}</select>
        <span class="muted" data-visible-count>${rows.length} de ${rows.length}</span>
        <button type="button" class="button button--secondary" data-action="export-aging" data-id="${escapeHtml(String(bucketId))}">Exportar a Excel</button>
      </div>`)}
      ${dataTable(["NV / Emisión", "Antigüedad", "Vendedor", "Cliente / RUT", "N° Ord. compra", "Líneas", "Monto pendiente", "Seguimiento"], noteRows, "No hay NV en este tramo.")}
    </section>`;
}

// CSV con «;» y BOM para que Excel en configuración regional chilena lo abra en columnas con tildes correctas.
export function agingCsv(bucketId, sellerLower = "") {
  const { label, rows } = agingSelection(bucketId);
  const selected = sellerLower ? rows.filter((row) => (row.note.seller || "Sin vendedor").toLowerCase() === sellerLower) : rows;
  const cell = (value) => {
    const text = String(value ?? "");
    return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const header = ["Vendedor", "NV", "Fecha emisión", "Días", "Cliente", "RUT", "N° Ord. compra", "Líneas pendientes", "Monto pendiente", "Próxima entrega", "Último comentario", "Comentado por"];
  const body = selected.map(({ note, days, lines, amount }) => {
    const follow = getNoteFollowUp(note.id);
    return [note.seller || "Sin vendedor", note.id, note.issueDate, days, note.client, note.clientRut || "", note.purchaseOrder || "", lines, Math.round(amount), follow?.nextDelivery || "", follow?.comment || "", follow?.user || ""];
  });
  const csv = "\uFEFF" + [header, ...body].map((row) => row.map(cell).join(";")).join("\r\n");
  const slug = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "");
  const filename = `NV_pendientes_${slug(label)}${sellerLower ? `_${slug(sellerLower)}` : ""}_${new Date().toISOString().slice(0, 10)}.csv`;
  return { csv, filename, count: body.length };
}

function summarizePendingOc(lines) {
  const supplierTotals = new Map();
  for (const line of lines) {
    const entry = supplierTotals.get(line.supplier) || { supplier: line.supplier, orders: new Set(), pending: 0, amount: 0 };
    entry.orders.add(line.oc);
    entry.pending += Number(line.pending) || 0;
    entry.amount += pendingOcValue(line);
    supplierTotals.set(line.supplier, entry);
  }
  const suppliers = [...supplierTotals.values()];
  const total = suppliers.reduce((sum, entry) => sum + entry.amount, 0);
  return { suppliers: suppliers.sort((a, b) => b.amount - a.amount), total };
}

// Cruce gerencial de los tres informes de Compudata importados en MySQL VGV: NV pendientes, inventario y OC en tránsito.
function managementSummary(state) {
  const notes = state.salesNotes || [];
  const salesReady = state.salesSource?.status === "ok";
  const ocReady = state.oc.status === "ok";
  const stockReady = state.stock.status === "ok";

  const noteAmount = (note) => (note.lines || []).reduce((sum, line) => sum + (line.pendingAmount || 0), 0);
  const pendingTotal = notes.reduce((sum, note) => sum + noteAmount(note), 0);
  const clients = new Map();
  for (const note of notes) {
    const key = note.clientRut || note.client;
    const entry = clients.get(key) || { client: note.client, rut: note.clientRut, notes: 0, amount: 0 };
    entry.notes += 1;
    entry.amount += noteAmount(note);
    clients.set(key, entry);
  }
  const clientRows = [...clients.values()].sort((a, b) => b.amount - a.amount).slice(0, 5).map((entry) => `<tr>
    <td>${escapeHtml(entry.client)}<small class="cell-subtitle">${escapeHtml(entry.rut || "")}</small></td><td>${entry.notes}</td><td>${clp(entry.amount)}</td>
    <td>${pct(entry.amount, pendingTotal)}</td>
  </tr>`);

  const buckets = AGING_BUCKETS.map((entry) => ({ ...entry, notes: 0, amount: 0 }));
  for (const row of agingNotes(notes)) {
    const bucket = buckets[row.bucket];
    bucket.notes += 1;
    bucket.amount += row.amount;
  }
  const agingRows = buckets.map((entry, index) => `<tr class="row-clickable" data-action="view-aging" data-id="${index}" title="Ver NV por vendedor">
    <td><span class="table-primary">${entry.label}</span></td><td>${entry.notes}</td><td>${clp(entry.amount)}</td>
    <td>${pct(entry.amount, pendingTotal)}</td></tr>`);

  const ocLines = ocReady ? state.oc.lines : [];
  const { suppliers, total: ocTotal } = summarizePendingOc(ocLines);
  const ocCount = new Set(ocLines.map((line) => line.oc)).size;
  const supplierRows = suppliers.slice(0, 5).map((entry) => `<tr>
    <td>${escapeHtml(entry.supplier)}</td><td>${entry.orders.size}</td><td>${clp(entry.amount)}</td>
    <td>${pct(entry.amount, ocTotal)}</td>
  </tr>`);

  const items = stockReady ? Object.values(state.stock.items) : [];
  const warehouses = new Map();
  for (const item of items) {
    for (const [warehouse, value] of Object.entries(item.stock)) {
      const entry = warehouses.get(warehouse) || { products: 0, negative: 0 };
      if (value > 0) entry.products += 1;
      if (value < 0) entry.negative += 1;
      warehouses.set(warehouse, entry);
    }
  }
  const withStock = items.filter((item) => Object.values(item.stock).some((value) => value > 0)).length;
  const negativeCount = items.filter((item) => Object.values(item.stock).some((value) => value < 0)).length;

  const coverage = getCommitmentVsStock();
  const covered = coverage.filter((row) => row.balance != null && row.balance >= 0).length;
  const coveredWithOc = coverage.filter((row) => row.balance != null && row.balance < 0 && row.projected >= 0).length;
  const deficit = coverage.filter((row) => row.projected != null && row.projected < 0);
  const noStock = coverage.filter((row) => row.balance == null).length;
  const deficitRows = [...deficit].sort((a, b) => a.projected - b.projected).slice(0, 8).map((row) => `<tr class="row-clickable" data-action="view-commitment" data-id="${escapeHtml(row.code)}" title="Ver Notas de Venta asociadas">
    <td><span class="table-primary">${escapeHtml(row.product)}</span><small class="cell-subtitle">${escapeHtml(row.code)} · ${row.noteCount} NV</small></td>
    <td>${qty(row.committed)} ${escapeHtml(row.unit)}</td><td>${qty(row.stockTotal)}</td><td>${row.inTransit ? qty(row.inTransit) : "—"}</td>
    <td>${badge(`Faltan ${qty(Math.abs(row.projected))}`, "danger")}</td>
  </tr>`);

  const sellerDetails = new Map();
  for (const note of notes) {
    const seller = note.seller || "Sin vendedor";
    const entry = sellerDetails.get(seller) || { seller, notes: [], lines: 0, amount: 0, clients: new Set(), oldest: 0 };
    const issued = note.issueDate ? new Date(`${note.issueDate}T00:00:00`) : null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days = issued && !Number.isNaN(issued.getTime())
      ? Math.max(0, Math.floor((today - issued) / DAY_MS))
      : 0;
    const amount = (note.lines || []).reduce((sum, line) => sum + (Number(line.pendingAmount) || 0), 0);
    entry.notes.push({
      id: note.id,
      client: note.client || "Sin cliente",
      date: note.issueDate || note.date || "",
      lines: note.lines?.length || 0,
      amount,
    });
    entry.lines += note.lines?.length || 0;
    entry.amount += amount;
    entry.clients.add(note.clientRut || note.client || "Sin cliente");
    entry.oldest = Math.max(entry.oldest, days);
    sellerDetails.set(seller, entry);
  }
  const sellerDetailRows = [...sellerDetails.values()]
    .sort((a, b) => b.amount - a.amount)
    .map((entry, index) => {
      const nvDetailRows = entry.notes.map((note) => `<tr>
        <td><span class="table-primary">${escapeHtml(note.id)}</span></td>
        <td>${escapeHtml(note.client)}</td>
        <td>${note.lines}</td>
        <td>${clp(note.amount)}</td>
        <td>${note.date ? escapeHtml(formatDate(note.date)) : "Sin fecha"}</td>
      </tr>`).join("");
      return `<tr class="row-clickable seller-note-row" data-action="toggle-seller-notes" data-id="${index}" aria-expanded="false" data-search-row>
        <td><span class="sales-note-toggle" aria-hidden="true">›</span><span class="table-primary">${escapeHtml(entry.seller)}</span></td>
        <td>${entry.notes.length}</td>
        <td>${entry.clients.size}</td>
        <td>${entry.lines}</td>
        <td>${clp(entry.amount)}</td>
        <td>${entry.oldest ? `${entry.oldest} días` : "Sin fecha"}</td>
      </tr><tr class="seller-note-detail" data-detail-for="${index}" hidden>
        <td colspan="6"><div class="seller-note-detail__content"><div class="sales-note-detail__header"><strong>Notas de venta pendientes</strong><span>${entry.notes.length} NV</span></div><div class="table-wrap"><table class="data-table sales-note-lines"><thead><tr><th>NV</th><th>Cliente</th><th>Líneas</th><th>Monto pendiente</th><th>Emisión</th></tr></thead><tbody>${nvDetailRows}</tbody></table></div></div></td>
      </tr>`;
    });

  return `
    <section class="panel">
      ${sectionHeader("Resumen gerencial · Compudata", "Cruce de NV pendientes, inventario por bodega y OC en tránsito importados desde Compudata.", `<button class="text-action" data-route="supply-requests">Ir a Abastecimiento <span>→</span></button>`)}
      <div class="metric-grid">
        ${metricCard("Pendiente por despachar", salesReady ? clp(pendingTotal) : "—", salesReady ? `${notes.length} NV · ${clients.size} clientes` : "NV no disponibles", icon("request"))}
        ${metricCard("Comprometido con proveedores", ocReady ? clp(ocTotal) : "—", ocReady ? `${suppliers.length} proveedores · ${ocCount} OC en tránsito` : "OC no disponibles", icon("truck"))}
        ${metricCard("Productos con stock", stockReady ? qty(withStock) : "—", stockReady ? `${warehouses.size} bodegas · ${negativeCount} con stock negativo` : "Inventario no disponible", icon("guide"))}
        ${metricCard("Productos NV cubiertos", coverage.length ? `${covered}/${coverage.length}` : "—", `${coveredWithOc} se cubren con OC · ${noStock} sin inventario`, icon("check"))}
        ${metricCard("Productos en déficit", String(deficit.length).padStart(2, "0"), "No alcanzan ni con stock + OC en tránsito", icon("alert"))}
      </div>
      <div class="dashboard-grid">
        <section class="panel panel--table">
          ${sectionHeader("Antigüedad de NV pendientes", "Por fecha de emisión. Haz clic en un tramo para ver las NV por vendedor y exportarlas.", salesReady ? `<button class="text-action" data-action="view-aging" data-id="all">Ver todas <span>→</span></button>` : "")}
          ${dataTable(["Antigüedad", "NV", "Monto pendiente", "% del total"], salesReady ? agingRows : [], "NV no disponibles.")}
        </section>
        <section class="panel queue-panel">
          ${sectionHeader("Vigencia de los datos", "Exportaciones del robot de Compudata.")}
          <div class="queue-list">
            ${sourceStatus("NV pendientes", state.salesSource || { status: "loading" }, salesReady ? `${notes.length} NV` : "")}
            ${sourceStatus("Inventario por bodega", state.stock, stockReady ? `${items.length} productos` : "")}
            ${sourceStatus("OC en tránsito", state.oc, ocReady ? `${ocCount} OC` : "")}
          </div>
        </section>
      </div>
      <div class="dashboard-grid dashboard-grid--even">
        <section class="panel panel--table">
          ${sectionHeader("Principales clientes", "Top 5 por monto pendiente de despacho.", `<button class="text-action" data-route="commercial-requests">Ver NV <span>→</span></button>`)}
          ${dataTable(["Cliente", "NV", "Monto pendiente", "% del total"], clientRows, "NV no disponibles.")}
        </section>
        <section class="panel panel--table">
          ${sectionHeader("Principales proveedores", "Top 5 por monto comprometido en OC.", `<button class="text-action" data-route="supply-requests">Ver todos <span>→</span></button>`)}
          ${dataTable(["Proveedor", "OC", "Monto comprometido", "% del total"], supplierRows, "OC no disponibles.")}
        </section>
      </div>
      <section class="panel panel--table">
        ${sectionHeader("Detalle de NV pendientes por vendedor", "Todas las notas pendientes agrupadas por responsable comercial.", `<button class="text-action" data-route="commercial-requests">Ver solicitudes <span>→</span></button>`)}
        ${dataTable(["Vendedor", "NV pendientes", "Clientes", "Líneas", "Monto pendiente", "Más antigua"], sellerDetailRows, salesReady ? "No hay NV pendientes." : "NV no disponibles.")}
      </section>
      <section class="panel panel--table">
        ${sectionHeader("Productos críticos", "Mayor déficit tras sumar stock y OC en tránsito. Haz clic para ver las NV.", `<button class="text-action" data-route="supply-requests">Ver cobertura <span>→</span></button>`)}
        ${dataTable(["Producto", "Comprometido en NV", "Stock", "En tránsito (OC)", "Déficit"], deficitRows, stockReady ? "No hay productos en déficit." : "Inventario no disponible.")}
      </section>
    </section>
  `;
}

export function renderCommercialDashboard() {
  const state = getState();
  return `
    ${pageHeading(new Intl.DateTimeFormat("es-CL", { dateStyle: "full" }).format(new Date()).replace(/^./, (c) => c.toUpperCase()), "Dashboard Comercial", "Notas de venta pendientes y solicitudes comerciales.")}
    ${commercialSummary(state)}
    ${renderCommitmentPanel()}
  `;
}

function commercialSummary(state) {
  const salesNotes = getCommercialSalesNotes();
  const commercialRequests = getCommercialRequests();
  const money = (value) => new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 }).format(value);
  const lines = salesNotes.flatMap((note) => note.lines || []);
  const pendingAmount = lines.reduce((sum, line) => sum + (line.pendingAmount || 0), 0);
  const alertCount = lines.reduce((sum, line) => sum + (line.alerts?.length || 0), 0);
  const clients = new Set(salesNotes.map((note) => note.clientRut || note.client)).size;
  const notesWithRequest = new Set(commercialRequests.map((item) => item.nvId)).size;
  const awaitingValidation = commercialRequests.filter((item) => !item.validation && !["Devuelta a Comercial", "Anulada"].includes(item.status)).length;
  const returnedCount = commercialRequests.filter((item) => item.status === "Devuelta a Comercial").length;
  const readyToPlan = commercialRequests.filter(canPlanRequest).length;

  const bySeller = new Map();
  salesNotes.forEach((note) => {
    const entry = bySeller.get(note.seller) || { seller: note.seller, notes: 0, lines: 0, amount: 0, requests: 0 };
    entry.notes += 1;
    entry.lines += note.lines?.length || 0;
    entry.amount += (note.lines || []).reduce((sum, line) => sum + (line.pendingAmount || 0), 0);
    bySeller.set(note.seller, entry);
  });
  commercialRequests.forEach((request) => {
    if (bySeller.has(request.seller)) bySeller.get(request.seller).requests += 1;
  });
  const sellerRows = [...bySeller.values()].sort((a, b) => b.amount - a.amount).slice(0, 6).map((entry) => `<tr>
    <td>${escapeHtml(entry.seller)}</td><td>${entry.notes}</td><td>${entry.lines}</td><td>${money(entry.amount)}</td><td>${entry.requests}</td>
  </tr>`);

  const statusCounts = new Map();
  commercialRequests.forEach((request) => statusCounts.set(request.status, (statusCounts.get(request.status) || 0) + 1));
  const statusList = [...statusCounts.entries()].map(([status, count]) => `<div class="queue-item"><span class="queue-label"><strong>${escapeHtml(status)}</strong></span><b>${String(count).padStart(2, "0")}</b></div>`).join("");

  const recentRows = commercialRequests.slice(0, 5).map((request) => `<tr>
    <td><button class="link-button" data-action="view-request" data-id="${escapeHtml(request.id)}">${escapeHtml(request.id)}</button><small class="cell-subtitle">${escapeHtml(request.nvId)}</small></td>
    <td>${escapeHtml(request.client)}</td><td>${escapeHtml(request.seller)}</td><td>${badge(request.status)}</td>
  </tr>`);

  return `
    <section class="panel">
      ${sectionHeader("Resumen comercial", "Notas de venta pendientes y solicitudes comerciales.", `<button class="text-action" data-route="commercial-requests">Ir a Comercial <span>→</span></button>`)}
      <div class="metric-grid">
        ${metricCard("Notas de venta pendientes", String(salesNotes.length), `${clients} clientes · ${lines.length} líneas`, icon("request"))}
        ${metricCard("Monto pendiente", money(pendingAmount), "Compudata · MySQL VGV", icon("guide"))}
        ${metricCard("NV con solicitud", `${notesWithRequest}/${salesNotes.length}`, "Notas con al menos una solicitud", icon("check"))}
        ${metricCard("Solicitudes comerciales", String(commercialRequests.length).padStart(2, "0"), `${awaitingValidation} por validar · ${readyToPlan} listas para planificar${returnedCount ? ` · ${returnedCount} devueltas` : ""}`, icon("request"))}
        ${metricCard("Inconsistencias del archivo", String(alertCount).padStart(2, "0"), "Líneas con alertas a revisar", icon("alert"))}
      </div>
      <div class="dashboard-grid">
        <section class="panel panel--table">
          ${sectionHeader("Pendiente por vendedor", "Top 6 por monto pendiente.")}
          ${dataTable(["Vendedor", "NV", "Líneas", "Monto pendiente", "Solicitudes"], sellerRows, "Sin notas de venta cargadas.")}
        </section>
        <section class="panel queue-panel">
          ${sectionHeader("Solicitudes por estado", "Solicitudes comerciales registradas.")}
          <div class="queue-list">${statusList || '<p class="muted">Aún no hay solicitudes comerciales.</p>'}</div>
        </section>
      </div>
      <section class="panel panel--table">
        ${sectionHeader("Últimas solicitudes comerciales", "Las 5 más recientes.")}
        ${dataTable(["Solicitud / NV", "Cliente", "Vendedor", "Estado"], recentRows, "Aún no hay solicitudes comerciales.")}
      </section>
    </section>
  `;
}

export function renderSupplyDashboard() {
  const state = getState();
  return `
    ${pageHeading(new Intl.DateTimeFormat("es-CL", { dateStyle: "full" }).format(new Date()).replace(/^./, (c) => c.toUpperCase()), "Dashboard Abastecimiento", "Inventario, OC en tránsito y solicitudes de abastecimiento.")}
    ${supplySummary(state)}
  `;
}

function supplySummary(state) {
  const supplyRequests = state.requests.filter((item) => item.type === "Abastecimiento");
  const pendingRequests = supplyRequests.filter((item) => !item.planId);
  const stockReady = state.stock.status === "ok";
  const ocReady = state.oc.status === "ok";
  const items = stockReady ? Object.values(state.stock.items || {}) : [];
  const productsWithStock = items.filter((item) =>
    Object.values(item.stock || {}).some((quantity) => Number(quantity) > 0)
  ).length;
  const ocLines = ocReady ? (state.oc.lines || []) : [];
  const ocCount = new Set(ocLines.map((line) => line.oc)).size;
  const ocUnits = ocLines.reduce((sum, line) => sum + (Number(line.pending) || 0), 0);
  const { suppliers, total: ocTotal } = summarizePendingOc(ocLines);
  const supplierRows = suppliers
    .slice(0, 6)
    .map((entry) => `<tr>
      <td><span class="table-primary">${escapeHtml(entry.supplier || "Sin proveedor")}</span></td>
      <td>${entry.orders.size}</td>
      <td>${qty(entry.pending)} unidades</td>
      <td>${clp(entry.amount)}</td>
    </tr>`);

  const coverage = getCommitmentVsStock();
  const deficits = [...coverage]
    .filter((row) => row.projected != null && row.projected < 0)
    .sort((a, b) => a.projected - b.projected)
    .slice(0, 8)
    .map((row) => `<tr>
      <td><span class="table-primary">${escapeHtml(row.product)}</span><small class="cell-subtitle">${escapeHtml(row.code)}</small></td>
      <td>${qty(row.committed)}</td>
      <td>${row.stockTotal != null ? qty(row.stockTotal) : "—"}</td>
      <td>${row.inTransit != null ? qty(row.inTransit) : "—"}</td>
      <td>${badge(`Faltan ${qty(Math.abs(row.projected))}`, "danger")}</td>
    </tr>`);

  const recentRows = supplyRequests.slice(0, 6).map((request) => `<tr>
    <td><button class="link-button" data-action="view-request" data-id="${escapeHtml(request.id)}">${escapeHtml(request.id)}</button><small class="cell-subtitle">${escapeHtml(request.createdBy || "—")}</small></td>
    <td>${escapeHtml(request.supplyType || request.operationType || "—")}</td>
    <td>${escapeHtml(request.originLocation || "—")} → ${escapeHtml(request.destination || "—")}</td>
    <td>${badge(request.status || "Pendiente")}</td>
  </tr>`);

  return `
    <section class="panel">
      ${sectionHeader("Resumen de Abastecimiento", "Inventario, OC en tránsito y solicitudes de abastecimiento.", `<button class="text-action" data-route="supply-requests">Ir a Abastecimiento <span>→</span></button>`)}
      <div class="metric-grid">
        ${metricCard("Solicitudes pendientes", String(pendingRequests.length).padStart(2, "0"), `${supplyRequests.length} solicitudes registradas`, icon("request"))}
        ${metricCard("OC en tránsito", String(ocCount).padStart(2, "0"), ocReady ? `${ocLines.length} líneas pendientes` : "OC no disponibles", icon("truck"))}
        ${metricCard("Unidades por recibir", qty(ocUnits), ocReady ? "Saldos pendientes desde Compudata" : "OC no disponibles", icon("guide"))}
        ${metricCard("Monto comprometido", ocReady ? clp(ocTotal) : "—", ocReady ? "Saldo por recibir de OC" : "OC no disponibles", icon("guide"))}
        ${metricCard("Productos con stock", String(productsWithStock).padStart(2, "0"), stockReady ? `${Object.keys(state.stock.items || {}).length} productos registrados` : "Inventario no disponible", icon("check"))}
      </div>
      <div class="dashboard-grid">
        <section class="panel panel--table">
          ${sectionHeader("OC pendientes por proveedor", "Principales compromisos de compra.", "")}
          ${dataTable(["Proveedor", "OC", "Unidades por recibir", "Monto pendiente"], supplierRows, ocReady ? "Sin OC pendientes." : "OC no disponibles.")}
        </section>
        <section class="panel panel--table">
          ${sectionHeader("Cobertura crítica", "Productos con posible déficit.", "")}
          ${dataTable(["Producto", "Comprometido", "Stock", "En tránsito", "Déficit"], deficits, stockReady ? "No hay déficits identificados." : "Inventario no disponible.")}
        </section>
      </div>
      <section class="panel panel--table">
        ${sectionHeader("Solicitudes recientes de abastecimiento", "Las 6 solicitudes más recientes.", "")}
        ${dataTable(["Solicitud", "Tipo", "Origen → Destino", "Estado"], recentRows, "No hay solicitudes de abastecimiento.")}
      </section>
    </section>
  `;
}

export function renderDashboard() {
  const state = getState();
  const commercialPending = state.requests.filter((item) => (item.type || "Comercial") === "Comercial" && !item.planId && item.status !== "Sin disponibilidad").length;
  const supplyPending = state.requests.filter((item) => item.type === "Abastecimiento" && !item.planId).length;
  const pendingPlanning = state.requests.filter((item) => !item.planId).length;
  const todayPlans = state.plans.filter((item) => item.date === "2026-11-20").length;
  const pendingGuides = state.requests.filter((item) => (item.type || "Comercial") === "Comercial" && item.planId && !item.guideId).length;
  const openReviews = state.reviewCases.filter((item) => item.status === "Abierto").length;
  const activePlans = state.plans.filter((item) => item.status !== "Cerrada" && item.status !== "Anulada");
  const mixedPlans = state.plans.filter((plan) => {
    const types = new Set(plan.requestIds.map((id) => state.requests.find((item) => item.id === id)?.type || "Comercial"));
    return types.has("Comercial") && types.has("Abastecimiento");
  }).length;
  const canCreateRequest = ["Comercial", "Gerencia", "Administrativo", "Gerencia Comercial"].includes(state.activeRole);
  const canCreateSupplyRequest = ["Abastecimiento", "Gerencia"].includes(state.activeRole);

  const planRows = activePlans.slice(0, 4).map((plan) => {
    const vehicle = state.vehicles.find((item) => item.id === plan.vehicleId);
    const driver = state.drivers.find((item) => item.id === plan.driverId);
    return `<tr>
      <td><button class="link-button" data-action="view-plan" data-id="${plan.id}">${escapeHtml(plan.id)}</button><small class="cell-subtitle">${escapeHtml(plan.name)}</small></td>
      <td>${formatDate(plan.date)}</td>
      <td>${escapeHtml(vehicle?.plate || "Sin asignar")}<small class="cell-subtitle">${escapeHtml(driver?.name || "Sin conductor")}</small></td>
      <td>${badge(plan.status)}</td>
      <td>${plan.guideIds.length} guías</td>
      <td><button class="icon-button table-action" data-action="view-plan" data-id="${plan.id}" aria-label="Ver planificación">${icon("check")}</button></td>
    </tr>`;
  });

  const queue = [
    { title: "Validación logística", amount: commercialPending, route: "validation", tone: "amber" },
    { title: "Solicitudes por planificar", amount: pendingPlanning, route: "planning-inbox", tone: "blue" },
    { title: "Recursos por asignar", amount: state.plans.filter((item) => !item.vehicleId || !item.driverId).length, route: "assignments", tone: "blue" },
    { title: "Guías por incorporar", amount: pendingGuides, route: "guides", tone: "green" },
    { title: "Casos de revisión abiertos", amount: openReviews, route: "deliveries", tone: "red" }
  ];

  return `
    ${pageHeading(new Intl.DateTimeFormat("es-CL", { dateStyle: "full" }).format(new Date()).replace(/^./, (c) => c.toUpperCase()), "Panel de control", "Resumen de la operación con los datos cargados en el sistema.")}
    ${managementSummary(state)}

    <div class="metric-grid">
      ${metricCard("Comerciales pendientes", String(commercialPending).padStart(2, "0"), "Sin plan · excluye sin disponibilidad", icon("request"))}
      ${metricCard("Abastecimiento pendientes", String(supplyPending).padStart(2, "0"), "Sin plan · estado pendiente de definición", icon("request"))}
      ${metricCard("Solicitudes por planificar", String(pendingPlanning).padStart(2, "0"), "Sin planificación · elegibilidad se revisa aparte", icon("route"))}
      ${metricCard("Planificaciones mixtas", String(mixedPlans).padStart(2, "0"), "Contienen ambos orígenes", icon("plan"))}
      ${metricCard("Planificaciones de hoy", String(todayPlans).padStart(2, "0"), "Recorridos operativos", icon("plan"))}
      ${metricCard("Guías por incorporar", String(pendingGuides).padStart(2, "0"), "Referencias manuales pendientes", icon("guide"))}
      ${metricCard("Casos abiertos", String(openReviews).padStart(2, "0"), "Pueden seguir abiertos tras el cierre", icon("alert"))}
    </div>

    <div class="dashboard-grid">
      <section class="panel panel--table">
        ${sectionHeader("Planificaciones activas", "Recursos asignados a nivel del recorrido.", `<button class="text-action" data-route="plans">Ver todas <span>→</span></button>`)}
        ${dataTable(["Planificación", "Fecha", "Camión / conductor", "Estado", "Guías", ""], planRows, "No hay planificaciones activas.")}
      </section>
      <section class="panel queue-panel">
        ${sectionHeader("Pendientes por área", "Acceso rápido a las colas de trabajo.")}
        <div class="queue-list">${queue.map((item) => `
          <button class="queue-item" data-route="${item.route}">
            <span class="queue-icon queue-icon--${item.tone}">${icon(item.route === "assignments" ? "truck" : item.route === "guides" ? "guide" : item.route === "deliveries" ? "alert" : "check")}</span>
            <span class="queue-label"><strong>${escapeHtml(item.title)}</strong><small>Ir a la vista</small></span>
            <b>${String(item.amount).padStart(2, "0")}</b>
          </button>
        `).join("")}</div>
      </section>
    </div>

    <section class="panel flow-panel">
      ${sectionHeader("Flujo de trabajo", "Secuencia funcional confirmada para Intranet VGV.")}
      <div class="flow-steps">
        ${[
          ["01", "Comercial", "Solicitud vinculada a NV", "commercial-requests"],
          ["02", "Abastecimiento", "Necesidad con origen y destino", "supply-requests"],
          ["03", "Logística", "Recibe solicitudes de ambos orígenes", "planning-inbox"],
          ["04", "Facturación", "Emite guías en Compudata", "guides"],
          ["05", "Conductor", "Registra entrega y respaldo", "driver"],
          ["06", "Cierre", "Cierra según el resultado", "deliveries"]
        ].map((step, index) => `
          <button class="flow-step" data-route="${step[3]}">
            <span class="flow-step__number">${step[0]}</span>
            <span class="flow-step__text"><strong>${step[1]}</strong><small>${step[2]}</small></span>
            ${index < 5 ? '<span class="flow-step__arrow">→</span>' : ""}
          </button>
        `).join("")}
      </div>
      <div class="dashboard-footnote">Compudata es la fuente oficial. Sus informes de NV pendientes, inventario y OC en tránsito se envían a la API VGV y se importan en MySQL; no son una consulta en tiempo real.</div>
    </section>
  `;
}
