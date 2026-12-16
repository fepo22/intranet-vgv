CREATE TABLE IF NOT EXISTS apptms_integration_clients (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  token_prefix CHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  scopes VARCHAR(255) NOT NULL,
  allowed_ips VARCHAR(500) NULL,
  created_at DATETIME NOT NULL,
  expires_at DATETIME NULL,
  revoked_at DATETIME NULL,
  last_used_at DATETIME NULL,
  last_used_ip VARCHAR(45) NULL,
  UNIQUE KEY uq_integration_clients_hash (token_hash),
  UNIQUE KEY uq_integration_clients_prefix (token_prefix),
  KEY idx_integration_clients_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS apptms_integration_auth_failures (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  ip_address VARCHAR(45) NOT NULL,
  failed_at DATETIME NOT NULL,
  KEY idx_integration_auth_failures_lookup (ip_address, failed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS apptms_integration_imports (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  import_uid CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  idempotency_key VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  attempt_key VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  client_id INT UNSIGNED NULL,
  report_type VARCHAR(30) CHARACTER SET ascii NOT NULL,
  extraction_id VARCHAR(64) CHARACTER SET ascii NULL,
  source_file VARCHAR(255) NULL,
  source_sha256 CHAR(64) CHARACTER SET ascii NULL,
  source_modified_at DATETIME(6) NULL,
  extracted_at DATETIME(6) NULL,
  received_at DATETIME(6) NOT NULL,
  completed_at DATETIME(6) NULL,
  issued_from DATE NULL,
  issued_to DATE NULL,
  received_count INT UNSIGNED NOT NULL DEFAULT 0,
  inserted_count INT UNSIGNED NOT NULL DEFAULT 0,
  updated_count INT UNSIGNED NOT NULL DEFAULT 0,
  removed_count INT UNSIGNED NOT NULL DEFAULT 0,
  rejected_count INT UNSIGNED NOT NULL DEFAULT 0,
  status VARCHAR(20) CHARACTER SET ascii NOT NULL,
  data_import_id BIGINT UNSIGNED NULL,
  error_message VARCHAR(1000) NULL,
  request_bytes INT UNSIGNED NULL,
  client_ip VARCHAR(45) NULL,
  UNIQUE KEY uq_integration_imports_uid (import_uid),
  UNIQUE KEY uq_integration_imports_key (idempotency_key),
  KEY idx_integration_imports_attempt (attempt_key),
  KEY idx_integration_imports_type (report_type, received_at),
  KEY idx_integration_imports_status (status, received_at),
  CONSTRAINT fk_integration_imports_client FOREIGN KEY (client_id)
    REFERENCES apptms_integration_clients(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
