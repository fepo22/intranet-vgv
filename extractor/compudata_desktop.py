import ctypes
import re
import time
from ctypes import wintypes
from datetime import date
from pathlib import Path, PureWindowsPath
from typing import Callable

from compudata_login import (
    LOGIN_ENTRY_TITLE, LOGIN_TITLE, MAIN_TITLE, SELECT_TITLE, STARTUP_TITLES, LoginError, launch, submit_login, unique_control,
)


REPORT_TITLE = "INVENTARIO FISICO EN TODAS LA BODEGAS"
REPORT_COMMAND_ID = 20154
PENDING_REPORT_TITLE = "ARTICULOS PENDIENTES EN NOTAS DE VENTAS"
PENDING_COMMAND_ID = 20023
PENDING_FILTER_TITLE = "Buscar Notas de Ventas por Fechas"
PENDING_FROM_ID = 101
PENDING_TO_ID = 102
OC_REPORT_TITLE = "ARTICULOS PENDIENTES POR ORDEN DE COMPRA"
OC_COMMAND_ID = 20058
OC_FILTER_TITLE = "Buscando Ordenes de Compras PENDientes"
REPORT_TITLES = (REPORT_TITLE, PENDING_REPORT_TITLE, OC_REPORT_TITLE)


def report_menu_paths(menu, prefix: tuple[int, ...] = (), command_id: int = REPORT_COMMAND_ID) -> list[tuple[int, ...]]:
    if len(prefix) > 10:
        raise RuntimeError("El menu de Compudata excede la estructura esperada.")
    matches: list[tuple[int, ...]] = []
    for index, item in enumerate(menu.items()):
        path = (*prefix, index)
        submenu = item.sub_menu()
        if item.item_id() == command_id and submenu is None:
            matches.append(path)
        if submenu is not None:
            matches.extend(report_menu_paths(submenu, path, command_id))
    return matches


class DesktopLease:
    def __init__(self, timeout: float = 3600, poll_interval: float = 2):
        self.kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        self.kernel.CreateMutexW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.LPCWSTR]
        self.kernel.CreateMutexW.restype = wintypes.HANDLE
        self.kernel.WaitForSingleObject.argtypes = [wintypes.HANDLE, wintypes.DWORD]
        self.kernel.WaitForSingleObject.restype = wintypes.DWORD
        self.kernel.ReleaseMutex.argtypes = [wintypes.HANDLE]
        self.kernel.CloseHandle.argtypes = [wintypes.HANDLE]
        self.timeout = timeout
        self.poll_interval = poll_interval
        self.handle = None

    def __enter__(self):
        ctypes.set_last_error(0)
        handle = self.kernel.CreateMutexW(None, False, "Global\\APPTMS.CompudataStockRobot")
        if not handle:
            raise ctypes.WinError(ctypes.get_last_error())
        deadline = time.monotonic() + self.timeout
        while True:
            remaining_ms = max(0, min(int((deadline - time.monotonic()) * 1000), int(self.poll_interval * 1000)))
            result = self.kernel.WaitForSingleObject(handle, remaining_ms)
            if result in (0x00000000, 0x00000080):
                self.handle = handle
                return self
            if result != 0x00000102:
                self.kernel.CloseHandle(handle)
                raise ctypes.WinError(ctypes.get_last_error())
            if time.monotonic() >= deadline:
                self.kernel.CloseHandle(handle)
                raise TimeoutError("Se agotó el tiempo esperando turno para controlar Compudata.")

    def __exit__(self, exc_type, exc_value, traceback):
        if self.handle:
            self.kernel.ReleaseMutex(self.handle)
            self.kernel.CloseHandle(self.handle)
            self.handle = None


class LastInputInfo(ctypes.Structure):
    _fields_ = [("cbSize", wintypes.UINT), ("dwTime", wintypes.DWORD)]


class CompudataDesktop:
    active_report = REPORT_TITLE

    def __init__(self, executable: Path | None = None):
        from comtypes import COMError
        from pywintypes import error as Win32Error
        from pywinauto import Desktop
        from pywinauto.findbestmatch import MatchError
        from pywinauto.findwindows import ElementAmbiguousError, ElementNotFoundError
        from pywinauto.timings import TimeoutError as UiTimeoutError
        from pywinauto.uia_defines import NoPatternInterfaceError

        self.ui_errors = (COMError, Win32Error, MatchError, ElementAmbiguousError, ElementNotFoundError, UiTimeoutError, NoPatternInterfaceError)
        self.user = ctypes.WinDLL("user32", use_last_error=True)
        self.user.OpenInputDesktop.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        self.user.OpenInputDesktop.restype = wintypes.HANDLE
        self.user.GetUserObjectInformationW.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD)]
        self.user.CloseDesktop.argtypes = [wintypes.HANDLE]
        self.user.GetLastInputInfo.argtypes = [ctypes.POINTER(LastInputInfo)]
        self.user.GetLastInputInfo.restype = wintypes.BOOL
        self.kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        self.kernel.GetTickCount.restype = wintypes.DWORD
        self._check_desktop()
        deadline = time.monotonic() + 90
        while True:
            self.last_input = self._last_input()
            elapsed = (self.kernel.GetTickCount() - self.last_input) & 0xFFFFFFFF
            if elapsed >= 30_000:
                break
            if time.monotonic() >= deadline:
                raise RuntimeError("No hubo 30 segundos sin actividad. El robot no tomara el control del escritorio.")
            self._check_desktop()
            time.sleep(1)
        self.uia = Desktop(backend="uia")
        self.win32 = Desktop(backend="win32")
        windows = self._ui(lambda: self.win32.windows(title_re=MAIN_TITLE, visible_only=True))
        if not windows and executable is not None:
            windows = self._open_session(executable)
        if len(windows) != 1:
            raise RuntimeError("Debe existir una sola ventana visible de Gestion CRM7, con sesion ya iniciada.")
        self.native = windows[0]
        self._check_executable(self.native.process_id())
        self.window = self.uia.window(handle=self.native.handle)

    def _open_session(self, executable: Path):
        try:
            existing = self._ui(lambda: self.uia.windows(title_re=STARTUP_TITLES, visible_only=True))
            if len(existing) > 1:
                raise LoginError("Compudata muestra varias ventanas de acceso; no se enviaran credenciales.")
            if existing:
                process_id = existing[0].process_id()
                self._check_executable(process_id)
                process = None
            else:
                self.check_user_activity()
                process = launch(executable)
                process_id = process.pid
            deadline = time.monotonic() + 120
            selected = submitted = False
            while time.monotonic() < deadline:
                self.check_user_activity()
                if process is not None and process.poll() is not None:
                    raise LoginError("Compudata se cerro antes de iniciar sesion.")
                windows = self._ui(lambda: self.uia.windows(process=process_id, visible_only=True))
                native_windows = self._ui(lambda: self.win32.windows(process=process_id, visible_only=True))
                alerts = [w for w in windows if re.match(r"^atenci[oó]n\b", w.window_text(), re.IGNORECASE)]
                if alerts:
                    message = self._ui(lambda: " ".join(
                        c.window_text().strip() for c in alerts[0].descendants(control_type="Text") if c.window_text().strip()
                    ))
                    raise LoginError(
                        f"Compudata mostro un aviso durante el acceso: {message[:200] or 'sin texto'}. "
                        "Revisalo; no se repetira el intento."
                    )
                main = [w for w in native_windows if re.match(MAIN_TITLE, w.window_text()) and w.is_enabled()]
                if main:
                    return main
                startup = [w for w in windows if w.is_enabled() and re.match(STARTUP_TITLES, w.window_text())]
                if len(startup) > 1:
                    raise LoginError("Compudata muestra varias ventanas de acceso; no se enviaran credenciales.")
                if startup:
                    dialog = startup[0]
                    title = dialog.window_text()
                    if not selected and not submitted and re.match(SELECT_TITLE, title):
                        uia_dialog = self.uia.window(handle=dialog.handle)
                        year = self._ui(lambda: unique_control(uia_dialog, "Button", title=LOGIN_ENTRY_TITLE))
                        self._act(year.click)
                        selected = True
                    elif not submitted and re.match(LOGIN_TITLE, title):
                        self._check_executable(process_id)
                        uia_dialog = self.uia.window(handle=dialog.handle)
                        self._ui(lambda: submit_login(uia_dialog, self._act))
                        submitted = True
                time.sleep(1)
            raise LoginError("Compudata no confirmo la sesion en 120 segundos; no se repetira el intento.")
        except LoginError:
            raise
        except (OSError, ValueError, RuntimeError) as error:
            raise LoginError(f"Arranque o acceso interrumpido ({type(error).__name__}: {str(error)[:200]}); revisa Compudata antes de reintentar.") from error

    def _ui(self, operation: Callable):
        try:
            return operation()
        except self.ui_errors as error:
            raise RuntimeError(f"No se pudo controlar un elemento de Compudata: {error}") from error

    def _last_input(self) -> int:
        info = LastInputInfo()
        info.cbSize = ctypes.sizeof(info)
        if not self.user.GetLastInputInfo(ctypes.byref(info)):
            raise ctypes.WinError(ctypes.get_last_error())
        return info.dwTime

    def _check_desktop(self) -> None:
        desktop = self.user.OpenInputDesktop(0, False, 0x0001)
        if not desktop:
            raise RuntimeError("No hay un escritorio interactivo accesible. Desbloquea Windows.")
        try:
            name = ctypes.create_unicode_buffer(256)
            needed = wintypes.DWORD()
            if not self.user.GetUserObjectInformationW(desktop, 2, name, ctypes.sizeof(name), ctypes.byref(needed)):
                raise ctypes.WinError(ctypes.get_last_error())
            if name.value.casefold() != "default":
                raise RuntimeError("Windows no esta en el escritorio normal desbloqueado.")
        finally:
            self.user.CloseDesktop(desktop)

    def _check_executable(self, process_id: int) -> None:
        self.kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        self.kernel.OpenProcess.restype = wintypes.HANDLE
        self.kernel.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
        self.kernel.CloseHandle.argtypes = [wintypes.HANDLE]
        process = self.kernel.OpenProcess(0x1000, False, process_id)
        if not process:
            raise ctypes.WinError(ctypes.get_last_error())
        try:
            name = ctypes.create_unicode_buffer(32768)
            size = wintypes.DWORD(len(name))
            if not self.kernel.QueryFullProcessImageNameW(process, 0, name, ctypes.byref(size)):
                raise ctypes.WinError(ctypes.get_last_error())
            if PureWindowsPath(name.value).name.casefold() != "menu7_fe.exe":
                raise RuntimeError("La ventana no pertenece al ejecutable de Compudata esperado.")
        finally:
            self.kernel.CloseHandle(process)

    def check_user_activity(self) -> None:
        self._check_desktop()
        latest = self._last_input()
        if latest != self.last_input:
            age = (self.kernel.GetTickCount() - latest) & 0xFFFFFFFF
            raise RuntimeError(
                "Se detecto intervencion del usuario; se cancela el ciclo sin enviar mas acciones "
                f"(ultima accion del robot: {getattr(self, 'last_action', 'ninguna')}; entrada hace {age} ms)."
            )

    def _act(self, operation: Callable) -> None:
        self.check_user_activity()
        self.last_action = getattr(operation, "__qualname__", repr(operation))
        native = getattr(self, "native", None)
        if native is not None and self.user.GetForegroundWindow() != native.handle:
            self._ui(native.set_focus)
        self._ui(operation)
        # La entrada inyectada se procesa de forma asincrona; esperar a que la marca se estabilice.
        current = self._last_input()
        stable_since = time.monotonic()
        deadline = stable_since + 2
        while time.monotonic() - stable_since < 0.4 and time.monotonic() < deadline:
            time.sleep(0.1)
            latest = self._last_input()
            if latest != current:
                current, stable_since = latest, time.monotonic()
        self.last_input = current

    def _wait(self, condition: Callable[[], bool], description: str, timeout: float) -> None:
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            self.check_user_activity()
            if self._ui(condition):
                return
            time.sleep(1)
        raise TimeoutError(description)

    def _report(self, report_title: str | None = None):
        return self.window.child_window(title=report_title or self.active_report, control_type="Window")

    def _report_controls(self, title: str, report_title: str | None = None) -> list:
        # Segun el estado, UIA expone estos botones como Group o como Pane, con espacios en el titulo.
        return [
            control for control in self._report(report_title).descendants()
            if control.element_info.control_type in ("Group", "Pane") and control.window_text().strip() == title
        ]

    def _report_action(self, title: str, report_title: str | None = None) -> None:
        controls = self._ui(lambda: self._report_controls(title, report_title))
        if len(controls) != 1:
            raise RuntimeError(f"El informe no expone un unico control {title}; no se usaran coordenadas fijas.")
        if not self._ui(controls[0].is_enabled) or not self._ui(controls[0].is_visible):
            raise RuntimeError(f"El control {title} no esta habilitado y visible.")
        self._act(controls[0].click_input)

    def _prepare_main_window(self) -> None:
        if not self._ui(self.native.is_enabled):
            raise RuntimeError("Compudata tiene un dialogo abierto. Revisalo manualmente; el robot no lo aceptara.")
        for report_title in REPORT_TITLES:
            if self._ui(lambda: self._report(report_title).exists(timeout=0)):
                self._report_action("Salir", report_title)
                self._wait(lambda: not self._report(report_title).exists(timeout=0), "No se cerro el informe anterior.", 15)
        child_windows = self._ui(lambda: self.window.descendants(control_type="Window"))
        if child_windows:
            raise RuntimeError("Hay otra ventana de trabajo en Compudata. Deja solo su pantalla principal.")

    def _select_menu_command(self, command_id: int) -> None:
        menu = self._ui(self.native.menu)
        if menu is None:
            raise RuntimeError("No se pudo leer el menu nativo de Compudata.")
        matches = self._ui(lambda: report_menu_paths(menu, command_id=command_id))
        if len(matches) != 1 or len(matches[0]) < 2:
            raise RuntimeError(f"No se encontro de forma unica el comando {command_id} en el menu de Compudata.")
        route = "->".join(f"#{index}" for index in matches[0])
        selected_path = self._ui(lambda: menu.get_menu_path(route))
        selected = selected_path[-1]
        if not self._ui(selected.is_enabled):
            raise RuntimeError("El informe esta deshabilitado para la sesion actual.")
        for item in selected_path[:-1]:
            self._act(item.click_input)
        if self._ui(selected.item_id) != command_id:
            raise RuntimeError("El menu cambio durante la navegacion; se cancela la seleccion del informe.")
        self._act(selected.click_input)

    def _wait_export_ready(self) -> None:
        def export_ready() -> bool:
            report = self._report()
            if not report.exists(timeout=0) or not report.is_visible():
                return False
            controls = self._report_controls("Exportar")
            return self.native.is_enabled() and len(controls) == 1 and controls[0].is_enabled() and controls[0].is_visible()

        self._wait(export_ready, "Compudata no termino el informe y habilito Exportar en 10 minutos.", 600)

    def generate_report(self) -> None:
        self._prepare_main_window()
        self.active_report = REPORT_TITLE
        self._select_menu_command(REPORT_COMMAND_ID)
        self._wait_export_ready()

    def generate_pending_report(self, issued_from: date, issued_to: date) -> None:
        self._generate_dated_report(PENDING_REPORT_TITLE, PENDING_COMMAND_ID, PENDING_FILTER_TITLE, issued_from, issued_to)

    def generate_oc_report(self, issued_from: date, issued_to: date) -> None:
        self._generate_dated_report(OC_REPORT_TITLE, OC_COMMAND_ID, OC_FILTER_TITLE, issued_from, issued_to)

    def _generate_dated_report(self, report_title: str, command_id: int, filter_title: str, issued_from: date, issued_to: date) -> None:
        if issued_from > issued_to:
            raise ValueError("El rango de fechas de emision es invalido.")
        self._prepare_main_window()
        self.active_report = report_title
        self._select_menu_command(command_id)

        def find_filter():
            dialogs = self.win32.windows(process=self.native.process_id(), title=filter_title, visible_only=True)
            return dialogs[0] if len(dialogs) == 1 else None

        self._wait(lambda: find_filter() is not None, f"No aparecio el filtro de fechas '{filter_title}'.", 30)
        native_filter = self._ui(find_filter)
        edits = self._ui(lambda: {child.control_id(): child for child in native_filter.children() if child.class_name() == "Edit"})
        if set(edits) != {PENDING_FROM_ID, PENDING_TO_ID}:
            raise RuntimeError("El filtro de fechas no tiene los campos Desde/Hasta esperados.")
        for control_id, value in ((PENDING_FROM_ID, issued_from), (PENDING_TO_ID, issued_to)):
            text = value.strftime("%d-%m-%Y")
            self._ui(lambda: edits[control_id].set_edit_text(text))
            if self._ui(edits[control_id].window_text).strip() != text:
                raise RuntimeError("Compudata no acepto el rango de fechas; no se generara el informe.")
        dialog = self.uia.window(handle=native_filter.handle)
        accept = self._ui(lambda: unique_control(dialog, "Button", title="Aceptar"))
        self._act(accept.click_input)
        self._wait_export_ready()

    def export_report(self) -> None:
        self._report_action("Exportar")

    def acknowledge_export(self, path: Path) -> None:
        def find_dialog():
            dialogs = self.win32.windows(process=self.native.process_id(), title="ATENCION", visible_only=True)
            return dialogs[0] if len(dialogs) == 1 else None

        self._wait(lambda: find_dialog() is not None, "No aparecio la confirmacion de exportacion.", 20)
        dialog = self.uia.window(handle=self._ui(find_dialog).handle)
        texts = self._ui(lambda: dialog.descendants(control_type="Text"))
        message = " ".join(self._ui(control.window_text) for control in texts)
        normalized_message = message.replace("\\\\", "\\").casefold()
        if "archivo exportado a la carpeta" not in normalized_message or str(path.resolve()).casefold() not in normalized_message:
            raise RuntimeError("El dialogo no confirma la exportacion del informe. Revisalo manualmente.")
        button = dialog.child_window(title="Aceptar", control_type="Button")
        self._act(button.click_input)
