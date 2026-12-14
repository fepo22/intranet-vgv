import argparse
import hashlib
import json
import logging
import math
import os
import re
import subprocess
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path

import pymysql


LOG = logging.getLogger("compudata.stock")
REQUIRED_HEADERS = ("BODEGA", "CODIGO", "ARTICULO", "STOCK", "UMED")
QUANTITY_SCALE = Decimal("0.000001")
QUANTITY_LIMIT = Decimal("1000000000000000000")
FILE_PATTERN = "Articulos_por_Bodegas_*.xls"
LOCK_NAME = "compudata_stock_import"


@dataclass(frozen=True)
class StockRow:
    warehouse: str
    code: str
    name: str
    unit: str
    quantity: Decimal


@dataclass(frozen=True)
class Export:
    path: Path
    modified_at: datetime
    sha256: str
    rows: tuple[StockRow, ...]


def cell_text(value: object) -> str:
    if isinstance(value, float) and math.isfinite(value) and value.is_integer():
        return str(int(value))
    return str(value).strip()


def quantity(value: object, row_number: int, field: str = "STOCK") -> Decimal:
    text = cell_text(value)
    if "," in text:
        if "." in text:
            raise ValueError(f"Fila {row_number}: {field} con separadores ambiguos.")
        text = text.replace(",", ".")
    try:
        result = Decimal(text)
    except InvalidOperation as error:
        raise ValueError(f"Fila {row_number}: {field} no numerico.") from error
    if not result.is_finite() or abs(result) >= QUANTITY_LIMIT:
        raise ValueError(f"Fila {row_number}: {field} fuera de rango.")
    if result != result.quantize(QUANTITY_SCALE):
        raise ValueError(f"Fila {row_number}: {field} excede seis decimales.")
    return result


def parse_rows(rows: list[list[object]]) -> tuple[StockRow, ...]:
    header_index = next(
        (
            index
            for index, row in enumerate(rows[:10])
            if set(REQUIRED_HEADERS).issubset(cell_text(cell).upper() for cell in row)
        ),
        None,
    )
    if header_index is None:
        raise ValueError("No se encontraron las columnas BODEGA, CODIGO, ARTICULO, STOCK y UMED.")
    headers = [cell_text(cell).upper() for cell in rows[header_index]]
    if any(headers.count(name) != 1 for name in REQUIRED_HEADERS):
        raise ValueError("El informe contiene encabezados obligatorios duplicados.")
    columns = {name: headers.index(name) for name in REQUIRED_HEADERS}
    result: list[StockRow] = []
    seen: set[tuple[str, str]] = set()
    for row_number, row in enumerate(rows[header_index + 1 :], start=header_index + 2):
        if not any(cell_text(value) for value in row):
            continue
        if len(row) <= max(columns.values()):
            raise ValueError(f"Fila {row_number}: registro incompleto.")
        values = {name: cell_text(row[index]) for name, index in columns.items()}
        if not values["BODEGA"] or not values["CODIGO"] or not values["ARTICULO"]:
            raise ValueError(f"Fila {row_number}: falta bodega, codigo o articulo.")
        for field, limit in (("BODEGA", 80), ("CODIGO", 120), ("ARTICULO", 1000), ("UMED", 80)):
            if len(values[field]) > limit:
                raise ValueError(f"Fila {row_number}: {field} excede {limit} caracteres.")
        key = (values["BODEGA"], values["CODIGO"])
        if key in seen:
            raise ValueError(f"Fila {row_number}: par bodega/codigo duplicado; no se sumara sin validacion.")
        seen.add(key)
        result.append(
            StockRow(
                warehouse=values["BODEGA"],
                code=values["CODIGO"],
                name=values["ARTICULO"],
                unit=values["UMED"],
                quantity=quantity(row[columns["STOCK"]], row_number),
            )
        )
    if not result:
        raise ValueError("El informe no contiene registros; se conserva el inventario anterior.")
    return tuple(result)


def latest_export(directory: Path, pattern: str = FILE_PATTERN) -> Path:
    candidates = [path for path in directory.glob(pattern) if path.is_file()]
    if not candidates:
        raise FileNotFoundError(f"No hay archivos {pattern} en {directory}.")
    return max(candidates, key=lambda path: (path.stat().st_mtime_ns, path.name))


def read_xls(path: Path) -> tuple[datetime, str, list[list[object]]]:
    """Lee un XLS estable de Compudata; devuelve fecha UTC, sha256 y filas crudas."""
    before = path.stat()
    if time.time() - before.st_mtime < 10:
        raise ValueError("El archivo fue modificado hace menos de 10 segundos; puede seguir exportandose.")
    content = path.read_bytes()
    after = path.stat()
    if (before.st_size, before.st_mtime_ns) != (after.st_size, after.st_mtime_ns):
        raise ValueError("El archivo cambio durante la lectura; se conserva el inventario anterior.")
    if len(content) != before.st_size:
        raise ValueError("La lectura del archivo quedo incompleta.")
    try:
        parsed = subprocess.run(
            ["node", str(Path(__file__).with_name("read-stock-xls.js"))],
            input=content,
            capture_output=True,
            check=True,
            timeout=120,
        )
    except subprocess.CalledProcessError as error:
        detail = error.stderr.decode("utf-8", errors="replace").strip()
        raise ValueError(f"No se pudo interpretar el XLS: {detail}") from error
    except subprocess.TimeoutExpired as error:
        raise ValueError("La lectura del XLS supero 120 segundos.") from error
    rows = json.loads(parsed.stdout)
    if not isinstance(rows, list) or any(not isinstance(row, list) for row in rows):
        raise ValueError("El lector XLS no devolvio filas validas.")
    return (
        datetime.fromtimestamp(before.st_mtime, timezone.utc).replace(tzinfo=None),
        hashlib.sha256(content).hexdigest(),
        rows,
    )


def read_export(path: Path) -> Export:
    modified_at, sha256, rows = read_xls(path)
    return Export(path=path.resolve(), modified_at=modified_at, sha256=sha256, rows=parse_rows(rows))


def database_name() -> str:
    name = os.environ.get("STAGING_DB_NAME", "compudata_staging_local")
    if not re.fullmatch(r"[A-Za-z0-9_]{1,64}", name):
        raise ValueError("STAGING_DB_NAME debe contener solo letras ASCII, numeros o guion bajo (1-64).")
    return name


def connect(*, initialize: bool = False) -> pymysql.connections.Connection:
    user = os.environ.get("STAGING_DB_USER")
    if not user:
        raise ValueError("Falta STAGING_DB_USER. Configura el destino, no credenciales de Compudata.")
    name = database_name()
    connection = pymysql.connect(
        host=os.environ.get("STAGING_DB_HOST", "127.0.0.1"),
        port=int(os.environ.get("STAGING_DB_PORT", "3306")),
        user=user,
        password=os.environ.get("STAGING_DB_PASSWORD", ""),
        database=None if initialize else name,
        charset="utf8mb4",
        autocommit=False,
        connect_timeout=10,
        read_timeout=60,
        write_timeout=60,
    )
    if initialize:
        try:
            with connection.cursor() as cursor:
                cursor.execute(f"CREATE DATABASE IF NOT EXISTS `{name}` CHARACTER SET utf8mb4 COLLATE utf8mb4_bin")
                cursor.execute(f"USE `{name}`")
        except pymysql.MySQLError:
            connection.close()
            raise
    return connection


def ensure_tables(connection: pymysql.connections.Connection) -> None:
    with connection.cursor() as cursor:
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS stock_imports (
                id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
                source_file TEXT NOT NULL,
                source_sha256 CHAR(64) CHARACTER SET ascii NOT NULL,
                source_modified_at DATETIME(6) NOT NULL,
                imported_at DATETIME(6) NOT NULL,
                row_count INT UNSIGNED NOT NULL,
                warehouse_count INT UNSIGNED NOT NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
        """)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS stock_current (
                warehouse VARCHAR(80) NOT NULL,
                product_code VARCHAR(120) NOT NULL,
                product_name VARCHAR(1000) NOT NULL,
                unit VARCHAR(80) NOT NULL,
                quantity DECIMAL(24,6) NOT NULL,
                import_id BIGINT UNSIGNED NOT NULL,
                PRIMARY KEY (warehouse, product_code),
                CONSTRAINT fk_stock_current_import
                    FOREIGN KEY (import_id) REFERENCES stock_imports(id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
        """)


def save_export(connection: pymysql.connections.Connection, export: Export) -> bool:
    connection.begin()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT source_sha256, source_modified_at FROM stock_imports ORDER BY id DESC LIMIT 1"
            )
            previous = cursor.fetchone()
            if previous and previous[0] == export.sha256 and previous[1] == export.modified_at:
                connection.rollback()
                return False
            if previous and export.modified_at <= previous[1]:
                raise ValueError("El archivo no es mas reciente que el ultimo importado; no se reemplazaran datos.")
            warehouse_count = len({row.warehouse for row in export.rows})
            cursor.execute(
                """INSERT INTO stock_imports
                   (source_file, source_sha256, source_modified_at, imported_at, row_count, warehouse_count)
                   VALUES (%s, %s, %s, UTC_TIMESTAMP(6), %s, %s)""",
                (str(export.path), export.sha256, export.modified_at, len(export.rows), warehouse_count),
            )
            import_id = cursor.lastrowid
            cursor.execute("DELETE FROM stock_current")
            for offset in range(0, len(export.rows), 1000):
                cursor.executemany(
                    """INSERT INTO stock_current
                       (warehouse, product_code, product_name, unit, quantity, import_id)
                       VALUES (%s, %s, %s, %s, %s, %s)""",
                    [
                        (row.warehouse, row.code, row.name, row.unit, row.quantity, import_id)
                        for row in export.rows[offset : offset + 1000]
                    ],
                )
            cursor.execute("SELECT COUNT(*) FROM stock_current")
            actual = cursor.fetchone()
            if actual is None or actual[0] != len(export.rows):
                raise ValueError("El recuento en MySQL no coincide con el archivo; se revierte la carga.")
        connection.commit()
        return True
    except (pymysql.MySQLError, ValueError):
        connection.rollback()
        raise


def run_once(directory: Path, *, initialize: bool = False, source_file: Path | None = None) -> None:
    with connect(initialize=initialize) as connection:
        with connection.cursor() as cursor:
            cursor.execute("SELECT GET_LOCK(%s, 0)", (LOCK_NAME,))
            lock = cursor.fetchone()
            if lock is None or lock[0] != 1:
                raise RuntimeError("Otra importacion esta en curso.")
        try:
            ensure_tables(connection)
            export = read_export(source_file if source_file is not None else latest_export(directory))
            changed = save_export(connection, export)
            LOG.info(
                "%s | archivo=%s | filas=%d | bodegas=%d | fecha_archivo_utc=%s | sha256=%s",
                "Importado" if changed else "Sin cambios; no se duplicaron registros",
                export.path.name,
                len(export.rows),
                len({row.warehouse for row in export.rows}),
                export.modified_at.isoformat(),
                export.sha256,
            )
        finally:
            with connection.cursor() as cursor:
                cursor.execute("SELECT RELEASE_LOCK(%s)", (LOCK_NAME,))


def main() -> int:
    parser = argparse.ArgumentParser(description="Importar stock XLS de Compudata a una base staging MySQL.")
    parser.add_argument("--directory", type=Path, default=Path(r"C:\Exporta"))
    parser.add_argument("--init-db", action="store_true", help="Crear la base destino si no existe.")
    parser.add_argument("--watch", action="store_true", help="Revisar nuevas exportaciones cada 15 minutos.")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    while True:
        try:
            run_once(args.directory, initialize=args.init_db)
        except (OSError, ValueError, RuntimeError, pymysql.MySQLError) as error:
            LOG.error("Importacion fallida; no se confirma una nueva carga: %s", error)
            if not args.watch:
                return 1
        if not args.watch:
            return 0
        LOG.info("Proxima revision en 900 segundos. Esto no genera el informe en Compudata.")
        time.sleep(900)


if __name__ == "__main__":
    raise SystemExit(main())
