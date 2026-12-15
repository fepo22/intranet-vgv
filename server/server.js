const express = require("express");
const multer = require("multer");
const fsp = require("fs").promises;
const path = require("path");
const { parseWorkbook } = require("./parse-nv");
const { readStockSnapshot } = require("./stock-database");
const { readSalesPendingSnapshot } = require("./sales-pending-database");
const {
  initializeDatabase,
  readState,
  writeState,
  findAdminByUsername,
  createAdminSession,
  findAdminBySession,
  deleteAdminSession
} = require("./database");
const { verifyPassword } = require("./passwords");
const { createGpsRouter } = require("./gps-routes");
const {
  SESSION_TTL_SECONDS,
  createSessionToken,
  hashSessionToken,
  getSessionToken,
  setSessionCookie,
  clearSessionCookie
} = require("./auth");

const SOURCE_PATH = process.env.NVP_PATH || "";
const SOURCE_TIMEOUT_MS = 8000;
const PORT = Number(process.env.PORT) || 8080;
const ROOT = path.resolve(__dirname, "..");

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

let cache = null;
let manualUpload = null;

function summarize(entry) {
  const lineCount = entry.notes.reduce((sum, note) => sum + note.lines.length, 0);
  const alertCount = entry.notes.reduce((sum, note) => sum + note.lines.reduce((s, line) => s + line.alerts.length, 0), 0);
  return { origin: entry.origin, source: entry.source, importId: entry.importId, issuedFrom: entry.issuedFrom, issuedTo: entry.issuedTo, fileModified: entry.fileModified, readAt: entry.readAt, noteCount: entry.notes.length, lineCount, alertCount };
}

const failedLogins = new Map();
const loginWindowMs = 15 * 60 * 1000;
const maxLoginAttempts = 5;
const dummyPasswordHash = `scrypt$32768$8$1$${"0".repeat(32)}$${"0".repeat(128)}`;

function isLoginBlocked(ip) {
  const now = Date.now();
  if (failedLogins.size > 2000) {
    for (const [address, attempt] of failedLogins) {
      if (now >= attempt.resetAt) failedLogins.delete(address);
    }
  }
  const attempt = failedLogins.get(ip);
  if (!attempt || now >= attempt.resetAt) {
    failedLogins.set(ip, { count: 0, resetAt: now + loginWindowMs });
    return false;
  }
  return attempt.count >= maxLoginAttempts;
}

function recordFailedLogin(ip) {
  const attempt = failedLogins.get(ip) || { count: 0, resetAt: Date.now() + loginWindowMs };
  attempt.count += 1;
  failedLogins.set(ip, attempt);
}

app.post("/api/auth/login", express.json({ limit: "16kb" }), async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  if (isLoginBlocked(ip)) {
    return res.status(429).json({ error: "Demasiados intentos. Espera 15 minutos antes de volver a intentarlo." });
  }

  const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!username || !password || username.length > 80 || password.length > 256) {
    recordFailedLogin(ip);
    return res.status(401).json({ error: "Usuario o contraseña incorrectos." });
  }

  try {
    const admin = await findAdminByUsername(username);
    const validPassword = await verifyPassword(password, admin?.password_hash || dummyPasswordHash);
    if (!admin || !validPassword) {
      recordFailedLogin(ip);
      return res.status(401).json({ error: "Usuario o contraseña incorrectos." });
    }

    failedLogins.delete(ip);
    const token = createSessionToken();
    await createAdminSession(hashSessionToken(token), admin.id);
    setSessionCookie(res, token);
    res.json({
      authenticated: true,
      admin: { username: admin.username },
      expiresInSeconds: SESSION_TTL_SECONDS
    });
  } catch (error) {
    console.error("No se pudo iniciar sesión de administrador:", error.message);
    res.status(500).json({ error: "No se pudo iniciar sesión. Inténtalo más tarde." });
  }
});

app.get("/api/auth/session", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const token = getSessionToken(req);
  if (!token) return res.json({ authenticated: false });

  try {
    const admin = await findAdminBySession(hashSessionToken(token));
    if (!admin) {
      clearSessionCookie(res);
      return res.json({ authenticated: false });
    }
    res.json({
      authenticated: true,
      admin: { username: admin.username },
      expiresInSeconds: admin.expires_in_seconds
    });
  } catch (error) {
    console.error("No se pudo comprobar la sesión de administrador:", error.message);
    res.status(500).json({ error: "No se pudo comprobar la sesión." });
  }
});

app.post("/api/auth/logout", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  clearSessionCookie(res);
  const token = getSessionToken(req);
  try {
    if (token) await deleteAdminSession(hashSessionToken(token));
    res.json({ ok: true });
  } catch (error) {
    console.error("No se pudo eliminar la sesión de administrador:", error.message);
    res.status(500).json({ error: "No se pudo cerrar completamente la sesión." });
  }
});

app.use("/api", async (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  const token = getSessionToken(req);
  if (!token) return res.status(401).json({ error: "Debes iniciar sesión para continuar." });

  try {
    const admin = await findAdminBySession(hashSessionToken(token));
    if (!admin) {
      clearSessionCookie(res);
      return res.status(401).json({ error: "La sesión expiró. Inicia sesión nuevamente." });
    }
    req.admin = admin;
    next();
  } catch (error) {
    console.error("No se pudo validar la sesión para la API:", error.message);
    res.status(500).json({ error: "No se pudo validar la sesión." });
  }
});

// SOURCE_PATH puede ser un archivo o una carpeta; en una carpeta se usa el archivo más reciente, sin importar su nombre.
async function resolveSourceFile() {
  if (!SOURCE_PATH) throw Object.assign(new Error("NV pendiente de integración. No hay una ruta de archivos configurada; puedes cargar el informe manualmente."), { code: "ENOENT" });
  if (!(await fsp.stat(SOURCE_PATH)).isDirectory()) return SOURCE_PATH;
  const names = (await fsp.readdir(SOURCE_PATH)).filter((name) => /\.(csv|xls|xlsx)$/i.test(name) && !name.startsWith("~$"));
  const files = await Promise.all(names.map(async (name) => ({ file: path.join(SOURCE_PATH, name), mtime: (await fsp.stat(path.join(SOURCE_PATH, name))).mtimeMs })));
  files.sort((a, b) => b.mtime - a.mtime);
  if (!files.length) throw Object.assign(new Error("La carpeta no contiene archivos .csv, .xls o .xlsx."), { code: "ENOENT" });
  return files[0].file;
}

async function readFromPath() {
  const file = await resolveSourceFile();
  const stat = await fsp.stat(file);
  if (cache && cache.source === file && cache.fileModified === stat.mtime.toISOString()) return cache;
  const buffer = await fsp.readFile(file);
  cache = {
    notes: parseWorkbook(buffer),
    source: file,
    origin: "ruta",
    fileModified: stat.mtime.toISOString(),
    readAt: new Date().toISOString()
  };
  return cache;
}

// Una ruta de red lenta no debe congelar el servicio: tras el tiempo límite se entrega la última copia leída.
async function loadFromPath() {
  if (!SOURCE_PATH) return readFromPath();
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), SOURCE_TIMEOUT_MS));
  try {
    const entry = await Promise.race([readFromPath(), timeout]);
    if (entry) return entry;
  } catch (error) {
    if (!cache) throw error;
    return cache;
  }
  if (cache) return cache;
  throw Object.assign(new Error("La ruta de origen no respondió."), { code: "EBUSY" });
}

const unreachable = (error) => error.code === "ENOENT" || error.code === "EACCES" || error.code === "EBUSY" || error.code === "EPERM";

// Prioridad: carga del robot en XAMPP; si no hay una carga confirmada, la ruta configurada (NVP_PATH).
async function loadSalesNotes() {
  try {
    return await readSalesPendingSnapshot();
  } catch (error) {
    console.error("Pendientes de NV no disponibles en XAMPP; se usa la ruta de origen:", error.message);
    return loadFromPath();
  }
}

app.get("/api/notas-pendientes", async (req, res) => {
  try {
    const entry = manualUpload || await loadSalesNotes();
    res.json({ meta: summarize(entry), notes: entry.notes });
  } catch (error) {
    res.status(unreachable(error) ? 503 : 500).json({
      error: !SOURCE_PATH ? error.message : unreachable(error) ? `No se puede acceder a la ruta de origen (${SOURCE_PATH}). Carga el archivo manualmente.` : error.message
    });
  }
});

app.post("/api/notas-pendientes/refrescar", async (req, res) => {
  try {
    manualUpload = null;
    cache = null;
    const entry = await loadSalesNotes();
    res.json({ meta: summarize(entry), notes: entry.notes });
  } catch (error) {
    res.status(unreachable(error) ? 503 : 500).json({ error: !SOURCE_PATH ? error.message : `No se puede leer la ruta de origen (${SOURCE_PATH}): ${error.message}` });
  }
});

app.post("/api/notas-pendientes/archivo", upload.single("file"), (req, res) => {
  try {
    if (!req.file) throw new Error("No se recibió ningún archivo.");
    manualUpload = {
      notes: parseWorkbook(req.file.buffer),
      source: Buffer.from(req.file.originalname, "latin1").toString("utf8"),
      origin: "archivo",
      fileModified: null,
      readAt: new Date().toISOString()
    };
    res.json({ meta: summarize(manualUpload), notes: manualUpload.notes });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

async function sendStock(res) {
  try {
    res.json(await readStockSnapshot());
  } catch (error) {
    console.error("No se pudo consultar el inventario importado en MySQL:", error.message);
    res.status(503).json({ error: "Inventario XAMPP no disponible. Verifica la conexión y que exista una importación confirmada." });
  }
}

app.get("/api/stock", (req, res) => sendStock(res));
app.post("/api/stock/refrescar", (req, res) => sendStock(res));

const { parseOc } = require("./parse-oc");
const { readOcSnapshot } = require("./oc-database");
const OC_PATH = process.env.OC_PATH || "";
let ocCache = null;

async function readOc(force) {
  if (!OC_PATH) throw Object.assign(new Error("OC pendiente de integración. No hay una carga en XAMPP ni una ruta de archivos configurada."), { code: "ENOENT" });
  let file = OC_PATH;
  if ((await fsp.stat(OC_PATH)).isDirectory()) {
    const names = (await fsp.readdir(OC_PATH)).filter((name) => /\.(xls|xlsx)$/i.test(name) && !name.startsWith("~$"));
    const files = await Promise.all(names.map(async (name) => ({ file: path.join(OC_PATH, name), mtime: (await fsp.stat(path.join(OC_PATH, name))).mtimeMs })));
    files.sort((a, b) => b.mtime - a.mtime);
    if (!files.length) throw Object.assign(new Error("La carpeta de OC no contiene archivos .xls o .xlsx."), { code: "ENOENT" });
    file = files[0].file;
  }
  const stat = await fsp.stat(file);
  if (!force && ocCache && ocCache.source === file && ocCache.fileModified === stat.mtime.toISOString()) return ocCache;
  ocCache = { source: file, fileModified: stat.mtime.toISOString(), readAt: new Date().toISOString(), lines: parseOc(await fsp.readFile(file)) };
  return ocCache;
}

const ocMeta = (entry, stale) => ({
  source: entry.source, fileModified: entry.fileModified, readAt: entry.readAt, lineCount: entry.lines.length, stale,
  origin: entry.origin || "path", importId: entry.importId, issuedFrom: entry.issuedFrom, issuedTo: entry.issuedTo
});

// Prioridad: carga del robot en XAMPP; si no hay una carga confirmada, la ruta configurada (OC_PATH).
async function sendOc(res, force) {
  try {
    const entry = await readOcSnapshot();
    return res.json({ meta: ocMeta(entry, false), lines: entry.lines });
  } catch (error) {
    console.error("OC en tránsito no disponibles en XAMPP; se usa la ruta de origen:", error.message);
  }
  try {
    const timeout = new Promise((resolve) => setTimeout(() => resolve(null), SOURCE_TIMEOUT_MS));
    let entry = null;
    let stale = false;
    try {
      entry = await Promise.race([readOc(force), timeout]);
    } catch (error) {
      if (!ocCache) throw error;
    }
    if (!entry) {
      if (!ocCache) throw Object.assign(new Error("La ruta de OC no respondió."), { code: "EBUSY" });
      entry = ocCache;
      stale = true;
    }
    res.json({ meta: ocMeta(entry, stale), lines: entry.lines });
  } catch (error) {
    res.status(unreachable(error) ? 503 : 500).json({
      error: !OC_PATH ? error.message : unreachable(error) ? `No se puede acceder a la ruta de OC (${OC_PATH}).` : error.message
    });
  }
}

app.get("/api/oc", (req, res) => sendOc(res, false));
app.post("/api/oc/refrescar", (req, res) => sendOc(res, true));

app.use("/api/gps", createGpsRouter());

app.get("/api/estado", async (req, res) => {
  try {
    res.json((await readState()) || {});
  } catch (error) {
    console.error("No se pudo leer el estado desde MySQL:", error.message);
    res.status(500).json({ error: "No se pudo leer el estado guardado en la base de datos." });
  }
});

app.put("/api/estado", express.json({ limit: "10mb" }), async (req, res) => {
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    return res.status(400).json({ error: "El estado debe enviarse como un objeto JSON." });
  }

  try {
    await writeState(req.body);
    res.json({ ok: true });
  } catch (error) {
    console.error("No se pudo guardar el estado en MySQL:", error.message);
    res.status(500).json({ error: "No se pudo guardar el estado en la base de datos." });
  }
});

app.use("/src", express.static(path.join(ROOT, "src"), { etag: false, maxAge: 0 }));
app.get(["/", "/index.html"], (req, res) => res.sendFile(path.join(ROOT, "index.html")));

async function start() {
  await initializeDatabase();
  app.listen(PORT, () => console.log(`Intranet VGV escuchando en el puerto ${PORT}.`));
}

if (require.main === module) {
  start().catch((error) => {
    console.error("No se pudo iniciar Intranet VGV. Verifica la configuración de MySQL:", error.message);
    process.exitCode = 1;
  });
}

module.exports = { app };
