import tempfile
import unittest
from datetime import date, datetime
from pathlib import Path
from unittest.mock import MagicMock, patch

from compudata_login import LoginError
from extractor_schedule import ReportScheduleState, current_slot
from report_sync import Outbox
from stock_robot import run_api_report
from vgv_api_client import ApiResult, ApiUnavailable


def config():
    return {
        "schedule": {
            "reference_time": "08:00",
            "business_start": "08:00",
            "business_end": "20:00",
            "business_days": [0, 1, 2, 3, 4],
            "run_tick_minutes": 15,
            "max_attempts_per_slot": 3,
            "retry_delay_minutes": 15,
            "desktop_lock_timeout_minutes": 90,
            "interval_minutes": {
                "stock_minutes": 240,
                "pending_sales_minutes": 120,
                "purchase_orders_minutes": 120,
            },
        }
    }


class SlotTests(unittest.TestCase):
    def test_intervals_are_anchored_to_reference_not_run_duration(self):
        cfg = config()
        self.assertEqual(current_slot(cfg, "stock", datetime(2026, 12, 16, 11, 59)), datetime(2026, 12, 16, 8))
        self.assertEqual(current_slot(cfg, "stock", datetime(2026, 12, 16, 12, 1)), datetime(2026, 12, 16, 12))
        self.assertEqual(current_slot(cfg, "notas-venta", datetime(2026, 12, 16, 14, 17)), datetime(2026, 12, 16, 14))

    def test_outside_business_window_and_weekends_have_no_extraction_slot(self):
        cfg = config()
        self.assertIsNone(current_slot(cfg, "stock", datetime(2026, 12, 16, 7, 59)))
        self.assertIsNone(current_slot(cfg, "notas-venta", datetime(2026, 12, 16, 20, 0)))
        self.assertIsNone(current_slot(cfg, "stock", datetime(2026, 12, 19, 10, 0)))

    def test_only_latest_current_slot_is_considered_after_missed_turns(self):
        slot = current_slot(config(), "notas-venta", datetime(2026, 12, 16, 16, 5))
        self.assertEqual(slot, datetime(2026, 12, 16, 16))


class ScheduleStateTests(unittest.TestCase):
    def test_success_skips_slot_and_attempts_are_rate_limited(self):
        cfg = config()
        with tempfile.TemporaryDirectory() as temp:
            state = ReportScheduleState(Path(temp), "stock")
            slot = datetime(2026, 12, 16, 12)
            now = datetime(2026, 12, 16, 12, 2)
            self.assertEqual(state.can_attempt(slot, now=now, config=cfg), (True, "turno pendiente"))
            state.record_attempt(slot, now)
            self.assertIn("esperando", state.can_attempt(slot, now=datetime(2026, 12, 16, 12, 10), config=cfg)[1])
            self.assertTrue(state.can_attempt(slot, now=datetime(2026, 12, 16, 12, 17), config=cfg)[0])
            state.record_attempt(slot, datetime(2026, 12, 16, 12, 17))
            state.record_attempt(slot, datetime(2026, 12, 16, 12, 32))
            self.assertFalse(state.can_attempt(slot, now=datetime(2026, 12, 16, 12, 47), config=cfg)[0])
            state.record_success(slot, datetime(2026, 12, 16, 12, 48))
            self.assertIn("completó", state.can_attempt(slot, now=datetime(2026, 12, 16, 12, 50), config=cfg)[1])


class ScheduledReportTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.outbox = Outbox(self.root)
        self.now = datetime(2026, 12, 16, 12, 20)
        self.slot = datetime(2026, 12, 16, 12)
        self.client = MagicMock()

    def run_report(self, report, desktop):
        state = ReportScheduleState(self.root, report)
        with patch("compudata_desktop.DesktopLease"), patch("stock_robot.datetime", wraps=datetime) as clock:
            clock.now.return_value = self.now
            return run_api_report(
                self.outbox, self.root, desktop, report_type=report, pending_from=date(2026, 1, 1),
                oc_from=date(2026, 1, 1), interval=240 * 60, scheduled_slot=self.slot,
                schedule_state=state, schedule_config=config(), client_factory=lambda: self.client,
                log_path=self.root / f"{report}.log",
            )

    def test_outage_and_restart_retry_validated_report_without_opening_compudata(self):
        self.outbox.enqueue("stock", {"source": {"sha256": "a" * 64, "modified_at": "one"}})
        self.outbox.state.record("stock", "last_extraction_success", {
            "modified_at": self.slot.astimezone().isoformat(),
        })
        self.client.send_report.side_effect = [
            ApiUnavailable("sin conexión"), ApiResult(200, {"status": "imported", "received": 1}),
        ]
        desktop = MagicMock()
        self.assertEqual(self.run_report("stock", desktop), {"stock": "pending"})
        self.assertEqual(self.run_report("stock", desktop), {"stock": "imported"})
        desktop.assert_not_called()
        self.assertEqual(self.client.send_report.call_count, 2)
        self.assertEqual(ReportScheduleState(self.root, "stock").data["last_success_slot"], "2026-12-16T12:00")
        log = (self.root / "stock.log").read_text(encoding="utf-8")
        self.assertIn("duración=", log)
        self.assertIn("HTTP=200", log)

    def test_new_report_releases_desktop_before_validating_and_sending(self):
        desktop = MagicMock()
        path = self.root / "report.xls"
        path.write_bytes(b"fixture")
        actions = []

        def export(*args, importer):
            actions.append("export")
            importer(path)
            return path

        with (
            patch("stock_robot.generate_and_import", side_effect=export),
            patch("stock_robot.report_sync.process_export", side_effect=lambda *a, **k: actions.append("validate")),
            patch("compudata_desktop.DesktopLease") as lease,
        ):
            lease.return_value.__exit__.side_effect = lambda *a: actions.append("release")
            state = ReportScheduleState(self.root, "stock")
            run_api_report(
                self.outbox, self.root, desktop, report_type="stock", pending_from=date(2026, 1, 1),
                oc_from=date(2026, 1, 1), interval=240 * 60, scheduled_slot=self.slot, schedule_state=state,
                schedule_config=config(), force=True, client_factory=lambda: self.client,
            )
        self.assertEqual(actions, ["export", "release", "validate"])

    def test_login_failure_pauses_other_report_logins_but_not_sending(self):
        with self.assertRaisesRegex(RuntimeError, "pausados"):
            self.run_report("stock", MagicMock(side_effect=LoginError("aviso")))
        self.outbox.enqueue("notas-venta", {"source": {"sha256": "b" * 64, "modified_at": "two"}})
        self.client.send_report.return_value = ApiResult(200, {"status": "imported"})
        desktop = MagicMock()
        with self.assertRaisesRegex(RuntimeError, "en pausa"):
            self.run_report("notas-venta", desktop)
        self.client.send_report.assert_called_once()
        desktop.assert_not_called()

    def test_rejected_api_result_does_not_mark_schedule_success(self):
        state = ReportScheduleState(self.root, "stock")
        desktop = MagicMock()
        path = self.root / "report.xls"
        path.write_bytes(b"fixture")

        def export(*args, importer):
            importer(path)
            return path

        self.client.send_report.return_value = ApiResult(422, {"status": "rejected", "received": 1, "rejected": 1})
        with (
            patch("stock_robot.generate_and_import", side_effect=export),
            patch("stock_robot.report_sync.process_export"),
            patch("stock_robot.report_sync.Outbox.flush", return_value={"stock": "rejected"}),
            patch("compudata_desktop.DesktopLease"),
        ):
            run_api_report(
                self.outbox, self.root, desktop, report_type="stock", pending_from=date(2026, 1, 1),
                oc_from=date(2026, 1, 1), interval=240 * 60, scheduled_slot=self.slot,
                schedule_state=state, schedule_config=config(), force=True,
                client_factory=lambda: self.client,
            )
        self.assertNotIn("last_success_slot", state.data)


if __name__ == "__main__":
    unittest.main()
