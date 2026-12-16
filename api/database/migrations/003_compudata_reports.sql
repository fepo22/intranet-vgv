CREATE TABLE IF NOT EXISTS stock_imports (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  source_file TEXT NOT NULL,
  source_sha256 CHAR(64) CHARACTER SET ascii NOT NULL,
  source_modified_at DATETIME(6) NOT NULL,
  imported_at DATETIME(6) NOT NULL,
  row_count INT UNSIGNED NOT NULL,
  warehouse_count INT UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS stock_current (
  warehouse VARCHAR(80) NOT NULL,
  product_code VARCHAR(120) NOT NULL,
  product_name VARCHAR(1000) NOT NULL,
  unit VARCHAR(80) NOT NULL,
  quantity DECIMAL(24,6) NOT NULL,
  import_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (warehouse, product_code),
  CONSTRAINT fk_stock_current_import FOREIGN KEY (import_id) REFERENCES stock_imports(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS sales_pending_imports (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  source_file TEXT NOT NULL,
  source_sha256 CHAR(64) CHARACTER SET ascii NOT NULL,
  source_modified_at DATETIME(6) NOT NULL,
  imported_at DATETIME(6) NOT NULL,
  issued_from DATE NULL,
  issued_to DATE NULL,
  row_count INT UNSIGNED NOT NULL,
  note_count INT UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS sales_pending_current (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  sale_note BIGINT UNSIGNED NOT NULL,
  issued_on DATE NOT NULL,
  product_code VARCHAR(120) NOT NULL,
  product_name VARCHAR(1000) NOT NULL,
  unit VARCHAR(80) NOT NULL,
  quantity DECIMAL(24,6) NOT NULL,
  delivered DECIMAL(24,6) NOT NULL,
  pending DECIMAL(24,6) NOT NULL,
  unit_price DECIMAL(24,6) NOT NULL,
  pending_amount DECIMAL(24,6) NOT NULL,
  customer_rut VARCHAR(20) NOT NULL,
  customer_name VARCHAR(255) NOT NULL,
  project_code VARCHAR(40) NOT NULL,
  project_name VARCHAR(255) NOT NULL,
  seller_code VARCHAR(40) NOT NULL,
  purchase_order VARCHAR(80) NOT NULL,
  warehouse VARCHAR(80) NOT NULL,
  delivery_text VARCHAR(80) NOT NULL,
  import_id BIGINT UNSIGNED NOT NULL,
  KEY idx_sales_pending_note (sale_note),
  KEY idx_sales_pending_product (product_code),
  CONSTRAINT fk_sales_pending_import FOREIGN KEY (import_id) REFERENCES sales_pending_imports(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS purchase_pending_imports (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  source_file TEXT NOT NULL,
  source_sha256 CHAR(64) CHARACTER SET ascii NOT NULL,
  source_modified_at DATETIME(6) NOT NULL,
  imported_at DATETIME(6) NOT NULL,
  issued_from DATE NULL,
  issued_to DATE NULL,
  row_count INT UNSIGNED NOT NULL,
  order_count INT UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS purchase_pending_current (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  purchase_order BIGINT UNSIGNED NOT NULL,
  issued_on DATE NOT NULL,
  product_code VARCHAR(120) NOT NULL,
  product_name VARCHAR(1000) NOT NULL,
  unit VARCHAR(80) NOT NULL,
  ordered DECIMAL(24,6) NOT NULL,
  received DECIMAL(24,6) NOT NULL,
  pending DECIMAL(24,6) NOT NULL,
  subtotal DECIMAL(24,6) NOT NULL,
  supplier VARCHAR(255) NOT NULL,
  phone VARCHAR(80) NOT NULL,
  contact VARCHAR(120) NOT NULL,
  customer_name VARCHAR(255) NOT NULL,
  warehouse VARCHAR(80) NOT NULL,
  import_id BIGINT UNSIGNED NOT NULL,
  KEY idx_purchase_pending_order (purchase_order),
  KEY idx_purchase_pending_product (product_code),
  CONSTRAINT fk_purchase_pending_import FOREIGN KEY (import_id) REFERENCES purchase_pending_imports(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
