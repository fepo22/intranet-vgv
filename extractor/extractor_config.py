import json
import os
from pathlib import Path
from typing import Any


REPORT_KEYS = {
    "stock": "stock_minutes",
    "notas-venta": "pending_sales_minutes",
    "ordenes-compra": "purchase_orders_minutes",
}


def default_config_path() -> Path:
    base = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
    return Path(base) / "VGV" / "extractor" / "config.json"


def _expand_path(value: str) -> Path:
    return Path(os.path.expandvars(os.path.expanduser(value)))


def load_config(path: Path | None = None) -> dict[str, Any]:
    config_path = path or Path(os.environ.get("VGV_EXTRACTOR_CONFIG", default_config_path()))
    try:
        config = json.loads(config_path.read_text(encoding="utf-8"))
    except FileNotFoundError as error:
        raise FileNotFoundError(
            f"No existe la configuración local: {config_path}. Ejecuta install.ps1 primero."
        ) from error
    except json.JSONDecodeError as error:
        raise ValueError(f"JSON inválido en {config_path}: {error}") from error
    if not isinstance(config, dict):
        raise ValueError("La raíz de config.json debe ser un objeto JSON.")

    required = ("paths", "schedule", "api", "compudata")
    for section in required:
        if not isinstance(config.get(section), dict):
            raise ValueError(f"Falta la sección '{section}' en config.json.")

    intervals = config["schedule"].get("interval_minutes")
    if not isinstance(intervals, dict):
        raise ValueError("schedule.interval_minutes debe ser un objeto.")
    for key in REPORT_KEYS.values():
        value = intervals.get(key)
        if not isinstance(value, int) or value <= 0:
            raise ValueError(f"schedule.interval_minutes.{key} debe ser un entero positivo.")

    schedule = config["schedule"]
    _parse_time(schedule.get("reference_time"), "schedule.reference_time")
    _parse_time(schedule.get("business_start"), "schedule.business_start")
    _parse_time(schedule.get("business_end"), "schedule.business_end")
    days = schedule.get("business_days")
    if not isinstance(days, list) or not days or any(not isinstance(day, int) or day < 0 or day > 6 for day in days):
        raise ValueError("schedule.business_days debe contener días de semana entre 0 (lunes) y 6 (domingo).")
    for key in ("run_tick_minutes", "max_attempts_per_slot", "retry_delay_minutes", "desktop_lock_timeout_minutes"):
        if not isinstance(schedule.get(key), int) or schedule[key] <= 0:
            raise ValueError(f"schedule.{key} debe ser un entero positivo.")
    if schedule["business_end"] <= schedule["business_start"]:
        raise ValueError("schedule.business_end debe ser posterior a schedule.business_start.")

    for key in ("compudata_dir", "export_dir", "processing_dir", "sent_dir", "pending_dir", "state_dir", "logs_dir", "rejected_dir", "superseded_dir"):
        value = config["paths"].get(key)
        if not isinstance(value, str) or not value.strip():
            raise ValueError(f"paths.{key} debe ser una ruta no vacía.")
        config["paths"][key] = _expand_path(value)

    if not isinstance(config["compudata"].get("executable"), str) or not config["compudata"]["executable"]:
        raise ValueError("compudata.executable debe indicar MENU7_FE.exe.")
    if not isinstance(config["api"].get("url"), str) or not config["api"]["url"].startswith("https://"):
        raise ValueError("api.url debe usar HTTPS.")
    for key in ("timeout_seconds", "retry_attempts"):
        if not isinstance(config["api"].get(key), int) or config["api"][key] <= 0:
            raise ValueError(f"api.{key} debe ser un entero positivo.")
    return config


def interval_seconds(config: dict[str, Any], report_type: str) -> int:
    try:
        key = REPORT_KEYS[report_type]
    except KeyError as error:
        raise ValueError(f"Tipo de reporte desconocido: {report_type}") from error
    return config["schedule"]["interval_minutes"][key] * 60


def _parse_time(value: object, key: str):
    from datetime import time

    if not isinstance(value, str):
        raise ValueError(f"{key} debe tener formato HH:MM.")
    try:
        return time.fromisoformat(value)
    except ValueError as error:
        raise ValueError(f"{key} debe tener formato HH:MM.") from error
