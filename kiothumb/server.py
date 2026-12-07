"""Servidor local (só 127.0.0.1) que liga a interface ao motor em Python."""
import base64
import io
import json
import mimetypes
import os
import secrets
import subprocess
import sys
import threading
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

from PIL import Image

from . import __version__, demo, dialogs, project as proj
from .assets import AssetStore, BUILTIN_FONTS, system_fonts
from .export import ExportJob
from .paths import data_dir, default_output_dir, resource_dir
from .render import Renderer, cut_box

MAX_BODY = 600 * 1024 * 1024
DEFAULT_SETTINGS = {"tutorialSeen": False, "sound": True, "folder": "",
                    "recent": [], "safeArea": False}


class App:
    def __init__(self, startup_file=None):
        self.assets = AssetStore()
        self.renderer = Renderer(self.assets)
        self.token = secrets.token_urlsafe(24)
        self.job = None
        self.clients = 0
        self.ever_connected = False
        self.idle_since = time.monotonic()
        self.lock = threading.Lock()
        self.startup_file = startup_file
        self._fonts = None
        self.settings_path = data_dir() / "settings.json"
        self.autosave_path = data_dir() / "autosave.kiothumb"
        self.settings = dict(DEFAULT_SETTINGS)
        try:
            self.settings.update(json.loads(self.settings_path.read_text("utf-8")))
        except (OSError, ValueError):
            pass

    def save_settings(self, changes):
        with self.lock:
            self.settings.update({k: v for k, v in changes.items() if k in DEFAULT_SETTINGS})
            self.settings_path.write_text(json.dumps(self.settings, ensure_ascii=False), "utf-8")

    def remember(self, path):
        recent = [str(path)] + [p for p in self.settings["recent"] if p != str(path)]
        self.save_settings({"recent": recent[:6]})

    def open_path(self, path):
        path = Path(path)
        if path.suffix.lower() != proj.PRESET_EXT or not path.is_file():
            raise ValueError("Preset não encontrado.")
        project, infos = proj.unpack(path.read_bytes(), self.assets)
        project["name"] = path.stem
        self.remember(path)
        return {"project": project, "assets": infos, "path": str(path)}

    def write_preset(self, project, path):
        path = Path(path)
        if path.suffix.lower() != proj.PRESET_EXT:
            path = path.with_name(path.name + proj.PRESET_EXT)
        project = dict(project, name=path.stem)
        temp = path.with_name(path.name + ".tmp")
        temp.write_bytes(proj.pack(project, self.assets))
        os.replace(temp, path)
        self.remember(path)
        return str(path)

    # ----- rotas -------------------------------------------------------

    def state(self):
        startup = None
        if self.startup_file:
            try:
                startup = self.open_path(self.startup_file)
            except (ValueError, OSError) as exc:
                print(exc)
            self.startup_file = None
        return {"version": __version__, "settings": self.settings,
                "fonts": [{"id": k, "name": v[0]} for k, v in BUILTIN_FONTS.items()],
                "defaultFolder": str(default_output_dir()),
                "hasAutosave": self.autosave_path.is_file(),
                "dialogs": dialogs.available(), "startup": startup}

    def preview(self, body):
        max_side = max(120, min(2200, int(body.get("maxSide", 1200))))
        pixels, meta = self.renderer.render(body["project"], int(body.get("index", 0)),
                                            max_side=max_side)
        image = Image.fromarray(pixels, "RGBA")
        buffer = io.BytesIO()
        if image.getchannel("A").getextrema()[0] == 255:
            image.convert("RGB").save(buffer, "JPEG", quality=92, subsampling=0)
            kind = "jpeg"
        else:
            image.save(buffer, "PNG", compress_level=1)
            kind = "png"
        data = base64.b64encode(buffer.getvalue()).decode("ascii")
        return {"image": f"data:image/{kind};base64,{data}", "meta": meta}

    def asset_png(self, asset_id, max_side):
        image = Image.fromarray(self.assets.pixels(asset_id), "RGBA")
        image.thumbnail((max_side, max_side), Image.LANCZOS)
        buffer = io.BytesIO()
        image.save(buffer, "PNG", compress_level=1)
        return buffer.getvalue()

    def api(self, route, body, raw, headers):
        if route == "preview":
            return self.preview(body)
        if route == "asset":
            name = unquote(headers.get("X-Name", "imagem"))
            kind = "font" if headers.get("X-Kind") == "font" else "image"
            return self.assets.add(raw, name, kind)
        if route == "cutbox":
            info = self.assets.info(body["asset"])
            return {"box": cut_box(body.get("cuts") or [], info["w"], info["h"])}
        if route == "export":
            if self.job and not self.job.finished:
                raise ValueError("Já existe uma geração em andamento.")
            folder = (body.get("folder") or "").strip() or str(default_output_dir())
            if not Path(folder).expanduser().is_absolute():
                raise ValueError("Escolha uma pasta com o caminho completo.")
            self.save_settings({"folder": folder})
            self.job = ExportJob(self.renderer, body["project"], folder).start()
            return self.job.status()
        if route == "export/status":
            return self.job.status() if self.job else {"finished": True, "total": 0, "done": 0}
        if route == "export/cancel":
            if self.job:
                self.job.cancel()
            return {}
        if route == "dialog/folder":
            result = dialogs.ask("folder", initial=body.get("initial"))
            return {"available": result is not None, "path": result or ""}
        if route == "preset/save":
            path = body.get("path")
            if not path:
                path = dialogs.ask("save", name=body["project"].get("name", "meu preset"))
                if path is None:
                    return {"fallback": True}
                if not path:
                    return {"cancelled": True}
            return {"path": self.write_preset(body["project"], path)}
        if route == "preset/pack":
            return proj.pack(body["project"], self.assets)
        if route == "preset/dialog":
            path = dialogs.ask("open")
            if path is None:
                return {"fallback": True}
            return self.open_path(path) if path else {"cancelled": True}
        if route == "preset/path":
            if body.get("path") not in self.settings["recent"]:
                raise ValueError("Preset não está na lista de recentes.")
            return self.open_path(body["path"])
        if route == "preset/upload":
            project, infos = proj.unpack(raw, self.assets)
            name = unquote(headers.get("X-Name", ""))
            if name:
                project["name"] = Path(name).stem
            return {"project": project, "assets": infos, "path": None}
        if route == "autosave":
            temp = self.autosave_path.with_suffix(".tmp")
            temp.write_bytes(proj.pack(body["project"], self.assets))
            os.replace(temp, self.autosave_path)
            return {}
        if route == "autosave/load":
            project, infos = proj.unpack(self.autosave_path.read_bytes(), self.assets)
            return {"project": project, "assets": infos, "path": None}
        if route == "settings":
            self.save_settings(body)
            return self.settings
        if route == "system-fonts":
            if self._fonts is None:
                self._fonts = system_fonts()
            return {"fonts": self._fonts}
        if route == "system-fonts/use":
            match = next((f for f in self._fonts or [] if f["path"] == body.get("path")), None)
            if not match:
                raise ValueError("Fonte não encontrada.")
            return self.assets.add(Path(match["path"]).read_bytes(), match["name"], "font")
        if route == "demo":
            project, infos = demo.build(body["name"], self.assets)
            return {"project": project, "assets": infos, "path": None}
        if route == "open-folder":
            open_folder(body.get("path", ""))
            return {}
        raise LookupError(route)


def open_folder(path):
    folder = Path(path)
    if not folder.is_dir():
        raise ValueError("Pasta não encontrada.")
    if os.name == "nt":
        os.startfile(str(folder))  # só abre diretórios (verificado acima)
    else:
        opener = "open" if sys.platform == "darwin" else "xdg-open"
        try:
            subprocess.Popen([opener, str(folder)])
        except OSError:
            raise ValueError("Não consegui abrir a pasta neste sistema.") from None


def make_handler(app: App):
    web = resource_dir() / "web"
    fonts = resource_dir() / "fonts"

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *args):
            pass

        def send(self, status, data, content_type="application/json", extra=None):
            if isinstance(data, (dict, list)):
                data = json.dumps(data, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            for key, value in (extra or {}).items():
                self.send_header(key, value)
            self.end_headers()
            self.wfile.write(data)

        def local_host(self):
            host = (self.headers.get("Host") or "").split(":")[0]
            return host in ("127.0.0.1", "localhost")

        def authorized(self, query):
            given = self.headers.get("X-Token") or query.get("token", [""])[0]
            return self.local_host() and secrets.compare_digest(
                given.encode(), app.token.encode())

        def do_GET(self):
            url = urlparse(self.path)
            query = parse_qs(url.query)
            try:
                if not self.local_host():
                    return self.send(403, {"error": "negado"})
                if url.path == "/":
                    return self.static(web, "index.html")
                if url.path.startswith("/static/"):
                    return self.static(web, url.path[8:])
                if url.path.startswith("/fonts/"):
                    return self.static(fonts, url.path[7:])
                if not self.authorized(query):
                    return self.send(403, {"error": "negado"})
                if url.path == "/api/state":
                    return self.send(200, app.state())
                if url.path.startswith("/api/asset/"):
                    asset_id = url.path.rsplit("/", 1)[1]
                    size = max(32, min(4096, int(query.get("max", ["512"])[0])))
                    return self.send(200, app.asset_png(asset_id, size), "image/png")
                if url.path == "/api/alive":
                    return self.alive()
                return self.send(404, {"error": "não encontrado"})
            except (BrokenPipeError, ConnectionError):
                pass
            except ValueError as exc:
                self.send(400, {"error": str(exc)})

        def do_POST(self):
            url = urlparse(self.path)
            try:
                if not self.authorized(parse_qs(url.query)):
                    self.close_connection = True
                    return self.send(403, {"error": "negado"})
                length = int(self.headers.get("Content-Length") or 0)
                if length < 0 or length > MAX_BODY:
                    self.close_connection = True
                    return self.send(413, {"error": "Arquivo grande demais."})
                raw = self.rfile.read(length)
                is_json = (self.headers.get("Content-Type") or "").startswith("application/json")
                body = json.loads(raw) if is_json and raw else {}
                result = app.api(url.path[len("/api/"):], body, raw, self.headers)
                if isinstance(result, bytes):
                    return self.send(200, result, "application/octet-stream")
                return self.send(200, result)
            except (BrokenPipeError, ConnectionError):
                pass
            except LookupError:
                self.send(404, {"error": "não encontrado"})
            except ValueError as exc:
                self.send(400, {"error": str(exc)})
            except PermissionError:
                self.send(400, {"error": "Sem permissão para acessar esse local."})
            except MemoryError:
                self.send(500, {"error": "Faltou memória para essa imagem."})
            except Exception as exc:
                traceback.print_exc()
                self.send(500, {"error": f"Erro inesperado: {exc}"})

        def static(self, root, name):
            path = (root / unquote(name)).resolve()
            if root.resolve() not in path.parents or not path.is_file():
                return self.send(404, {"error": "não encontrado"})
            kind = {".js": "text/javascript", ".css": "text/css", ".html": "text/html",
                    ".svg": "image/svg+xml", ".otf": "font/otf", ".ttf": "font/ttf"}.get(
                path.suffix) or mimetypes.guess_type(path.name)[0] or "application/octet-stream"
            if kind.startswith("text/"):
                kind += "; charset=utf-8"
            return self.send(200, path.read_bytes(), kind)

        def alive(self):
            """Conexão aberta enquanto a janela existir; quando fecha, o app encerra."""
            self.close_connection = True
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            with app.lock:
                app.clients += 1
                app.ever_connected = True
            try:
                while True:
                    self.wfile.write(b": ok\n\n")
                    self.wfile.flush()
                    time.sleep(1)
            except OSError:
                pass
            finally:
                with app.lock:
                    app.clients -= 1
                    app.idle_since = time.monotonic()

    return Handler


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False


def start(app: App, port=0) -> Server:
    server = Server(("127.0.0.1", port), make_handler(app))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server
