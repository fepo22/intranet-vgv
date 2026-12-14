import argparse
import logging
import re
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

import pymysql

from stock_import import cell_text, connect, latest_export, quantity, read_xls


LOG = logging.getLogger("compudata.pending")
FILE_PATTERN = "Articulos_Pendientes_con_Notas_de_Ventas_*.xls"
LOCK_NAME = "compudata_pending_import"
REQUIRED_HEADERS = (
    "N° NOTA", "FECHAEMI", "CODIGO", "ARTICULO", "CANTIDAD", "UMED", "CAN ENTREGADA", "CAN PENDIENTE",
    "PVENTA", "MTO PENDTE", "RAZON SOCIAL", "RUT", "COD OBRA", "NOMBRE OBRA", "VENDEDOR", "#ORD COMPRA",
    "BODEGA", "FECHA ENTREGA",
)
RUT_PATTERN = re.compile(r"^\d{1,9}-[\dK]$", re.IGNORECASE)
TEXT_LIMITS = {
    "CODIGO": 120, "ARTICULO": 1000, "UMED": 80, "RAZON SOCIAL": 255, "RUT": 20, "COD OBRA": 40,
    "NOMBRE OBRA": 255, "VENDEDOR": 40, "#ORD COMPRA": 80, "BODEGA": 80, "FECHA ENTREGA": 80,
}


@dataclass(frozen=True)
class PendingLine:
    sale_note: int
    issued_on: date
    code: str
    name: str
    unit: str
    quantity: Decimal
    delivered: Decimal
    pending: Decimal
    unit_price: Decimal
    pending_amount: Decimal
    customer_rut: str
    customer_name: str
    project_code: str
    project_name: str
    seller_code: str
    purchase_order: str
    warehouse: str
    delivery_text: str


@dataclass(frozen=True)
class PendingExport:
    path: Path
    modified_at: datetime
    sha256: str
    rows: tuple[PendingLine, ...]


def customer(rut_column: str, name_column: str) -> tuple[str, str]:
    # Compudata exporta los valores de RUT y RAZON SOCIAL bajo los encabezados cruzados.
    if RUT_PATTERN.match(name_column) and not RUT_PATTERN.match(rut_column):
        return name_column, rut_column
    return rut_column, name_column


def parse_rows(rows: list[list[object]]) -> tuple[PendingLine, ...]:
    header_index = next(
        (
            index
            for index, row in enumerate(rows[:10])
            if set(REQUIRED_HEADERS).issubset(cell_text(cell).upper() for cell in row)
        ),
        None,
    )
    if header_index is None:
        raise ValueError("No se encontraron las columnas del informe de articulos pendientes de notas de venta.")
    headers = [cell_text(cell).upper() for cell in rows[header_index]]
    if any(headers.count(name) != 1 for name in REQUIRED_HEADERS):
        raise ValueError("El informe contiene encabezados obligatorios duplicados.")
    columns = {name: headers.index(name) for name in REQUIRED_HEADERS}
    result: list[PendingLine] = []
    for row_number, row in enumerate(rows[header_index + 1 :], start=header_index + 2):
        if not any(cell_text(value) for value in row):
            continue
        if len(row) <= max(columns.values()):
            raise ValueError(f"Fila {row_number}: registro incompleto.")
        values = {name: cell_text(row[index]) for name, index in columns.items()}
        if not re.fullmatch(r"\d{1,18}", values["N° NOTA"]) or not values["CODIGO"] or not values["ARTICULO"]:
            raise ValueError(f"Fila {row_number}: falta numero de nota, codigo o articulo.")
        values["RUT"], values["RAZON SOCIAL"] = customer(values["RUT"], values["RAZON SOCIAL"])
        for field, limit in TEXT_LIMITS.items():
            if len(values[field]) > limit:
                raise ValueError(f"Fila {row_number}: {field} excede {limit} caracteres.")
        try:
            issued_on = date.fromisoformat(values["FECHAEMI"])
        except ValueError as error:
            raise ValueError(f"Fila {row_number}: FECHAEMI invalida.") from error
        number = lambda field: quantity(row[columns[field]], row_number, field)
        result.append(
            PendingLine(
                sale_note=int(values["N° NOTA"]),
                issued_on=issued_on,
                code=values["CODIGO"],
                name=values["ARTICULO"],
                unit=values["UMED"],
                quantity=number("CANTIDAD"),
                delivered=number("CAN ENTREGADA"),
                pending=number("CAN PENDIENTE"),
                unit_price=number("PVENTA"),
                pending_amount=number("MTO PENDTE"),
                customer_rut=values["RUT"],
                customer_name=values["RAZON SOCIAL"],
                project_code=values["COD OBRA"],
                project_name=values["NOMBRE OBRA"],
                seller_code=values["VENDEDOR"],
                purchase_order=values["#ORD COMPRA"],
                warehouse=values["BODEGA"],
                delivery_text=values["FECHA ENTREGA"],
            )
        )
    if not result:
        raise ValueError("El informe no contiene registros; se conservan los pendientes anteriores.")
    return tuple(result)


def read_export(path: Path) -> PendingExport:
    modified_at, sha256, rows = read_xls(path)
    return PendingExport(path=path.resolve(), modified_at=modified_at, sha256=sha256, rows=parse_rows(rows))


def ensure_tables(connection: pymysql.connections.Connection) -> None:
    with connection.cursor() as cursor:
        cursor.execute("""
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
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
        """)
        cursor.execute("""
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
                CONSTRAINT fk_sales_pending_import
                    FOREIGN KEY (import_id) REFERENCES sales_pending_imports(id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
        """)


def save_export(
    connection: pymysql.connections.Connection,
    export: PendingExport,
    issued_range: tuple[date, date] | None = None,
) -> bool:
    connection.begin()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT source_sha256, source_modified_at FROM sales_pending_imports ORDER BY id DESC LIMIT 1"
            )
            previous = cursor.fetchone()
            if previous and previous[0] == export.sha256 and previous[1] == export.modified_at:
                connection.rollback()
                return False
            if previous and export.modified_at <= previous[1]:
                raise ValueError("El archivo no es mas reciente que el ultimo importado; no se reemplazaran datos.")
            issued_from, issued_to = issued_range or (None, None)
            cursor.execute(
                """INSERT INTO sales_pending_imports
                   (source_file, source_sha256, source_modified_at, imported_at, issued_from, issued_to, row_count, note_count)
                   VALUES (%s, %s, %s, UTC_TIMESTAMP(6), %s, %s, %s, %s)""",
                (
                    str(export.path), export.sha256, export.modified_at, issued_from, issued_to,
                    len(export.rows), len({row.sale_note for row in export.rows}),
                ),
            )
            import_id = cursor.lastrowid
            cursor.execute("DELETE FROM sales_pending_current")
            for offset in range(0, len(export.rows), 1000):
                cursor.executemany(
                    """INSERT INTO sales_pending_current
                       (sale_note, issued_on, product_code, product_name, unit, quantity, delivered, pending,
                        unit_price, pending_amount, customer_rut, customer_name, project_code, project_name,
                        seller_code, purchase_order, warehouse, delivery_text, import_id)
                       VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                    [
                        (
                            row.sale_note, row.issued_on, row.code, row.name, row.unit, row.quantity, row.delivered,
                            row.pending, row.unit_price, row.pending_amount, row.customer_rut, row.customer_name,
                            row.project_code, row.project_name, row.seller_code, row.purchase_order, row.warehouse,
                            row.delivery_text, import_id,
                        )
                        for row in export.rows[offset : offset + 1000]
                    ],
                )
            cursor.execute("SELECT COUNT(*) FROM sales_pending_current")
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
                raise RuntimeError("Otra importacion de pendientes esta en curso.")
        try:
            ensure_tables(connection)
            export = read_export(source_file if source_file is not None else latest_export(directory, FILE_PATTERN))
            changed = save_export(connection, export, issued_range)
            LOG.info(
                "%s | archivo=%s | lineas=%d | notas=%d | fecha_archivo_utc=%s | sha256=%s",
                "Importado" if changed else "Sin cambios; no se duplicaron registros",
                export.path.name,
                len(export.rows),
                len({row.sale_note for row in export.rows}),
                export.modified_at.isoformat(),
                export.sha256,
            )
        finally:
            with connection.cursor() as cursor:
                cursor.execute("SELECT RELEASE_LOCK(%s)", (LOCK_NAME,))


def main() -> int:
    parser = argparse.ArgumentParser(description="Importar articulos pendientes de notas de venta (XLS de Compudata) a staging MySQL.")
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
