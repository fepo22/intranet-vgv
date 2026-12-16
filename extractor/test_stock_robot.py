import unittest
from datetime import date
from pathlib import Path, WindowsPath
from unittest.mock import MagicMock, call, patch

from compudata_desktop import CompudataDesktop, DesktopLease, REPORT_COMMAND_ID, report_menu_paths
from compudata_login import LOGIN_ENTRY_TITLE, LoginError, launch, native_user_list, read_credentials, submit_login, unique_control
from stock_robot import (
    find_completed_export, generate_and_import, generate_and_import_oc, generate_and_import_pending, main, validate_destination,
)


class ReportCycleTests(unittest.TestCase):
    def test_only_new_stable_export_is_imported_after_confirmation(self):
        desktop = MagicMock()
        directory = Path("exports")
        old = directory / "Articulos_por_Bodegas_old.xls"
        new = directory / "Articulos_por_Bodegas_new.xls"
        before = {old: (100, 1)}
        writing = {**before, new: (20, 2)}
        complete = {**before, new: (200, 3)}
        scan = MagicMock(side_effect=[before, writing, complete, complete])
        importer = MagicMock()
        calls = MagicMock()
        calls.attach_mock(desktop, "desktop")
        calls.attach_mock(importer, "importer")
        result = generate_and_import(
            desktop, directory, importer=importer, scan=scan,
            clock=MagicMock(side_effect=[0, 1, 2, 3]),
            wall_clock_ns=lambda: 20_000_000_000, sleep=lambda _: None,
        )
        self.assertEqual(result, new)
        importer.assert_called_once_with(new)
        self.assertLess(
            calls.mock_calls.index(call.desktop.acknowledge_export(new)),
            calls.mock_calls.index(call.importer(new)),
        )

    def test_unchanged_old_file_is_never_imported_on_timeout(self):
        desktop = MagicMock()
        path = Path("Articulos_por_Bodegas_old.xls")
        importer = MagicMock()
        with self.assertRaisesRegex(TimeoutError, "archivo anterior"):
            generate_and_import(
                desktop, Path("."), importer=importer,
                scan=lambda _: {path: (100, 1)},
                clock=MagicMock(side_effect=[0, 1, 181]), sleep=lambda _: None,
            )
        importer.assert_not_called()
        desktop.acknowledge_export.assert_not_called()

    def test_user_intervention_prevents_export_and_import(self):
        desktop = MagicMock()
        desktop.check_user_activity.side_effect = RuntimeError("intervencion del usuario")
        importer = MagicMock()
        with self.assertRaisesRegex(RuntimeError, "intervencion"):
            generate_and_import(desktop, Path("."), importer=importer, scan=lambda _: {})
        desktop.export_report.assert_not_called()
        importer.assert_not_called()

    def test_imports_exact_export_even_when_directory_has_other_files(self):
        desktop = MagicMock()
        path = Path("exports") / "Articulos_por_Bodegas_new.xls"
        other = path.with_name("Articulos_por_Bodegas_other.xls")
        before = {other: (100, 100)}
        after = {**before, path: (100, 1)}
        with patch("stock_robot.run_once") as import_stock:
            generate_and_import(
                desktop, path.parent,
                scan=MagicMock(side_effect=[before, after, after]),
                clock=MagicMock(side_effect=[0, 1, 2]),
                wall_clock_ns=lambda: 20_000_000_000, sleep=lambda _: None,
            )
        import_stock.assert_called_once_with(path.parent, source_file=path)

    def test_rejected_confirmation_does_not_import(self):
        desktop = MagicMock()
        desktop.acknowledge_export.side_effect = RuntimeError("Confirmacion incorrecta")
        path = Path("Articulos_por_Bodegas_new.xls")
        importer = MagicMock()
        with self.assertRaisesRegex(RuntimeError, "Confirmacion"):
            generate_and_import(
                desktop, Path("."), importer=importer,
                scan=MagicMock(side_effect=[{}, {path: (100, 1)}, {path: (100, 1)}]),
                clock=MagicMock(side_effect=[0, 1, 2]),
                wall_clock_ns=lambda: 20_000_000_000, sleep=lambda _: None,
            )
        importer.assert_not_called()

    def test_ambiguous_recent_empty_and_unchanged_files_are_not_accepted(self):
        a = Path("a.xls")
        b = Path("b.xls")
        self.assertIsNone(find_completed_export({a: (100, 1)}, {a: (100, 1)}, 20_000_000_000))
        self.assertIsNone(find_completed_export({}, {a: (100, 19_000_000_000)}, 20_000_000_000))
        self.assertIsNone(find_completed_export({}, {a: (0, 1)}, 20_000_000_000))
        with self.assertRaisesRegex(RuntimeError, "mas de una"):
            find_completed_export({}, {a: (100, 1), b: (100, 2)}, 20_000_000_000)

    def test_watch_skips_missed_intervals_instead_of_running_back_to_back(self):
        with (
            patch("sys.argv", ["stock_robot.py", "--watch", "--allow-desktop-control", "--sink", "local-mysql"]),
            patch("stock_robot.validate_destination"),
            patch("stock_robot.export_files"),
            patch("stock_robot.connect"),
            patch("compudata_desktop.DesktopLease"),
            patch("compudata_desktop.CompudataDesktop"),
            patch("stock_robot.RotatingFileHandler", return_value=unittest.mock.Mock()),
            patch("stock_robot.logging.basicConfig"),
            patch("stock_robot.generate_and_import") as run_cycle,
            patch("stock_robot.generate_and_import_pending") as run_pending,
            patch("stock_robot.generate_and_import_oc") as run_oc,
            patch("stock_robot.time.monotonic", side_effect=[0, 1900, 1900, 1900, 1900, 1900]),
            patch("stock_robot.time.sleep", side_effect=KeyboardInterrupt) as sleep,
        ):
            self.assertEqual(main(), 130)
        run_cycle.assert_called_once()
        run_pending.assert_called_once_with(
            run_cycle.call_args.args[0], run_cycle.call_args.args[1], issued_from=date(2026, 1, 1),
        )
        run_oc.assert_called_once_with(
            run_cycle.call_args.args[0], run_cycle.call_args.args[1], issued_from=date(2026, 1, 1),
        )
        sleep.assert_called_once_with(800)

    def test_oc_report_uses_requested_range_and_imports_with_it(self):
        desktop = MagicMock()
        path = Path("exports") / "Articulos_PENDientes_de_Ordenes_Compras_a_Proveedores_new.xls"
        importer = MagicMock()
        result = generate_and_import_oc(
            desktop, path.parent, issued_from=date(2026, 3, 1), today=date(2026, 12, 11), importer=importer,
            scan=MagicMock(side_effect=[{}, {path: (100, 1)}, {path: (100, 1)}]),
            clock=MagicMock(side_effect=[0, 1, 2]),
            wall_clock_ns=lambda: 20_000_000_000, sleep=lambda _: None,
        )
        self.assertEqual(result, path)
        desktop.generate_oc_report.assert_called_once_with(date(2026, 3, 1), date(2026, 12, 11))
        desktop.generate_pending_report.assert_not_called()
        importer.assert_called_once_with(path, (date(2026, 3, 1), date(2026, 12, 11)))

    def test_pending_report_uses_requested_range_and_imports_with_it(self):
        desktop = MagicMock()
        path = Path("exports") / "Articulos_Pendientes_con_Notas_de_Ventas__new.xls"
        importer = MagicMock()
        result = generate_and_import_pending(
            desktop, path.parent, today=date(2026, 12, 11), importer=importer,
            scan=MagicMock(side_effect=[{}, {path: (100, 1)}, {path: (100, 1)}]),
            clock=MagicMock(side_effect=[0, 1, 2]),
            wall_clock_ns=lambda: 20_000_000_000, sleep=lambda _: None,
        )
        self.assertEqual(result, path)
        desktop.generate_pending_report.assert_called_once_with(date(2026, 1, 1), date(2026, 12, 11))
        importer.assert_called_once_with(path, (date(2026, 1, 1), date(2026, 12, 11)))


class SafetyTests(unittest.TestCase):
    def test_existing_robot_refuses_lease_and_closes_only_its_new_handle(self):
        with (
            patch("compudata_desktop.ctypes.WinDLL") as dll,
            patch("compudata_desktop.ctypes.get_last_error", return_value=183),
        ):
            kernel = dll.return_value
            kernel.CreateMutexW.return_value = 42
            with self.assertRaisesRegex(RuntimeError, "Ya existe"):
                with DesktopLease():
                    self.fail("Una segunda ejecucion no debe adquirir el bloqueo.")
        kernel.CloseHandle.assert_called_once_with(42)
        kernel.ReleaseMutex.assert_not_called()

    def test_destinations_outside_local_staging_are_rejected(self):
        with patch.dict("os.environ", {"STAGING_DB_HOST": "remote.example"}):
            with self.assertRaisesRegex(ValueError, "local"):
                validate_destination()
        with patch.dict("os.environ", {"STAGING_DB_HOST": "localhost", "STAGING_DB_NAME": "other_database"}):
            with self.assertRaisesRegex(ValueError, "compudata_staging_local"):
                validate_destination()


class LoginTests(unittest.TestCase):
    def test_refuses_username_selector_without_native_handle(self):
        users = MagicMock()
        users.handle = 0
        with self.assertRaisesRegex(LoginError, "identificador nativo"):
            native_user_list(users)

    def test_selects_current_year_entry_not_company_or_history(self):
        dialog = MagicMock()
        year, company, history = MagicMock(), MagicMock(), MagicMock()
        year.window_text.return_value = LOGIN_ENTRY_TITLE
        company.window_text.return_value = "Ferreteria Industrial"
        history.window_text.return_value = "Histórico"
        dialog.descendants.return_value = [year, company, history]
        self.assertIs(unique_control(dialog, "Button", title=LOGIN_ENTRY_TITLE), year)

    def test_launch_uses_application_directory_for_ini(self):
        executable = WindowsPath(r"Z:\CRM7_Ventas\MENU7_FE.exe")
        with (
            patch.object(WindowsPath, "is_file", return_value=True),
            patch.dict("os.environ", {"STAGING_DB_PASSWORD": "staging-ficticia", "SystemRoot": r"C:\Windows"}, clear=True),
            patch("compudata_login.subprocess.Popen") as popen,
        ):
            launch(executable)
        popen.assert_called_once_with([str(executable)], cwd=executable.parent, env={"SYSTEMROOT": r"C:\Windows"})

    def test_reads_only_the_named_generic_windows_credential(self):
        import win32cred

        with patch.object(win32cred, "CredRead", return_value={
            "UserName": "ROBOT", "CredentialBlob": "fictícia".encode("utf-16-le"),
        }) as read:
            self.assertEqual(read_credentials(), ("ROBOT", "fictícia"))
        read.assert_called_once_with("APPTMS.Compudata", win32cred.CRED_TYPE_GENERIC)

    def test_reads_user_configured_generic_path_target_without_echoing_secret(self):
        import pywintypes
        import win32cred

        with patch.object(
            win32cred, "CredRead",
            side_effect=[
                pywintypes.error(1168, "CredRead", "not found"),
                {"UserName": "ROBOT", "CredentialBlob": "fictícia".encode("utf-16-le")},
            ],
        ) as read:
            self.assertEqual(read_credentials(), ("ROBOT", "fictícia"))
        self.assertEqual(read.call_args_list, [
            call("APPTMS.Compudata", win32cred.CRED_TYPE_GENERIC),
            call(r"Z:\CRM7_Ventas\MENU7_FE", win32cred.CRED_TYPE_GENERIC),
        ])

    def test_login_rejection_aborts_without_retrying_or_dismissing_warning(self):
        desktop = CompudataDesktop.__new__(CompudataDesktop)
        dialog, warning = MagicMock(), MagicMock()
        dialog.window_text.return_value = "ACCESO AL SISTEMA Revisión: 1A"
        warning.window_text.return_value = "Atención"
        desktop.uia = MagicMock()
        desktop.uia.windows.side_effect = [[], [dialog], [dialog, warning]]
        desktop.win32 = MagicMock()
        desktop.ui_errors = (OSError,)
        with (
            patch.object(desktop, "check_user_activity"),
            patch.object(desktop, "_check_executable") as verify,
            patch("compudata_desktop.launch") as start,
            patch("compudata_desktop.submit_login") as submit,
            patch("compudata_desktop.time.sleep"),
        ):
            start.return_value.pid = 42
            start.return_value.poll.return_value = None
            with self.assertRaisesRegex(LoginError, "no se repetira"):
                desktop._open_session(Path("MENU7_FE.exe"))
        verify.assert_called_once_with(42)
        submit.assert_called_once_with(desktop.uia.window.return_value, desktop._act)
        warning.click.assert_not_called()

    @patch("compudata_login.click_user")
    def test_login_selects_exact_account_and_writes_only_to_password_control(self, _clicked):
        dialog = MagicMock()
        dialog.window_text.return_value = "ACCESO AL SISTEMA Revisión: 1A - 2026-11-16"
        users, native_users, edit, secret, accept = (MagicMock() for _ in range(5))
        edit.element_info.element.CurrentIsPassword = False
        secret.element_info.element.CurrentIsPassword = True
        secret.iface_value.CurrentIsReadOnly = False
        accept.window_text.return_value = "&Aceptar"
        controls = {"ComboBox": [users], "Edit": [edit, secret], "Button": [accept]}
        dialog.descendants.side_effect = lambda **kwargs: controls[kwargs["control_type"]]
        users.texts.return_value = ["ADMINISTRADOR"]
        users.descendants.return_value = [edit]
        edit.iface_value.CurrentValue = "ROBOT   "
        native_users.item_texts.return_value = ["ADMINISTRADOR", "ROBOT AUXILIAR", "ROBOT   "]
        native_users.selected_index.return_value = 2
        native_users.selected_text.return_value = "ROBOT   "
        with (
            patch("compudata_login.native_user_list", return_value=native_users),
            patch("compudata_login.read_credentials", return_value=("ROBOT", "clave-ficticia")),
            patch("compudata_login.type_secret") as typed,
            patch("compudata_login.click_user") as clicked,
        ):
            submit_login(dialog, lambda action: action())
        native_users.select.assert_not_called()
        edit.type_keys.assert_called_once_with("{HOME}+{END}{DELETE}", pause=0.05)
        clicked.assert_called_once()
        self.assertEqual(clicked.call_args.args[:2], (users, "ROBOT"))
        users.texts.assert_not_called()
        typed.assert_called_once_with(secret, "clave-ficticia")
        accept.set_focus.assert_called_once_with()
        secret.set_edit_text.assert_not_called()
        edit.set_edit_text.assert_not_called()
        accept.click.assert_called_once_with()
        accept.reset_mock()
        secret.reset_mock()
        native_users.selected_index.return_value = -1
        with (
            patch("compudata_login.native_user_list", return_value=native_users),
            patch("compudata_login.read_credentials", return_value=("ROBOT", "clave-ficticia")),
        ):
            with self.assertRaisesRegex(LoginError, "no selecciono"):
                submit_login(dialog, lambda action: action())
        accept.click.assert_not_called()
        native_users.selected_index.return_value = 2
        edit.iface_value.CurrentValue = "ROBOTISTRADOR"
        with (
            patch("compudata_login.native_user_list", return_value=native_users),
            patch("compudata_login.read_credentials", return_value=("ROBOT", "clave-ficticia")),
            patch("compudata_login.type_secret") as typed,
        ):
            with self.assertRaisesRegex(LoginError, "no selecciono"):
                submit_login(dialog, lambda action: action())
        typed.assert_not_called()
        accept.click.assert_not_called()
        edit.iface_value.CurrentValue = "ROBOT"
        secret.reset_mock()
        with (
            patch("compudata_login.native_user_list", return_value=native_users),
            patch("compudata_login.read_credentials", return_value=("DESCONOCIDO", "clave-ficticia")),
        ):
            with self.assertRaisesRegex(LoginError, "no coincide"):
                submit_login(dialog, lambda action: action())
        secret.set_focus.assert_not_called()
        accept.click.assert_not_called()
        native_users.item_texts.return_value = ["ROBOT", "ROBOT   "]
        with (
            patch("compudata_login.native_user_list", return_value=native_users),
            patch("compudata_login.read_credentials", return_value=("ROBOT", "clave-ficticia")),
        ):
            with self.assertRaisesRegex(LoginError, "2 coincidencias"):
                submit_login(dialog, lambda action: action())
        secret.set_focus.assert_not_called()
        accept.click.assert_not_called()


class MenuPathTests(unittest.TestCase):
    def test_discovers_exact_report_id_despite_empty_owner_drawn_labels(self):
        leaf = MagicMock()
        leaf.item_id.return_value = REPORT_COMMAND_ID
        leaf.sub_menu.return_value = None
        other = MagicMock()
        other.item_id.return_value = REPORT_COMMAND_ID + 1
        other.sub_menu.return_value = None
        submenu = MagicMock()
        submenu.items.return_value = [other, leaf]
        parent = MagicMock()
        parent.item_id.return_value = 0
        parent.sub_menu.return_value = submenu
        menu = MagicMock()
        menu.items.return_value = [parent]
        self.assertEqual(report_menu_paths(menu), [(0, 1)])


if __name__ == "__main__":
    unittest.main()
