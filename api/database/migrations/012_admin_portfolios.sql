-- Carteras comerciales asignadas a cuentas Administrativo (hasta 5 comerciales por cuenta).
-- PortfolioRepository tambi?n la crea al primer uso.
CREATE TABLE IF NOT EXISTS apptms_admin_portfolios (
  admin_id BIGINT UNSIGNED NOT NULL,
  commercial_id BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (admin_id, commercial_id),
  KEY idx_portfolio_commercial (commercial_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
