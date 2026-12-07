"""Geração em lote."""
import re
import threading
import traceback
from pathlib import Path

from PIL import Image

from .project import normalize, resolve_item
from .render import hex_rgb

INVALID = re.compile(r'[<>:"/\\|?*\x00-\x1f]')
RESERVED = re.compile(r"^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$", re.IGNORECASE)


def safe_filename(name: str) -> str:
    name = INVALID.sub("_", name).strip(" .")[:150]
    if not name or RESERVED.match(name):
        name = "_" + name
    return name


def file_stem(pattern, index, count, number, batch_name):
    pattern = pattern.strip() or "thumb_{n}"
    original = Path(batch_name).stem if batch_name else "imagem"
    position = str(index + 1).zfill(len(str(count)))
    stem = (pattern.replace("{n}", number if number is not None else position)
            .replace("{i}", position)
            .replace("{nome}", original))
    if count > 1 and not any(t in pattern for t in ("{n}", "{i}", "{nome}")):
        stem += "_" + position
    return safe_filename(stem)


def unique_path(folder: Path, stem: str, ext: str) -> Path:
    """Nunca sobrescreve um arquivo que já existe."""
    path = folder / f"{stem}{ext}"
    copy = 2
    while path.exists():
        path = folder / f"{stem} ({copy}){ext}"
        copy += 1
    return path


def save_image(pixels, path: Path, fmt: str, quality: int, background):
    image = Image.fromarray(pixels, "RGBA")
    if fmt == "jpg":
        flat = Image.new("RGB", image.size, hex_rgb(background or "#000000"))
        flat.paste(image, mask=image.getchannel("A"))
        flat.save(path, "JPEG", quality=quality, subsampling=0 if quality >= 90 else 2,
                  optimize=True)
    else:
        if image.getchannel("A").getextrema()[0] == 255:
            image = image.convert("RGB")
        image.save(path, "PNG", compress_level=6)


class ExportJob:
    def __init__(self, renderer, project, folder):
        self.renderer = renderer
        self.project = normalize(project)
        self.folder = Path(folder).expanduser()
        self.total = self.project["export"]["count"]
        self.done = 0
        self.files = []
        self.error = None
        self.finished = False
        self.cancelled = False
        self._cancel = threading.Event()

    def start(self):
        threading.Thread(target=self.run, daemon=True).start()
        return self

    def cancel(self):
        self._cancel.set()

    def run(self):
        try:
            options = self.project["export"]
            fmt = "jpg" if options["format"] == "jpg" else "png"
            self.folder.mkdir(parents=True, exist_ok=True)
            for index in range(self.total):
                if self._cancel.is_set():
                    self.cancelled = True
                    break
                width = options["width"] or None
                if options["perImageSize"] and self.project["batch"]["items"]:
                    width = None
                pixels, meta = self.renderer.render(self.project, index, width=width)
                item = resolve_item(self.project, index, self.renderer.assets)
                stem = file_stem(options["pattern"], index, self.total,
                                 meta["number"], meta["batchName"])
                path = unique_path(self.folder, stem, "." + fmt)
                save_image(pixels, path, fmt, options["quality"], item["canvas"].get("bg"))
                self.files.append(str(path))
                self.done = index + 1
        except PermissionError:
            self.error = "Sem permissão para salvar nessa pasta. Escolha outra."
        except MemoryError:
            self.error = "Faltou memória. Tente uma resolução final menor."
        except Exception as exc:  # mostrado na interface
            traceback.print_exc()
            self.error = str(exc) or exc.__class__.__name__
        finally:
            self.finished = True

    def status(self):
        return {"total": self.total, "done": self.done, "files": self.files,
                "error": self.error, "finished": self.finished,
                "cancelled": self.cancelled, "folder": str(self.folder)}
