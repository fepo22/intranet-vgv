CREATE TABLE IF NOT EXISTS toll_imports (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  source_file VARCHAR(255) NOT NULL,
  source_sha256 CHAR(64) CHARACTER SET ascii NOT NULL,
  imported_at DATETIME(6) NOT NULL,
  row_count INT UNSIGNED NOT NULL,
  plate_count INT UNSIGNED NOT NULL,
  period_from DATE NULL,
  period_to DATE NULL,
  UNIQUE KEY uq_toll_import_sha (source_sha256)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS toll_current (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  highway VARCHAR(255) NOT NULL,
  plate VARCHAR(20) NOT NULL,
  toll_date DATE NULL,
  toll_month VARCHAR(7) NULL,
  amount DECIMAL(12,2) NOT NULL,
  toll_hour TIME NULL,
  toll_point VARCHAR(255) NOT NULL,
  vehicle_class VARCHAR(255) NOT NULL,
  import_id BIGINT UNSIGNED NOT NULL,
  KEY idx_toll_plate_date (plate, toll_date),
  KEY idx_toll_month (toll_month),
  CONSTRAINT fk_toll_import FOREIGN KEY (import_id) REFERENCES toll_imports(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
