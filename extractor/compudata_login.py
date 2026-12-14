import os
import re
import subprocess
from pathlib import Path


CREDENTIAL_TARGETS = ("APPTMS.Compudata", r"Z:\CRM7_Ventas\MENU7_FE")
MAIN_TITLE = r"^Gestion CRM7(?: - \[.*\])?$"
SELECT_TITLE = r"^Seleccionar\s*:\s*Revisi[oó]n:"
LOGIN_TITLE = r"^ACCESO AL SISTEMA\s+Revisi[oó]n:"
STARTUP_TITLES = f"(?:{SELECT_TITLE}|{LOGIN_TITLE})"
LOGIN_ENTRY_TITLE = "Actual"


class LoginError(RuntimeError):
    pass


def launch(executable: Path) -> subprocess.Popen[bytes]:
    if not executable.is_absolute() or executable.name.casefold() != "menu7_fe.exe" or not executable.is_file():
        raise LoginError("Indica la ruta absoluta de MENU7_FE.exe, en su carpeta original de Compudata.")
    environment = {key: value for key, value in os.environ.items() if not key.upper().startswith("STAGING_DB_")}
    return subprocess.Popen([str(executable)], cwd=executable.parent, env=environment)


def read_credentials() -> tuple[str, str]:
    import pywintypes
    import win32cred

    credential = None
    for target in CREDENTIAL_TARGETS:
        try:
            credential = win32cred.CredRead(target, win32cred.CRED_TYPE_GENERIC)
            break
        except pywintypes.error as error:
            if error.winerror != 1168:
                raise LoginError(f"No se pudo leer una credencial generica de Compudata (error {error.winerror}).") from None
    if credential is None:
        targets = " o ".join(CREDENTIAL_TARGETS)
        raise LoginError(f"No se encontro una credencial generica de Compudata en esta cuenta Windows: {targets}.")
    username = credential["UserName"]
    blob = credential["CredentialBlob"]
    try:
        password = blob.decode("utf-16-le") if isinstance(blob, bytes) else blob
    except UnicodeDecodeError:
        raise LoginError("La clave no tiene el formato de una credencial generica creada en Windows.") from None
    if not isinstance(username, str) or not username.strip() or not isinstance(password, str) or not password or "\0" in password:
        raise LoginError("La credencial de Compudata no contiene un usuario y clave validos.")
    return username, password


def unique_control(dialog, control_type: str, *, title: str | None = None, password: bool = False):
    controls = [
        control for control in dialog.descendants(control_type=control_type)
        if control.is_visible() and control.is_enabled()
        and (title is None or control.window_text().replace("&", "") == title)
        and (not password or control.element_info.element.CurrentIsPassword)
    ]
    if len(controls) != 1:
        raise LoginError(f"No hay un control de acceso unico de tipo {control_type}; no se enviaran credenciales.")
    return controls[0]


def native_user_list(users):
    if not users.handle:
        raise LoginError("El selector de usuarios no expone un identificador nativo; no se enviaran credenciales.")
    from pywinauto.controls.win32_controls import ComboBoxWrapper

    combo = ComboBoxWrapper(users.handle)
    if combo.class_name().casefold() != "combobox":
        raise LoginError("El selector de usuarios no es un ComboBox nativo compatible.")
    return combo


def type_secret(secret, password: str) -> None:
    # Compudata ignora WM_SETTEXT/ValuePattern; solo valida la clave recibida como pulsaciones.
    import win32con
    import win32gui

    handle = secret.handle
    if not handle:
        raise LoginError("El campo de clave no expone un identificador nativo; no se enviaran credenciales.")
    secret.set_focus()
    win32gui.SendMessage(handle, win32con.WM_SETTEXT, 0, "")
    for character in password:
        win32gui.SendMessage(handle, win32con.WM_CHAR, ord(character), 0)
    if win32gui.SendMessage(handle, win32con.WM_GETTEXTLENGTH, 0, 0) != len(password):
        win32gui.SendMessage(handle, win32con.WM_SETTEXT, 0, "")
        raise LoginError("El campo de clave no recibio la clave completa; no se pulso Aceptar.")


def click_user(combo, username: str, act) -> None:
    # Compudata solo registra el usuario cuando se elige con un clic real en la lista desplegable.
    act(combo.expand)
    items = [item for item in combo.descendants(control_type="ListItem") if item.window_text().strip() == username]
    if len(items) != 1:
        act(combo.collapse)
        raise LoginError("El usuario no aparece una sola vez en la lista desplegable; no se enviara la clave.")
    from pywinauto.uia_defines import NoPatternInterfaceError

    try:
        items[0].iface_scroll_item.ScrollIntoView()
    except (AttributeError, NotImplementedError, NoPatternInterfaceError):
        pass
    act(items[0].click_input)


def submit_login(dialog, act) -> None:
    if re.match(LOGIN_TITLE, dialog.window_text()) is None or not dialog.is_enabled():
        raise LoginError("La ventana de acceso cambio o no esta disponible.")
    user_selector = unique_control(dialog, "ComboBox")
    users = native_user_list(user_selector)
    visible_user = unique_control(user_selector, "Edit")
    secret = unique_control(dialog, "Edit", password=True)
    accept = unique_control(dialog, "Button", title="Aceptar")
    value_pattern = secret.iface_value
    if value_pattern.CurrentIsReadOnly:
        raise LoginError("El campo de clave es de solo lectura; no se enviaran credenciales.")
    username, password = read_credentials()
    username = username.strip()
    accounts = users.item_texts()
    options = [index for index, value in enumerate(accounts) if value.strip() == username]
    if len(options) != 1:
        raise LoginError(
            "El usuario de la credencial no coincide de forma unica con la lista nativa de Compudata "
            f"({len(accounts)} cuentas; {len(options)} coincidencias)."
        )
    # Compudata sobrescribe el texto previo al elegir; hay que vaciar el campo antes del clic.
    act(visible_user.set_focus)
    act(lambda: visible_user.type_keys("{HOME}+{END}{DELETE}", pause=0.05))
    click_user(user_selector, username, act)
    act(secret.set_focus)
    if (
        users.selected_index() != options[0]
        or users.selected_text().strip() != username
        or visible_user.iface_value.CurrentValue.strip() != username
    ):
        raise LoginError("Compudata no selecciono el usuario indicado; no se enviara la clave.")
    try:
        act(lambda: type_secret(secret, password))
        act(accept.set_focus)
        act(accept.click)
    except LoginError:
        raise
    except (OSError, RuntimeError, ValueError):
        raise LoginError("No se pudo completar el acceso de Compudata; revisa su ventana antes de reintentar.") from None
