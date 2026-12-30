import { getState, canUploadFiles, getCommitmentVsStock, getRequestableQty, getCommercialSalesNotes } from "../data/store.js";
import { isReportStale } from "../data/report-freshness.js";
import { badge, button, dataTable, pageHeading, searchBar, sectionHeader, escapeHtml } from "../components/ui.js";

export function supplyLineRow(index = 0) {
  return `
    <div class="request-line">
      <label class="field field--wide"><span>Producto capturado</span><input name="product[]" required placeholder="Indica el producto de esta solicitud"></label>
      <label class="field"><span>Cantidad</span><input name="quantity[]" type="number" min="0.01" step="any" placeholder="0" required></label>
      <label class="field"><span>Unidad (si está informada)</span><input name="unit[]" placeholder="No obligatoria"></label>
      ${index > 0 ? '<button class="icon-button remove-line" type="button" data-action="remove-request-line" aria-label="Quitar producto">×</button>' : ""}
    </div>
  `;
}

export function renderSupplyForm(purchaseOrderId = "") {
  const state = getState();
  const order = state.purchaseOrders.find((item) => item.id === purchaseOrderId);
  return `
    <form class="stack-form" data-form="supply-request">
      <input type="hidden" name="purchaseOrderId" value="${escapeHtml(order?.id || "")}">
      ${order ? `<div class="form-context">
        <span class="context-id">${escapeHtml(order.number)} · Orden de Compra</span>
        <strong>${escapeHtml(order.supplier)} · RUT ${escapeHtml(order.supplierRut)}</strong>
        <small>Emisión: ${escapeHtml(order.issueDate)} · Vencimiento: ${escapeHtml(order.expiryDate)} · Solicitante: ${escapeHtml(order.requester)}</small>
        <small>RUT REF: ${escapeHtml(order.sourceFields["RUT REF"])} · OBS REF: ${escapeHtml(order.sourceFields["OBS REF"])}</small>
        <small>Los Excel son antecedentes estructurales, no registros operativos. Destino, productos y cantidades se capturan como datos propios de la solicitud, no se infieren de esta OC.</small>
      </div>` : ""}
      <div class="form-grid">
        <label class="field"><span>Necesidad de abastecimiento</span>
          <select name="supplyType" required><option value="">Selecciona la necesidad</option><option>Reposición</option><option>Traslado</option><option>Otra necesidad</option></select>
        </label>
        <label class="field"><span>Tipo de operación</span>
          <select name="operationType" required>
            <option value="">Selecciona el tipo de operación</option>
            <option>Retiro en proveedor</option>
            <option>Despacho a bodega VGV</option>
            <option>Despacho a cliente u obra</option>
            <option>Otro tipo operativo</option>
          </select>
        </label>
        <label class="field"><span>Fecha requerida</span><input type="date" name="requiredDate"></label>
        <label class="field"><span>Origen</span><input name="originLocation" required placeholder="Bodega, sucursal o ubicación de origen"></label>
        <label class="field"><span>Destino</span><input name="destination" required placeholder="Bodega, sucursal u obra de destino"></label>
        <div class="field field--full"><span>Productos y cantidades</span>
          <div class="line-list" id="supply-lines">${supplyLineRow()}</div>
          <button class="text-action add-line-button" type="button" data-action="add-supply-line">+ Agregar producto</button>
          <small>Captura manual para esta solicitud; no se propone un catálogo ni se presume que la OC incluya productos o cantidades.</small>
        </div>
        <label class="field field--full"><span>Observaciones</span><textarea name="notes" rows="2" placeholder="Detalle de la necesidad"></textarea></label>
      </div>
      <div class="form-note">La OC es una referencia opcional elegida explícitamente. Esta solicitud es independiente; el tipo de operación, productos, cantidades, origen y destino se ingresan aquí y no se derivan de la OC.</div>
      <div class="modal-actions"><button class="button button--secondary" type="button" data-action="close-modal">Cancelar</button><button class="button button--primary" type="submit">Crear solicitud de abastecimiento</button></div>
    </form>
  `;
}

export function renderPurchaseOrderDetail(purchaseOrderId) {
  const order = getState().purchaseOrders.find((item) => item.id === purchaseOrderId);
  if (!order) return '<div class="empty-state">No se encontró la Orden de Compra.</div>';
  return `
    <div class="detail-grid">
      <div class="detail-item"><small>Número de Orden de Compra</small><strong>${escapeHtml(order.number)}</strong></div>
      <div class="detail-item"><small>Proveedor / RUT</small><strong>${escapeHtml(order.supplier)} · ${escapeHtml(order.supplierRut)}</strong></div>
      <div class="detail-item"><small>Fecha emisión</small><strong>${escapeHtml(order.issueDate)}</strong></div>
      <div class="detail-item"><small>Fecha vencimiento</small><strong>${escapeHtml(order.expiryDate)}</strong></div>
      <div class="detail-item"><small>Solicitante</small><strong>${escapeHtml(order.requester)}</strong></div>
      <div class="detail-item"><small>Destino</small><strong>${escapeHtml(order.destination || "No informado en los antecedentes revisados")}</strong></div>
      <div class="detail-item"><small>Detalle de productos</small><strong>${order.productLines ? "Disponible en la fuente" : "No informado en los antecedentes revisados"}</strong></div>
      <div class="detail-item detail-item--full"><small>Encabezados del Excel antecedente (sin interpretación)</small><strong>RUT REF: ${escapeHtml(order.sourceFields["RUT REF"])} · OBS REF: ${escapeHtml(order.sourceFields["OBS REF"])}</strong></div>
    </div>
    <div class="detail-section"><h3>Otros campos de origen</h3>
      <div class="detail-grid">${Object.entries(order.sourceFields).map(([field, value]) => `<div class="detail-item"><small>${escapeHtml(field)}</small><strong>${escapeHtml(value)}</strong></div>`).join("")}</div>
    </div>
    <div class="form-note">Los datos provienen de informes estructurados; se muestran únicamente como referencia operativa.</div>
  `;
}

const countLabel = (count) => `<span class="record-count"><span data-visible-count>${count} de ${count}</span> registros</span>`;

const commitmentFilters = (count) => `<div class="table-toolbar">
    <label class="select-filter">Producto / código<input type="search" data-filter-product placeholder="Nombre o código"></label>
    <label class="select-filter">Nota de venta<input type="search" data-filter-nv placeholder="N° de NV"></label>
    <label class="select-filter">Estado <select data-filter-status><option value="">Todos</option><option>Déficit</option><option>Cubierto con OC</option><option>Cubierto</option><option>Sin inventario</option></select></label>
    ${countLabel(count)}
  </div>`;

const orderFilters = (count) => `<div class="table-toolbar">
    <label class="select-filter">Proveedor / cliente<input type="search" data-filter-party placeholder="Nombre"></label>
    <label class="select-filter">N° de OC<input type="search" data-filter-nv placeholder="N° de orden"></label>
    <label class="select-filter">Emisión desde<input type="date" data-filter-from></label>
    <label class="select-filter">Hasta<input type="date" data-filter-to></label>
    ${countLabel(count)}
  </div>`;

const supplyRequestFilters = (count) => `<div class="table-toolbar">
    <label class="select-filter">Producto<input type="search" data-filter-product placeholder="Nombre del producto"></label>
    <label class="select-filter">Creación desde<input type="date" data-filter-from></label>
    <label class="select-filter">Hasta<input type="date" data-filter-to></label>
    <label class="select-filter">Estado <select data-filter-status><option value="">Todos</option>    <option>Pendiente de definición</option><option>Planificada</option><option>Guía incorporada</option></select></label>
    ${countLabel(count)}
  </div>`;

const supplierFilters = (count) => `<div class="table-toolbar">
    ${countLabel(count)}
  </div>`;

export function renderCommitmentDetail(code) {
  const state = getState();
  const notes = getCommercialSalesNotes()
    .map((note) => ({ note, line: (note.lines || []).find((entry) => entry.code === code) }))
    .filter((entry) => entry.line && Number(entry.line.noteQty) > 0);
  const oc = state.oc.status === "ok" ? state.oc.lines.filter((line) => line.code === String(code).trim()) : [];
  const product = notes[0]?.line.product || oc[0]?.product || code;
  const noteRows = notes.map(({ note, line }) => `<tr>
    <td><span class="table-primary">${escapeHtml(note.id)}</span><small class="cell-subtitle">${escapeHtml(note.date)}</small></td>
    <td>${escapeHtml(note.client)}<small class="cell-subtitle">RUT ${escapeHtml(note.clientRut || "Pendiente")}</small></td>
    <td>${escapeHtml(note.seller)}</td>
    <td>${line.noteQty} ${escapeHtml(line.unit)}</td>
    <td>${getRequestableQty(note.id, code)} ${escapeHtml(line.unit)}</td>
    <td>${escapeHtml(line.warehouse || "—")}</td>
    <td>${escapeHtml(line.deliveryDate || "—")}</td>
  </tr>`);
  const ocRows = oc.map((line) => `<tr>
    <td>${escapeHtml(line.oc)}<small class="cell-subtitle">${escapeHtml(line.issuedOn || "—")}</small></td>
    <td>${escapeHtml(line.supplier)}</td>
    <td>${line.pending} ${escapeHtml(line.unit)}<small class="cell-subtitle">pedido ${line.ordered} · recibido ${line.received}</small></td>
    <td>${escapeHtml(line.client || "—")}</td>
  </tr>`);
  return `
    <p><strong>${escapeHtml(product)}</strong> · código ${escapeHtml(code)}</p>
    <h3>Notas de Venta asociadas (${notes.length})</h3>
    ${dataTable(["NV / fecha", "Cliente / RUT", "Vendedor", "Comprometido", "Sin solicitar", "Bodega", "Fecha entrega"], noteRows, "No hay Notas de Venta con este producto.")}
    <h3>Órdenes de compra en tránsito (${oc.length})</h3>
    ${dataTable(["N° OC / emisión", "Proveedor", "Saldo por recibir", "Cliente"], ocRows, "No hay OC en tránsito para este producto.")}
  `;
}

function ocOriginText(meta) {
  if (!meta) return "";
  const when = meta.fileModified ? new Date(meta.fileModified).toLocaleString("es-CL") : "—";
  return meta.origin === "mysql"
    ? `Compudata (MySQL VGV): carga #${meta.importId} · exportado ${when}${meta.issuedFrom ? ` · OC emitidas desde ${meta.issuedFrom}` : ""}`
    : `Archivo: ${when}`;
}

export const pendingOcValue = (line) => (line.ordered > 0 ? (line.subtotal * line.pending) / line.ordered : 0);
const normalizeName = (value) => String(value || "").trim().replace(/\s+/g, " ").toUpperCase();
const formatMoney = (value) => `$${Math.round(value).toLocaleString("es-CL")}`;

function groupOcSuppliers(lines) {
  const suppliers = new Map();
  for (const line of lines) {
    const entry = suppliers.get(line.supplier) || { supplier: line.supplier, contact: line.contact, phone: line.phone, lines: [], orders: new Set(), codes: new Set(), clients: new Set(), pendingValue: 0 };
    entry.lines.push(line);
    entry.orders.add(line.oc);
    entry.codes.add(line.code);
    if (line.client) entry.clients.add(line.client);
    entry.pendingValue += pendingOcValue(line);
    suppliers.set(line.supplier, entry);
  }
  return [...suppliers.values()].sort((a, b) => b.pendingValue - a.pendingValue);
}

// Compudata no enlaza OC con NV: se asocian las NV pendientes que piden productos de las OC del proveedor,
// primero las del mismo cliente indicado en la OC.
export function renderSupplierDetail(supplierName) {
  const state = getState();
  const supplier = groupOcSuppliers((state.oc.lines || []).filter((line) => line.supplier === supplierName))[0];
  if (!supplier) return "<p>No se encontró el proveedor.</p>";
  const ocByCode = new Map();
  for (const line of supplier.lines) ocByCode.set(line.code, [...(ocByCode.get(line.code) || []), line]);
  const notes = (state.salesNotes || []).map((note) => {
    const matches = (note.lines || []).filter((line) => ocByCode.has(line.code) && Number(line.noteQty) > 0);
    const client = normalizeName(note.client);
    const sameClient = matches.some((line) => ocByCode.get(line.code).some((oc) => normalizeName(oc.client) === client));
    return { note, matches, sameClient };
  }).filter((entry) => entry.matches.length)
    .sort((a, b) => Number(b.sameClient) - Number(a.sameClient) || String(b.note.date || "").localeCompare(String(a.note.date || "")));
  const noteRows = notes.map(({ note, matches, sameClient }) => `<tr>
    <td><span class="table-primary">${escapeHtml(note.id)}</span><small class="cell-subtitle">${escapeHtml(note.date || "—")}</small></td>
    <td>${escapeHtml(note.client)}<small class="cell-subtitle">${escapeHtml(note.seller || "")}</small></td>
    <td>${matches.map((line) => {
      const oc = ocByCode.get(line.code);
      const transit = oc.reduce((sum, entry) => sum + entry.pending, 0);
      return `${escapeHtml(line.product)} · NV ${line.noteQty} ${escapeHtml(line.unit)}<small class="cell-subtitle">${escapeHtml(line.code)} · en tránsito ${transit} (OC ${escapeHtml([...new Set(oc.map((entry) => entry.oc))].join(", "))})</small>`;
    }).join("<br>")}</td>
    <td>${badge(sameClient ? "Mismo cliente" : "Mismo producto", sameClient ? "positive" : "warning")}</td>
  </tr>`);
  const orderRows = groupOcOrders(supplier.lines).map((order) => `<tr>
    <td><span class="table-primary">${escapeHtml(order.oc)}</span><small class="cell-subtitle">${escapeHtml(order.issuedOn || "—")}</small></td>
    <td>${order.lines.length}</td>
    <td>${formatMoney(order.pendingValue)}</td>
    <td>${escapeHtml([...order.clients].join(", ") || "—")}</td>
  </tr>`);
  const sameClientCount = notes.filter((entry) => entry.sameClient).length;
  return `
    <p><strong>${escapeHtml(supplier.supplier)}</strong>${supplier.contact ? ` · ${escapeHtml(supplier.contact)}` : ""}${supplier.phone ? ` · ${escapeHtml(supplier.phone)}` : ""} · monto pendiente aprox. ${formatMoney(supplier.pendingValue)}</p>
    <h3>Notas de Venta asociadas (${notes.length} · ${sameClientCount} del mismo cliente)</h3>
    <p class="cell-subtitle">Compudata no vincula OC con NV; se muestran las NV pendientes que piden productos de estas OC, primero las del mismo cliente.</p>
    ${dataTable(["NV / fecha", "Cliente / vendedor", "Productos en común", "Relación"], noteRows, state.salesNotes?.length ? "Ninguna NV pendiente pide productos de este proveedor." : "No hay Notas de Venta pendientes cargadas.")}
    <h3>Órdenes de compra en tránsito (${supplier.orders.size})</h3>
    ${dataTable(["N° OC / emisión", "Líneas", "Monto pendiente", "Clientes"], orderRows, "Sin OC.")}
  `;
}

function groupOcOrders(lines) {
  const orders = new Map();
  for (const line of lines) {
    const order = orders.get(line.oc) || { oc: line.oc, supplier: line.supplier, contact: line.contact, phone: line.phone, issuedOn: line.issuedOn, lines: [], clients: new Set(), pendingUnits: 0, orderedUnits: 0, pendingValue: 0 };
    order.lines.push(line);
    if (line.client) order.clients.add(line.client);
    order.pendingUnits += line.pending;
    order.orderedUnits += line.ordered;
    order.pendingValue += pendingOcValue(line);
    orders.set(line.oc, order);
  }
  return [...orders.values()].sort((a, b) => (b.issuedOn || "").localeCompare(a.issuedOn || ""));
}

export function renderOcDetail(oc) {
  const order = groupOcOrders(getState().oc.lines.filter((line) => line.oc === oc))[0];
  if (!order) return '<p>No se encontró la OC.</p>';
  const rows = order.lines.map((line) => `<tr>
    <td><span class="table-primary">${escapeHtml(line.product)}</span><small class="cell-subtitle">${escapeHtml(line.code)}</small></td>
    <td>${line.pending} ${escapeHtml(line.unit)}</td>
    <td>${line.ordered}</td><td>${line.received}</td>
    <td>${escapeHtml(line.client || "—")}</td><td>${escapeHtml(line.warehouse || "—")}</td>
  </tr>`);
  return `
    <p><strong>${escapeHtml(order.supplier)}</strong> · emitida ${escapeHtml(order.issuedOn || "—")}${order.contact ? ` · ${escapeHtml(order.contact)}` : ""}${order.phone ? ` · ${escapeHtml(order.phone)}` : ""}</p>
    ${dataTable(["Producto", "Saldo por recibir", "Pedido", "Recibido", "Cliente", "Bodega / destino"], rows, "Sin líneas.")}
  `;
}

// Visible para Comercial (el backend limita sus NV a su c?digo de vendedor), Abastecimiento y Gerencia.
export function renderCommitmentPanel() {
  const state = getState();
  if (!["Comercial", "Abastecimiento", "Gerencia"].includes(state.activeRole)) return "";
  const commitments = getCommitmentVsStock();
  const stockReady = state.stock.status === "ok";
  const commitmentRows = commitments
    .sort((a, b) => (a.balance ?? Infinity) - (b.balance ?? Infinity))
    .map((row) => {
      const category = row.balance == null ? "Sin inventario" : row.balance >= 0 ? "Cubierto" : row.projected >= 0 ? "Cubierto con OC" : "Déficit";
      const tone = category === "Cubierto" ? "positive" : category === "Sin inventario" || category === "Cubierto con OC" ? "warning" : "danger";
      const label = category === "Déficit" ? `Déficit ${Math.abs(row.projected)}` : category;
      const deliveryDates = row.deliveryDates?.length
        ? row.deliveryDates.map((date) => escapeHtml(date)).join("<br>")
        : "—";
      return `<tr class="row-clickable" data-action="view-commitment" data-id="${escapeHtml(row.code)}" title="Ver notas de venta asociadas" data-search-row data-status="${category}" data-product="${escapeHtml(`${row.product} ${row.code}`.toLowerCase())}" data-nv="${escapeHtml([...row.notes].join(" ").toLowerCase())}">
    <td><span class="table-primary">${escapeHtml(row.product)}</span><small class="cell-subtitle">${escapeHtml(row.code)}</small></td>
    <td>${row.committed} ${escapeHtml(row.unit)}<small class="cell-subtitle">${row.noteCount} NV · sin solicitar: ${row.unrequested}</small></td>
    <td>${row.stockKnown ? `${row.stockTotal} ${escapeHtml(row.unit)}<small class="cell-subtitle">${row.warehouses.map((entry) => `${escapeHtml(entry.warehouse)}: ${entry.qty}`).join(" · ")}</small>` : "—"}</td>
    <td>${row.balance == null ? "—" : `${row.balance} ${escapeHtml(row.unit)}`}</td>
    <td>${row.inTransit ? `${row.inTransit} ${escapeHtml(row.unit)}` : "—"}</td>
    <td>${deliveryDates}</td>
    <td>${badge(label, tone)}</td>
  </tr>`;
    });
  const deficitCount = commitments.filter((row) => row.balance != null && row.balance < 0).length;
  const stockMeta = state.stock.meta;
  return `
    <details class="panel panel--accordion" data-accordion="nv-vs-stock" open><summary class="accordion__summary">${sectionHeader("Comprometido por Notas de Venta vs. inventario", stockReady ? `Pendiente de las NV contra el stock bruto de las bodegas (sin descontar reservas). ${deficitCount} producto(s) con déficit. Inventario: ${escapeHtml(stockMeta?.fileModified ? new Date(stockMeta.fileModified).toLocaleString("es-CL") : "—")}${isReportStale(stockMeta) ? " · copia desactualizada" : ""}.` : `Inventario no disponible: ${escapeHtml(state.stock.error || "cargando…")}. Se muestra solo lo comprometido.`)}<span class="accordion__chevron" aria-hidden="true">⌄</span></summary><div class="accordion__body"><div class="accordion__search">${searchBar("Buscar producto o código")}</div>
      ${commitmentFilters(commitmentRows.length)}
      ${dataTable(["Producto", "Comprometido en NV", "Stock inventario", "Saldo (stock − comprometido)", "En tránsito (OC)", "Fecha entrega", "Estado"], commitmentRows, "No hay Notas de Venta pendientes cargadas.")}
    </div></details>`;
}

export function renderSupplyRequests() {
  const state = getState();
  const canView = ["Abastecimiento", "Gerencia"].includes(state.activeRole);
  const requests = canView ? state.requests.filter((request) => request.type === "Abastecimiento") : [];
  const canCreate = ["Abastecimiento", "Gerencia"].includes(state.activeRole);
  const ocOrders = groupOcOrders(canView && state.oc.status === "ok" ? state.oc.lines : []);
  const money = (value) => `$${Math.round(value).toLocaleString("es-CL")}`;
  const orderRows = ocOrders.map((order) => `<tr class="row-clickable" data-action="view-oc" data-id="${escapeHtml(order.oc)}" title="Ver líneas de la OC" data-search-row data-party="${escapeHtml(`${order.supplier} ${[...order.clients].join(" ")}`.toLowerCase())}" data-nv="${escapeHtml(order.oc.toLowerCase())}" data-request-date="${escapeHtml(order.issuedOn)}">
    <td><span class="table-primary">${escapeHtml(order.oc)}</span></td>
    <td>${escapeHtml(order.supplier)}<small class="cell-subtitle">${escapeHtml(order.contact)}${order.phone ? ` · ${escapeHtml(order.phone)}` : ""}</small></td>
    <td>${escapeHtml(order.issuedOn || "—")}</td>
    <td>${order.lines.length}</td>
    <td>${order.pendingUnits}<small class="cell-subtitle">de ${order.orderedUnits} pedidas</small></td>
    <td>${money(order.pendingValue)}</td>
    <td>${escapeHtml([...order.clients].slice(0, 2).join(", ") || "—")}${order.clients.size > 2 ? `<small class="cell-subtitle">+${order.clients.size - 2} más</small>` : ""}</td>
  </tr>`);
  const pendingTotal = ocOrders.reduce((sum, order) => sum + order.pendingValue, 0);
  const supplierCount = new Set(ocOrders.map((order) => order.supplier)).size;  const rows = requests.map((request) => `<tr data-search-row data-status="${escapeHtml(request.status)}" data-request-date="${escapeHtml(request.createdOn || "")}" data-product="${escapeHtml(request.lines.map((line) => line.product).join(" ").toLowerCase())}">
    <td><button class="link-button" data-action="view-request" data-id="${escapeHtml(request.id)}">${escapeHtml(request.id)}</button><small class="cell-subtitle">${escapeHtml(request.createdBy || "—")} · ${escapeHtml(request.createdAt || "—")}</small></td>
    <td>${escapeHtml(request.supplyType || "Pendiente de definición")}</td>
    <td>${request.lines.map((line) => `${escapeHtml(line.product)} · ${line.requested}${line.unit ? ` ${escapeHtml(line.unit)}` : ""}`).join("<br>")}</td>
    <td>${escapeHtml(request.purchaseOrderNumber || request.captureMode || "Solicitud independiente")}</td><td>${escapeHtml(request.operationType || "Pendiente de definición")}</td>
    <td>${escapeHtml(request.originLocation || "—")}</td><td>${escapeHtml(request.destination || "—")}</td>
    <td>${badge(request.status)}</td><td>${escapeHtml(request.planId || "Sin planificación")}</td>
    <td><button class="button button--small button--secondary" data-action="view-request" data-id="${escapeHtml(request.id)}">Detalle</button></td>
  </tr>`);
  const commitmentPanel = canView ? renderCommitmentPanel() : "";
  const ocReady = state.oc.status === "ok";
  const suppliers = canView && ocReady ? groupOcSuppliers(state.oc.lines) : [];
  const committedTotal = suppliers.reduce((sum, entry) => sum + entry.pendingValue, 0);
  const supplierRows = suppliers.map((entry, index) => `<tr class="row-clickable" data-action="view-supplier" data-id="${escapeHtml(entry.supplier)}" title="Ver Notas de Venta asociadas" data-search-row data-party="${escapeHtml(entry.supplier.toLowerCase())}">
    <td>${index + 1}</td>
    <td><span class="table-primary">${escapeHtml(entry.supplier)}</span></td>
    <td>${formatMoney(entry.pendingValue)}</td>
    <td>${committedTotal ? `${((entry.pendingValue / committedTotal) * 100).toLocaleString("es-CL", { maximumFractionDigits: 1 })}%` : "—"}</td>
  </tr>`);
  const transitPanel = canView ? `
    <details class="panel panel--accordion" data-accordion="oc-materiales" open><summary class="accordion__summary">${sectionHeader("Materiales comprados pendientes de recibir (OC)", ocReady ? `Comprometido con proveedores: ${formatMoney(committedTotal)} en ${suppliers.length} proveedor(es). ${escapeHtml(ocOriginText(state.oc.meta))}${isReportStale(state.oc.meta) ? " · copia desactualizada" : ""}. Haz clic en un proveedor para ver sus Notas de Venta asociadas.` : `OC en tránsito no disponibles: ${escapeHtml(state.oc.error || "cargando…")}.`)}<span class="accordion__chevron" aria-hidden="true">⌄</span></summary><div class="accordion__body"><div class="accordion__search">${searchBar("Buscar proveedor")}</div>
      ${supplierFilters(supplierRows.length)}
      ${dataTable(["#", "Proveedor", "Monto comprometido", "% del total"], supplierRows, "No hay materiales pendientes de OC cargados.")}
    </div></details>` : "";
  return `
    ${pageHeading("Área Abastecimiento", "Órdenes y solicitudes de abastecimiento", "Revisa referencias estructurales de OC y crea solicitudes independientes con información capturada para la operación.", canCreate ? `<div class="table-actions">${button("Solicitud manual", "new-supply-request", "primary")}
      ${canUploadFiles() ? `${button("Cargar archivo de OC", "upload-oc", "secondary")}<input type="file" id="oc-file" accept=".csv,.xls,.xlsx" hidden>` : ""}</div>` : "")}
    ${canView
      ? '<div class="notice notice--warning"><span class="notice__symbol">!</span><div><strong>Compudata es la fuente oficial</strong><p>El inventario, los pendientes por NV y las OC en tránsito provienen de informes de Compudata importados en MySQL VGV; no son una consulta en tiempo real. No se infieren automáticamente productos, cantidades, destinos ni retiros desde una OC.</p></div></div>'
      : '<div class="notice notice--warning"><span class="notice__symbol">!</span><div><strong>Acceso de área</strong><p>Esta vista corresponde a Abastecimiento. Usa la bandeja unificada si el perfil es Logística.</p></div></div>'}
    ${commitmentPanel}
    ${transitPanel}
    <details class="panel panel--accordion" data-accordion="oc-proveedores" open><summary class="accordion__summary">${sectionHeader("Órdenes de Compra a Proveedores · pendientes por llegar", state.oc.status === "ok" ? `${ocOrders.length} OC de ${supplierCount} proveedor(es) con saldo por recibir · monto pendiente aprox. ${money(pendingTotal)}. Haz clic en una OC para ver sus líneas.` : `OC en tránsito no disponibles: ${escapeHtml(state.oc.error || "cargando…")}`)}<span class="accordion__chevron" aria-hidden="true">⌄</span></summary><div class="accordion__body"><div class="accordion__search">${searchBar("Buscar OC, proveedor o cliente")}</div>
      ${orderFilters(orderRows.length)}
      ${dataTable(["N° OC", "Proveedor / contacto", "Fecha emisión", "Líneas", "Unidades por recibir", "Monto pendiente", "Clientes"], orderRows, "No hay Órdenes de Compra pendientes.")}
    </div></details>
    <details class="panel panel--accordion" data-accordion="solicitudes-abastecimiento" open><summary class="accordion__summary">${sectionHeader("Solicitudes de abastecimiento", "Captura independiente con trazabilidad opcional a una OC elegida expresamente.")}<span class="accordion__chevron" aria-hidden="true">⌄</span></summary><div class="accordion__body"><div class="accordion__search">${searchBar("Buscar solicitud, producto, origen o destino")}</div>
      ${supplyRequestFilters(rows.length)}
      ${dataTable(["Solicitud / creador / fecha", "Necesidad", "Productos y cantidades", "OC elegida (opcional)", "Operación", "Origen", "Destino", "Estado", "Planificación", "Acciones"], rows, "No hay solicitudes de abastecimiento.")}
    </div></details>
  `;
}
