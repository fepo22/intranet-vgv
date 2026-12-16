import argparse
import json
import os
import sys
from datetime import date, datetime
from pathlib import Path

import report_sync
from extractor_config import default_config_path, interval_seconds, load_config
from extractor_schedule import ReportScheduleState, current_slot
from stock_robot import login_pause_until, run_api_report
from vgv_api_client import VgvApiClient


REPORTS = tuple(report_sync.REPORTS)
LOG_NAMES = dict(zip(REPORTS, ("stock.log", "pending_sales.log", "purchase_orders.log"), strict=True))


def _outbox(config: dict) -> report_sync.Outbox:
    paths = config["paths"]
    state_dir = paths["state_dir"]
    directories = {
        "outbox": paths["pending_dir"],
        "sent": paths["sent_dir"],
        "rejected": paths["rejected_dir"],
        "superseded": paths["superseded_dir"],
        "processing": paths["processing_dir"],
    }
    return report_sync.Outbox(state_dir, directories)


def _prepare(config: dict) -> report_sync.Outbox:
    paths = config["paths"]
    for key in ("processing_dir", "pending_dir", "sent_dir", "rejected_dir", "superseded_dir", "state_dir", "logs_dir"):
        paths[key].mkdir(parents=True, exist_ok=True)
    os.environ["VGV_API_URL"] = config["api"]["url"]
    os.environ["VGV_REQUEST_TIMEOUT"] = str(config["api"]["timeout_seconds"])
    os.environ["VGV_RETRY_ATTEMPTS"] = str(config["api"]["retry_attempts"])
    os.environ["VGV_EXTRACTOR_STATE_DIR"] = str(paths["state_dir"])
    return _outbox(config)


def run_report(config: dict, report_type: str, force: bool = False) -> dict[str, str]:
    outbox = _prepare(config)
    schedule_state = ReportScheduleState(config["paths"]["state_dir"], report_type)
    now = datetime.now()
    scheduled = current_slot(config, report_type, now)
    slot = (scheduled or now.replace(second=0, microsecond=0)) if force else scheduled
    if force:
        print(f"Ejecución manual forzada de {report_type}; no altera los horarios de los otros reportes.")
    elif slot is None:
        print(f"{report_type}: fuera del horario configurado; solo se reintentará el envío pendiente.")
    directory = config["paths"]["export_dir"]
    result = run_api_report(
        outbox,
        directory,
        lambda: _desktop(config),
        report_type=report_type,
        pending_from=date.fromisoformat(config.get("reports", {}).get("pending_sales_from", "2026-01-01")),
        oc_from=date.fromisoformat(config.get("reports", {}).get("purchase_orders_from", "2026-01-01")),
        interval=interval_seconds(config, report_type),
        scheduled_slot=slot,
        schedule_state=schedule_state,
        schedule_config=config,
        force=force,
        log_path=config["paths"]["logs_dir"] / LOG_NAMES[report_type],
    )
    print(json.dumps(result, ensure_ascii=False))
    return result


def _desktop(config: dict):
    from compudata_desktop import CompudataDesktop

    return CompudataDesktop(Path(config["compudata"]["executable"]))


def status(config: dict) -> None:
    outbox = _prepare(config)
    print(f"Logs: {config['paths']['logs_dir']}")
    blocked_until = login_pause_until(outbox.root)
    now = datetime.now()
    if blocked_until > now.timestamp():
        print(f"Inicio de sesión de Compudata en pausa hasta {datetime.fromtimestamp(blocked_until):%Y-%m-%d %H:%M}.")
    for report_type in REPORTS:
        state = ReportScheduleState(config["paths"]["state_dir"], report_type)
        schedule = state.data
        due = current_slot(config, report_type, now)
        print(f"\n[{report_type}] turno vigente: {due.isoformat(timespec='minutes') if due else 'fuera de horario'}")
        if due is not None:
            _, reason = state.can_attempt(due, now=now, config=config)
            print(f"  Situación: {reason} | intentos: {state.attempt_count(due)}")
        print(f"  Último intento de extracción: {schedule.get('last_attempt_at', '-')}")
        print(f"  Última ejecución: {schedule.get('last_run_at', '-')}")
        print(f"  Última ejecución exitosa: {schedule.get('last_success_at', '-')}")
        print(f"  Último turno exitoso: {schedule.get('last_success_slot', '-')}")
        print(f"  Pendientes de envío: {len(outbox.pending(report_type))}")
        report = outbox.state.report(report_type)
        for key, label in (
            ("last_extraction_success", "Última extracción confirmada"),
            ("last_send_success", "Último envío aceptado"),
            ("last_import_success", "Última importación"),
            ("last_error", "Último error"),
        ):
            print(f"  {label}: {json.dumps(report.get(key), ensure_ascii=False) if report.get(key) else '-'}")


def history(config: dict, limit: int) -> None:
    outbox = _prepare(config)
    entries = []
    for report_type in REPORTS:
        for kind in ("sent", "rejected", "superseded"):
            folder = outbox._folder(kind, report_type)
            for path in folder.glob("*.result.json"):
                try:
                    value = json.loads(path.read_text(encoding="utf-8"))
                except (OSError, json.JSONDecodeError) as error:
                    print(f"No se pudo leer historial {path}: {error}", file=sys.stderr)
                    continue
                entries.append((str(value.get("at", "")), report_type, kind, path.name, value))
    entries.sort(reverse=True)
    for _, report_type, kind, name, value in entries[:limit]:
        print(json.dumps({
            "report_type": report_type,
            "result": kind,
            "file": name,
            **value,
        }, ensure_ascii=False))


def flush(config: dict) -> dict[str, str]:
    outbox = _prepare(config)
    results: dict[str, str] = {}
    for report_type in REPORTS:
        try:
            with outbox.lock(report_type), report_sync.operation_log(
                config["paths"]["logs_dir"] / LOG_NAMES[report_type], f"Reenvío manual {report_type}",
            ):
                results.update(outbox.flush(VgvApiClient, report_type))
        except report_sync.LockBusy as error:
            print(f"{report_type}: {error}", file=sys.stderr)
            results[report_type] = "busy"
    print(json.dumps(results, ensure_ascii=False))
    return results


def self_test(config: dict) -> None:
    outbox = _prepare(config)
    if not config["paths"]["export_dir"].is_dir():
        raise FileNotFoundError(f"No existe el directorio de exportación configurado: {config['paths']['export_dir']}")
    if not Path(config["compudata"]["executable"]).is_file():
        raise FileNotFoundError(f"No se encuentra MENU7_FE.exe: {config['compudata']['executable']}")
    with outbox.lock():
        pass
    print(f"Configuración válida: {default_config_path()}")
    print("Rutas, bloqueos y directorio de exportación comprobados; no se inició Compudata ni se contactó la API.")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Administración del extractor local Compudata–VGV.")
    parser.add_argument("--config", type=Path, default=None)
    sub = parser.add_subparsers(dest="command", required=True)
    run = sub.add_parser("run", help="Procesar un reporte.")
    run.add_argument("--type", choices=REPORTS, required=True)
    run.add_argument("--force", action="store_true", help="Forzar extracción manual fuera del turno.")
    sub.add_parser("status", help="Consultar ejecuciones, envíos y pendientes.")
    hist = sub.add_parser("history", help="Consultar resultados recientes.")
    hist.add_argument("--limit", type=int, default=30)
    sub.add_parser("flush", help="Reintentar todos los reportes pendientes.")
    sub.add_parser("self-test", help="Validar instalación sin iniciar Compudata ni llamar a la API.")
    args = parser.parse_args(argv)
    try:
        config = load_config(args.config)
        if args.command == "run":
            result = run_report(config, args.type, args.force)
            return 1 if result.get(args.type) in ("pending", "auth_error", "rejected") else 0
        if args.command == "status":
            status(config)
        elif args.command == "history":
            if args.limit < 1:
                parser.error("--limit debe ser positivo.")
            history(config, args.limit)
        elif args.command == "flush":
            result = flush(config)
            return 1 if any(value not in ("imported", "duplicate") for value in result.values()) else 0
        else:
            logs = config["paths"]["logs_dir"]
            logs.mkdir(parents=True, exist_ok=True)
            with report_sync.ProcessLock(config["paths"]["state_dir"] / "locks" / "system.lock", timeout=5):
                with report_sync.operation_log(logs / "system.log", "Autoprueba del extractor"):
                    self_test(config)
        return 0
    except (OSError, RuntimeError, ValueError) as error:
        print(f"Error del extractor: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
