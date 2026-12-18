CREATE TABLE IF NOT EXISTS apptms_password_reset_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  ip_address VARCHAR(45) NULL,
  requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  handled_at TIMESTAMP NULL,
  handled_by BIGINT UNSIGNED NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pendiente',
  KEY idx_apptms_password_reset_email (email),
  KEY idx_apptms_password_reset_status (status),
  CONSTRAINT fk_apptms_password_reset_handler
    FOREIGN KEY (handled_by) REFERENCES apptms_admins(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
