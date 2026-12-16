import json
from datetime import datetime, time, timedelta
from pathlib import Path
from typing import Any

from extractor_config import interval_seconds
from report_sync import atomic_write


def current_slot(config: dict[str, Any], report_type: str, now: datetime | None = None) -> datetime | None:
    now = now or datetime.now()
    schedule = config["schedule"]
    start = time.fromisoformat(schedule["business_start"])
    end = time.fromisoformat(schedule["business_end"])
    reference = time.fromisoformat(schedule["reference_time"])
    if now.weekday() not in schedule["business_days"] or not (start <= now.time() < end):
        return None
    reference_at = datetime.combine(now.date(), reference)
    if now < reference_at:
        return None
    interval = timedelta(seconds=interval_seconds(config, report_type))
    slot = reference_at + ((now - reference_at) // interval) * interval
    return slot if start <= slot.time() < end else None


class ReportScheduleState:
    def __init__(self, state_dir: Path, report_type: str):
        self.path = state_dir / "schedule" / f"{report_type}.json"
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.data = self._load()

    def _load(self) -> dict:
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return {}
        except (OSError, json.JSONDecodeError) as error:
            raise RuntimeError(f"No se pudo leer el estado del planificador {self.path}: {error}") from error
        if not isinstance(data, dict):
            raise ValueError(f"El estado del planificador {self.path} no es un objeto JSON.")
        return data

    def _save(self) -> None:
        atomic_write(self.path, json.dumps(self.data, ensure_ascii=False, indent=2).encode("utf-8"))

    def record_run(self, now: datetime) -> None:
        self.data = self._load()
        self.data["last_run_at"] = now.isoformat(timespec="seconds")
        self._save()

    def attempt_count(self, slot: datetime) -> int:
        attempts = self.data.get("attempts", {})
        return int(attempts.get(slot.isoformat(timespec="minutes"), 0)) if isinstance(attempts, dict) else 0

    def can_attempt(self, slot: datetime, *, now: datetime, config: dict[str, Any]) -> tuple[bool, str]:
        slot_key = slot.isoformat(timespec="minutes")
        if self.data.get("last_success_slot") == slot_key:
            return False, "ya se completó el turno actual"
        count = self.attempt_count(slot)
        maximum = config["schedule"]["max_attempts_per_slot"]
        if count >= maximum:
            return False, f"se agotaron los {maximum} intentos de este turno"
        last_attempt = self.data.get("last_attempt_at")
        retry_minutes = config["schedule"]["retry_delay_minutes"]
        if self.data.get("last_attempt_slot") == slot_key and last_attempt:
            try:
                previous = datetime.fromisoformat(last_attempt)
            except ValueError as error:
                raise ValueError("last_attempt_at inválido en el estado del planificador.") from error
            if now - previous < timedelta(minutes=retry_minutes):
                return False, f"esperando intervalo de reintento de {retry_minutes} minutos"
        return True, "turno pendiente"

    def record_attempt(self, slot: datetime, now: datetime) -> None:
        key = slot.isoformat(timespec="minutes")
        attempts = self.data.setdefault("attempts", {})
        attempts[key] = self.attempt_count(slot) + 1
        self.data["last_attempt_slot"] = key
        self.data["last_attempt_at"] = now.isoformat(timespec="seconds")
        self._trim_attempts()
        self._save()

    def record_success(self, slot: datetime, now: datetime) -> None:
        self.data["last_success_slot"] = slot.isoformat(timespec="minutes")
        self.data["last_success_at"] = now.isoformat(timespec="seconds")
        self._save()

    def _trim_attempts(self) -> None:
        attempts = self.data.get("attempts", {})
        if len(attempts) > 40:
            ordered = sorted(attempts, key=lambda key: datetime.fromisoformat(key))
            self.data["attempts"] = {key: attempts[key] for key in ordered[-40:]}
