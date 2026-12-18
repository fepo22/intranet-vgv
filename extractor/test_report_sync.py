import gzip
import io
import json
import os
import tempfile
import time
import unittest
import urllib.error
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from unittest.mock import MagicMock, patch

import report_sync
from pending_import import PendingLine
from stock_import import StockRow
from stock_robot import run_api_cycle
from vgv_api_client import ApiAuthError, ApiConfig, ApiRejected, ApiResult, ApiUnavailable, VgvApiClient, read_token


TOKEN = "vgvx_0123456789ab." + "A" * 43


@dataclass(frozen=True)
class FakeExport:
    path: Path
    modified_at: datetime
    sha256: str
    rows: tuple


class FakeResponse:
    def __init__(self, status: int, body: dict):
        self.status = status
        self._body = json.dumps(body).encode()

    def read(self, _limit=None):
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def http_error(status: int, body: dict, headers: dict | None = None) -> urllib.error.HTTPError:
    return urllib.error.HTTPError("https://api.example/x", status, "error", headers or {}, io.BytesIO(json.dumps(body).encode()))


class ApiClientTests(unittest.TestCase):
    def config(self, attempts=3):
        return ApiConfig(base_url="https://api.example", timeout=5, attempts=attempts)

    def test_config_requires_https_except_localhost(self):
        with self.assertRaises(ValueError):
            ApiConfig.from_env({"VGV_API_URL": "http://api.vgv.cl"})
        self.assertEqual(ApiConfig.from_env({"VGV_API_URL": "http://localhost:8080/"}).base_url, "http://localhost:8080")
        config = ApiConfig.from_env({"VGV_REQUEST_TIMEOUT": "30", "VGV_RETRY_ATTEMPTS": "5"})
        self.assertEqual((config.base_url, config.timeout, config.attempts), ("https://api.vgv.cl", 30.0, 5))
        with self.assertRaises(ValueError):
            ApiConfig.from_env({"VGV_RETRY_ATTEMPTS": "0"})

    def test_token_from_environment_is_validated(self):
        self.assertEqual(read_token({"VGV_EXTRACTOR_TOKEN": TOKEN}), TOKEN)
        with self.assertRaises(ApiAuthError):
            read_token({"VGV_EXTRACTOR_TOKEN": "secreto"})

    def test_sends_bearer_idempotency_and_plain_json_without_exposing_token(self):
        opener = MagicMock(return_value=FakeResponse(200, {"success": True, "status": "imported"}))
        client = VgvApiClient(self.config(), TOKEN, opener=opener, sleep=lambda _: None)
        result = client.send_report("stock", b"gz", "k" * 64)
        request = opener.call_args.args[0]
        self.assertEqual(request.full_url, "https://api.example/api/integraciones/extractor/stock")
        self.assertEqual(request.get_header("Authorization"), f"Bearer {TOKEN}")
        self.assertEqual(request.get_header("Idempotency-key"), "k" * 64)
        self.assertIsNone(request.get_header("Content-encoding"))
        self.assertEqual(result.import_status, "imported")
        self.assertNotIn(TOKEN, repr(client))

    def test_retries_transient_errors_then_succeeds(self):
        sleep = MagicMock()
        opener = MagicMock(side_effect=[
            urllib.error.URLError(ConnectionRefusedError("refused")),
            http_error(503, {"error": "mantenimiento"}, {"Retry-After": "7"}),
            FakeResponse(200, {"success": True, "status": "imported"}),
        ])
        client = VgvApiClient(self.config(), TOKEN, opener=opener, sleep=sleep)
        self.assertTrue(client.send_report("stock", b"x", "k" * 64).body["success"])
        self.assertEqual(opener.call_count, 3)
        self.assertGreaterEqual(sleep.call_args_list[1].args[0], 7)

    def test_gives_up_after_configured_attempts(self):
        opener = MagicMock(side_effect=urllib.error.URLError(TimeoutError("timeout")))
        client = VgvApiClient(self.config(attempts=2), TOKEN, opener=opener, sleep=lambda _: None)
        with self.assertRaises(ApiUnavailable):
            client.send_report("stock", b"x", "k" * 64)
        self.assertEqual(opener.call_count, 2)

    def test_auth_and_validation_errors_are_not_retried(self):
        for status, body, expected in (
            (401, {"error": "revocada"}, ApiAuthError),
            (422, {"error": "formato", "errors": ["Fila 1"]}, ApiRejected),
            (409, {"error": "antiguo", "status": "stale"}, ApiRejected),
        ):
            opener = MagicMock(side_effect=http_error(status, body))
            client = VgvApiClient(self.config(), TOKEN, opener=opener, sleep=lambda _: None)
            with self.assertRaises(expected):
                client.send_report("stock", b"x", "k" * 64)
            self.assertEqual(opener.call_count, 1)

    def test_imported_body_is_accepted_even_with_inconsistent_http_status(self):
        opener = MagicMock(side_effect=http_error(402, {
            "success": True,
            "report_type": "stock",
            "status": "imported",
            "received": 30476,
            "inserted": 30476,
        }))
        client = VgvApiClient(self.config(), TOKEN, opener=opener, sleep=lambda _: None)
        result = client.send_report("stock", b"x", "k" * 64)
        self.assertEqual(result.status, 402)
        self.assertEqual(result.import_status, "imported")

    def test_no_json_not_acceptable_response_is_retryable(self):
        opener = MagicMock(side_effect=http_error(406, {"error": "Respuesta no JSON."}))
        client = VgvApiClient(self.config(attempts=1), TOKEN, opener=opener, sleep=lambda _: None)
        with self.assertRaises(ApiUnavailable):
            client.send_report("notas-venta", b"x", "k" * 64)
        self.assertEqual(opener.call_count, 1)


class OutboxTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.outbox = report_sync.Outbox(self.root / "state")
        self.xls = self.root / "Articulos_por_Bodegas_1.xls"
        self.xls.write_bytes(b"xls")
        old = time.time() - 60
        os.utime(self.xls, (old, old))

    def tearDown(self):
        self.temp.cleanup()

    def export(self, sha="a" * 64):
        rows = (StockRow(warehouse="B1", code="A-1", name="Cañería", unit="UN", quantity=Decimal("12.500000")),)
        return FakeExport(self.xls, datetime(2026, 12, 14, 14, 30, 0, 123456), sha, rows)

    def test_payload_uses_api_column_names_and_decimal_strings(self):
        payload = report_sync.build_payload("stock", self.export(), extraction_id="ext_12345678")
        self.assertEqual(payload["rows"], [{
            "warehouse": "B1", "product_code": "A-1", "product_name": "Cañería", "unit": "UN", "quantity": "12.5",
        }])
        self.assertEqual(payload["source"]["modified_at"], "2026-12-14T14:30:00.123456Z")
        self.assertNotIn("issued_from", payload)
        line = PendingLine(
            sale_note=5, issued_on=date(2026, 1, 2), code="C", name="N", unit="UN", quantity=Decimal("3"),
            delivered=Decimal("0"), pending=Decimal("3"), unit_price=Decimal("1E+3"), pending_amount=Decimal("3000"),
            customer_rut="1-9", customer_name="X", project_code="", project_name="", seller_code="",
            purchase_order="", warehouse="", delivery_text="",
        )
        sales = FakeExport(self.xls, datetime(2026, 12, 14), "b" * 64, (line,))
        payload = report_sync.build_payload("notas-venta", sales, issued_range=(date(2026, 1, 1), date(2026, 12, 14)))
        self.assertEqual(payload["rows"][0]["unit_price"], "1000")
        self.assertEqual(payload["rows"][0]["issued_on"], "2026-01-02")
        self.assertEqual((payload["issued_from"], payload["issued_to"]), ("2026-01-01", "2026-12-14"))

    def test_processing_same_file_twice_does_not_enqueue_duplicate(self):
        reader = MagicMock(return_value=self.export())
        item = report_sync.process_export(self.outbox, "stock", self.xls, reader=reader)
        self.assertTrue(item.is_file())
        self.assertIsNone(report_sync.process_export(self.outbox, "stock", self.xls, reader=reader))
        self.assertEqual(reader.call_count, 1)
        body = json.loads(gzip.decompress(item.read_bytes()))
        self.assertEqual(body["row_count"], 1)
        state = self.outbox.state.report("stock")
        self.assertEqual(state["last_extraction_success"]["file"], self.xls.name)

    def test_processed_source_is_archived_in_configured_processing_directory(self):
        processing = self.root / "processing"
        outbox = report_sync.Outbox(self.root / "state", {"processing": processing})
        export = self.export(report_sync.file_sha256(self.xls))
        report_sync.process_export(outbox, "stock", self.xls, reader=MagicMock(return_value=export))
        archives = list((processing / "stock").glob("*.xls"))
        self.assertEqual(len(archives), 1)
        self.assertEqual(archives[0].read_bytes(), self.xls.read_bytes())
        self.assertEqual(outbox.state.report("stock")["last_extraction_success"]["processing_file"], str(archives[0]))

    def test_file_replaced_after_desktop_confirmation_is_not_processed(self):
        signature = report_sync.file_signature(self.xls)
        self.xls.write_bytes(b"replacement")
        reader = MagicMock()
        with self.assertRaisesRegex(ValueError, "cambió después"):
            report_sync.process_export(self.outbox, "stock", self.xls, reader=reader, expected_signature=signature)
        reader.assert_not_called()
        self.assertEqual(self.outbox.pending("stock"), [])

    def test_operation_log_rotates_and_redacts_integration_token(self):
        path = self.root / "stock.log"
        path.write_bytes(b"x" * 1_000_000)
        with report_sync.operation_log(path, "stock"):
            report_sync.LOG.warning("Respuesta de prueba: %s", TOKEN)
        self.assertTrue(path.with_suffix(".log.1").is_file())
        text = path.read_text(encoding="utf-8")
        self.assertIn("[TOKEN OCULTO]", text)
        self.assertNotIn(TOKEN, text)

    def test_newer_extraction_supersedes_older_pending(self):
        first = self.outbox.enqueue("stock", report_sync.build_payload("stock", self.export("a" * 64)))
        second = self.outbox.enqueue("stock", report_sync.build_payload("stock", self.export("b" * 64)))
        self.assertEqual(self.outbox.pending("stock"), [second])
        self.assertTrue((self.root / "state" / "superseded" / "stock" / first.name).is_file())

    def test_flush_keeps_report_pending_when_api_is_down_and_sends_later(self):
        item = self.outbox.enqueue("stock", report_sync.build_payload("stock", self.export()))
        client = MagicMock()
        client.send_report.side_effect = ApiUnavailable("sin red")
        self.assertEqual(self.outbox.flush(lambda: client), {"stock": "pending"})
        self.assertTrue(item.is_file())
        self.assertEqual(self.outbox.state.report("stock")["last_error"]["stage"], "envio")

        client.send_report.side_effect = None
        client.send_report.return_value = MagicMock(status=200, body={
            "success": True, "status": "imported", "import_id": "uid", "received": 1, "inserted": 1,
        })
        self.assertEqual(self.outbox.flush(lambda: client), {"stock": "imported"})
        self.assertFalse(item.exists())
        key = item.name[: -len(".json.gz")]
        self.assertEqual(client.send_report.call_args.args[2], key)
        state = self.outbox.state.report("stock")
        self.assertEqual(state["last_send_success"]["import_id"], "uid")
        self.assertEqual(state["last_import_success"]["inserted"], 1)
        self.assertIsNone(state["last_error"])

    def test_http_406_reconciles_with_matching_api_last_success(self):
        payload = report_sync.build_payload(
            "notas-venta",
            FakeExport(
                self.xls,
                datetime(2026, 12, 14),
                "b" * 64,
                (),
            ),
            issued_range=(date(2026, 1, 1), date(2026, 12, 14)),
            extraction_id="ext_nv_123456",
        )
        item = self.outbox.enqueue("notas-venta", payload)
        client = MagicMock()
        client.send_report.side_effect = ApiUnavailable("Respuesta no JSON.", status=406)
        client.status.return_value = ApiResult(200, {"success": True, "reports": {
            "notas-venta": {"lastSuccess": {
                "status": "imported",
                "extractionId": "ext_nv_123456",
                "importId": "uid-nv",
                "received": 1889,
                "inserted": 1889,
                "updated": 0,
                "removed": 0,
                "rejected": 0,
            }},
        }})
        self.assertEqual(self.outbox.flush(lambda: client, "notas-venta"), {"notas-venta": "imported"})
        self.assertFalse(item.exists())

    def test_rejected_report_is_moved_aside_and_auth_error_keeps_it(self):
        item = self.outbox.enqueue("stock", report_sync.build_payload("stock", self.export()))
        client = MagicMock()
        client.send_report.side_effect = ApiAuthError("revocada")
        self.assertEqual(self.outbox.flush(lambda: client), {"stock": "auth_error"})
        self.assertTrue(item.is_file())
        client.send_report.side_effect = ApiRejected("formato", status=422, body={"errors": ["Fila 1: x"]})
        self.assertEqual(self.outbox.flush(lambda: client), {"stock": "rejected"})
        self.assertTrue((self.root / "state" / "rejected" / "stock" / item.name).is_file())
        self.assertIn("Fila 1", self.outbox.state.report("stock")["last_error"]["message"])

    def test_lock_prevents_concurrent_runs(self):
        with self.outbox.lock():
            self.assertFalse(self.outbox.lock().acquire())
        second = self.outbox.lock()
        self.assertTrue(second.acquire())
        second.release()

    def test_report_locks_are_independent_and_state_updates_do_not_overwrite(self):
        first = self.outbox.lock("stock")
        second = self.outbox.lock("notas-venta")
        self.assertTrue(first.acquire())
        self.assertTrue(second.acquire())
        first.release()
        second.release()

        other_state = report_sync.SyncState(self.root / "state" / "state.json")
        self.outbox.state.record("stock", "last_run", {"value": 1})
        other_state.record("notas-venta", "last_run", {"value": 2})
        self.assertEqual(self.outbox.state.report("stock")["last_run"]["value"], 1)
        self.assertEqual(self.outbox.state.report("notas-venta")["last_run"]["value"], 2)

    def test_flush_can_send_only_one_report(self):
        self.outbox.enqueue("stock", {"source": {"sha256": "a" * 64, "modified_at": "one"}})
        self.outbox.enqueue("notas-venta", {"source": {"sha256": "b" * 64, "modified_at": "two"}})
        client = MagicMock()
        client.send_report.return_value = MagicMock(status=200, body={"success": True, "status": "imported"})
        self.assertEqual(self.outbox.flush(lambda: client, "stock"), {"stock": "imported"})
        client.send_report.assert_called_once()
        self.assertEqual(client.send_report.call_args.args[0], "stock")
        self.assertEqual(len(self.outbox.pending("notas-venta")), 1)

    def test_latest_stable_export_ignores_file_still_being_written(self):
        writing = self.root / "Articulos_por_Bodegas_2.xls"
        writing.write_bytes(b"partial")
        self.assertEqual(report_sync.latest_stable_export(self.root, "Articulos_por_Bodegas_*.xls"), self.xls)


class ApiCycleTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.outbox = report_sync.Outbox(Path(self.temp.name))

    def tearDown(self):
        self.temp.cleanup()

    def test_fresh_pending_report_skips_compudata_extraction(self):
        payload = {"source": {"sha256": "a" * 64, "modified_at": "2026-12-14T14:30:00.000000Z"}}
        self.outbox.enqueue("stock", payload)
        client = MagicMock()
        client.send_report.side_effect = ApiUnavailable("sin red")
        desktop_factory = MagicMock()
        with patch("stock_robot.generate_and_import") as generate:
            run_api_cycle(
                self.outbox, Path("C:/Exporta"), desktop_factory, reports=("stock",),
                pending_from=date(2026, 1, 1), oc_from=date(2026, 1, 1), client_factory=lambda: client,
            )
        generate.assert_not_called()
        desktop_factory.assert_not_called()
        self.assertEqual(len(self.outbox.pending("stock")), 1)

    def test_extraction_failure_of_one_report_does_not_block_others(self):
        desktop = MagicMock()
        with (
            patch("stock_robot.generate_and_import", side_effect=TimeoutError("sin exportacion")),
            patch("stock_robot.generate_and_import_pending") as pending,
            patch("compudata_desktop.DesktopLease"),
        ):
            with self.assertRaises(RuntimeError):
                run_api_cycle(
                    self.outbox, Path("C:/Exporta"), lambda: desktop, reports=("stock", "notas-venta"),
                    pending_from=date(2026, 1, 1), oc_from=date(2026, 1, 1), client_factory=MagicMock(),
                )
        pending.assert_called_once()
        self.assertEqual(pending.call_args.kwargs["issued_from"], date(2026, 1, 1))
        self.assertEqual(self.outbox.state.report("stock")["last_error"]["stage"], "extraccion")


if __name__ == "__main__":
    unittest.main()
