const mysql = require("mysql2/promise");
const { SESSION_TTL_SECONDS } = require("./auth");

let pool;

function getPool() {
  if (pool) return pool;

  const requiredVariables = ["DB_HOST", "DB_NAME", "DB_USER", "DB_PASSWORD"];
  const missingVariables = requiredVariables.filter((name) => !process.env[name]);
  if (missingVariables.length) {
    throw new Error(`Faltan variables de entorno de MySQL: ${missingVariables.join(", ")}`);
  }

  const port = Number(process.env.DB_PORT || 3306);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("DB_PORT debe ser un puerto válido.");
  }

  pool = mysql.createPool({
    host: process.env.DB_HOST,
    port,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 0,
    charset: "utf8mb4"
  });
  return pool;
}

async function initializeDatabase() {
  const db = getPool();
  await db.query(`
    CREATE TABLE IF NOT EXISTS apptms_state (
      id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
      payload LONGTEXT NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS apptms_admins (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      username VARCHAR(80) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS apptms_admin_sessions (
      token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
      admin_id BIGINT UNSIGNED NOT NULL,
      expires_at DATETIME NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_apptms_admin_sessions_admin
        FOREIGN KEY (admin_id) REFERENCES apptms_admins(id) ON DELETE CASCADE,
      KEY idx_apptms_admin_sessions_expires (expires_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await db.query("SELECT 1");
}

async function readState() {
  const [rows] = await getPool().execute("SELECT payload FROM apptms_state WHERE id = 1");
  if (!rows.length) return null;

  try {
    return JSON.parse(rows[0].payload);
  } catch (error) {
    throw new Error(`El estado guardado en MySQL no contiene JSON válido: ${error.message}`);
  }
}

async function writeState(state) {
  const payload = JSON.stringify(state);
  await getPool().execute(
    `INSERT INTO apptms_state (id, payload)
     VALUES (1, ?)
     ON DUPLICATE KEY UPDATE payload = VALUES(payload)`,
    [payload]
  );
}

async function findAdminByUsername(username) {
  const [rows] = await getPool().execute(
    "SELECT id, username, password_hash FROM apptms_admins WHERE username = ? LIMIT 1",
    [username]
  );
  return rows[0] || null;
}

async function createAdminSession(tokenHash, adminId) {
  const db = getPool();
  await db.execute("DELETE FROM apptms_admin_sessions WHERE expires_at <= UTC_TIMESTAMP()");
  await db.execute(
    `INSERT INTO apptms_admin_sessions (token_hash, admin_id, expires_at)
     VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ${SESSION_TTL_SECONDS} SECOND))`,
    [tokenHash, adminId]
  );
}

async function findAdminBySession(tokenHash) {
  const [rows] = await getPool().execute(
    `SELECT a.id, a.username,
            TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(), s.expires_at) AS expires_in_seconds
     FROM apptms_admin_sessions s
     JOIN apptms_admins a ON a.id = s.admin_id
     WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP()
     LIMIT 1`,
    [tokenHash]
  );
  return rows[0] || null;
}

async function deleteAdminSession(tokenHash) {
  await getPool().execute("DELETE FROM apptms_admin_sessions WHERE token_hash = ?", [tokenHash]);
}

module.exports = {
  initializeDatabase,
  readState,
  writeState,
  findAdminByUsername,
  createAdminSession,
  findAdminBySession,
  deleteAdminSession
};
