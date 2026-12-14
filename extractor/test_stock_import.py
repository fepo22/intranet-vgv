import unittest
from datetime import datetime
from decimal import Decimal
from pathlib import Path
from unittest.mock import MagicMock

import pymysql

import oc_import
import pending_import
from stock_import import Export, StockRow, parse_rows, save_export


HEADERS = ["BODEGA", "CODIGO", "ARTICULO", "STOCK", "UMED"]


class OcParseTests(unittest.TestCase):
    HEADERS = [*oc_import.REQUIRED_HEADERS, "", ""]
    LINE = [31507, "0080-047  ", "DESAGUE TINA  ", "C/U  ", 50, 20.5, 29.5, 160000, "HOFFENS S A   ", "27267600   ",
            "E.ARAYA  ", "2026-12-01", "CONSTRUCTORA LA RIOJA SPA   ", "B-2 "]

    def test_unnamed_client_and_warehouse_columns_are_read_by_position(self):
        rows = oc_import.parse_rows([["Articulos PENDientes de Ordenes de Compras a Proveedores"], self.HEADERS, self.LINE])
        self.assertEqual(
            (rows[0].purchase_order, rows[0].pending, rows[0].customer_name, rows[0].warehouse),
            (31507, Decimal("29.5"), "CONSTRUCTORA LA RIOJA SPA", "B-2"),
        )

    def test_old_export_without_warehouse_column_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "cliente y bodega"):
            oc_import.parse_rows([self.HEADERS[:-1], self.LINE[:-1]])


class PendingParseTests(unittest.TestCase):
    def test_crossed_customer_columns_are_corrected_and_repeated_lines_kept(self):
        headers = ["N\u00b0 NOTA", " FECHAEMI", *pending_import.REQUIRED_HEADERS[2:]]
        line = [32943, "2026-12-01", "21189   ", "TUBO PVC  ", 62, "TIR ", 0, 62, 21792, 1351104,
                "76144575-8", "CONSTRUCTORA DON PEDRO LIMITADA   ", 0, "ADMINISTRACION", 5, "43851  ", "B-1 ",
                "SEG REQUERIMIENTO"]
        rows = pending_import.parse_rows([["Articulos Pendientes con Notas de Ventas"], headers, line, line])
        self.assertEqual(len(rows), 2)
        self.assertEqual((rows[0].customer_rut, rows[0].customer_name), ("76144575-8", "CONSTRUCTORA DON PEDRO LIMITADA"))
        self.assertEqual((rows[0].sale_note, rows[0].pending, rows[0].delivery_text), (32943, Decimal(62), "SEG REQUERIMIENTO"))


class ParseRowsTests(unittest.TestCase):
    def test_title_padding_codes_and_negative_stock(self):
        rows = parse_rows([
            ["Articulos en Todas las Bodegas"],
            HEADERS,
            ["B-1   ", "00100 ", "Articulo de prueba ", "12,50", "C/U"],
            ["B-2", 100.0, "Articulo de prueba", -2.25, ""],
            ["", "", "", "", ""],
        ])
        self.assertEqual(rows, (
            StockRow("B-1", "00100", "Articulo de prueba", "C/U", Decimal("12.50")),
            StockRow("B-2", "100", "Articulo de prueba", "", Decimal("-2.25")),
        ))

    def test_rejects_missing_columns_empty_reports_and_duplicate_keys(self):
        cases = [
            [["BODEGA", "CODIGO", "STOCK"]],
            [HEADERS],
            [HEADERS, ["B-1", "001", "Prueba", 1, "UN"], ["B-1 ", "001", "Prueba", 2, "UN"]],
            [HEADERS, ["B-1", "", "Prueba", 1, "UN"]],
            [HEADERS, ["B-1", "001"]],
        ]
        for rows in cases:
            with self.subTest(rows=rows), self.assertRaises(ValueError):
                parse_rows(rows)

    def test_invalid_stock_is_never_coerced_to_zero_or_rounded(self):
        for value in ("", "no disponible", "NaN", "Infinity", "1.234,56", "0.0000001", "1e18"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                parse_rows([HEADERS, ["B-1", "001", "Prueba", value, "UN"]])


class SaveExportTests(unittest.TestCase):
    def setUp(self):
        self.connection = MagicMock()
        self.cursor = self.connection.cursor.return_value.__enter__.return_value
        self.export = Export(
            Path("stock.xls"), datetime(2026, 12, 11, 15, 44), "a" * 64,
            (StockRow("B-1", "001", "Prueba", "UN", Decimal("1.5")),),
        )

    def test_identical_file_does_not_replace_stock_or_add_a_run(self):
        self.cursor.fetchone.return_value = (self.export.sha256, self.export.modified_at)
        self.assertFalse(save_export(self.connection, self.export))
        self.connection.rollback.assert_called_once()
        self.connection.commit.assert_not_called()
        self.cursor.execute.assert_called_once()
        self.cursor.executemany.assert_not_called()

    def test_older_export_cannot_overwrite_current_stock(self):
        self.cursor.fetchone.return_value = ("b" * 64, datetime(2026, 12, 12))
        with self.assertRaisesRegex(ValueError, "mas reciente"):
            save_export(self.connection, self.export)
        self.connection.rollback.assert_called_once()
        self.connection.commit.assert_not_called()
        self.cursor.executemany.assert_not_called()

    def test_success_commits_only_after_verifying_database_count(self):
        self.cursor.fetchone.side_effect = [None, (1,)]
        self.cursor.lastrowid = 7
        self.assertTrue(save_export(self.connection, self.export))
        self.connection.commit.assert_called_once()
        self.connection.rollback.assert_not_called()
        self.assertEqual(
            self.cursor.executemany.call_args.args[1],
            [("B-1", "001", "Prueba", "UN", Decimal("1.5"), 7)],
        )

    def test_new_export_with_same_contents_confirms_new_provenance(self):
        self.cursor.fetchone.side_effect = [
            (self.export.sha256, datetime(2026, 12, 11, 15, 30)),
            (1,),
        ]
        self.assertTrue(save_export(self.connection, self.export))
        self.connection.commit.assert_called_once()
        self.cursor.executemany.assert_called_once()

    def test_insert_failure_rolls_back_replacement(self):
        self.cursor.fetchone.return_value = None
        self.cursor.executemany.side_effect = pymysql.OperationalError(2006, "test failure")
        with self.assertRaises(pymysql.OperationalError):
            save_export(self.connection, self.export)
        self.connection.rollback.assert_called_once()
        self.connection.commit.assert_not_called()

    def test_count_mismatch_rolls_back_replacement(self):
        self.cursor.fetchone.side_effect = [None, (0,)]
        with self.assertRaisesRegex(ValueError, "recuento"):
            save_export(self.connection, self.export)
        self.connection.rollback.assert_called_once()
        self.connection.commit.assert_not_called()


if __name__ == "__main__":
    unittest.main()
