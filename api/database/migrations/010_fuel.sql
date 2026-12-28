CREATE TABLE IF NOT EXISTS fuel_imports (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  source_file VARCHAR(255) NOT NULL,
  source_sha256 CHAR(64) CHARACTER SET ascii NOT NULL,
  imported_at DATETIME(6) NOT NULL,
  row_count INT UNSIGNED NOT NULL,
  plate_count INT UNSIGNED NOT NULL,
  period_from DATE NULL,
  period_to DATE NULL,
  UNIQUE KEY uq_fuel_import_sha (source_sha256)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS fuel_current (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  plate VARCHAR(20) NOT NULL,
  fuel_month VARCHAR(7) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  import_id BIGINT UNSIGNED NOT NULL,
  KEY idx_fuel_plate_month (plate, fuel_month),
  CONSTRAINT fk_fuel_import FOREIGN KEY (import_id) REFERENCES fuel_imports(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
