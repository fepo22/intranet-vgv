"""Cliente HTTPS de la API VGV para el extractor local de Compudata.

Configuración (variables de entorno):
  VGV_API_URL            URL base de la API (por defecto https://api.vgv.cl).
  VGV_EXTRACTOR_TOKEN    Token de integración. Si no existe, se lee la credencial genérica
                         de Windows "VGV.Extractor.API" (recomendado).
  VGV_REQUEST_TIMEOUT    Segundos por solicitud (por defecto 60).
  VGV_RETRY_ATTEMPTS     Intentos totales ante errores transitorios (por defecto 3).

El token nunca se escribe en logs ni en archivos.
"""

from __future__ import annotations

import argparse
import getpass
import json
import logging
import os
import random
import re
import socket
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import gzip
from dataclasses import dataclass
from typing import Callable


LOG = logging.getLogger("vgv.api")
DEFAULT_API_URL = "https://api.vgv.cl"
CREDENTIAL_TARGET = "VGV.Extractor.API"
TOKEN_PATTERN = re.compile(r"^vgvx_[a-f0-9]{12}\.[A-Za-z0-9_-]{43}$")
ENDPOINTS = {
    "stock": "/api/integraciones/extractor/stock",
    "notas-venta": "/api/integraciones/extractor/notas-venta",
    "ordenes-compra": "/api/integraciones/extractor/ordenes-compra",
}
STATUS_ENDPOINT = "/api/integraciones/extractor/estado"
RETRYABLE_STATUS = {406, 408, 425, 429, 500, 502, 503, 504}
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
MAX_RESPONSE_BYTES = 1_000_000


class ApiError(RuntimeError):
    """Error base de la API. Nunca incluye el token."""

    def __init__(self, message: str, *, status: int | None = None, body: dict | None = None):
        super().__init__(message)
        self.status = status
        self.body = body or {}


class ApiUnavailable(ApiError):
    """Error transitorio: el reporte queda pendiente y se reintenta después."""


class ApiAuthError(ApiError):
    """Credencial ausente, inválida, revocada o sin permisos: requiere intervención."""


class ApiRejected(ApiError):
    """La API recibió el reporte y lo rechazó de forma definitiva (no reintentar el mismo archivo)."""


@dataclass(frozen=True)
class ApiConfig:
    base_url: str
    timeout: float
    attempts: int

    @classmethod
    def from_env(cls, environ: dict[str, str] | None = None) -> "ApiConfig":
        env = os.environ if environ is None else environ
        base_url = (env.get("VGV_API_URL") or DEFAULT_API_URL).strip().rstrip("/")
        parsed = urllib.parse.urlsplit(base_url)
        if not parsed.hostname or parsed.query or parsed.fragment or parsed.username or parsed.password:
            raise ValueError("VGV_API_URL no es una URL válida.")
        if parsed.scheme != "https" and not (parsed.scheme == "http" and parsed.hostname in LOCAL_HOSTS):
            raise ValueError("VGV_API_URL debe usar HTTPS (solo se permite HTTP para pruebas en localhost).")
        timeout = _number(env.get("VGV_REQUEST_TIMEOUT"), 60.0, 5.0, 600.0, "VGV_REQUEST_TIMEOUT")
        attempts = int(_number(env.get("VGV_RETRY_ATTEMPTS"), 3, 1, 10, "VGV_RETRY_ATTEMPTS"))
        return cls(base_url=base_url, timeout=timeout, attempts=attempts)


def _number(value: str | None, default: float, low: float, high: float, name: str) -> float:
    if value is None or not value.strip():
        return default
    try:
        number = float(value)
    except ValueError:
        raise ValueError(f"{name} debe ser numérico.") from None
    if not low <= number <= high:
        raise ValueError(f"{name} debe estar entre {low:g} y {high:g}.")
    return number


@dataclass(frozen=True)
class ApiResult:
    status: int
    body: dict

    @property
    def import_status(self) -> str:
        return str(self.body.get("status") or "")


def read_token(environ: dict[str, str] | None = None) -> str:
    env = os.environ if environ is None else environ
    token = (env.get("VGV_EXTRACTOR_TOKEN") or "").strip()
    if not token:
        token = _read_windows_credential()
    if not TOKEN_PATTERN.fullmatch(token):
        raise ApiAuthError("El token de integración no tiene el formato esperado (vgvx_...).")
    return token


def _read_windows_credential() -> str:
    if os.name != "nt":
        raise ApiAuthError("Define VGV_EXTRACTOR_TOKEN; el Administrador de credenciales solo existe en Windows.")
    try:
        import pywintypes
        import win32cred
    except ImportError:
        raise ApiAuthError("Falta pywin32 para leer el Administrador de credenciales de Windows.") from None
    try:
        credential = win32cred.CredRead(CREDENTIAL_TARGET, win32cred.CRED_TYPE_GENERIC)
    except pywintypes.error as error:
        if error.winerror == 1168:
            raise ApiAuthError(
                f"No existe la credencial genérica '{CREDENTIAL_TARGET}'. Ejecuta: python vgv_api_client.py set-token"
            ) from None
        raise ApiAuthError(f"No se pudo leer la credencial de Windows (error {error.winerror}).") from None
    blob = credential.get("CredentialBlob")
    try:
        return (blob.decode("utf-16-le") if isinstance(blob, bytes) else str(blob or "")).strip()
    except UnicodeDecodeError:
        raise ApiAuthError("La credencial de Windows no contiene un token válido.") from None


def store_windows_credential(token: str) -> None:
    import win32cred

    win32cred.CredWrite(
        {
            "Type": win32cred.CRED_TYPE_GENERIC,
            "TargetName": CREDENTIAL_TARGET,
            "UserName": "vgv-extractor",
            "CredentialBlob": token,
            "Persist": win32cred.CRED_PERSIST_LOCAL_MACHINE,
            "Comment": "Token de integración del extractor Compudata -> API VGV",
        },
        0,
    )


def delete_windows_credential() -> None:
    import win32cred

    win32cred.CredDelete(CREDENTIAL_TARGET, win32cred.CRED_TYPE_GENERIC, 0)


class VgvApiClient:
    def __init__(
        self,
        config: ApiConfig | None = None,
        token: str | None = None,
        *,
        opener: Callable[..., object] | None = None,
        sleep: Callable[[float], None] = time.sleep,
    ):
        self.config = config or ApiConfig.from_env()
        self._token = token or read_token()
        if not TOKEN_PATTERN.fullmatch(self._token):
            raise ApiAuthError("El token de integración no tiene el formato esperado (vgvx_...).")
        context = ssl.create_default_context()
        self._opener = opener or urllib.request.build_opener(
            urllib.request.HTTPSHandler(context=context), _NoRedirect()
        ).open
        self._sleep = sleep

    def __repr__(self) -> str:
        return f"VgvApiClient(base_url={self.config.base_url!r}, token=***)"

    def send_report(self, report_type: str, body: bytes, idempotency_key: str, *, gzip_encoded: bool = False) -> ApiResult:
        if report_type not in ENDPOINTS:
            raise ValueError(f"Tipo de reporte desconocido: {report_type}")
        if not gzip_encoded and body.startswith(b"\x1f\x8b"):
            body = gzip.decompress(body)
        headers = {"Content-Type": "application/json", "Idempotency-Key": idempotency_key}
        if gzip_encoded:
            headers["Content-Encoding"] = "gzip"
        return self._request("POST", ENDPOINTS[report_type], body, headers)

    def status(self) -> ApiResult:
        return self._request("GET", STATUS_ENDPOINT, None, {})

    def _request(self, method: str, path: str, body: bytes | None, headers: dict[str, str]) -> ApiResult:
        url = self.config.base_url + path
        last_error: ApiError | None = None
        for attempt in range(1, self.config.attempts + 1):
            request = urllib.request.Request(url, data=body, method=method)
            request.add_header("Accept", "application/json")
            request.add_header("User-Agent", "vgv-compudata-extractor/1.0")
            request.add_header("Authorization", f"Bearer {self._token}")
            for name, value in headers.items():
                request.add_header(name, value)
            retry_after: float | None = None
            try:
                with self._opener(request, timeout=self.config.timeout) as response:
                    status = response.status
                    payload = _json_body(response.read(MAX_RESPONSE_BYTES + 1))
                return self._classify(status, payload)
            except urllib.error.HTTPError as error:
                status = error.code
                payload = _json_body(error.read(MAX_RESPONSE_BYTES + 1))
                retry_after = _retry_after(error.headers.get("Retry-After"))
                error.close()
                try:
                    return self._classify(status, payload)
                except ApiUnavailable as transient:
                    last_error = transient
            except (urllib.error.URLError, socket.timeout, TimeoutError, ConnectionError, ssl.SSLError) as error:
                reason = getattr(error, "reason", error)
                if isinstance(reason, ssl.SSLCertVerificationError):
                    raise ApiUnavailable("No se pudo verificar el certificado HTTPS de la API.") from None
                last_error = ApiUnavailable(f"Sin conexión con la API VGV: {type(reason).__name__}: {reason}")
            if attempt < self.config.attempts:
                delay = retry_after if retry_after is not None else min(60.0, 2.0 * 2 ** (attempt - 1))
                delay = min(300.0, delay) + random.uniform(0, 1)
                LOG.warning("Intento %d/%d fallido (%s); reintento en %.0f s.", attempt, self.config.attempts, last_error, delay)
                self._sleep(delay)
        assert last_error is not None
        raise last_error

    @staticmethod
    def _classify(status: int, payload: dict) -> ApiResult:
        message = str(payload.get("error") or f"HTTP {status}")
        if payload.get("success") is True and payload.get("status") in ("imported", "duplicate"):
            return ApiResult(status, payload)
        if 200 <= status < 300:
            if payload.get("success") is not True:
                raise ApiRejected(f"Respuesta inesperada de la API: {message}", status=status, body=payload)
            return ApiResult(status, payload)
        if status in (401, 403):
            raise ApiAuthError(f"Autenticación rechazada por la API ({status}): {message}", status=status, body=payload)
        if status == 409 and payload.get("status") == "stale":
            raise ApiRejected(message, status=status, body=payload)
        if status in RETRYABLE_STATUS or status == 409:
            raise ApiUnavailable(f"API no disponible temporalmente ({status}): {message}", status=status, body=payload)
        if 300 <= status < 400:
            raise ApiUnavailable(f"La API respondió con una redirección ({status}); revisa VGV_API_URL.", status=status)
        raise ApiRejected(f"La API rechazó el reporte ({status}): {message}", status=status, body=payload)


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Las redirecciones podrían degradar a HTTP o reenviar el token a otro host."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: D401
        return None


def _json_body(raw: bytes) -> dict:
    if len(raw) > MAX_RESPONSE_BYTES:
        return {"error": "Respuesta demasiado grande."}
    try:
        value = json.loads(raw.decode("utf-8")) if raw else {}
    except (UnicodeDecodeError, json.JSONDecodeError):
        return {"error": "Respuesta no JSON."}
    return value if isinstance(value, dict) else {"error": "Respuesta JSON inesperada."}


def _retry_after(value: str | None) -> float | None:
    if value and value.strip().isdigit():
        return float(value.strip())
    return None


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Configurar y probar la conexión del extractor con la API VGV.")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("set-token", help=f"Guardar el token en la credencial genérica de Windows '{CREDENTIAL_TARGET}'.")
    sub.add_parser("delete-token", help="Eliminar la credencial de Windows del token.")
    sub.add_parser("check", help="Verificar conectividad, certificado y credencial con la API.")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    try:
        if args.command == "set-token":
            token = getpass.getpass("Token de integración (no se mostrará): ").strip()
            if not TOKEN_PATTERN.fullmatch(token):
                print("El token no tiene el formato esperado (vgvx_...).", file=sys.stderr)
                return 2
            store_windows_credential(token)
            print(f"Token guardado en el Administrador de credenciales de Windows ({CREDENTIAL_TARGET}).")
            return 0
        if args.command == "delete-token":
            delete_windows_credential()
            print("Credencial eliminada.")
            return 0
        result = VgvApiClient().status()
        print(json.dumps(result.body, ensure_ascii=False, indent=2))
        return 0
    except (ApiError, ValueError) as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
