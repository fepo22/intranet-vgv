const express = require("express");
const { getOnwayClient, OnwayError } = require("./onway");

const TIME_ZONE = "America/Santiago";
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ID_LENGTH = 1024;
const MAX_ALL_PAGES = 40;

function badRequest(message) {
  return new OnwayError(message, 400);
}

function offsetMs(instant, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit"
  }).formatToParts(new Date(instant)).map((part) => [part.type, part.value]));
  const wall = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  return wall - Math.floor(instant / 1000) * 1000;
}

// Inicio del día local (o el primer instante válido si el cambio de horario omite la medianoche).
function localDayStartUtc(dateText, timeZone = TIME_ZONE) {
  const [year, month, day] = dateText.split("-").map(Number);
  const wallMidnight = Date.UTC(year, month - 1, day);
  let guess = wallMidnight - offsetMs(wallMidnight, timeZone);
  guess = wallMidnight - offsetMs(guess, timeZone);
  return guess;
}

function isValidDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

const toApiDate = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

function chileDayRange(dateText, timeZone = TIME_ZONE) {
  const start = localDayStartUtc(dateText, timeZone);
  const next = new Date(`${dateText}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const end = localDayStartUtc(next.toISOString().slice(0, 10), timeZone) - 1000;
  return { from: toApiDate(start), to: toApiDate(end) };
}

function parseInstant(text, name) {
  if (isValidDate(text)) return Date.parse(`${text}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(text) || Number.isNaN(Date.parse(text))) {
    throw badRequest(`${name} debe tener formato AAAA-MM-DD o AAAA-MM-DDThh:mm:ssZ (UTC).`);
  }
  return Date.parse(text);
}

// Acepta fecha=AAAA-MM-DD (día local de Chile) o from/to en UTC; Onway admite como máximo un día.
function dateRange(query) {
  if (query.fecha) {
    if (!isValidDate(query.fecha)) throw badRequest("fecha debe tener formato AAAA-MM-DD.");
    return chileDayRange(query.fecha);
  }
  if (!query.from || !query.to) throw badRequest("Indica fecha=AAAA-MM-DD (día de Chile) o from y to en UTC.");
  const from = parseInstant(String(query.from), "from");
  const to = parseInstant(String(query.to), "to");
  if (to < from) throw badRequest("to debe ser posterior a from.");
  if (to - from > DAY_MS) throw badRequest("El rango entre from y to no puede superar un día.");
  return { from: String(query.from), to: String(query.to) };
}

function pagination(query) {
  const page = query.page === undefined ? 0 : Number(query.page);
  const pageSize = query.pageSize === undefined ? 50 : Number(query.pageSize);
  if (!Number.isInteger(page) || page < 0) throw badRequest("page debe ser un entero mayor o igual a 0.");
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) throw badRequest("pageSize debe estar entre 1 y 50.");
  return { page, pageSize };
}

function pick(query, name, allowed) {
  const value = query[name];
  if (value === undefined) return undefined;
  if (!allowed.includes(value)) throw badRequest(`${name} admite: ${allowed.join(", ")}.`);
  return value;
}

function opaqueId(value, name) {
  if (typeof value !== "string" || !value || value.length > MAX_ID_LENGTH) throw badRequest(`${name} no es válido.`);
  return value;
}

// Recorre páginas de 50 registros hasta completar "records" (con tope de seguridad).
async function fetchAllPages(fetchPage, baseQuery) {
  const content = [];
  let records = 0;
  for (let page = 0; page < MAX_ALL_PAGES; page += 1) {
    const result = await fetchPage({ ...baseQuery, page, pageSize: 50 });
    const items = Array.isArray(result?.content) ? result.content : [];
    records = Number(result?.records) || records;
    content.push(...items);
    if (items.length < 50 || (records && content.length >= records)) break;
  }
  return { records: records || content.length, content };
}

function createGpsRouter({ getClient = getOnwayClient } = {}) {
  const router = express.Router();
  const handle = (fn) => async (req, res) => {
    try {
      res.json(await fn(req, getClient()));
    } catch (error) {
      if (error instanceof OnwayError) {
        return res.status(error.status).json({ error: error.message, ...(error.upstreamStatus ? { upstreamStatus: error.upstreamStatus } : {}) });
      }
      console.error("Error inesperado en la integración GPS:", error.message);
      res.status(500).json({ error: "Error inesperado al consultar Onway." });
    }
  };

  router.get("/estado", handle((req, client) => client.status()));

  router.get("/cliente", handle((req, client) => client.getClient()));

  router.get("/vehiculos", handle((req, client) => {
    const query = {
      automotorExpandEnum: pick(req.query, "expand", ["none", "geolocationInfo"]),
      autotomotFieldSortEnum: pick(req.query, "sort", ["id", "plate", "imei", "alias"]),
      directionSortEnum: pick(req.query, "direction", ["asc", "desc"])
    };
    if (req.query.todas === "1") return fetchAllPages((q) => client.listAutomotors(q), query);
    return client.listAutomotors({ ...query, ...pagination(req.query) });
  }));

  router.post("/vehiculos/buscar", express.json({ limit: "16kb" }), handle((req, client) => {
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
    const automotorFieldSearchEnum = pick(body, "campo", ["plate", "imei", "alias"]);
    const value = typeof body.valor === "string" ? body.valor.trim() : "";
    if (!automotorFieldSearchEnum || !value || value.length > 100) throw badRequest("Indica campo (plate, imei o alias) y valor.");
    return client.searchAutomotors({
      automotorFieldSearchEnum,
      value,
      automotorExpandEnum: pick(body, "expand", ["none", "geolocationInfo"]) || "none",
      ...pagination(body)
    });
  }));

  router.get("/vehiculos/:automotorId", handle((req, client) => client.getAutomotor(opaqueId(req.params.automotorId, "automotorId"))));

  router.get("/vehiculos/:automotorId/puntaje", handle((req, client) => client.getDrivingScore(opaqueId(req.params.automotorId, "automotorId"), dateRange(req.query))));

  router.get("/dispositivos", handle((req, client) => {
    const query = {
      deviceExpandEnum: pick(req.query, "expand", ["none", "geolocationInfo"]),
      deviceFieldSortEnum: pick(req.query, "sort", ["id", "imei", "type"]),
      directionSortEnum: pick(req.query, "direction", ["asc", "desc"])
    };
    if (req.query.todas === "1") return fetchAllPages((q) => client.listDevices(q), query);
    return client.listDevices({ ...query, ...pagination(req.query) });
  }));

  router.post("/dispositivos/indicadores", express.json({ limit: "64kb" }), handle((req, client) => {
    const deviceIds = req.body?.deviceIds;
    if (!Array.isArray(deviceIds) || !deviceIds.length || deviceIds.length > 100) throw badRequest("deviceIds debe ser una lista de 1 a 100 identificadores.");
    deviceIds.forEach((id) => opaqueId(id, "deviceIds"));
    return client.getOperationIndicators(deviceIds, { ...dateRange(req.query), ...pagination(req.query) });
  }));

  router.get("/dispositivos/:deviceId", handle((req, client) => client.getDevice(opaqueId(req.params.deviceId, "deviceId"))));
  router.get("/dispositivos/:deviceId/ultima-ubicacion", handle((req, client) => client.getLastLocation(opaqueId(req.params.deviceId, "deviceId"))));
  router.get("/dispositivos/:deviceId/odometro", handle((req, client) => client.getCurrentOdometer(opaqueId(req.params.deviceId, "deviceId"))));
  router.get("/dispositivos/:deviceId/historial", handle((req, client) => client.getHistory(opaqueId(req.params.deviceId, "deviceId"), { ...dateRange(req.query), ...pagination(req.query) })));
  router.get("/dispositivos/:deviceId/alertas", handle((req, client) => client.getAlerts(opaqueId(req.params.deviceId, "deviceId"), { ...dateRange(req.query), ...pagination(req.query) })));
  router.get("/dispositivos/:deviceId/viajes", handle((req, client) => client.getTrips(opaqueId(req.params.deviceId, "deviceId"), { ...dateRange(req.query), ...pagination(req.query) })));
  router.get("/dispositivos/:deviceId/viajes/:tripKey", handle((req, client) => client.getTrip(opaqueId(req.params.deviceId, "deviceId"), opaqueId(req.params.tripKey, "tripKey"))));

  router.get("/unidades", handle((req, client) => client.listGpsUnits(pagination(req.query))));

  return router;
}

module.exports = { createGpsRouter, chileDayRange, dateRange };
