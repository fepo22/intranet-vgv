CREATE TABLE IF NOT EXISTS apptms_gps_odometer_cache (
  plate VARCHAR(20) NOT NULL PRIMARY KEY,
  mileage DECIMAL(16,3) NULL,
  device_id VARCHAR(1024) NULL,
  imei VARCHAR(100) NULL,
  source_payload JSON NULL,
  queried_at DATETIME NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_apptms_gps_odometer_queried (queried_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
