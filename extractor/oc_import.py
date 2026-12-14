import argparse
import logging
import re
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

import pymysql

from stock_import import cell_text, connect, latest_export, quantity, read_xls


LOG = logging.getLogger("compudata.oc")
FILE_PATTERN = "Articulos_PENDientes_de_Ordenes_Compras_a_Proveedores_*.xls"
LOCK_NAME = "compudata_oc_import"
REQUIRED_HEADERS = (
    "Nº ORDEN", "CODIGO", "ARTICULO", "UM.", "CAN PEDIDA", "CAN RECIBIDA", "CAN SALDO", "SUBTOTAL",
    "PROVEEDOR", "TELEFONO", "CONTACTO", "FECHA EMI",
)
TEXT_LIMITS = {
    "CODIGO": 120, "ARTICULO": 1000, "UM.": 80, "PROVEEDOR": 255, "TELEFONO": 80, "CONTACTO": 120,
    "CLIENTE": 255, "BODEGA": 80,
}


@dataclass(frozen=True)
class OcLine:
    purchase_order: int
    issued_on: date
    code: str
    name: str
    unit: str
    ordered: Decimal
    received: Decimal
    pending: Decimal
    subtotal: Decimal
    supplier: str
    phone: str
    contact: str
    customer_name: str
    warehouse: str


@dataclass(frozen=True)
class OcExport:
    path: Path
    modified_at: datetime
    sha256: str
    rows: tuple[OcLine, ...]


def parse_rows(rows: list[list[object]]) -> tuple[OcLine, ...]:
    header_index = next(
        (
            index
            for index, row in enumerate(rows[:10])
            if set(REQUIRED_HEADERS).issubset(cell_text(cell).upper() for cell in row)
        ),
        None,
    )
    if header_index is None:
        raise ValueError("No se encontraron las columnas del informe de articulos pendientes por orden de compra.")
    headers = [cell_text(cell).upper() for cell in rows[header_index]]
    if any(headers.count(name) != 1 for name in REQUIRED_HEADERS):
        raise ValueError("El informe contiene encabezados obligatorios duplicados.")
    columns = {name: headers.index(name) for name in REQUIRED_HEADERS}
    # Compudata exporta cliente y bodega sin encabezado, inmediatamente despues de FECHA EMI.
    columns["CLIENTE"] = columns["FECHA EMI"] + 1
    columns["BODEGA"] = columns["FECHA EMI"] + 2
    if len(headers) <= columns["BODEGA"] or headers[columns["CLIENTE"]] or headers[columns["BODEGA"]]:
        raise ValueError("El informe no trae las columnas de cliente y bodega despues de FECHA EMI.")
    result: list[OcLine] = []
    for row_number, row in enumerate(rows[header_index + 1 :], start=header_index + 2):
        if not any(cell_text(value) for value in row):
            continue
        if len(row) <= max(columns.values()):
            raise ValueError(f"Fila {row_number}: registro incompleto.")
        values = {name: cell_text(row[index]) for name, index in columns.items()}
        if not re.fullmatch(r"\d{1,18}", values["Nº ORDEN"]) or not values["CODIGO"] or not values["ARTICULO"]:
            raise ValueError(f"Fila {row_number}: falta numero de orden, codigo o articulo.")
        if not values["BODEGA"]:
            raise ValueError(f"Fila {row_number}: falta la bodega de destino.")
        for field, limit in TEXT_LIMITS.items():
            if len(values[field]) > limit:
                raise ValueError(f"Fila {row_number}: {field} excede {limit} caracteres.")
        try:
            issued_on = date.fromisoformat(values["FECHA EMI"])
        except ValueError as error:
            raise ValueError(f"Fila {row_number}: FECHA EMI invalida.") from error
        number = lambda field: quantity(row[columns[field]], row_number, field)
        result.append(
            OcLine(
                purchase_order=int(values["Nº ORDEN"]),
                issued_on=issued_on,
                code=values["CODIGO"],
                name=values["ARTICULO"],
                unit=values["UM."],
                ordered=number("CAN PEDIDA"),
                received=number("CAN RECIBIDA"),
                pending=number("CAN SALDO"),
                subtotal=number("SUBTOTAL"),
                supplier=values["PROVEEDOR"],
                phone=values["TELEFONO"],
                contact=values["CONTACTO"],
                customer_name=values["CLIENTE"],
                warehouse=values["BODEGA"],
            )
        )
    if not result:
        raise ValueError("El informe no contiene registros; se conservan las OC en transito anteriores.")
    return tuple(result)


def read_export(path: Path) -> OcExport:
    modified_at, sha256, rows = read_xls(path)
    return OcExport(path=path.resolve(), modified_at=modified_at, sha256=sha256, rows=parse_rows(rows))


def ensure_tables(connection: pymysql.connections.Connection) -> None:
    with connection.cursor() as cursor:
        cursor.execute("""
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
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
        """)
        cursor.execute("""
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
                CONSTRAINT fk_purchase_pending_import
                    FOREIGN KEY (import_id) REFERENCES purchase_pending_imports(id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
        """)


def save_export(
    connection: pymysql.connections.Connection,
    export: OcExport,
    issued_range: tuple[date, date] | None = None,
) -> bool:
    connection.begin()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT source_sha256, source_modified_at FROM purchase_pending_imports ORDER BY id DESC LIMIT 1"
            )
            previous = cursor.fetchone()
            if previous and previous[0] == export.sha256 and previous[1] == export.modified_at:
                connection.rollback()
                return False
            if previous and export.modified_at <= previous[1]:
                raise ValueError("El archivo no es mas reciente que el ultimo importado; no se reemplazaran datos.")
            issued_from, issued_to = issued_range or (None, None)
            cursor.execute(
                """INSERT INTO purchase_pending_imports
                   (source_file, source_sha256, source_modified_at, imported_at, issued_from, issued_to, row_count, order_count)
                   VALUES (%s, %s, %s, UTC_TIMESTAMP(6), %s, %s, %s, %s)""",
                (
                    str(export.path), export.sha256, export.modified_at, issued_from, issued_to,
                    len(export.rows), len({row.purchase_order for row in export.rows}),
                ),
            )
            import_id = cursor.lastrowid
            cursor.execute("DELETE FROM purchase_pending_current")
            for offset in range(0, len(export.rows), 1000):
                cursor.executemany(
                    """INSERT INTO purchase_pending_current
                       (purchase_order, issued_on, product_code, product_name, unit, ordered, received, pending,
                        subtotal, supplier, phone, contact, customer_name, warehouse, import_id)
                       VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                    [
                        (
                            row.purchase_order, row.issued_on, row.code, row.name, row.unit, row.ordered,
                            row.received, row.pending, row.subtotal, row.supplier, row.phone, row.contact,
                            row.customer_name, row.warehouse, import_id,
                        )
                        for row in export.rows[offset : offset + 1000]
                    ],
                )
            cursor.execute("SELECT COUNT(*) FROM purchase_pending_current")
            actual = cursor.fetchone()
            if actual is None or actual[0] != len(export.rows):
                raise ValueError("El recuento en MySQL no coincide con el archivo; se revierte la carga.")
        connection.commit()
        return True
    except (pymysql.MySQLError, ValueError):
        connection.rollback()
        raise


def run_once(
    directory: Path,
    *,
    initialize: bool = False,
    source_file: Path | None = None,
    issued_range: tuple[date, date] | None = None,
) -> None:
    with connect(initialize=initialize) as connection:
        with connection.cursor() as cursor:
            cursor.execute("SELECT GET_LOCK(%s, 0)", (LOCK_NAME,))
            lock = cursor.fetchone()
            if lock is None or lock[0] != 1:
                raise RuntimeError("Otra importacion de OC en transito esta en curso.")
        try:
            ensure_tables(connection)
            export = read_export(source_file if source_file is not None else latest_export(directory, FILE_PATTERN))
            changed = save_export(connection, export, issued_range)
            LOG.info(
                "%s | archivo=%s | lineas=%d | ordenes=%d | fecha_archivo_utc=%s | sha256=%s",
                "Importado" if changed else "Sin cambios; no se duplicaron registros",
                export.path.name,
                len(export.rows),
                len({row.purchase_order for row in export.rows}),
                export.modified_at.isoformat(),
                export.sha256,
            )
        finally:
            with connection.cursor() as cursor:
                cursor.execute("SELECT RELEASE_LOCK(%s)", (LOCK_NAME,))


def main() -> int:
    parser = argparse.ArgumentParser(description="Importar articulos pendientes por orden de compra (XLS de Compudata) a staging MySQL.")
    parser.add_argument("--directory", type=Path, default=Path(r"C:\Exporta"))
    parser.add_argument("--init-db", action="store_true", help="Crear la base destino si no existe.")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    try:
        run_once(args.directory, initialize=args.init_db)
    except (OSError, ValueError, RuntimeError, pymysql.MySQLError) as error:
        LOG.error("Importacion fallida; no se confirma una nueva carga: %s", error)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
