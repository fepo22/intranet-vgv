const state = {
  activeRole: "Gerencia",
  accountRole: "Gerencia",
  activeUserName: "",
  activeSellerCode: null,
  portfolioSellers: [],
  adminUsers: [],
  adminUsersStatus: "pending",
  users: [
    { id: "USR-000", code: 0, name: "Oficina 3", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-001", code: 1, name: "Oficina", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-002", code: 2, name: "Pablo Vera", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-005", code: 5, name: "Marco Garrido", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-006", code: 6, name: "Vendedor 1", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-007", code: 7, name: "Beatriz Torres", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-008", code: 8, name: "Janet Caba", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-009", code: 9, name: "Marco Garrido", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-012", code: 12, name: "Vanessa Vera", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-013", code: 13, name: "Yamilet Barra", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-015", code: 15, name: "Miguel Campos", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-016", code: 16, name: "Richard Provoste", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-018", code: 18, name: "Oficina J", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-019", code: 19, name: "Luis Orellana", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-020", code: 20, name: "Pablo vera 2", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-021", code: 21, name: "Jose Gutierrez", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-022", code: 22, name: "Pilar Velozo", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-023", code: 23, name: "Vanessa Vera", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-024", code: 24, name: "Vanessa Vera", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-025", code: 25, name: "Alejandra Rabanal", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-026", code: 26, name: "Mario Ardiman", email: "Pendiente", roles: ["Comercial"], status: "Activo" },
    { id: "USR-027", code: 27, name: "Ricardo Ruiz", email: "Pendiente", roles: ["Comercial"], status: "Activo" }
  ],
  vehicles: [
    { id: "VH-001", plate: "LRYX-34", brand: "Mitsubishi Fuso", model: "Fuso 1828", year: 2019, capacityKg: 12000, volumeM3: 43, mileage: 0, status: "Disponible", assignment: "" },
    { id: "VH-002", plate: "RJSJ-22", brand: "Volkswagen", model: "Delivery 9170", year: 2022, capacityKg: 5750, volumeM3: 20, mileage: 0, status: "Disponible", assignment: "" },
    { id: "VH-003", plate: "LCPJ-77", brand: "Kia", model: "Frontier", year: 2019, capacityKg: 1660, volumeM3: 9, mileage: 0, status: "Disponible", assignment: "" },
    { id: "VH-004", plate: "SLFD-43", brand: "Kia", model: "Frontier", year: 2023, capacityKg: 1660, volumeM3: 9, mileage: 0, status: "Disponible", assignment: "" },
    { id: "VH-005", plate: "TDBL-86", brand: "Kia", model: "Frontier", year: 2024, capacityKg: 1660, volumeM3: 9, mileage: 0, status: "Disponible", assignment: "" },
    { id: "VH-006", plate: "VSKL-44", brand: "Volkswagen", model: "Constellation 24.280DC", year: 2026, capacityKg: 17000, volumeM3: 45, mileage: 0, status: "Disponible", assignment: "" },
    { id: "VH-007", plate: "SWGR-35", brand: "Mercedez Benz", model: "New Actro 2548 LSXL", year: 2023, capacityKg: 28000, volumeM3: 90, mileage: 0, status: "Disponible", assignment: "" },
    { id: "VH-008", plate: "VRYB-67", brand: "Mitsubishi Fuso", model: "FUSO 1017", year: 2026, capacityKg: 6200, volumeM3: null, mileage: 0, status: "Disponible", assignment: "" }
  ],
  maintenance: [],
  tolls: [],
  tollsMeta: null,
  fuel: [],
  fuelMeta: null,
  gpsOdometers: { queriedAt: null, nextRefreshAt: null, warning: "", simulated: false },
  maintenancePeriod: "year",
  drivers: [
    { id: "DRV-001", name: "Tolentino Santos", rut: "Pendiente", phone: "Pendiente", status: "Disponible", assignment: "" },
    { id: "DRV-002", name: "Mauricio Solis", rut: "Pendiente", phone: "Pendiente", status: "Disponible", assignment: "" },
    { id: "DRV-003", name: "Roberto Saavedra", rut: "Pendiente", phone: "Pendiente", status: "Disponible", assignment: "" },
    { id: "DRV-004", name: "Luis Seal", rut: "Pendiente", phone: "Pendiente", status: "Disponible", assignment: "" },
    { id: "DRV-005", name: "Luis Torres", rut: "Pendiente", phone: "Pendiente", status: "Disponible", assignment: "" },
    { id: "DRV-006", name: "Nicolas Alvarez", rut: "Pendiente", phone: "Pendiente", status: "Disponible", assignment: "" },
    { id: "DRV-007", name: "Fernando Concha", rut: "Pendiente", phone: "Pendiente", status: "Disponible", assignment: "" }
  ],
  salesNotes: [],
  salesSource: { status: "loading", meta: null, error: "" },
  stock: { status: "loading", meta: null, items: {}, error: "" },
  oc: { status: "loading", meta: null, lines: [], error: "" },
  imports: { status: "loading", summary: null, list: [], readAt: null, error: "" },
  quotations: [],
  purchaseOrders: [],
  requests: [],
  plans: [],
  stops: [],
  guides: [],
  reviewCases: [],
  incidents: [],
  audit: [],
  noteFollowUps: []
};

let nextRequest = 1;
let nextPlan = 1;
let nextGuide = 1;
let nextStop = 1;
let nextIncident = 1;
let nextMaintenance = 1;
let nextAudit = 1;
let nextReview = 1;
let nextFollowUp = 1;

export function setSalesNotes(notes, meta) {
  state.salesNotes = notes.map((note) => ({
    ...note,
    seller: state.users.find((user) => user.code === note.sellerCode)?.name || `Vendedor ${note.sellerCode}`
  }));
  state.salesSource = { status: "ok", meta, error: "" };
}

export function setSalesSourceError(error) {
  state.salesSource = { ...state.salesSource, status: "error", error };
}

export function setSalesSourceLoading() {
  state.salesSource = { ...state.salesSource, status: "loading", error: "" };
}

export function setStock(items, meta) {
  state.stock = { status: "ok", meta, items, error: "" };
}

export function setStockError(error) {
  state.stock = { status: "error", meta: null, items: {}, error };
}

export function setOc(lines, meta) {
  state.oc = { status: "ok", meta, lines, error: "" };
}

export function setOcError(error) {
  state.oc = { status: "error", meta: null, lines: [], error };
}

export function setTollRecords(rows, meta = null) {
  state.tolls = (Array.isArray(rows) ? rows : []).map((row, index) => ({
    id: `PEA-DB-${index + 1}`,
    vehicleId: state.vehicles.find((vehicle) =>
      vehicle.plate.replace("-", "").toUpperCase() === String(row.plate || "").replace("-", "").toUpperCase()
    )?.id || "",
    date: row.toll_date || "",
    month: row.toll_month || "",
    cost: Number(row.amount) || 0,
    mileage: 0,
    plaza: row.toll_point || "Sin detalle",
    highway: row.highway || "",
    hour: row.toll_hour || "",
    plate: row.plate || "",
    className: row.vehicle_class || "",
    source: "consolidado",
  }));
  state.tollsMeta = meta;
}

export function setFuelRecords(rows, meta = null) {
  state.fuel = (Array.isArray(rows) ? rows : []).map((row, index) => ({
    id: `COM-${index + 1}`,
    plate: String(row.plate || "").replace("-", "").toUpperCase(),
    displayPlate: String(row.plate || "").toUpperCase(),
    month: row.fuel_month || row.month || "",
    cost: Number(row.amount) || 0,
  }));
  state.fuelMeta = meta;
}

export function getFuelRecords() {
  return state.fuel.slice();
}

export function getFuelExpenses(vehicleOrPlate = "", period = state.maintenancePeriod) {
  const plate = typeof vehicleOrPlate === "string"
    ? vehicleOrPlate
    : vehicleOrPlate?.plate || "";
  const normalized = plate.replace(/[^A-Z0-9]/gi, "").toUpperCase();
  let records = state.fuel.filter((item) =>
    item.plate.replace(/[^A-Z0-9]/gi, "").toUpperCase() === normalized
  );
  const [year, month] = MAINTENANCE_TODAY.split("-");
  const start = period === "month" ? `${year}-${month}-01` : period === "year" ? `${year}-01-01` : "";
  if (start) records = records.filter((item) => item.month >= start.slice(0, 7));
  return records.reduce((sum, item) => sum + item.cost, 0);
}

const onwayPlate = (plate) => String(plate || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
let onwayRecords = new Map();

export function setVehicleGpsOdometers(records, queriedAt, { nextRefreshAt = null, warning = "", simulated = false } = {}) {
  onwayRecords = new Map(records.map((record) => [onwayPlate(record.plate), record]));
  state.gpsOdometers = { queriedAt, nextRefreshAt, warning, simulated };
}

export function setVehicleGpsError(warning) {
  state.gpsOdometers.warning = warning;
}

export function getVehicleOnwayRecord(vehicle) {
  return onwayRecords.get(onwayPlate(vehicle.plate));
}

export function setImports(summary, list, readAt) {
  state.imports = { status: "ok", summary, list, readAt, error: "" };
}

export function setImportsError(error) {
  state.imports = { ...state.imports, status: "error", error };
}

// Cruce con el inventario por código: stock de la bodega de la NV y de las demás bodegas (stock bruto, sin descontar reservas).
// Compromiso de las NV pendientes por código contrapuesto al stock bruto de inventario (negativos se toman como 0).
export function getCommitmentVsStock() {
  const stockReady = state.stock.status === "ok";
  const byCode = new Map();
  for (const note of getCommercialSalesNotes()) {
    for (const line of note.lines || []) {
      const qty = Number(line.noteQty) || 0;
      if (qty <= 0) continue;
      const row = byCode.get(line.code) || { code: line.code, product: line.product, unit: line.unit, committed: 0, unrequested: 0, notes: new Set(), deliveryDates: new Set() };
      row.committed += qty;
      row.unrequested += getRequestableQty(note.id, line.code);
      row.notes.add(note.id);
      if (line.deliveryDate) row.deliveryDates.add(line.deliveryDate);
      byCode.set(line.code, row);
    }
  }
  const transitByCode = new Map();
  if (state.oc.status === "ok") {
    for (const line of state.oc.lines) {
      transitByCode.set(line.code, (transitByCode.get(line.code) || 0) + line.pending);
    }
  }
  return [...byCode.values()].map((row) => {
    const inTransit = Math.round((transitByCode.get(String(row.code).trim()) || 0) * 1000) / 1000;
    const item = stockReady ? state.stock.items[String(row.code).trim()] : null;
    const warehouses = item ? Object.entries(item.stock).map(([name, qty]) => ({ warehouse: name, qty: Math.max(0, qty) })) : [];
    const stockTotal = warehouses.reduce((sum, entry) => sum + entry.qty, 0);
    return {
      ...row,
      committed: Math.round(row.committed * 1000) / 1000,
      unrequested: Math.round(row.unrequested * 1000) / 1000,
      noteCount: row.notes.size,
      deliveryDates: [...row.deliveryDates].sort(),
      stockKnown: Boolean(item),
      warehouses,
      stockTotal,
      inTransit,
      balance: item ? Math.round((stockTotal - row.committed) * 1000) / 1000 : null,
      projected: item ? Math.round((stockTotal + inTransit - row.committed) * 1000) / 1000 : null
    };
  });
}

export function getLineStock(request, line) {
  if (state.stock.status !== "ok") return null;
  const item = state.stock.items[String(line.code).trim()];
  const noteLine = state.salesNotes.find((note) => note.id === request.nvId)?.lines?.find((entry) => entry.code === line.code);
  const warehouse = (noteLine?.warehouse || "").trim();
  if (!item) return { found: false, warehouse, own: 0, others: [], suggested: 0, status: "none" };
  const own = warehouse ? item.stock[warehouse] || 0 : 0;
  const others = Object.entries(item.stock).filter(([name]) => name !== warehouse).map(([name, qty]) => ({ warehouse: name, qty }));
  const suggested = Math.max(0, Math.min(line.requested, own));
  const status = suggested <= 0 ? "none" : suggested >= line.requested ? "all" : "partial";
  return { found: true, warehouse, own, others, suggested, status, unit: item.unit };
}

const COLLECTIONS = ["quotations", "purchaseOrders", "requests", "plans", "stops", "guides", "reviewCases", "incidents", "audit", "maintenance", "tolls", "fuel", "noteFollowUps"];
const pickFields = (items) => Object.fromEntries(items.map((item) => [item.id, { assignment: item.assignment, status: item.status, mileage: item.mileage }]));

// Datos operativos persistidos; usuarios, flota y conductores base siguen viniendo del código.
export function exportSnapshot() {
  return {
    collections: Object.fromEntries(COLLECTIONS.map((key) => [key, state[key]])),
    vehicles: pickFields(state.vehicles),
    drivers: pickFields(state.drivers),
    maintenancePeriod: state.maintenancePeriod,
    counters: { nextRequest, nextPlan, nextGuide, nextStop, nextIncident, nextMaintenance, nextAudit, nextReview, nextFollowUp }
  };
}

export function importSnapshot(snapshot) {
  if (!snapshot?.collections) return;
  COLLECTIONS.forEach((key) => {
    if (Array.isArray(snapshot.collections[key])) state[key] = snapshot.collections[key];
  });
  const restore = (items, saved) => items.forEach((item) => {
    if (saved?.[item.id]) Object.assign(item, saved[item.id]);
  });
  restore(state.vehicles, snapshot.vehicles);
  restore(state.drivers, snapshot.drivers);
  if (snapshot.maintenancePeriod) state.maintenancePeriod = snapshot.maintenancePeriod;
  // Los contadores nunca retroceden para no reutilizar IDs ya emitidos en esta terminal.
  const counters = snapshot.counters || {};
  const keep = (value, current) => Math.max(Number(value) || 0, current);
  nextRequest = keep(counters.nextRequest, nextRequest);
  nextPlan = keep(counters.nextPlan, nextPlan);
  nextGuide = keep(counters.nextGuide, nextGuide);
  nextStop = keep(counters.nextStop, nextStop);
  nextIncident = keep(counters.nextIncident, nextIncident);
  nextMaintenance = keep(counters.nextMaintenance, nextMaintenance);
  nextAudit = keep(counters.nextAudit, nextAudit);
  nextReview = keep(counters.nextReview, nextReview);
  nextFollowUp = keep(counters.nextFollowUp, nextFollowUp);
}

/**
 * Merge de 3 vías entre la última versión sincronizada (base), los cambios de esta terminal (local)
 * y lo que otras terminales guardaron en el servidor (remote). Solo los ítems que esta terminal
 * cambió respecto de la base se aplican sobre el remoto; el resto se toma del servidor.
 */
export function mergeSnapshots(base, local, remote) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const merged = { ...remote, collections: { ...(remote?.collections || {}) } };
  const counters = { ...(remote?.counters || {}) };
  Object.entries(local?.counters || {}).forEach(([key, value]) => {
    counters[key] = Math.max(Number(counters[key]) || 0, Number(value) || 0);
  });
  COLLECTIONS.forEach((key) => {
    const baseItems = new Map((base?.collections?.[key] || []).map((item) => [item?.id, item]));
    const localItems = local?.collections?.[key] || [];
    const localIds = new Set(localItems.map((item) => item?.id));
    let result = [...(remote?.collections?.[key] || [])];
    const deleted = [...baseItems.keys()].filter((id) => !localIds.has(id));
    if (deleted.length) result = result.filter((item) => !deleted.includes(item?.id));
    const added = [];
    localItems.forEach((item) => {
      if (baseItems.has(item?.id) && same(baseItems.get(item.id), item)) return;
      let entry = item;
      const index = result.findIndex((candidate) => candidate?.id === entry?.id);
      if (index >= 0) {
        const current = result[index];
        // Una solicitud con revisión mayor en el servidor (respuesta de Comercial) prevalece.
        if (key === "requests" && (Number(current.revision) || 0) > (Number(entry.revision) || 0)) return;
        if (key === "audit" && !baseItems.has(entry.id) && !same(current, entry)) {
          entry = { ...entry, id: `AUD-${counters.nextAudit}` };
          counters.nextAudit = (Number(counters.nextAudit) || 0) + 1;
          added.push(entry);
          return;
        }
        result[index] = entry;
      } else {
        added.push(entry);
      }
    });
    merged.collections[key] = [...added, ...result];
  });
  ["vehicles", "drivers"].forEach((key) => {
    const value = { ...(remote?.[key] || {}) };
    Object.entries(local?.[key] || {}).forEach(([id, fields]) => {
      if (!same(base?.[key]?.[id], fields)) value[id] = fields;
    });
    merged[key] = value;
  });
  merged.maintenancePeriod = same(base?.maintenancePeriod, local?.maintenancePeriod)
    ? remote?.maintenancePeriod
    : local?.maintenancePeriod;
  merged.counters = counters;
  return merged;
}

const nowLabel = () => new Intl.DateTimeFormat("es-CL", {
  day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
}).format(new Date());

function logEvent(user, action, entity, detail) {
  const entry = {
    id: `AUD-${nextAudit++}`,
    date: nowLabel(),
    user,
    action,
    entity,
    detail
  };
  state.audit.unshift(entry);
  return entry;
}

// Las cargas de archivos (CSV, XLS, XML) solo se permiten a la cuenta Administrador; la API lo exige igual.
export const canUploadFiles = () => state.accountRole === "Administrador";

export function getState() {
  return state;
}

// La solicitud creada localmente se reemplaza por la versión con ID asignado por el servidor.
export function applyServerRequest(localId, serverRequest, serverNextRequest) {
  const index = state.requests.findIndex((item) => item.id === localId);
  if (index >= 0) state.requests[index] = serverRequest;
  else state.requests.unshift(serverRequest);
  state.audit.forEach((entry) => { if (entry.entity === localId) entry.entity = serverRequest.id; });
  if (Number.isInteger(serverNextRequest)) nextRequest = Math.max(nextRequest, serverNextRequest);
  return serverRequest;
}

export function discardLocalRequest(requestId) {
  state.requests = state.requests.filter((item) => item.id !== requestId);
  state.audit = state.audit.filter((entry) => entry.entity !== requestId);
}

// Incorpora solicitudes creadas o actualizadas desde otras cuentas sin pisar cambios locales.
// replaceAll: perfiles que no guardan el estado completo (Comercial, Abastecimiento) adoptan la versión del servidor.
export function mergeRemoteRequests(snapshot, { replaceAll = false } = {}) {
  const remote = snapshot?.collections?.requests;
  if (!Array.isArray(remote)) return 0;
  nextRequest = Math.max(nextRequest, Number(snapshot.counters?.nextRequest) || 0);
  const local = new Map(state.requests.map((item) => [item.id, item]));
  if (replaceAll) {
    const changed = remote.filter((item) => JSON.stringify(local.get(item?.id)) !== JSON.stringify(item)).length;
    state.requests = remote;
    return changed;
  }
  let changed = 0;
  const added = [];
  remote.forEach((item) => {
    if (!item?.id) return;
    const current = local.get(item.id);
    if (!current) {
      added.push(item);
      changed += 1;
    } else if ((Number(item.revision) || 0) > (Number(current.revision) || 0)) {
      state.requests[state.requests.indexOf(current)] = item;
      changed += 1;
    }
  });
  if (added.length) state.requests = [...added, ...state.requests];
  return changed;
}

export function getActiveUserName() {
  return state.activeUserName || state.users.find((item) => item.roles.includes(state.activeRole))?.name || state.activeRole;
}

export function setActiveUserName(name) {
  state.activeUserName = name;
}

// Acepta un código o la lista de códigos de la cuenta (principal + adicionales).
export function setActiveSellerCode(sellerCode, extraCodes = []) {
  state.activeSellerCode = Number.isInteger(sellerCode) ? sellerCode : null;
  state.activeSellerCodes = state.activeSellerCode === null ? [] : [...new Set([state.activeSellerCode, ...(Array.isArray(extraCodes) ? extraCodes : []).map(Number).filter(Number.isInteger)])];
}

const sellerCodesOf = (seller) => [...new Set([seller.sellerCode, ...(Array.isArray(seller.sellerCodes) ? seller.sellerCodes : [])].map(Number).filter(Number.isInteger))];

// Cartera de un Administrativo: comerciales asignados (máx. 5) cuyas NV y solicitudes gestiona.
export function setPortfolioSellers(sellers) {
  state.portfolioSellers = Array.isArray(sellers)
    ? sellers.filter((seller) => Number.isInteger(seller?.sellerCode)).map((seller) => ({ id: seller.id, fullName: seller.fullName, sellerCode: seller.sellerCode, sellerCodes: sellerCodesOf(seller) }))
    : [];
}

// Códigos de vendedor visibles para la vista activa; null = sin restricción (Gerencia).
export function getSellerScope() {
  if (state.activeRole === "Comercial") return state.activeSellerCode === null ? [] : (state.activeSellerCodes?.length ? state.activeSellerCodes : [state.activeSellerCode]);
  if (state.activeRole === "Administrativo") return [...new Set(state.portfolioSellers.flatMap(sellerCodesOf))];
  return null;
}

const inSellerScope = (sellerCode, scope = getSellerScope()) => scope === null || scope.includes(Number(sellerCode));

export function getCommercialSalesNotes() {
  const scope = getSellerScope();
  return scope === null ? state.salesNotes : state.salesNotes.filter((note) => inSellerScope(note.sellerCode, scope));
}

export function getCommercialRequests() {
  const commercial = state.requests.filter((request) => (request.type || "Comercial") === "Comercial");
  const scope = getSellerScope();
  if (scope === null) return commercial;
  return commercial.filter((request) =>
    state.salesNotes.some((note) => note.id === request.nvId && inSellerScope(note.sellerCode, scope))
    || (request.sellerCode !== undefined && inSellerScope(request.sellerCode, scope))
  );
}

export function setActiveRole(role) {
  // Administrador hereda todos los permisos de interfaz de Gerencia; se conserva el rol real para mostrarlo.
  state.accountRole = role;
  state.activeRole = role === "Administrador" ? "Gerencia" : role;
}

export function setAdminUsers(users) {
  state.adminUsers = Array.isArray(users) ? users : [];
  state.adminUsersStatus = "ready";
}

// "pending" mientras se espera al servidor, "error" si falló, "preview" en la vista previa sin API.
export function setAdminUsersStatus(status) {
  state.adminUsersStatus = status;
}

export function getRequest(requestId) {
  return state.requests.find((item) => item.id === requestId);
}

export function getPlan(planId) {
  return state.plans.find((item) => item.id === planId);
}

export function getGuide(guideId) {
  return state.guides.find((item) => item.id === guideId);
}

// Cantidad pendiente de la NV menos lo ya solicitado en solicitudes comerciales previas.
export function getRequestableQty(nvId, code) {
  const note = state.salesNotes.find((item) => item.id === nvId);
  const line = note?.lines?.find((item) => item.code === code);
  if (!line) return 0;
  const requested = state.requests
    .filter((request) => request.nvId === nvId && request.status !== "Anulada")
    .flatMap((request) => request.lines || [])
    .filter((item) => item.code === code)
    .reduce((sum, item) => sum + (Number(item.requested) || 0), 0);
  return Math.max(0, Math.round((line.noteQty - requested) * 1000) / 1000);
}

export function createRequest(input) {
  const note = state.salesNotes.find((item) => item.id === input.nvId);
  if (!note) throw new Error("Selecciona una NV válida.");
  if (!inSellerScope(note.sellerCode)) {
    throw new Error(state.activeRole === "Administrativo"
      ? "Solo puedes crear solicitudes para NV de los comerciales de tu cartera."
      : "Solo puedes crear solicitudes para tus propias Notas de Venta.");
  }
  if (!input.lines.length) throw new Error("Agrega al menos un material a la solicitud.");

  const lines = input.lines.map((line, index) => {
    const sourceLine = note.lines.find((item) => item.code === line.code);
    if (!sourceLine) throw new Error("Cada material debe pertenecer a la NV seleccionada.");
    if (!Number.isFinite(line.quantity) || line.quantity <= 0) throw new Error("Las cantidades deben ser mayores que cero.");
    const requestable = getRequestableQty(note.id, line.code);
    if (line.quantity > requestable) throw new Error(`${sourceLine.product}: la cantidad (${line.quantity}) supera lo pendiente por solicitar (${requestable}).`);
    return {
      id: `SL-${nextRequest}-${index + 1}`,
      product: sourceLine.product,
      code: sourceLine.code,
      requested: line.quantity,
      unit: sourceLine.unit,
      available: null,
      notAvailable: null
    };
  });

  const request = {
    id: `SOL-${nextRequest++}`,
    type: "Comercial",
    originArea: "Comercial",
    createdBy: input.createdBy || input.seller,
    nvId: note.id,
    sellerCode: Number.isFinite(Number(note.sellerCode)) ? Number(note.sellerCode) : undefined,
    client: note.client,
    clientRut: note.clientRut || "",
    seller: input.seller,
    salesNoteSnapshot: {
      id: note.id,
      client: note.client,
      clientRut: note.clientRut || "",
      seller: input.seller,
      date: note.issueDate || note.date || "",
      status: note.status,
      source: "Archivo de artículos pendientes por nota de venta"
    },
    sourceReferences: [note.id],
    requiredDate: input.requiredDate,
    destination: input.destination,
    notes: input.notes,
    status: "Pendiente de validación",
    createdAt: nowLabel(),
    createdOn: new Date().toISOString().slice(0, 10),
    planId: "",
    guideId: "",
    lines
  };
  state.requests.unshift(request);
  logEvent(request.createdBy, "Creó solicitud comercial", request.id, `${note.id} · ${lines.length} materiales`);
  return request;
}

export function createSupplyRequest(input, user) {
  const purchaseOrder = input.purchaseOrderId
    ? state.purchaseOrders.find((item) => item.id === input.purchaseOrderId)
    : null;
  const allowedOperationTypes = [
    "Retiro en proveedor",
    "Despacho a bodega VGV",
    "Despacho a cliente u obra",
    "Otros"
  ];
  const allowedSupplyTypes = ["Reposición", "Traslado", "Otra necesidad"];
  if (input.purchaseOrderId && !purchaseOrder) throw new Error("No se encontró la Orden de Compra seleccionada.");
  if (!allowedOperationTypes.includes(input.operationType)) throw new Error("Selecciona el tipo de operación de abastecimiento.");
  if (!allowedSupplyTypes.includes(input.supplyType)) throw new Error("Selecciona la necesidad de abastecimiento.");
  if (!input.originLocation?.trim() || !input.destination?.trim()) {
    throw new Error("Indica el origen y el destino del abastecimiento.");
  }
  if (!input.lines.length) throw new Error("Agrega al menos un producto a la solicitud.");

  const lines = input.lines.map((line, index) => {
    const product = line.product?.trim();
    if (!product) throw new Error("Indica el producto capturado para la solicitud.");
    if (!Number.isFinite(line.quantity) || line.quantity <= 0) throw new Error("Las cantidades deben ser mayores que cero.");
    return {
      id: `SL-${nextRequest}-${index + 1}`,
      product,
      code: line.code?.trim() || "",
      requested: line.quantity,
      unit: line.unit?.trim() || ""
    };
  });

  const request = {
    id: `SOL-${nextRequest++}`,
    type: "Abastecimiento",
    originArea: "Abastecimiento",
    createdBy: user,
    captureMode: purchaseOrder
      ? "Captura manual · OC referenciada"
      : "Captura manual · solicitud independiente",
    purchaseOrderId: purchaseOrder?.id || "",
    purchaseOrderNumber: purchaseOrder?.number || "",
    purchaseOrderSnapshot: purchaseOrder ? {
      number: purchaseOrder.number,
      supplier: purchaseOrder.supplier,
      supplierRut: purchaseOrder.supplierRut,
      issueDate: purchaseOrder.issueDate,
      expiryDate: purchaseOrder.expiryDate,
      requester: purchaseOrder.requester,
      destination: purchaseOrder.destination || "",
      structureReference: purchaseOrder.structureReference,
      sourceFields: { ...purchaseOrder.sourceFields }
    } : null,
    sourceReferences: purchaseOrder
      ? [purchaseOrder.number]
      : [],
    supplier: purchaseOrder?.supplier || "",
    supplierRut: purchaseOrder?.supplierRut || "",
    operationType: input.operationType,
    supplyType: input.supplyType,
    originLocation: input.originLocation.trim(),
    destination: input.destination.trim(),
    requiredDate: input.requiredDate,
    notes: input.notes.trim(),
    nvId: "",
    client: "",
    seller: "",
    status: "Pendiente de definición",
    createdAt: nowLabel(),
    createdOn: new Date().toISOString().slice(0, 10),
    planId: "",
    guideId: "",
    lines
  };
  state.requests.unshift(request);
  const source = purchaseOrder ? ` · ${purchaseOrder.number}` : "";
  logEvent(user, "Creó solicitud de abastecimiento", request.id, `${request.supplyType} · ${request.operationType}${source} · ${request.originLocation} → ${request.destination}`);
  return request;
}

export function saveValidation(requestId, lineValues, user) {
  const request = getRequest(requestId);
  if (!request) throw new Error("No se encontró la solicitud.");
  if (request.type === "Abastecimiento") throw new Error("La validación de abastecimiento aún está pendiente de definición.");
  if ([REQUEST_RETURNED, REQUEST_CANCELLED].includes(request.status)) throw new Error("La solicitud está devuelta a Comercial o anulada; espera su reenvío.");

  request.lines.forEach((line) => {
    const input = lineValues[line.id];
    if (!input) throw new Error("Completa la disponibilidad de todos los materiales.");
    const available = Number(input.available);
    if (!Number.isFinite(available) || available < 0 || available > line.requested) {
      throw new Error(`La disponibilidad de ${line.product} debe estar entre 0 y ${line.requested}.`);
    }
    line.available = available;
    line.notAvailable = line.requested - available;
    line.maquila = input.maquila === "on";
    line.maquilaStatus = line.maquila ? (line.maquilaStatus === "Confirmada" ? "Confirmada" : "Pendiente") : "";
    line.validationNote = input.note || "";
  });

  const totalAvailable = request.lines.reduce((sum, line) => sum + line.available, 0);
  const fullyAvailable = request.lines.every((line) => line.available === line.requested);
  request.status = totalAvailable === 0 ? "Sin disponibilidad" : fullyAvailable ? "Validada" : "Validada parcialmente";
  request.validation = { updatedAt: nowLabel(), user };
  logEvent(user, "Validó disponibilidad por material", request.id, request.status);
  return request;
}

export function confirmMaquila(requestId, lineId, user) {
  const request = getRequest(requestId);
  const line = request?.lines.find((item) => item.id === lineId);
  if (!line || !line.maquila) throw new Error("La línea no tiene maquila asociada.");
  if (request.planId || request.guideId) throw new Error("La solicitud ya fue planificada.");
  line.maquilaStatus = "Confirmada";
  line.maquilaConfirmedBy = user;
  line.maquilaConfirmedAt = nowLabel();
  logEvent(user, "Confirmó maquila", request.id, `${line.product} · ${line.code}`);
  return request;
}

export const REQUEST_RETURNED = "Devuelta a Comercial";
export const REQUEST_CANCELLED = "Anulada";

export function canReturnRequest(request) {
  return Boolean(request
    && (request.type || "Comercial") === "Comercial"
    && !request.planId && !request.guideId
    && ![REQUEST_RETURNED, REQUEST_CANCELLED].includes(request.status));
}

function addRequestComment(request, user, area, kind, text) {
  request.comments = [...(request.comments || []), { date: nowLabel(), user, area, kind, text }];
}

// Revierte la validación y devuelve la solicitud a Comercial; la validación previa queda como antecedente.
export function returnRequestToCommercial(requestId, comment, user) {
  const request = getRequest(requestId);
  if (!canReturnRequest(request)) throw new Error("Solo se devuelven solicitudes comerciales vigentes y sin planificación.");
  const text = String(comment || "").trim();
  if (!text) throw new Error("Agrega un comentario para la revisión comercial.");
  request.returns = [...(request.returns || []), {
    date: nowLabel(),
    user,
    comment: text,
    previousStatus: request.status,
    previousValidation: request.validation || null,
    lines: request.lines.map((line) => ({
      id: line.id, available: line.available ?? null, notAvailable: line.notAvailable ?? null,
      maquila: Boolean(line.maquila), maquilaStatus: line.maquilaStatus || "", validationNote: line.validationNote || ""
    }))
  }];
  request.lines.forEach((line) => {
    line.available = null;
    line.notAvailable = null;
    line.maquila = false;
    line.maquilaStatus = "";
    line.validationNote = "";
    delete line.maquilaConfirmedBy;
    delete line.maquilaConfirmedAt;
  });
  delete request.validation;
  request.status = REQUEST_RETURNED;
  request.revision = (Number(request.revision) || 0) + 1;
  addRequestComment(request, user, "Logística", "Devolución", text);
  logEvent(user, "Devolvió solicitud a Comercial", request.id, text);
  return request;
}

// Misma regla que StateController::withCommercialResponse (servidor) para Gerencia y vista previa.
export function respondReturnedRequest(requestId, { action, comment, quantities = {} }, user) {
  const request = getRequest(requestId);
  if (!request || request.status !== REQUEST_RETURNED) throw new Error("La solicitud no está devuelta a Comercial.");
  const text = String(comment || "").trim();
  if (!text) throw new Error("Agrega un comentario para Logística.");
  if (action === "cancel") {
    request.status = REQUEST_CANCELLED;
    addRequestComment(request, user, "Comercial", "Anulación", text);
  } else if (action === "resend") {
    const lines = request.lines.map((line) => {
      const value = quantities[line.id] ?? line.requested;
      const qty = Number(value);
      if (!Number.isFinite(qty) || qty < 0 || qty > line.requested) {
        throw new Error(`${line.product}: la cantidad debe estar entre 0 y ${line.requested}.`);
      }
      return { ...line, requested: qty };
    }).filter((line) => line.requested > 0);
    if (!lines.length) throw new Error("Deja al menos un material con cantidad mayor que cero, o anula la solicitud.");
    request.lines = lines;
    request.status = "Pendiente de validación";
    addRequestComment(request, user, "Comercial", "Reenvío", text);
  } else {
    throw new Error("Selecciona reenviar o anular la solicitud.");
  }
  request.revision = (Number(request.revision) || 0) + 1;
  logEvent(user, action === "cancel" ? "Anuló solicitud devuelta" : "Reenvió solicitud a Logística", request.id, text);
  return request;
}

// OC con saldo por recibir para el código de la línea (mercadería en tránsito).
export function getLineTransit(line) {
  if (state.oc.status !== "ok") return null;
  const code = String(line.code || "").trim();
  const orders = (state.oc.lines || [])
    .filter((item) => String(item.code).trim() === code && Number(item.pending) > 0)
    .map((item) => ({ oc: item.oc, supplier: item.supplier, pending: Number(item.pending), ordered: item.ordered, received: item.received, unit: item.unit, warehouse: item.warehouse || "", client: item.client || "", issuedOn: item.issuedOn || "" }))
    .sort((a, b) => String(a.issuedOn).localeCompare(String(b.issuedOn)));
  const total = Math.round(orders.reduce((sum, item) => sum + item.pending, 0) * 1000) / 1000;
  return { total, orders };
}

export function canPlanRequest(request) {
  if (request?.type === "Abastecimiento") {
    return Boolean(request.lines?.length && request.originLocation && request.destination && !request.planId);
  }
  return Boolean(
    request &&
    request.validation &&
    request.lines.some((line) => Number(line.available) > 0) &&
    request.lines.every((line) => !line.maquila || Number(line.available) <= 0 || line.maquilaStatus === "Confirmada") &&
    !request.planId &&
    !request.guideId
  );
}

export function createPlan(input, user) {
  const requests = input.requestIds.map(getRequest);
  if (!requests.length || requests.some((request) => !canPlanRequest(request))) {
    throw new Error("Selecciona solicitudes elegibles que aún no estén planificadas.");
  }

  const plan = {
    id: `PL-${nextPlan++}`,
    name: input.name || `Recorrido · ${input.date}`,
    date: input.date,
    status: "En preparación",
    requestIds: requests.map((request) => request.id),
    guideIds: [],
    vehicleId: "",
    driverId: "",
    stops: [],
    history: []
  };
  state.plans.unshift(plan);
  requests.forEach((request) => {
    request.planId = plan.id;
    request.status = "Planificada";
    logEvent(user, "Incorporó solicitud a planificación", request.id, `${plan.id} · ${request.type} · ${request.originArea}`);
  });
  logEvent(user, "Creó planificación", plan.id, `${requests.length} solicitudes agrupadas`);
  return plan;
}

export function assignPlanResources(planId, vehicleId, driverId, reason, user) {
  const plan = getPlan(planId);
  const vehicle = state.vehicles.find((item) => item.id === vehicleId);
  const driver = state.drivers.find((item) => item.id === driverId);
  if (!plan || !vehicle || !driver) throw new Error("Selecciona una planificación, camión y conductor válidos.");
  const previousVehicle = state.vehicles.find((item) => item.id === plan.vehicleId);
  const previousDriver = state.drivers.find((item) => item.id === plan.driverId);
  if (plan.vehicleId || plan.driverId) {
    if (!reason.trim()) throw new Error("Indica el motivo del cambio de recursos.");
  }
  const historyItem = {
    date: nowLabel(),
    user,
    oldVehicle: previousVehicle?.plate || "Sin asignar",
    newVehicle: vehicle.plate,
    oldDriver: previousDriver?.name || "Sin asignar",
    newDriver: driver.name,
    reason: reason.trim() || "Asignación inicial"
  };
  plan.history.unshift(historyItem);
  plan.vehicleId = vehicle.id;
  plan.driverId = driver.id;
  plan.status = plan.guideIds.length ? plan.status : "Recursos asignados";
  state.vehicles.forEach((item) => {
    if (item.assignment === plan.id) item.assignment = "";
    if (item.id === vehicle.id) item.assignment = plan.id;
  });
  state.drivers.forEach((item) => {
    if (item.assignment === plan.id) item.assignment = "";
    if (item.id === driver.id) item.assignment = plan.id;
  });
  logEvent(user, "Asignó recursos a planificación completa", plan.id, `${historyItem.oldVehicle} / ${historyItem.oldDriver} → ${vehicle.plate} / ${driver.name}`);
  return plan;
}

export function isPlanEditable(plan) {
  return Boolean(plan) && plan.status !== "Cerrada" && plan.status !== "Anulada";
}

function releaseRequestFromPlan(request) {
  request.planId = "";
  request.guideId = "";
  if (request.type === "Abastecimiento") {
    request.status = "Pendiente de definición";
  } else if (!request.validation) {
    request.status = "Pendiente de validación";
  } else {
    const totalAvailable = request.lines.reduce((sum, line) => sum + (Number(line.available) || 0), 0);
    const fullyAvailable = request.lines.every((line) => line.available === line.requested);
    request.status = totalAvailable === 0 ? "Sin disponibilidad" : fullyAvailable ? "Validada" : "Validada parcialmente";
  }
}

export function updatePlan(planId, input, user) {
  const plan = getPlan(planId);
  if (!isPlanEditable(plan)) throw new Error("Solo se editan planificaciones vigentes (no cerradas ni anuladas).");
  if (!input.date) throw new Error("Indica la fecha programada.");
  if (!input.reason?.trim()) throw new Error("Indica el motivo de la edición.");
  const selected = new Set(input.requestIds);
  if (!selected.size) throw new Error("La planificación debe conservar al menos una solicitud. Para eliminarla completa, usa Dar de baja.");
  const removed = plan.requestIds.filter((id) => !selected.has(id)).map(getRequest).filter(Boolean);
  if (removed.some((request) => request.guideId)) throw new Error("No se puede quitar una solicitud con guía incorporada.");
  const added = [...selected].filter((id) => !plan.requestIds.includes(id)).map(getRequest);
  if (added.some((request) => !canPlanRequest(request))) throw new Error("Solo se agregan solicitudes elegibles que aún no estén planificadas.");

  const changes = [];
  const name = input.name?.trim() || plan.name;
  if (name !== plan.name) changes.push(`nombre: ${plan.name} → ${name}`);
  if (input.date !== plan.date) changes.push(`fecha: ${plan.date} → ${input.date}`);
  removed.forEach((request) => {
    releaseRequestFromPlan(request);
    logEvent(user, "Quitó solicitud de planificación", request.id, `${plan.id} · ${input.reason.trim()}`);
  });
  added.forEach((request) => {
    request.planId = plan.id;
    request.status = "Planificada";
    logEvent(user, "Incorporó solicitud a planificación", request.id, `${plan.id} · ${request.type} · ${request.originArea}`);
  });
  if (removed.length) changes.push(`quitadas: ${removed.map((request) => request.id).join(", ")}`);
  if (added.length) changes.push(`agregadas: ${added.map((request) => request.id).join(", ")}`);
  if (!changes.length) throw new Error("No hay cambios para guardar.");
  plan.name = name;
  plan.date = input.date;
  plan.requestIds = plan.requestIds.filter((id) => selected.has(id)).concat(added.map((request) => request.id));
  if (!plan.edits) plan.edits = [];
  plan.edits.unshift({ date: nowLabel(), user, reason: input.reason.trim(), changes });
  logEvent(user, "Editó planificación", plan.id, `${changes.join(" · ")} · Motivo: ${input.reason.trim()}`);
  return plan;
}

export function cancelPlan(planId, reason, user) {
  const plan = getPlan(planId);
  if (!isPlanEditable(plan)) throw new Error("Solo se dan de baja planificaciones vigentes (no cerradas ni anuladas).");
  if (!reason?.trim()) throw new Error("Indica el motivo de la baja.");
  const guides = plan.guideIds.map(getGuide).filter(Boolean);
  if (guides.some((guide) => guide.delivery)) {
    throw new Error("La planificación tiene entregas registradas; no se puede dar de baja.");
  }
  const guideIds = new Set(plan.guideIds);
  state.guides = state.guides.filter((guide) => !guideIds.has(guide.id));
  state.stops = state.stops.filter((stop) => stop.planId !== plan.id);
  const requestIds = [...plan.requestIds];
  requestIds.map(getRequest).filter(Boolean).forEach(releaseRequestFromPlan);
  state.vehicles.forEach((item) => { if (item.assignment === plan.id) item.assignment = ""; });
  state.drivers.forEach((item) => { if (item.assignment === plan.id) item.assignment = ""; });
  plan.cancellation = {
    date: nowLabel(),
    user,
    reason: reason.trim(),
    releasedRequestIds: requestIds,
    removedGuides: guides.map((guide) => guide.externalId)
  };
  plan.status = "Anulada";
  plan.requestIds = [];
  plan.guideIds = [];
  plan.stops = [];
  plan.vehicleId = "";
  plan.driverId = "";
  logEvent(user, "Dio de baja planificación", plan.id, `${requestIds.length} solicitud(es) liberadas${guides.length ? ` · guías retiradas: ${plan.cancellation.removedGuides.join(", ")}` : ""} · Motivo: ${reason.trim()}`);
  return plan;
}

export function addGuideToPlan(planId, input, user) {
  const plan = getPlan(planId);
  const request = input.requestId ? getRequest(input.requestId) : null;
  if (!plan) throw new Error("Selecciona una planificación válida.");
  if (input.requestId && (!request || request.planId !== plan.id)) {
    throw new Error("La solicitud asociada debe pertenecer a la planificación seleccionada.");
  }
  if (request?.type === "Abastecimiento") throw new Error("No se vincula una guía directamente con una solicitud de abastecimiento.");
  if (!plan.vehicleId || !plan.driverId) throw new Error("Asigna camión y conductor antes de incorporar una guía.");
  if (request?.guideId) throw new Error("Esta solicitud ya tiene una guía incorporada.");
  if (!input.guideNumber?.trim()) throw new Error("Ingresa el número de la guía emitida.");
  const note = request ? state.salesNotes.find((item) => item.id === request.nvId) : null;
  const guideClient = (request ? (note?.client || request.client) : input.client) || "";
  const guideRut = (request ? (note?.clientRut || request.clientRut) : input.clientRut) || "";
  if (!input.issueDate || !guideClient.trim() || !guideRut.trim() || !input.reference?.trim() || !input.issuedBy?.trim()) {
    throw new Error("Completa los datos de emisión, cliente, RUT, referencia y usuario emisor.");
  }

  const guide = {
    id: `GD-${nextGuide++}`,
    externalId: input.guideNumber.trim(),
    guideNumber: input.guideNumber.trim(),
    issueDate: input.issueDate,
    requestId: request?.id || "",
    planId: plan.id,
    client: guideClient.trim(),
    clientRut: guideRut.trim(),
    reference: input.reference.trim(),
    issuedBy: input.issuedBy.trim(),
    nvId: request?.nvId || "",
    resourceSnapshot: {
      vehicleId: plan.vehicleId,
      driverId: plan.driverId,
      plate: state.vehicles.find((item) => item.id === plan.vehicleId)?.plate || "",
      driverName: state.drivers.find((item) => item.id === plan.driverId)?.name || "",
      driverRut: state.drivers.find((item) => item.id === plan.driverId)?.rut || "",
      recordedAt: nowLabel()
    },
    status: "Incorporada",
    delivery: null,
    reopenHistory: []
  };
  state.guides.unshift(guide);
  plan.guideIds.push(guide.id);
  if (request) {
    request.guideId = guide.id;
    request.status = "Guía incorporada";
  }
  plan.status = "En ejecución";
  logEvent(user, "Simuló incorporación de referencia de guía", guide.id, `Asociada a ${plan.id}${request ? ` · ${request.id}` : ""} · ${guide.guideNumber}`);
  return guide;
}

export function addStop(planId, input, user) {
  const plan = getPlan(planId);
  if (!plan) throw new Error("Selecciona una planificación válida.");
  const stop = {
    id: `ST-${nextStop++}`,
    planId,
    order: plan.stops.length + 1,
    type: input.type,
    name: input.name,
    address: input.address,
    status: "Pendiente",
    photo: ""
  };
  state.stops.push(stop);
  plan.stops.push(stop.id);
  logEvent(user, "Agregó punto al recorrido", plan.id, `${stop.order}. ${stop.type}: ${stop.name}`);
  return stop;
}

export function recordPickup(stopId, result, evidenceName, user) {
  const stop = state.stops.find((item) => item.id === stopId);
  if (!stop || stop.type !== "Retiro") throw new Error("Selecciona un punto de retiro válido.");
  if (!evidenceName) throw new Error("El retiro requiere una fotografía de respaldo.");
  stop.status = result;
  stop.photo = evidenceName;
  stop.user = user;
  stop.date = nowLabel();
  logEvent(user, `Registró retiro ${result.toLowerCase()}`, stop.id, `Respaldo: ${evidenceName}`);
  return stop;
}

export function recordDelivery(guideId, result, observation, evidenceName, user) {
  const guide = getGuide(guideId);
  if (!guide) throw new Error("No se encontró la guía.");
  if (!result) throw new Error("Selecciona el resultado de entrega.");
  if ((result === "Completa" || result === "Parcial") && !evidenceName) {
    throw new Error("La entrega completa o parcial requiere fotografía.");
  }
  if ((result === "Parcial" || result === "No recepcionada") && !observation.trim()) {
    throw new Error("Agrega una observación para la entrega parcial o No recepcionada.");
  }

  const event = {
    result,
    observation: observation.trim(),
    evidenceName: evidenceName || "",
    user,
    date: nowLabel()
  };
  if (!guide.deliveryHistory) guide.deliveryHistory = [];
  if (guide.delivery) guide.deliveryHistory.unshift({ ...guide.delivery });
  guide.deliveryHistory.unshift({ ...event });
  guide.delivery = event;
  guide.status = "Incorporada";
  let createdCase = null;
  if (result === "Parcial" || result === "No recepcionada") {
    createdCase = {
      id: `REV-${String(nextReview++).padStart(4, "0")}`,
      guideId: guide.id,
      planId: guide.planId,
      result,
      reason: observation.trim(),
      status: "Abierto",
      createdAt: event.date,
      user
    };
    state.reviewCases.unshift(createdCase);
  }

  const plan = getPlan(guide.planId);
  if (plan && isPlanClosable(plan)) {
    plan.status = "Cerrada";
    plan.closedAt = event.date;
  }
  logEvent(user, `Registró entrega ${result.toLowerCase()}`, guide.id, evidenceName ? `Respaldo: ${evidenceName}` : `Observación: ${observation.trim()}`);
  return { guide, createdCase, plan };
}

export function isPlanClosable(plan) {
  if (!plan || !plan.guideIds.length) return false;
  return plan.guideIds.every((guideId) => {
    const guide = getGuide(guideId);
    if (!guide?.delivery) return false;
    if (guide.delivery.result === "Completa" || guide.delivery.result === "Parcial") {
      return Boolean(guide.delivery.evidenceName);
    }
    if (guide.delivery.result === "No recepcionada") {
      return Boolean(guide.delivery.observation.trim());
    }
    return false;
  });
}

export function reopenGuide(guideId, reason, user) {
  const guide = getGuide(guideId);
  if (!guide) throw new Error("No se encontró la guía.");
  if (!reason.trim()) throw new Error("Indica el motivo de la disconformidad documental.");
  const record = {
    reason: reason.trim(),
    user,
    date: nowLabel(),
    preservedExternalId: guide.externalId,
    preservedDelivery: guide.delivery ? { ...guide.delivery } : null
  };
  guide.reopenHistory.unshift(record);
  guide.status = "Reabierta para revisión documental";
  logEvent(user, "Reabrió guía por disconformidad documental", guide.id, record.reason);
  return guide;
}

export function resolveReviewCase(caseId, resolution, note, user) {
  const review = state.reviewCases.find((item) => item.id === caseId);
  if (!review) throw new Error("No se encontró el caso de revisión.");
  if (!resolution) throw new Error("Selecciona una resolución.");
  if (!note.trim()) throw new Error("Agrega una observación para la resolución.");
  review.status = "Resuelto";
  review.resolution = resolution;
  review.resolutionNote = note.trim();
  review.resolvedAt = nowLabel();
  review.resolvedBy = user;
  logEvent(user, "Registró resolución de caso", caseId, `${resolution}: ${note.trim()}`);
  return review;
}

export function createIncident(input, user) {
  const incident = {
    id: `INC-${String(nextIncident++).padStart(3, "0")}`,
    planId: input.planId,
    guideId: input.guideId || "",
    type: input.type,
    description: input.description.trim(),
    status: "Nuevo",
    user,
    date: nowLabel(),
    evidence: input.evidence || ""
  };
  state.incidents.unshift(incident);
  logEvent(user, "Registró incidencia", incident.id, incident.description);
  return incident;
}

// Seguimiento comercial por NV: se guarda en el estado de la intranet (no en Compudata) y sobrevive a las reimportaciones.
export function getNoteFollowUps(nvId) {
  return state.noteFollowUps.filter((entry) => entry.nvId === nvId);
}

export function getNoteFollowUp(nvId) {
  return state.noteFollowUps.find((entry) => entry.nvId === nvId) || null;
}

export function saveNoteFollowUp(nvId, input, user) {
  const comment = String(input.comment || "").trim();
  const nextDelivery = String(input.nextDelivery || "");
  if (!state.salesNotes.some((note) => note.id === nvId)) throw new Error(`La NV ${nvId} no está en los pendientes cargados.`);
  if (!comment) throw new Error("Escribe un comentario.");
  if (nextDelivery && !/^\d{4}-\d{2}-\d{2}$/.test(nextDelivery)) throw new Error("La fecha de próxima entrega no es válida.");
  const entry = { id: `SEG-${nextFollowUp++}`, nvId, comment, nextDelivery, user, date: new Date().toISOString() };
  state.noteFollowUps.unshift(entry);
  logEvent(user, "Registró seguimiento de NV", nvId, `${nextDelivery ? `Próxima entrega ${nextDelivery}. ` : ""}${comment}`);
  return entry;
}

export const MAINTENANCE_TODAY = "2026-11-20";
const SOON_DAYS = 30;
const SOON_KM = 1500;

export function getMaintenanceRecords(vehicleId) {
  return state.maintenance
    .filter((item) => item.vehicleId === vehicleId)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

// El plan vigente proviene de la última mantención registrada; las reparaciones no reprograman.
export function getMaintenanceSummary(vehicle) {
  const records = getMaintenanceRecords(vehicle.id);
  const last = records.find((item) => item.kind === "Mantención");
  const nextDate = last?.nextDate || "";
  const nextMileage = last?.nextMileage ?? null;
  let status = "Sin programar";
  if (last && (nextDate || nextMileage !== null)) {
    const daysLeft = nextDate ? Math.round((new Date(`${nextDate}T12:00:00`) - new Date(`${MAINTENANCE_TODAY}T12:00:00`)) / 86400000) : Infinity;
    const kmLeft = nextMileage !== null ? nextMileage - vehicle.mileage : Infinity;
    if (daysLeft < 0 || kmLeft < 0) status = "Atrasada";
    else if (daysLeft <= SOON_DAYS || kmLeft <= SOON_KM) status = "Próxima";
    else status = "Vigente";
  }
  return {
    status,
    last,
    nextDate,
    nextMileage,
    total: records.reduce((sum, item) => sum + item.cost, 0),
    maintenanceTotal: records.filter((item) => item.kind === "Mantención").reduce((sum, item) => sum + item.cost, 0),
    repairTotal: records.filter((item) => item.kind === "Reparación").reduce((sum, item) => sum + item.cost, 0)
  };
}

export function setMaintenancePeriod(period) {
  state.maintenancePeriod = period;
}

export function getPeriodExpenses(period = state.maintenancePeriod) {
  const [year, month] = MAINTENANCE_TODAY.split("-");
  const start = period === "month" ? `${year}-${month}-01` : period === "year" ? `${year}-01-01` : "";
  return state.maintenance.filter((item) => !start || (item.date >= start && item.date <= MAINTENANCE_TODAY)).reduce((sum, item) => sum + item.cost, 0);
}

export function getTollRecords(vehicleId = "") {
  return state.tolls
    .filter((item) => !vehicleId || item.vehicleId === vehicleId)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

export function getTollExpenses(vehicleId = "", period = state.maintenancePeriod) {
  const [year, month] = MAINTENANCE_TODAY.split("-");
  const start = period === "month" ? `${year}-${month}-01` : period === "year" ? `${year}-01-01` : "";
  return getTollRecords(vehicleId)
    .filter((item) => !start || (item.date >= start && item.date <= MAINTENANCE_TODAY))
    .reduce((sum, item) => sum + item.cost, 0);
}

export function getVehicleGpsMileage(vehicle) {
  const gpsMileage = getVehicleOnwayRecord(vehicle)?.mileage;
  if (Number.isFinite(gpsMileage) && gpsMileage >= 0) return gpsMileage;
  return Number(vehicle.mileage) || 0;
}

export function importTollRecords(rows, user) {
  let imported = 0;
  for (const row of rows) {
    const vehicle = state.vehicles.find((item) => item.plate.trim().toUpperCase() === row.plate.trim().toUpperCase());
    if (!vehicle) throw new Error(`Patente no encontrada: ${row.plate}`);
    const date = row.date.trim();
    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(date)) throw new Error(`Fecha inválida para ${row.plate}. Usa AAAA-MM-DD.`);
    const cost = Number(String(row.cost).replace(/\./g, "").replace(",", "."));
    const mileage = Number(String(row.mileage).replace(/\./g, "").replace(",", "."));
    if (!Number.isFinite(cost) || cost < 0) throw new Error(`Costo inválido para ${row.plate}.`);
    if (!Number.isFinite(mileage) || mileage < 0) throw new Error(`Kilometraje inválido para ${row.plate}.`);
    state.tolls.push({
      id: `PEA-${String(Date.now()).slice(-8)}-${imported + 1}`,
      vehicleId: vehicle.id,
      date,
      cost,
      mileage,
      plaza: row.plaza || "Sin detalle",
      source: "import",
    });
    if (mileage > vehicle.mileage) {
      vehicle.mileage = mileage;
    }
    imported += 1;
  }
  if (imported) logEvent(user, "Importó peajes", "Peajes", `${imported} registro(s) cargado(s)`);
  return imported;
}

export function createMaintenanceRecord(input, user) {
  const vehicle = state.vehicles.find((item) => item.id === input.vehicleId);
  if (!vehicle) throw new Error("Selecciona un vehículo válido.");
  if (!["Mantención", "Reparación"].includes(input.kind)) throw new Error("Selecciona el tipo de registro.");
  if (!input.date || input.date > MAINTENANCE_TODAY) throw new Error("La fecha es obligatoria y no puede ser futura.");
  const mileage = Number(input.mileage);
  const cost = Number(input.cost);
  if (!Number.isFinite(mileage) || mileage < 0) throw new Error("Ingresa un kilometraje válido.");
  if (!Number.isFinite(cost) || cost < 0) throw new Error("Ingresa un costo válido.");
  if (!input.description.trim()) throw new Error("Describe el trabajo realizado.");
  const nextMileage = input.nextMileage === "" || input.nextMileage == null ? null : Number(input.nextMileage);
  if (nextMileage !== null && (!Number.isFinite(nextMileage) || nextMileage <= mileage)) throw new Error("El próximo kilometraje debe ser mayor al registrado.");
  if (input.nextDate && input.nextDate <= input.date) throw new Error("La próxima fecha debe ser posterior a la fecha del registro.");
  const record = {
    id: `MNT-${String(nextMaintenance++).padStart(3, "0")}`,
    vehicleId: vehicle.id,
    kind: input.kind,
    date: input.date,
    mileage,
    description: input.description.trim(),
    provider: input.provider.trim(),
    cost,
    nextDate: input.kind === "Mantención" ? input.nextDate || "" : "",
    nextMileage: input.kind === "Mantención" ? nextMileage : null
  };
  state.maintenance.push(record);
  if (mileage > vehicle.mileage) vehicle.mileage = mileage;
  logEvent(user, `Registró ${record.kind.toLowerCase()}`, `${record.id} · ${vehicle.plate}`, record.description);
  return record;
}
