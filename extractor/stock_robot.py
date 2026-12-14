import argparse
import logging
import os
import time
from datetime import date
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Callable, Protocol

import pymysql

import oc_import
import pending_import
from stock_import import FILE_PATTERN, connect, run_once


LOG = logging.getLogger("compudata.robot")
INTERVAL_SECONDS = 900
PENDING_FROM = date(2026, 1, 1)
FileState = dict[Path, tuple[int, int]]


class ReportDesktop(Protocol):
    def generate_report(self) -> None: ...

    def generate_pending_report(self, issued_from: date, issued_to: date) -> None: ...

    def generate_oc_report(self, issued_from: date, issued_to: date) -> None: ...

    def export_report(self) -> None: ...

    def check_user_activity(self) -> None: ...

    def acknowledge_export(self, path: Path) -> None: ...


def export_files(directory: Path, pattern: str = FILE_PATTERN) -> FileState:
    if not directory.is_dir():
        raise FileNotFoundError(f"No existe la carpeta de exportaciones: {directory}")
    result: FileState = {}
    for path in directory.glob(pattern):
        if path.is_file():
            stat = path.stat()
            result[path] = (stat.st_size, stat.st_mtime_ns)
    return result


def find_completed_export(before: FileState, current: FileState, now_ns: int) -> Path | None:
    changed = [
        path for path, state in current.items()
        if before.get(path) != state
    ]
    if len(changed) > 1:
        raise RuntimeError("Aparecio mas de una exportacion; no se puede atribuir un archivo al robot.")
    if not changed:
        return None
    path = changed[0]
    size, modified_ns = current[path]
    if size <= 0 or now_ns - modified_ns < 10_000_000_000:
        return None
    return path


def export_and_import(
    desktop: ReportDesktop,
    directory: Path,
    *,
    generate: Callable[[], None],
    pattern: str,
    importer: Callable[[Path], None],
    timeout: float = 180,
    scan: Callable[[Path], FileState] | None = None,
    clock: Callable[[], float] = time.monotonic,
    wall_clock_ns: Callable[[], int] = time.time_ns,
    sleep: Callable[[float], None] = time.sleep,
) -> Path:
    scan = scan or (lambda folder: export_files(folder, pattern))
    generate()
    before = scan(directory)
    desktop.check_user_activity()
    desktop.export_report()
    deadline = clock() + timeout
    previous: FileState = {}
    while clock() < deadline:
        desktop.check_user_activity()
        current = scan(directory)
        path = find_completed_export(before, current, wall_clock_ns())
        if path is not None and current.get(path) == previous.get(path):
            desktop.acknowledge_export(path)
            importer(path)
            LOG.info("Ciclo confirmado en XAMPP: %s", path.name)
            return path
        previous = current
        sleep(1)
    raise TimeoutError("No se confirmo una exportacion nueva y estable; no se importara el archivo anterior.")


def generate_and_import(
    desktop: ReportDesktop,
    directory: Path,
    *,
    importer: Callable[[Path], None] | None = None,
    **options,
) -> Path:
    LOG.info("Generando inventario de todas las bodegas en Compudata.")
    return export_and_import(
        desktop, directory,
        generate=desktop.generate_report,
        pattern=FILE_PATTERN,
        importer=importer or (lambda path: run_once(directory, source_file=path)),
        **options,
    )


def generate_and_import_pending(
    desktop: ReportDesktop,
    directory: Path,
    *,
    issued_from: date = PENDING_FROM,
    today: date | None = None,
    importer: Callable[[Path, tuple[date, date]], None] | None = None,
    **options,
) -> Path:
    issued_range = (issued_from, today or date.today())
    LOG.info("Generando articulos pendientes de notas de venta (%s a %s).", *issued_range)
    target = importer or (
        lambda path, dates: pending_import.run_once(directory, source_file=path, issued_range=dates)
    )
    return export_and_import(
        desktop, directory,
        generate=lambda: desktop.generate_pending_report(*issued_range),
        pattern=pending_import.FILE_PATTERN,
        importer=lambda path: target(path, issued_range),
        **options,
    )


def generate_and_import_oc(
    desktop: ReportDesktop,
    directory: Path,
    *,
    issued_from: date = PENDING_FROM,
    today: date | None = None,
    importer: Callable[[Path, tuple[date, date]], None] | None = None,
    **options,
) -> Path:
    issued_range = (issued_from, today or date.today())
    LOG.info("Generando articulos pendientes por orden de compra (%s a %s).", *issued_range)
    target = importer or (
        lambda path, dates: oc_import.run_once(directory, source_file=path, issued_range=dates)
    )
    return export_and_import(
        desktop, directory,
        generate=lambda: desktop.generate_oc_report(*issued_range),
        pattern=oc_import.FILE_PATTERN,
        importer=lambda path: target(path, issued_range),
        **options,
    )


def validate_destination() -> None:
    if os.environ.get("STAGING_DB_HOST", "127.0.0.1").lower() not in ("127.0.0.1", "localhost"):
        raise ValueError("Esta prueba solo permite XAMPP local, no servidores remotos.")
    if os.environ.get("STAGING_DB_NAME", "compudata_staging_local") != "compudata_staging_local":
        raise ValueError("Esta prueba solo permite la base compudata_staging_local.")
    if int(os.environ.get("STAGING_DB_PORT", "3306")) != 3306:
        raise ValueError("Esta prueba solo permite el puerto 3306 de XAMPP.")


def main() -> int:
    parser = argparse.ArgumentParser(description="Robot local de Compudata: generar, exportar e importar stock.")
    parser.add_argument("--directory", type=Path, default=Path(r"C:\Exporta"))
    parser.add_argument("--watch", action="store_true", help="Ejecutar cada 15 minutos, sin solapar ciclos.")
    parser.add_argument("--compudata-exe", type=Path, help="Permite arrancar MENU7_FE.exe e iniciar sesion con la credencial generica APPTMS.Compudata.")
    parser.add_argument("--allow-desktop-control", action="store_true", help="Autorizar el control interactivo de Compudata en este proceso.")
    parser.add_argument("--pending-from", type=date.fromisoformat, default=PENDING_FROM, help="Fecha inicial (AAAA-MM-DD) de notas de venta con articulos pendientes.")
    parser.add_argument("--only-pending", action="store_true", help="Extraer solo articulos pendientes de notas de venta, sin inventario.")
    parser.add_argument("--oc-from", type=date.fromisoformat, default=PENDING_FROM, help="Fecha inicial (AAAA-MM-DD) de ordenes de compra con saldo por recibir.")
    parser.add_argument("--only-oc", action="store_true", help="Extraer solo articulos pendientes por orden de compra.")
    args = parser.parse_args()
    if args.only_pending and args.only_oc:
        parser.error("--only-pending y --only-oc son excluyentes.")
    if not args.allow_desktop_control:
        parser.error("Se requiere --allow-desktop-control. El robot utiliza teclado/raton; no uses el equipo durante el ciclo.")
    if os.name != "nt":
        parser.error("El robot de escritorio solo funciona en Windows.")
    handler = RotatingFileHandler(Path(__file__).with_name("stock_robot.log"), maxBytes=1_000_000, backupCount=3, encoding="utf-8")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", handlers=[logging.StreamHandler(), handler])
    from compudata_desktop import CompudataDesktop, DesktopLease
    from compudata_login import LoginError

    try:
        validate_destination()
        export_files(args.directory)
        with DesktopLease():
            connect().close()
            scheduled = time.monotonic()
            while True:
                try:
                    LOG.info("Esperando hasta 90 segundos para disponer de 30 segundos sin teclado/raton.")
                    desktop = CompudataDesktop(args.compudata_exe)
                    if not (args.only_pending or args.only_oc):
                        generate_and_import(desktop, args.directory)
                    if not args.only_oc:
                        generate_and_import_pending(desktop, args.directory, issued_from=args.pending_from)
                    if not args.only_pending:
                        generate_and_import_oc(desktop, args.directory, issued_from=args.oc_from)
                except LoginError as error:
                    LOG.error("Robot detenido: %s", error)
                    return 1
                except (OSError, ValueError, RuntimeError, pymysql.MySQLError) as error:
                    LOG.error("Ciclo fallido; el robot no confirma una nueva carga: %s", error)
                    if not args.watch:
                        return 1
                if not args.watch:
                    return 0
                scheduled += INTERVAL_SECONDS
                while scheduled <= time.monotonic():
                    scheduled += INTERVAL_SECONDS
                LOG.info("Proximo ciclo en %.0f segundos. No hay ciclos concurrentes.", scheduled - time.monotonic())
                time.sleep(max(0, scheduled - time.monotonic()))
    except (OSError, ValueError, RuntimeError) as error:
        LOG.error("No se pudo iniciar el robot: %s", error)
        return 1
    except KeyboardInterrupt:
        LOG.info("Robot detenido por el usuario.")
        return 130


if __name__ == "__main__":
    raise SystemExit(main())
