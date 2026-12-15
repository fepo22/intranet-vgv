// Cliente de Customer API (Location World) para el canal Entel Onway.
// Las credenciales llegan solo por variables de entorno; tokens y contraseñas nunca se registran.

const fsp = require("node:fs").promises;
const path = require("node:path");

const REQUIRED_VARIABLES = ["ONWAY_CLIENT_ID", "ONWAY_CLIENT_SECRET", "ONWAY_USERNAME", "ONWAY_PASSWORD"];
const TOKEN_REFRESH_MARGIN_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 20000;
// La API permite 2 solicitudes por segundo por IP; se deja margen.
const MIN_INTERVAL_MS = 550;
const MAX_RETRIES = 3;

class OnwayError extends Error {
  constructor(message, status, upstreamStatus) {
    super(message);
    this.name = "OnwayError";
    this.status = status;
    this.upstreamStatus = upstreamStatus;
  }
}

function readConfig(env = process.env) {
  const missing = REQUIRED_VARIABLES.filter((name) => !env[name]);
  const subdomain = env.ONWAY_SUBDOMAIN || "entelfleet";
  const domain = env.ONWAY_DOMAIN || "fleet";
  const apiBase = (env.ONWAY_API_URL || "https://customer-api.location-world.com").replace(/\/+$/, "");
  return {
    configured: missing.length === 0,
    missing,
    clientId: env.ONWAY_CLIENT_ID,
    clientSecret: env.ONWAY_CLIENT_SECRET,
    username: env.ONWAY_USERNAME,
    password: env.ONWAY_PASSWORD,
    accessToken: env.ONWAY_ACCESS_TOKEN || "",
    tokenExpiresAt: env.ONWAY_TOKEN_EXPIRES_AT || "",
    tokenCachePath: env.ONWAY_TOKEN_CACHE_PATH || "",
    authUrl: env.ONWAY_AUTH_URL || "https://location-world.auth0.com/oauth/token",
    audience: env.ONWAY_AUDIENCE || "https://customer-api.location-world.com",
    baseUrl: `${apiBase}/v1/${encodeURIComponent(domain)}/${encodeURIComponent(subdomain)}`
  };
}

const UPSTREAM_MESSAGES = {
  400: "Onway rechazó la consulta por parámetros inválidos.",
  401: "Onway denegó el acceso: credenciales vencidas o el usuario no tiene permiso sobre ese dato.",
  403: "El token de Onway no tiene el scope requerido para este servicio.",
  404: "Onway no encontró la ruta o el recurso solicitado.",
  409: "Onway no pudo descifrar un identificador; se requiere una nueva sesión.",
  429: "Se superó el límite de solicitudes de Onway. Intenta nuevamente en unos segundos.",
  500: "Onway informó un error interno.",
  503: "Onway no está disponible temporalmente.",
  504: "Onway no respondió a tiempo."
};

function mapUpstreamError(status) {
  const message = UPSTREAM_MESSAGES[status] || `Onway respondió con el código ${status}.`;
  const local = status === 400 || status === 404 ? status : status === 429 ? 429 : status >= 500 ? 503 : 502;
  return new OnwayError(message, local, status);
}

function retryDelayMs(response, attempt) {
  const header = Number(response.headers.get("retry-after"));
  if (Number.isFinite(header) && header > 0) return Math.min(header, 30) * 1000;
  return 1000 * 2 ** attempt;
}

function createOnwayClient({ env = process.env, fetchImpl = globalThis.fetch, sleep, now = Date.now } = {}) {
  const config = readConfig(env);
  const wait = sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  let token = null;
  let tokenPromise = null;
  let session = null;
  let sessionPromise = null;
  let queue = Promise.resolve();
  let lastRequestAt = 0;

  function ensureConfigured() {
    if (!config.configured) {
      throw new OnwayError(`Integración GPS no configurada. Faltan variables de entorno: ${config.missing.join(", ")}.`, 503);
    }
  }

  async function rawFetch(url, options) {
    try {
      return await fetchImpl(url, { ...options, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch (error) {
      throw new OnwayError(error.name === "TimeoutError" ? "Onway no respondió a tiempo." : "No se pudo conectar con Onway.", 503);
    }
  }

  // Serializa las llamadas a la Customer API para respetar el límite de 2 solicitudes por segundo.
  function throttled(fn) {
    const run = queue.then(async () => {
      const elapsed = now() - lastRequestAt;
      if (elapsed < MIN_INTERVAL_MS) await wait(MIN_INTERVAL_MS - elapsed);
      lastRequestAt = now();
      return fn();
    });
    queue = run.catch(() => {});
    return run;
  }

  async function fetchToken() {
    if (config.accessToken) {
      const expiresAt = Date.parse(config.tokenExpiresAt);
      return {
        value: config.accessToken,
        expiresAt: Number.isFinite(expiresAt) ? expiresAt : now() + 24 * 60 * 60 * 1000,
        scope: ""
      };
    }

    if (config.tokenCachePath) {
      try {
        const cached = JSON.parse(await fsp.readFile(config.tokenCachePath, "utf8"));
        const expiresAt = Number(cached.expiresAt);
        if (typeof cached.value === "string" && cached.value && Number.isFinite(expiresAt) && expiresAt - TOKEN_REFRESH_MARGIN_MS > now()) {
          return { value: cached.value, expiresAt, scope: String(cached.scope || "") };
        }
      } catch (error) {
        if (error.code !== "ENOENT") throw new OnwayError("No se pudo leer la caché local del token de Onway.", 503);
      }
    }

    const response = await rawFetch(config.authUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: config.clientId, client_secret: config.clientSecret, audience: config.audience, grant_type: "client_credentials" })
    });
    if (!response.ok) {
      throw new OnwayError(response.status === 401 || response.status === 403
        ? "Auth0 rechazó client_id/client_secret de Onway."
        : `No se pudo obtener el token de Onway (código ${response.status}).`, 502, response.status);
    }
    const body = await response.json();
    if (!body?.access_token) throw new OnwayError("Auth0 no entregó un token de acceso para Onway.", 502);
    const expiresInMs = (Number(body.expires_in) || 86400) * 1000;
    const tokenValue = { value: body.access_token, expiresAt: now() + expiresInMs, scope: String(body.scope || "") };
    if (config.tokenCachePath) {
      try {
        await fsp.mkdir(path.dirname(config.tokenCachePath), { recursive: true, mode: 0o700 });
        await fsp.writeFile(config.tokenCachePath, JSON.stringify({
          value: tokenValue.value,
          expiresAt: tokenValue.expiresAt,
          scope: tokenValue.scope
        }), { encoding: "utf8", mode: 0o600 });
      } catch {
        throw new OnwayError("No se pudo guardar la caché local del token de Onway.", 503);
      }
    }
    return tokenValue;
  }

  async function getToken() {
    if (token && token.expiresAt - TOKEN_REFRESH_MARGIN_MS > now()) return token.value;
    if (!tokenPromise) {
      tokenPromise = fetchToken().then((value) => { token = value; return value; }).finally(() => { tokenPromise = null; });
    }
    return (await tokenPromise).value;
  }

  async function createSession() {
    const accessToken = await getToken();
    const response = await throttled(() => rawFetch(`${config.baseUrl}/sessions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", "api-version": "1.0" },
      body: JSON.stringify({ username: config.username, password: config.password })
    }));
    if (!response.ok) {
      if (response.status === 401) throw new OnwayError("Onway rechazó el usuario o la contraseña de la plataforma.", 502, 401);
      throw mapUpstreamError(response.status);
    }
    const body = await response.json();
    if (!body?.clientId || !body?.userId) throw new OnwayError("Onway no devolvió clientId/userId al crear la sesión.", 502);
    return { clientId: body.clientId, userId: body.userId, createdAt: new Date(now()).toISOString() };
  }

  async function getSession() {
    ensureConfigured();
    if (session) return session;
    if (!sessionPromise) {
      sessionPromise = createSession().then((value) => { session = value; return value; }).finally(() => { sessionPromise = null; });
    }
    return sessionPromise;
  }

  function buildUrl(path, query) {
    const url = new URL(`${config.baseUrl}${path}`);
    for (const [key, value] of Object.entries(query || {})) {
      if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
    }
    return url;
  }

  // path recibe la sesión para armar rutas con clientId/userId cifrados.
  async function request(method, pathFor, { query, body } = {}) {
    ensureConfigured();
    let renewedCredentials = false;
    for (let attempt = 0; ; attempt += 1) {
      const current = await getSession();
      const accessToken = await getToken();
      const url = buildUrl(pathFor(current), query);
      const response = await throttled(() => rawFetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "api-version": "1.0",
          ...(body ? { "Content-Type": "application/json" } : {})
        },
        body: body ? JSON.stringify(body) : undefined
      }));
      if (response.ok) return response.status === 204 ? null : response.json();

      if ((response.status === 401 || response.status === 409) && !renewedCredentials) {
        renewedCredentials = true;
        session = null;
        // 401 deniega una sesión o credencial, no obliga a generar otro token cada 24 horas.
        continue;
      }
      if ([429, 500, 503, 504].includes(response.status) && attempt < MAX_RETRIES) {
        await wait(retryDelayMs(response, attempt));
        continue;
      }
      throw mapUpstreamError(response.status);
    }
  }

  const enc = encodeURIComponent;
  const userPath = (suffix = "") => (s) => `/users/${enc(s.userId)}${suffix}`;
  const devicePath = (deviceId, suffix = "") => (s) => `/users/${enc(s.userId)}/devices/${enc(deviceId)}${suffix}`;
  const clientPath = (suffix = "") => (s) => `/clients/${enc(s.clientId)}${suffix}`;

  return {
    config: { configured: config.configured, missing: config.missing, baseUrl: config.baseUrl },
    getSession,
    async status() {
      const current = await getSession();
      return { configured: true, sessionCreatedAt: current.createdAt, tokenExpiresAt: token ? new Date(token.expiresAt).toISOString() : null, scope: token?.scope || "" };
    },
    getClient: () => request("GET", clientPath()),
    listAutomotors: async (query) => {
      const current = await getSession();
      return request("GET", clientPath("/automotors"), { query: { userId: current.userId, ...query } });
    },
    searchAutomotors: async (body) => {
      const current = await getSession();
      return request("POST", clientPath("/automotors"), { body: { ...body, userId: current.userId } });
    },
    getAutomotor: (automotorId) => request("GET", clientPath(`/automotors/${enc(automotorId)}`)),
    getDrivingScore: (automotorId, query) => request("GET", clientPath(`/automotors/${enc(automotorId)}/driving-score`), { query }),
    getUser: () => request("GET", userPath()),
    listDevices: (query) => request("GET", userPath("/devices"), { query }),
    getDevice: (deviceId) => request("GET", devicePath(deviceId)),
    getLastLocation: (deviceId) => request("GET", devicePath(deviceId, "/last-location")),
    getCurrentOdometer: (deviceId) => request("GET", devicePath(deviceId, "/current-odometer")),
    getHistory: (deviceId, query) => request("GET", devicePath(deviceId, "/history"), { query }),
    getAlerts: (deviceId, query) => request("GET", devicePath(deviceId, "/alerts"), { query }),
    getTrips: (deviceId, query) => request("GET", devicePath(deviceId, "/trips"), { query }),
    getTrip: (deviceId, tripKey) => request("GET", devicePath(deviceId, `/trips/${enc(tripKey)}`)),
    getOperationIndicators: (deviceIds, query) => request("POST", userPath("/devices/trips/operation-indicators"), { query, body: { deviceIds } }),
    listGpsUnits: (query) => request("GET", userPath("/gps-units"), { query })
  };
}

let defaultClient = null;
function getOnwayClient() {
  if (!defaultClient) defaultClient = createOnwayClient();
  return defaultClient;
}

module.exports = { createOnwayClient, getOnwayClient, readConfig, OnwayError, MIN_INTERVAL_MS };
