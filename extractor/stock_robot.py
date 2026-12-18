import argparse
import logging
import os
import time
from contextlib import ExitStack
from datetime import date, datetime
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any, Callable, Protocol

import pymysql

import oc_import
import pending_import
import report_sync
from extractor_schedule import ReportScheduleState, current_slot
from compudata_login import LoginError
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
            LOG.info("Exportacion confirmada: %s", path.name)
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


def api_importer(outbox: "report_sync.Outbox", report_type: str) -> Callable[..., None]:
    """Importador para el modo API: registra el archivo, lo valida y lo deja en el outbox (sin red)."""

    def handle(path: Path, issued_range: tuple[date, date] | None = None) -> None:
        report_sync.record_generated(outbox, report_type, path, issued_range)
        report_sync.process_export(outbox, report_type, path, issued_range=issued_range)

    return handle


def run_api_cycle(
    outbox: "report_sync.Outbox",
    directory: Path,
    desktop_factory: Callable[[], ReportDesktop],
    *,
    reports: tuple[str, ...],
    pending_from: date,
    oc_from: date,
    interval: float = INTERVAL_SECONDS,
    client_factory: Callable[[], report_sync.VgvApiClient] | None = None,
) -> dict[str, str]:
    """Un ciclo del modo API: reenviar pendientes, extraer solo lo necesario y enviar."""
    client_factory = client_factory or report_sync.VgvApiClient
    with report_sync.locked_reports(outbox, reports):
        outbox.flush(client_factory)
        failures: list[str] = []
        with ExitStack() as stack:
            desktop: ReportDesktop | None = None
            for report_type in reports:
                try:
                    if outbox.has_fresh_pending(report_type, interval):
                        LOG.info("%s: hay un reporte reciente pendiente de envio; no se repite la extraccion.", report_type)
                        continue
                    recovered = report_sync.recoverable_export(outbox, report_type, interval)
                    if recovered is not None:
                        LOG.info("%s: se reutiliza la exportacion %s no enviada.", report_type, recovered[0].name)
                        report_sync.process_export(outbox, report_type, recovered[0], issued_range=recovered[1])
                        continue
                    if desktop is None:
                        from compudata_desktop import DesktopLease

                        stack.enter_context(DesktopLease())
                        desktop = desktop_factory()
                    importer = api_importer(outbox, report_type)
                    if report_type == "stock":
                        generate_and_import(desktop, directory, importer=importer)
                    elif report_type == "notas-venta":
                        generate_and_import_pending(desktop, directory, issued_from=pending_from, importer=importer)
                    else:
                        generate_and_import_oc(desktop, directory, issued_from=oc_from, importer=importer)
                except (OSError, ValueError, TimeoutError) as error:
                    LOG.error("%s: extraccion fallida; se conserva la carga anterior: %s", report_type, error)
                    outbox.state.error(report_type, "extraccion", str(error))
                    failures.append(report_type)
            results = outbox.flush(client_factory)
    if failures:
        raise RuntimeError(f"Extraccion incompleta: {', '.join(failures)}.")
    return results


def run_api_report(
    outbox: "report_sync.Outbox",
    directory: Path,
    desktop_factory: Callable[[], ReportDesktop],
    *,
    report_type: str,
    pending_from: date,
    oc_from: date,
    interval: float,
    scheduled_slot: datetime | None,
    schedule_state: ReportScheduleState,
    schedule_config: dict[str, Any],
    force: bool = False,
    client_factory: Callable[[], report_sync.VgvApiClient] | None = None,
    log_path: Path | None = None,
) -> dict[str, str]:
    """Ejecuta un solo tipo de reporte con bloqueo propio y acceso serial al escritorio."""
    if report_type not in ("stock", "notas-venta", "ordenes-compra"):
        raise ValueError(f"Tipo de reporte desconocido: {report_type}")
    client_factory = client_factory or report_sync.VgvApiClient
    with outbox.lock(report_type), report_sync.operation_log(log_path, f"Ciclo {report_type}"):
        schedule_state.record_run(datetime.now())
        results = outbox.flush(client_factory, report_type)

        now = datetime.now()
        if not force:
            scheduled_slot = current_slot(schedule_config, report_type, now)
        if scheduled_slot is None:
            LOG.info("%s: fuera del horario de extracción.", report_type)
            return results
        if not force:
            # Si se interrumpió el proceso después de guardar el XLS validado, no se vuelve a extraer.
            if _validated_in_slot(outbox, report_type, scheduled_slot, now):
                imported = results.get(report_type) in ("imported", "duplicate")
                if imported and schedule_state.data.get("last_success_slot") != scheduled_slot.isoformat(timespec="minutes"):
                    schedule_state.record_success(scheduled_slot, now)
                    LOG.info("%s: turno recuperado desde el estado de la última extracción validada.", report_type)
                return results
            can_attempt, reason = schedule_state.can_attempt(scheduled_slot, now=now, config=schedule_config)
            if not can_attempt:
                LOG.info("%s: sin extracción (%s).", report_type, reason)
                return results
            if outbox.has_fresh_pending(report_type, interval):
                LOG.info("%s: envío pendiente reciente; se conserva sin repetir la extracción.", report_type)
                return results

        try:
            from compudata_desktop import DesktopLease

            recovered = report_sync.recoverable_export(outbox, report_type, interval)
            if recovered is None:
                timeout = schedule_config["schedule"]["desktop_lock_timeout_minutes"] * 60
                with DesktopLease(timeout=timeout):
                    now = datetime.now()
                    if not force:
                        scheduled_slot = current_slot(schedule_config, report_type, now)
                        if scheduled_slot is None:
                            LOG.info("%s: el horario terminó mientras esperaba el escritorio.", report_type)
                            return results
                        can_attempt, reason = schedule_state.can_attempt(scheduled_slot, now=now, config=schedule_config)
                        if not can_attempt:
                            LOG.info("%s: sin extracción (%s).", report_type, reason)
                            return results
                    _check_login_pause(outbox.root)
                    schedule_state.record_attempt(scheduled_slot, now)
                    desktop = _scheduled_desktop(outbox.root, desktop_factory)

                    def generated(path: Path, issued_range: tuple[date, date] | None = None) -> None:
                        report_sync.record_generated(outbox, report_type, path, issued_range)

                    if report_type == "stock":
                        path = generate_and_import(desktop, directory, importer=generated)
                        issued = None
                    elif report_type == "notas-venta":
                        issued = (pending_from, now.date())
                        path = generate_and_import_pending(desktop, directory, issued_from=issued[0], today=issued[1], importer=generated)
                    else:
                        issued = (oc_from, now.date())
                        path = generate_and_import_oc(desktop, directory, issued_from=issued[0], today=issued[1], importer=generated)
            else:
                schedule_state.record_attempt(scheduled_slot, now)
                path, issued = recovered
                LOG.info("%s: se reutiliza la exportación recuperable %s.", report_type, path.name)
            generated_entry = outbox.state.report(report_type)["last_generated"]
            report_sync.process_export(
                outbox, report_type, path, issued_range=issued, expected_signature=generated_entry["signature"],
            )
        except (OSError, ValueError, RuntimeError) as error:
            outbox.state.error(report_type, "extraccion", str(error))
            raise

        results.update(outbox.flush(client_factory, report_type))
        if (
            results.get(report_type) in ("imported", "duplicate")
            and (
                recovered is None
                or force
                or _validated_in_slot(outbox, report_type, scheduled_slot, datetime.now())
            )
        ):
            schedule_state.record_success(scheduled_slot, datetime.now())
        return results


def _validated_in_slot(outbox: report_sync.Outbox, report_type: str, slot: datetime, now: datetime) -> bool:
    last = outbox.state.report(report_type).get("last_extraction_success")
    if not last or not last.get("modified_at"):
        return False
    modified = datetime.fromisoformat(last["modified_at"].replace("Z", "+00:00")).timestamp()
    return slot.timestamp() <= modified <= now.timestamp()


def login_pause_until(state_dir: Path) -> float:
    try:
        return float((state_dir / "compudata-login-until").read_text(encoding="ascii"))
    except FileNotFoundError:
        return 0


def _check_login_pause(state_dir: Path) -> None:
    until = login_pause_until(state_dir)
    if time.time() < until:
        raise RuntimeError(f"Acceso a Compudata en pausa hasta {datetime.fromtimestamp(until):%Y-%m-%d %H:%M}; revisa la sesión.")


def _scheduled_desktop(state_dir: Path, factory: Callable[[], ReportDesktop]) -> ReportDesktop:
    blocked = state_dir / "compudata-login-until"
    try:
        desktop = factory()
    except LoginError:
        report_sync.atomic_write(blocked, str(time.time() + 2 * 3600).encode("ascii"))
        raise RuntimeError("Falló el inicio de sesión de Compudata; nuevos intentos pausados durante 2 horas.") from None
    blocked.unlink(missing_ok=True)
    return desktop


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
    parser.add_argument(
        "--sink", choices=("api", "local-mysql"), default=os.environ.get("VGV_EXTRACTOR_SINK", "api"),
        help="api: enviar a la API VGV por HTTPS (por defecto). local-mysql: modo de prueba con XAMPP local.",
    )
    args = parser.parse_args()
    if args.watch:
        parser.error("--watch fue retirado; instala las tareas independientes con install.ps1.")
    if args.only_pending and args.only_oc:
        parser.error("--only-pending y --only-oc son excluyentes.")
    if not args.allow_desktop_control:
        parser.error("Se requiere --allow-desktop-control. El robot utiliza teclado/raton; no uses el equipo durante el ciclo.")
    if os.name != "nt":
        parser.error("El robot de escritorio solo funciona en Windows.")
    handler = RotatingFileHandler(Path(__file__).with_name("stock_robot.log"), maxBytes=1_000_000, backupCount=3, encoding="utf-8")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", handlers=[logging.StreamHandler(), handler])
    from compudata_desktop import CompudataDesktop, DesktopLease

    reports = tuple(
        name for name, enabled in (
            ("stock", not (args.only_pending or args.only_oc)),
            ("notas-venta", not args.only_oc),
            ("ordenes-compra", not args.only_pending),
        ) if enabled
    )
    try:
        local = args.sink == "local-mysql"
        if local:
            validate_destination()
        export_files(args.directory)
        outbox = None if local else report_sync.Outbox()
        if local:
            with DesktopLease():
                connect().close()
                desktop = CompudataDesktop(args.compudata_exe)
                if "stock" in reports:
                    generate_and_import(desktop, args.directory)
                if "notas-venta" in reports:
                    generate_and_import_pending(desktop, args.directory, issued_from=args.pending_from)
                if "ordenes-compra" in reports:
                    generate_and_import_oc(desktop, args.directory, issued_from=args.oc_from)
        else:
            run_api_cycle(
                outbox, args.directory, lambda: CompudataDesktop(args.compudata_exe),
                reports=reports, pending_from=args.pending_from, oc_from=args.oc_from,
            )
        return 0
    except LoginError as error:
        LOG.error("Robot detenido: %s", error)
        return 1
    except (OSError, ValueError, RuntimeError, pymysql.MySQLError) as error:
        LOG.error("Ciclo fallido; el robot no confirma una nueva carga: %s", error)
        return 1
    except KeyboardInterrupt:
        LOG.info("Robot detenido por el usuario.")
        return 130


if __name__ == "__main__":
    raise SystemExit(main())
