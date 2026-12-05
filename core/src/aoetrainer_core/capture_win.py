"""Captura de la barra del juego en Windows, buscando la ventana de Age of Empires II.

Antes se capturaba la esquina del monitor principal, y eso fallaba:

- con el juego en Ventana, porque la barra no está en la esquina de la pantalla;
- en algunas PC con Pantalla completa en ventana, porque la captura de pantalla (GDI) sale
  negra cuando Windows le da al juego un modo de presentación directo ("optimizaciones para
  juegos en ventana", planos de superposición).

Ahora se busca la ventana del juego y se captura su área de dibujo, esté donde esté. Primero
se copia de la pantalla (rápido); si sale negro, se le pide la imagen a la ventana con
PrintWindow (PW_RENDERFULLCONTENT), que también sirve aunque algo la tape.
"""

from __future__ import annotations

import ctypes
import sys
from ctypes import wintypes
from dataclasses import dataclass

from . import hud
from .hud import Frame

# Brillo máximo por debajo del cual la captura se considera negra.
BLACK_LIMIT = 25
# Títulos de la ventana del juego (el de Steam y el de Xbox / Microsoft Store son iguales).
GAME_TITLES = ("Age of Empires II: Definitive Edition",)
GAME_PROCESSES = ("aoe2de_s.exe", "aoe2de.exe")
# Ventanas propias que no hay que confundir con el juego.
OWN_TITLES = ("AoE2 Trainer",)


@dataclass(frozen=True)
class ClientArea:
    """Área de dibujo de la ventana del juego, en píxeles de pantalla."""

    left: int
    top: int
    width: int
    height: int


def is_game_window(title: str, process: str | None) -> bool:
    if any(title.startswith(own) for own in OWN_TITLES):
        return False
    if process and process.lower().rsplit("\\", 1)[-1] in GAME_PROCESSES:
        return True
    # Título exacto (una pestaña del navegador sobre el juego no cuenta).
    return title.strip() in GAME_TITLES


def strip_size(area: ClientArea) -> tuple[int, int]:
    return min(hud.STRIP_WIDTH, area.width), min(hud.STRIP_HEIGHT, area.height)


if sys.platform == "win32":  # pragma: no cover - solo en Windows
    user32 = ctypes.WinDLL("user32", use_last_error=True)
    gdi32 = ctypes.WinDLL("gdi32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)

    WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    user32.EnumWindows.argtypes = [WNDENUMPROC, wintypes.LPARAM]
    user32.IsWindowVisible.argtypes = [wintypes.HWND]
    user32.IsIconic.argtypes = [wintypes.HWND]
    user32.IsWindow.argtypes = [wintypes.HWND]
    user32.GetWindowTextLengthW.argtypes = [wintypes.HWND]
    user32.GetWindowTextW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
    user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
    user32.GetClientRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
    user32.ClientToScreen.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.POINT)]
    user32.GetDC.argtypes = [wintypes.HWND]
    user32.GetDC.restype = wintypes.HDC
    user32.ReleaseDC.argtypes = [wintypes.HWND, wintypes.HDC]
    user32.PrintWindow.argtypes = [wintypes.HWND, wintypes.HDC, wintypes.UINT]
    gdi32.CreateCompatibleDC.argtypes = [wintypes.HDC]
    gdi32.CreateCompatibleDC.restype = wintypes.HDC
    gdi32.CreateCompatibleBitmap.argtypes = [wintypes.HDC, ctypes.c_int, ctypes.c_int]
    gdi32.CreateCompatibleBitmap.restype = wintypes.HBITMAP
    gdi32.SelectObject.argtypes = [wintypes.HDC, wintypes.HGDIOBJ]
    gdi32.SelectObject.restype = wintypes.HGDIOBJ
    gdi32.DeleteObject.argtypes = [wintypes.HGDIOBJ]
    gdi32.DeleteDC.argtypes = [wintypes.HDC]
    gdi32.GetDIBits.argtypes = [
        wintypes.HDC,
        wintypes.HBITMAP,
        wintypes.UINT,
        wintypes.UINT,
        ctypes.c_void_p,
        ctypes.c_void_p,
        wintypes.UINT,
    ]
    kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    kernel32.OpenProcess.restype = wintypes.HANDLE
    kernel32.QueryFullProcessImageNameW.argtypes = [
        wintypes.HANDLE,
        wintypes.DWORD,
        wintypes.LPWSTR,
        ctypes.POINTER(wintypes.DWORD),
    ]
    kernel32.CloseHandle.argtypes = [wintypes.HANDLE]

    PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
    PW_CLIENTONLY = 0x1
    PW_RENDERFULLCONTENT = 0x2
    DIB_RGB_COLORS = 0
    BI_RGB = 0

    class BITMAPINFOHEADER(ctypes.Structure):
        _fields_ = [
            ("biSize", wintypes.DWORD),
            ("biWidth", wintypes.LONG),
            ("biHeight", wintypes.LONG),
            ("biPlanes", wintypes.WORD),
            ("biBitCount", wintypes.WORD),
            ("biCompression", wintypes.DWORD),
            ("biSizeImage", wintypes.DWORD),
            ("biXPelsPerMeter", wintypes.LONG),
            ("biYPelsPerMeter", wintypes.LONG),
            ("biClrUsed", wintypes.DWORD),
            ("biClrImportant", wintypes.DWORD),
        ]

    def _dpi_aware() -> None:
        # Coordenadas en píxeles reales (si no, con la escala de Windows al 125 % no coinciden).
        try:
            user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))  # PER_MONITOR_AWARE_V2
        except (AttributeError, OSError):
            try:
                ctypes.windll.shcore.SetProcessDpiAwareness(2)
            except (AttributeError, OSError):
                pass

    def _window_title(hwnd) -> str:
        length = user32.GetWindowTextLengthW(hwnd)
        buffer = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, buffer, length + 1)
        return buffer.value

    def _process_path(hwnd) -> str | None:
        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        handle = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid.value)
        if not handle:
            return None
        try:
            size = wintypes.DWORD(1024)
            buffer = ctypes.create_unicode_buffer(size.value)
            if kernel32.QueryFullProcessImageNameW(handle, 0, buffer, ctypes.byref(size)):
                return buffer.value
            return None
        finally:
            kernel32.CloseHandle(handle)

    def window_details(hwnd) -> dict:
        path = _process_path(hwnd)
        return {"title": _window_title(hwnd), "process": path.rsplit("\\", 1)[-1] if path else None}

    def find_game_window():
        """La ventana visible del juego, o None."""
        found = []

        def callback(hwnd, _lparam):
            if user32.IsWindowVisible(hwnd):
                title = _window_title(hwnd)
                if title and is_game_window(title, _process_path(hwnd)):
                    found.append(hwnd)
                    return False
            return True

        user32.EnumWindows(WNDENUMPROC(callback), 0)
        return found[0] if found else None

    def client_area(hwnd) -> ClientArea | None:
        rect = wintypes.RECT()
        if not user32.GetClientRect(hwnd, ctypes.byref(rect)):
            return None
        origin = wintypes.POINT(0, 0)
        if not user32.ClientToScreen(hwnd, ctypes.byref(origin)):
            return None
        return ClientArea(origin.x, origin.y, rect.right - rect.left, rect.bottom - rect.top)

    def print_window(hwnd, area: ClientArea) -> Frame:
        """Imagen del área de dibujo que da la propia ventana (aunque esté tapada)."""
        width, height = area.width, area.height
        strip_width, strip_height = strip_size(area)
        window_dc = user32.GetDC(hwnd)
        memory_dc = gdi32.CreateCompatibleDC(window_dc)
        bitmap = gdi32.CreateCompatibleBitmap(window_dc, width, height)
        previous = gdi32.SelectObject(memory_dc, bitmap)
        selected = True
        try:
            if not user32.PrintWindow(hwnd, memory_dc, PW_CLIENTONLY | PW_RENDERFULLCONTENT):
                raise OSError("PrintWindow falló")
            # GetDIBits pide que el mapa de bits no esté elegido en ningún contexto.
            gdi32.SelectObject(memory_dc, previous)
            selected = False
            info = BITMAPINFOHEADER()
            info.biSize = ctypes.sizeof(BITMAPINFOHEADER)
            info.biWidth = width
            info.biHeight = -height  # filas de arriba hacia abajo
            info.biPlanes = 1
            info.biBitCount = 32
            info.biCompression = BI_RGB
            buffer = ctypes.create_string_buffer(width * strip_height * 4)
            if not gdi32.GetDIBits(window_dc, bitmap, 0, strip_height, buffer, ctypes.byref(info), DIB_RGB_COLORS):
                raise OSError("GetDIBits falló")
            raw = buffer.raw
            if strip_width != width:
                raw = b"".join(raw[y * width * 4 : (y * width + strip_width) * 4] for y in range(strip_height))
            return Frame(strip_width, strip_height, raw, "BGRA")
        finally:
            if selected:
                gdi32.SelectObject(memory_dc, previous)
            gdi32.DeleteObject(bitmap)
            gdi32.DeleteDC(memory_dc)
            user32.ReleaseDC(hwnd, window_dc)


class GameWindowCapture:  # pragma: no cover - solo en Windows
    """Barra del juego desde su ventana. Si no hay ventana del juego, el monitor principal."""

    def __init__(self) -> None:
        import mss

        _dpi_aware()
        self._sct = mss.mss()
        self._hwnd = find_game_window()
        self._area = client_area(self._hwnd) if self._hwnd else None
        # Si la copia de pantalla sale negra, se queda con PrintWindow hasta reabrir.
        self._print = False
        # Lo que se ve en el diagnóstico de "Lectura de la partida".
        self.info: dict = {}
        if self._hwnd and self._area and self._area.width > 0 and self._area.height > 0:
            self.size = (self._area.width, self._area.height)
            self.source = "window"
            self.info = {"source": "window", **window_details(self._hwnd)}
        else:
            self._area = None
            monitor = self._sct.monitors[1]
            self._monitor = monitor
            self.size = (int(monitor["width"]), int(monitor["height"]))
            self.source = "monitor"
            # La ventana puede existir minimizada (con tamaño 0).
            self.info = {"source": "monitor", "minimized": bool(self._hwnd and user32.IsIconic(self._hwnd))}

    def grab(self) -> Frame:
        if self._area is None:
            self.info["method"] = "pantalla (monitor principal)"
            region = {
                "left": self._monitor["left"],
                "top": self._monitor["top"],
                "width": min(hud.STRIP_WIDTH, self.size[0]),
                "height": min(hud.STRIP_HEIGHT, self.size[1]),
            }
            shot = self._sct.grab(region)
            return Frame(shot.width, shot.height, shot.bgra, "BGRA")
        if not user32.IsWindow(self._hwnd) or user32.IsIconic(self._hwnd):
            self.info["minimized"] = True
            return Frame(1, 1, bytes(4), "BGRA")
        self.info["minimized"] = False
        # La ventana se puede mover o cambiar de tamaño: se vuelve a medir en cada captura.
        area = client_area(self._hwnd)
        if area and area.width > 0 and area.height > 0:
            self._area = area
            self.size = (area.width, area.height)
        self.info["area"] = {"left": self._area.left, "top": self._area.top, "width": self._area.width, "height": self._area.height}
        screen_frame = None
        if not self._print:
            width, height = strip_size(self._area)
            shot = self._sct.grab({"left": self._area.left, "top": self._area.top, "width": width, "height": height})
            screen_frame = Frame(shot.width, shot.height, shot.bgra, "BGRA")
            self.info["screen_brightness"] = screen_frame.max_brightness()
            if self.info["screen_brightness"] >= BLACK_LIMIT:
                self.info["method"] = "copia de pantalla"
                return screen_frame
        # La copia de pantalla sale negra: se le pide la imagen a la ventana.
        try:
            frame = print_window(self._hwnd, self._area)
        except OSError as exc:
            self.info["window_error"] = str(exc)
            self._print = False
            if screen_frame is None:
                raise
            return screen_frame
        self.info["window_brightness"] = frame.max_brightness()
        self.info["method"] = "imagen de la ventana (PrintWindow)"
        # Si así se ve, se sigue por este camino; si también sale negro, se vuelve a probar los dos.
        self._print = self.info["window_brightness"] >= BLACK_LIMIT
        return frame

    def close(self) -> None:
        self._sct.close()


def default_capture():
    """La captura que corresponde a este sistema."""
    if sys.platform == "win32":
        return GameWindowCapture()
    from .hud_reader import ScreenCapture

    return ScreenCapture()
