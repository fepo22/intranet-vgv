"""Cola local (outbox), estado y envío de reportes Compudata a la API VGV.

Diferencia tres resultados por tipo de reporte:
  - extracción exitosa: el XLS se generó, estaba completo y se validó localmente (queda en el outbox);
  - envío exitoso: la API recibió la solicitud y respondió (2xx o rechazo definitivo 4xx);
  - importación exitosa: la API confirmó la carga en MySQL (status imported o duplicate).

Si la API no está disponible, el reporte permanece en el outbox y se reintenta en el siguiente ciclo
sin volver a ejecutar la extracción en Compudata.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import logging
import os
import re
import shutil
import sys
import time
import uuid
from contextlib import ExitStack, contextmanager
from dataclasses import fields, is_dataclass
from datetime import date, datetime, timezone
from decimal import Decimal
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Callable, Iterator

import oc_import
import pending_import
import stock_import
from vgv_api_client import ApiAuthError, ApiError, ApiRejected, ApiUnavailable, VgvApiClient


LOG = logging.getLogger("vgv.sync")
SCHEMA_VERSION = 1
STABLE_SECONDS = 10
KEEP_SENT = 30
KEEP_PROCESSED = 100
KEEP_SOURCE_FILES = 5

REPORTS = {
    "stock": {"module": stock_import, "pattern": stock_import.FILE_PATTERN, "dated": False},
    "notas-venta": {"module": pending_import, "pattern": pending_import.FILE_PATTERN, "dated": True},
    "ordenes-compra": {"module": oc_import, "pattern": oc_import.FILE_PATTERN, "dated": True},
}
# Nombres de las columnas MySQL/API para los campos de los dataclasses existentes.
FIELD_RENAMES = {"code": "product_code", "name": "product_name"}


def default_state_dir() -> Path:
    configured = os.environ.get("VGV_EXTRACTOR_STATE_DIR")
    if configured:
        return Path(configured)
    base = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
    return Path(base) / "VGV" / "extractor"


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def iso_utc(value: datetime) -> str:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def file_signature(path: Path) -> str:
    stat = path.stat()
    return f"{path.name}|{stat.st_size}|{stat.st_mtime_ns}"


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def idempotency_key(report_type: str, sha256: str, modified_at: str) -> str:
    return hashlib.sha256(f"{report_type}|{sha256}|{modified_at}".encode("utf-8")).hexdigest()


def _json_value(value: object) -> object:
    if isinstance(value, Decimal):
        text = format(value, "f")
        if "." in text:
            text = text.rstrip("0").rstrip(".")
        return "0" if text in ("", "-0") else text
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    return value


def row_payload(row: object) -> dict:
    if not is_dataclass(row):
        raise TypeError("Se esperaba una fila del importador.")
    return {FIELD_RENAMES.get(field.name, field.name): _json_value(getattr(row, field.name)) for field in fields(row)}


def build_payload(
    report_type: str,
    export: object,
    *,
    issued_range: tuple[date, date] | None = None,
    extraction_id: str | None = None,
    extracted_at: datetime | None = None,
) -> dict:
    definition = REPORTS[report_type]
    path = Path(export.path)
    payload = {
        "schema_version": SCHEMA_VERSION,
        "report_type": report_type,
        "extraction_id": extraction_id or uuid.uuid4().hex,
        "source": {
            "file_name": path.name,
            "sha256": export.sha256,
            "modified_at": iso_utc(export.modified_at),
            "size_bytes": path.stat().st_size,
        },
        "extracted_at": iso_utc(extracted_at or utc_now()),
        "row_count": len(export.rows),
        "rows": [row_payload(row) for row in export.rows],
    }
    if definition["dated"] and issued_range is not None:
        payload["issued_from"] = issued_range[0].isoformat()
        payload["issued_to"] = issued_range[1].isoformat()
    return payload


def atomic_write(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    with open(temporary, "wb") as handle:
        handle.write(data)
        handle.flush()
        os.fsync(handle.fileno())
    os.replace(temporary, path)


class ProcessLock:
    """Bloqueo exclusivo entre procesos (robot, tarea programada y CLI) sobre el directorio de estado."""

    def __init__(self, path: Path, *, timeout: float = 0):
        self.path = path
        self.timeout = timeout
        self._handle = None

    def acquire(self) -> bool:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        handle = open(self.path, "a+b")
        try:
            if os.name == "nt":
                import msvcrt

                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            handle.close()
            return False
        self._handle = handle
        return True

    def release(self) -> None:
        if self._handle is None:
            return
        try:
            if os.name == "nt":
                import msvcrt

                self._handle.seek(0)
                msvcrt.locking(self._handle.fileno(), msvcrt.LK_UNLCK, 1)
        finally:
            self._handle.close()
            self._handle = None

    def __enter__(self) -> "ProcessLock":
        deadline = time.monotonic() + self.timeout
        while not self.acquire():
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise LockBusy(f"Bloqueo ocupado: {self.path.name}.")
            time.sleep(min(0.05, remaining))
        return self

    def __exit__(self, *exc) -> None:
        self.release()


class LockBusy(RuntimeError):
    pass


class SafeLogFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        return re.sub(r"vgvx_[a-f0-9]{12}\.[A-Za-z0-9_-]{43}", "[TOKEN OCULTO]", super().format(record))


@contextmanager
def operation_log(path: Path | None, operation: str) -> Iterator[None]:
    if path is None:
        yield
        return
    handler = RotatingFileHandler(path, maxBytes=1_000_000, backupCount=3, encoding="utf-8")
    handler.setFormatter(SafeLogFormatter("%(asctime)s %(levelname)s %(name)s %(message)s"))
    logger = logging.getLogger()
    previous_level = logger.level
    logger.setLevel(logging.INFO)
    logger.addHandler(handler)
    start = time.monotonic()
    LOG.info("Inicio: %s", operation)
    try:
        yield
    except (OSError, RuntimeError, ValueError) as error:
        LOG.error("%s: %s", operation, error)
        raise
    finally:
        LOG.info("Fin: %s | duración=%.2f s", operation, time.monotonic() - start)
        logger.removeHandler(handler)
        logger.setLevel(previous_level)
        handler.close()


class SyncState:
    """Estado persistente en state.json (escritura atómica)."""

    def __init__(self, path: Path):
        self.path = path
        self.data = self._load()

    def _load(self) -> dict:
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else {}
        except FileNotFoundError:
            return {}
        except (OSError, json.JSONDecodeError) as error:
            LOG.error("state.json ilegible (%s); se conserva una copia y se reinicia el estado.", error)
            try:
                shutil.copy2(self.path, self.path.with_suffix(".corrupt.json"))
            except OSError:
                pass
            return {}

    def save(self) -> None:
        atomic_write(self.path, json.dumps(self.data, ensure_ascii=False, indent=2).encode("utf-8"))

    def report(self, report_type: str) -> dict:
        self.data = self._load()
        return self.data.setdefault("reports", {}).setdefault(report_type, {})

    def record(self, report_type: str, key: str, value: dict | None) -> None:
        with ProcessLock(self.path.with_name("state.lock"), timeout=5):
            self.data = self._load()
            self.data.setdefault("reports", {}).setdefault(report_type, {})[key] = value
            self.save()

    def error(self, report_type: str, stage: str, message: str) -> None:
        self.record(report_type, "last_error", {"at": iso_utc(utc_now()), "stage": stage, "message": message[:1000]})

    def is_processed(self, report_type: str, signature: str) -> bool:
        return signature in self.report(report_type).get("processed", {})

    def mark_processed(self, report_type: str, signature: str, key: str) -> None:
        with ProcessLock(self.path.with_name("state.lock"), timeout=5):
            self.data = self._load()
            processed = self.data.setdefault("reports", {}).setdefault(report_type, {}).setdefault("processed", {})
            processed[signature] = key
            while len(processed) > KEEP_PROCESSED:
                processed.pop(next(iter(processed)))
            self.save()


class Outbox:
    def __init__(self, state_dir: Path | None = None, directories: dict[str, Path] | None = None):
        self.root = Path(state_dir or default_state_dir())
        self.directories = {key: Path(value) for key, value in (directories or {}).items()}
        self.state = SyncState(self.root / "state.json")

    def lock(self, report_type: str | None = None) -> ProcessLock:
        if report_type is not None:
            if report_type not in REPORTS:
                raise ValueError(f"Tipo de reporte desconocido: {report_type}")
            return ProcessLock(self.root / "locks" / f"{report_type}.lock")
        return ProcessLock(self.root / "extractor.lock")
    def _folder(self, kind: str, report_type: str) -> Path:
        configured = self.directories.get(kind)
        if configured is not None:
            return configured / report_type
        return self.root / kind / report_type

    def pending(self, report_type: str) -> list[Path]:
        folder = self._folder("outbox", report_type)
        if not folder.is_dir():
            return []
        return sorted(folder.glob("*.json.gz"), key=lambda path: path.stat().st_mtime_ns)

    def has_fresh_pending(self, report_type: str, max_age_seconds: float, now: float | None = None) -> bool:
        current = time.time() if now is None else now
        return any(current - path.stat().st_mtime < max_age_seconds for path in self.pending(report_type))

    def enqueue(self, report_type: str, payload: dict) -> Path:
        key = idempotency_key(report_type, payload["source"]["sha256"], payload["source"]["modified_at"])
        target = self._folder("outbox", report_type) / f"{key}.json.gz"
        body = gzip.compress(json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), 6)
        atomic_write(target, body)
        # Cada reporte es una foto completa: los pendientes anteriores del mismo tipo quedan obsoletos.
        for older in self.pending(report_type):
            if older != target:
                self._move(older, "superseded", report_type, {"reason": "Reemplazado por una extracción más reciente."})
        return target

    def _move(self, path: Path, kind: str, report_type: str, info: dict) -> Path:
        folder = self._folder(kind, report_type)
        folder.mkdir(parents=True, exist_ok=True)
        target = folder / path.name
        os.replace(path, target)
        atomic_write(target.with_name(target.name.replace(".json.gz", ".result.json")),
                     json.dumps({"at": iso_utc(utc_now()), **info}, ensure_ascii=False, indent=2).encode("utf-8"))
        keep = KEEP_SENT if kind == "sent" else KEEP_PROCESSED
        archived = sorted(folder.glob("*.json.gz"), key=lambda item: item.stat().st_mtime_ns)
        for old in archived[:-keep]:
            old.unlink(missing_ok=True)
            old.with_name(old.name.replace(".json.gz", ".result.json")).unlink(missing_ok=True)
        return target

    def flush(
        self,
        client_factory: Callable[[], VgvApiClient],
        report_type: str | None = None,
    ) -> dict[str, str]:
        """Envía el pendiente más reciente de cada tipo. Nunca lanza errores de red/API."""
        results: dict[str, str] = {}
        client: VgvApiClient | None = None
        report_types = (report_type,) if report_type else tuple(REPORTS)
        for current_type in report_types:
            if current_type not in REPORTS:
                raise ValueError(f"Tipo de reporte desconocido: {current_type}")
            items = self.pending(current_type)
            if not items:
                continue
            item = items[-1]
            key = item.name[: -len(".json.gz")]
            try:
                if client is None:
                    client = client_factory()
                result = client.send_report(current_type, item.read_bytes(), key)
            except ApiAuthError as error:
                LOG.error("Envío %s detenido: %s", current_type, error)
                self.state.error(current_type, "envio", str(error))
                results[current_type] = "auth_error"
                break
            except ApiRejected as error:
                LOG.error(
                    "La API rechazó %s (%s) | HTTP=%s recibidos=%s rechazados=%s: %s",
                    current_type, item.name, error.status, error.body.get("received"), error.body.get("rejected"), error,
                )
                self._record_delivery(current_type, key, error.body, error.status)
                self.state.error(current_type, "importacion", _rejection_message(error))
                self._move(item, "rejected", current_type, {"status": error.status, "response": error.body})
                results[current_type] = "rejected"
                continue
            except ApiUnavailable as error:
                LOG.warning("%s queda pendiente de envío: %s", current_type, error)
                if error.status == 406:
                    try:
                        payload = json.loads(gzip.decompress(item.read_bytes()).decode("utf-8"))
                        state = client.status()
                        confirmed = state.body.get("reports", {}).get(current_type, {}).get("lastSuccess")
                        if (
                            isinstance(confirmed, dict)
                            and confirmed.get("status") in ("imported", "duplicate")
                            and confirmed.get("extractionId") == payload.get("extraction_id")
                        ):
                            body = {
                                "success": True,
                                "report_type": current_type,
                                "status": confirmed.get("status"),
                                "duplicate": confirmed.get("status") == "duplicate",
                                "received": confirmed.get("received"),
                                "inserted": confirmed.get("inserted"),
                                "updated": confirmed.get("updated"),
                                "removed": confirmed.get("removed"),
                                "rejected": confirmed.get("rejected"),
                                "import_id": confirmed.get("importId"),
                                "data_import_id": confirmed.get("dataImportId"),
                            }
                            self._record_delivery(current_type, key, body, error.status)
                            self.state.record(current_type, "last_import_success", {
                                "at": iso_utc(utc_now()),
                                "import_id": body["import_id"],
                                "status": body["status"],
                                "received": body["received"],
                                "inserted": body["inserted"],
                                "updated": body["updated"],
                                "removed": body["removed"],
                                "rejected": body["rejected"],
                                "duplicate": body["duplicate"],
                            })
                            self.state.record(current_type, "last_error", None)
                            self._move(item, "sent", current_type, {"status": error.status, "response": body})
                            results[current_type] = str(body["status"])
                            LOG.info(
                                "API %s reconciliada por estado | extracción=%s estado=%s",
                                current_type, payload.get("extraction_id"), body["status"],
                            )
                            continue
                    except (ApiError, OSError, ValueError, json.JSONDecodeError):
                        pass
                self.state.error(current_type, "envio", str(error))
                results[current_type] = "pending"
                continue
            except (ApiError, OSError, ValueError) as error:
                LOG.error("%s queda pendiente de envío: %s", current_type, error)
                self.state.error(current_type, "envio", str(error))
                results[current_type] = "pending"
                continue
            body = result.body
            self._record_delivery(current_type, key, body, result.status)
            self.state.record(current_type, "last_import_success", {
                "at": iso_utc(utc_now()),
                "import_id": body.get("import_id"),
                "status": body.get("status"),
                "received": body.get("received"),
                "inserted": body.get("inserted"),
                "updated": body.get("updated"),
                "removed": body.get("removed"),
                "rejected": body.get("rejected"),
                "duplicate": body.get("duplicate"),
            })
            self.state.record(current_type, "last_error", None)
            self._move(item, "sent", current_type, {"status": result.status, "response": body})
            LOG.info(
                "API %s | HTTP=%s import_id=%s estado=%s recibidos=%s insertados=%s actualizados=%s eliminados=%s rechazados=%s",
                current_type, result.status, body.get("import_id"), body.get("status"), body.get("received"),
                body.get("inserted"), body.get("updated"), body.get("removed"), body.get("rejected"),
            )
            results[current_type] = str(body.get("status"))
        return results

    def _record_delivery(self, report_type: str, key: str, body: dict, status: int | None) -> None:
        self.state.record(report_type, "last_send_success", {
            "at": iso_utc(utc_now()), "idempotency_key": key, "http_status": status, "import_id": body.get("import_id"),
        })


@contextmanager
def locked_reports(outbox: Outbox, report_types: tuple[str, ...] = tuple(REPORTS)) -> Iterator[None]:
    with ExitStack() as stack:
        for report_type in report_types:
            stack.enter_context(outbox.lock(report_type))
        yield


def _rejection_message(error: ApiRejected) -> str:
    details = error.body.get("errors") if isinstance(error.body, dict) else None
    if isinstance(details, list) and details:
        return f"{error} — " + " | ".join(str(item) for item in details[:5])
    return str(error)


def process_export(
    outbox: Outbox,
    report_type: str,
    path: Path,
    *,
    issued_range: tuple[date, date] | None = None,
    reader: Callable[[Path], object] | None = None,
    expected_signature: str | None = None,
) -> Path | None:
    """Valida un XLS completo y lo deja en el outbox. Devuelve None si ya se procesó."""
    signature = file_signature(path)
    if expected_signature is not None and signature != expected_signature:
        raise ValueError("El Excel cambió después de la confirmación de Compudata; no se enviará.")
    if outbox.state.is_processed(report_type, signature):
        LOG.info("%s ya fue procesado (%s); no se duplica el envío.", path.name, report_type)
        return None
    module = REPORTS[report_type]["module"]
    try:
        export = (reader or module.read_export)(path)
        payload = build_payload(report_type, export, issued_range=issued_range)
    except (OSError, ValueError, RuntimeError) as error:
        outbox.state.error(report_type, "extraccion", f"{path.name}: {error}")
        raise
    if file_signature(path) != signature:
        raise ValueError("El archivo cambió durante el procesamiento; se reintentará en el próximo ciclo.")
    processing_file = None
    if "processing" in outbox.directories:
        folder = outbox._folder("processing", report_type)
        folder.mkdir(parents=True, exist_ok=True)
        processing_file = folder / f"{payload['source']['sha256'][:16]}_{path.name}"
        temporary = processing_file.with_name(processing_file.name + ".tmp")
        try:
            shutil.copy2(path, temporary)
            if file_sha256(temporary) != payload["source"]["sha256"]:
                raise ValueError("La copia de trabajo del Excel no coincide con el archivo validado.")
            os.replace(temporary, processing_file)
        finally:
            temporary.unlink(missing_ok=True)
        archived = sorted(folder.iterdir(), key=lambda item: item.stat().st_mtime_ns)
        for old in archived[:-KEEP_SOURCE_FILES]:
            if old.is_file():
                old.unlink()
    item = outbox.enqueue(report_type, payload)
    outbox.state.record(report_type, "last_extraction_success", {
        "at": iso_utc(utc_now()),
        "file": path.name,
        "sha256": payload["source"]["sha256"],
        "modified_at": payload["source"]["modified_at"],
        "rows": payload["row_count"],
        "issued_from": payload.get("issued_from"),
        "issued_to": payload.get("issued_to"),
        "idempotency_key": item.name[: -len(".json.gz")],
        "processing_file": str(processing_file) if processing_file else None,
    })
    outbox.state.mark_processed(report_type, signature, item.name[: -len(".json.gz")])
    LOG.info("Extracción validada %s | archivo=%s | filas=%d | pendiente de envío", report_type, path.name, payload["row_count"])
    return item


def record_generated(outbox: Outbox, report_type: str, path: Path, issued_range: tuple[date, date] | None) -> None:
    """Registra el archivo recién exportado por el robot para recuperarlo si el proceso se interrumpe."""
    outbox.state.record(report_type, "last_generated", {
        "at": iso_utc(utc_now()),
        "path": str(path),
        "signature": file_signature(path),
        "issued_from": issued_range[0].isoformat() if issued_range else None,
        "issued_to": issued_range[1].isoformat() if issued_range else None,
    })


def recoverable_export(outbox: Outbox, report_type: str, max_age_seconds: float) -> tuple[Path, tuple[date, date] | None] | None:
    """Archivo generado por el robot, estable, reciente y aún no procesado (evita repetir la extracción)."""
    entry = outbox.state.report(report_type).get("last_generated")
    if not isinstance(entry, dict):
        return None
    path = Path(str(entry.get("path", "")))
    try:
        stat = path.stat()
    except OSError:
        return None
    if entry.get("signature") != file_signature(path) or outbox.state.is_processed(report_type, entry["signature"]):
        return None
    age = time.time() - stat.st_mtime
    if age < STABLE_SECONDS or age > max_age_seconds:
        return None
    issued = None
    if entry.get("issued_from") and entry.get("issued_to"):
        issued = (date.fromisoformat(entry["issued_from"]), date.fromisoformat(entry["issued_to"]))
    return path, issued


def latest_stable_export(directory: Path, pattern: str, now: float | None = None) -> Path:
    candidates = [path for path in directory.glob(pattern) if path.is_file()]
    if not candidates:
        raise FileNotFoundError(f"No hay archivos {pattern} en {directory}.")
    current = time.time() if now is None else now
    stable = [path for path in candidates if path.stat().st_size > 0 and current - path.stat().st_mtime >= STABLE_SECONDS]
    if not stable:
        raise ValueError("El archivo más reciente aún se está generando; reintenta en unos segundos.")
    return max(stable, key=lambda path: (path.stat().st_mtime_ns, path.name))


def iter_status(outbox: Outbox) -> Iterator[str]:
    for report_type in REPORTS:
        report = outbox.state.report(report_type)
        yield f"[{report_type}] pendientes de envío: {len(outbox.pending(report_type))}"
        for key, label in (
            ("last_extraction_success", "Última extracción exitosa"),
            ("last_send_success", "Último envío exitoso"),
            ("last_import_success", "Última importación exitosa"),
            ("last_error", "Último error"),
        ):
            value = report.get(key)
            yield f"  {label}: {json.dumps(value, ensure_ascii=False) if value else '-'}"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Outbox del extractor: estado, reenvío y envío manual de reportes.")
    parser.add_argument("--state-dir", type=Path, default=None)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("status", help="Mostrar última extracción, envío e importación por reporte.")
    sub.add_parser("flush", help="Reintentar el envío de reportes pendientes.")
    send = sub.add_parser("send", help="Validar y enviar un XLS ya exportado (sin controlar Compudata).")
    send.add_argument("--type", choices=sorted(REPORTS), required=True)
    send.add_argument("--file", type=Path, help="Archivo XLS; por defecto el más reciente y estable de --directory.")
    send.add_argument("--directory", type=Path, default=Path(r"C:\Exporta"))
    send.add_argument("--issued-from", type=date.fromisoformat)
    send.add_argument("--issued-to", type=date.fromisoformat)
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    outbox = Outbox(args.state_dir)
    if args.command == "status":
        for line in iter_status(outbox):
            print(line)
        return 0
    try:
        with locked_reports(outbox, (args.type,) if args.command == "send" else tuple(REPORTS)):
            if args.command == "send":
                if (args.issued_from is None) != (args.issued_to is None):
                    parser.error("--issued-from e --issued-to deben indicarse juntos.")
                path = args.file or latest_stable_export(args.directory, REPORTS[args.type]["pattern"])
                issued = (args.issued_from, args.issued_to) if args.issued_from else None
                process_export(outbox, args.type, path, issued_range=issued)
            results = outbox.flush(VgvApiClient, args.type if args.command == "send" else None)
    except (RuntimeError, OSError, ValueError) as error:
        LOG.error("%s", error)
        return 1
    print(json.dumps(results, ensure_ascii=False))
    return 0 if all(value in ("imported", "duplicate") for value in results.values()) else 1


if __name__ == "__main__":
    sys.exit(main())
