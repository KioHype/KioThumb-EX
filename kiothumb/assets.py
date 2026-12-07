"""Imagens e fontes carregadas na sessão, identificadas pelo conteúdo."""
import hashlib
import io
import os
import threading
from pathlib import Path

import numpy as np
from PIL import Image, ImageFont, ImageOps

from .paths import resource_dir

Image.MAX_IMAGE_PIXELS = 120_000_000

BUILTIN_FONTS = {
    "arial-bold": ("Arial Bold", None, None),
    "anton": ("Anton", "Anton-Regular.ttf", None),
    "archivo": ("Archivo Black", "ArchivoBlack-Regular.ttf", None),
    "montserrat-black": ("Montserrat Black", "Montserrat.ttf", "Black"),
    "montserrat-bold": ("Montserrat Bold", "Montserrat.ttf", "Bold"),
    "poppins": ("Poppins Bold", "Poppins-Bold.ttf", None),
    "inter-black": ("Inter Black", "Inter-Black.otf", None),
    "inter": ("Inter Medium", "Inter-Medium.otf", None),
}


class AssetStore:
    def __init__(self):
        self._items = {}
        self._lock = threading.RLock()

    def add(self, data: bytes, name: str, kind: str = "image") -> dict:
        asset_id = hashlib.sha1(data).hexdigest()[:20]
        with self._lock:
            if asset_id not in self._items:
                item = {"id": asset_id, "name": name, "kind": kind, "data": data}
                if kind == "image":
                    try:
                        with Image.open(io.BytesIO(data)) as img:
                            img = ImageOps.exif_transpose(img)
                            item["w"], item["h"] = img.size
                    except Exception as exc:
                        raise ValueError(f"Não consegui abrir a imagem: {name}") from exc
                else:
                    try:
                        ImageFont.truetype(io.BytesIO(data), 20)
                    except Exception as exc:
                        raise ValueError(f"Arquivo de fonte inválido: {name}") from exc
                self._items[asset_id] = item
            return self.info(asset_id)

    def has(self, asset_id) -> bool:
        return asset_id in self._items

    def item(self, asset_id) -> dict:
        try:
            return self._items[asset_id]
        except KeyError:
            raise ValueError("Uma imagem do projeto não foi encontrada.") from None

    def info(self, asset_id) -> dict:
        item = self.item(asset_id)
        return {k: item[k] for k in ("id", "name", "kind", "w", "h") if k in item}

    def pixels(self, asset_id) -> np.ndarray:
        """RGBA uint8 já com a orientação EXIF aplicada (com cache pequeno)."""
        item = self.item(asset_id)
        with self._lock:
            arr = item.get("pixels")
            if arr is None:
                with Image.open(io.BytesIO(item["data"])) as img:
                    img = ImageOps.exif_transpose(img)
                    if img.mode.startswith("I;16"):
                        img = Image.fromarray((np.asarray(img) >> 8).astype(np.uint8))
                    arr = np.asarray(img.convert("RGBA")).copy()
                self._trim_pixel_cache(arr.nbytes)
                item["pixels"] = arr
            item["used"] = self._tick()
            return arr

    _counter = 0

    def _tick(self):
        AssetStore._counter += 1
        return AssetStore._counter

    def _trim_pixel_cache(self, incoming, limit=600 * 1024 * 1024):
        cached = [i for i in self._items.values() if i.get("pixels") is not None]
        total = incoming + sum(i["pixels"].nbytes for i in cached)
        for item in sorted(cached, key=lambda i: i.get("used", 0)):
            if total <= limit:
                break
            total -= item["pixels"].nbytes
            item["pixels"] = None

    def font(self, font_id: str, size: int) -> ImageFont.FreeTypeFont:
        size = max(4, int(size))
        if font_id and font_id.startswith("asset:") and self.has(font_id[6:]):
            return ImageFont.truetype(io.BytesIO(self.item(font_id[6:])["data"]), size)
        _, filename, variation = BUILTIN_FONTS.get(font_id, BUILTIN_FONTS["arial-bold"])
        if filename is None:
            return ImageFont.truetype(arial_bold_path(), size)
        font = ImageFont.truetype(str(resource_dir() / "fonts" / filename), size)
        if variation:
            try:
                font.set_variation_by_name(variation)
            except (OSError, ValueError):
                pass
        return font


def arial_bold_path() -> str:
    """Arial Bold do próprio computador; se não existir, a Liberation Sans Bold
    (mesmas medidas do Arial, licença livre) que acompanha o programa."""
    windir = os.environ.get("WINDIR", r"C:\Windows")
    candidates = [Path(windir) / "Fonts" / "arialbd.ttf",
                  Path("/System/Library/Fonts/Supplemental/Arial Bold.ttf"),
                  Path("/Library/Fonts/Arial Bold.ttf"),
                  Path("/usr/share/fonts/truetype/msttcorefonts/Arial_Bold.ttf")]
    for path in candidates:
        if path.is_file():
            return str(path)
    return str(resource_dir() / "fonts" / "LiberationSans-Bold.ttf")


def system_fonts() -> list:
    """Fontes instaladas no computador (principalmente Windows)."""
    folders = []
    if os.name == "nt":
        folders.append(Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts")
        local = os.environ.get("LOCALAPPDATA")
        if local:
            folders.append(Path(local) / "Microsoft" / "Windows" / "Fonts")
    else:
        folders += [Path("/usr/share/fonts"), Path.home() / ".fonts",
                    Path("/Library/Fonts")]
    found = {}
    for folder in folders:
        if not folder.exists():
            continue
        for path in folder.rglob("*"):
            if path.suffix.lower() not in (".ttf", ".otf"):
                continue
            try:
                family, style = ImageFont.truetype(str(path), 12).getname()
            except Exception:
                continue
            label = family if style in ("Regular", None) else f"{family} {style}"
            found.setdefault(label, str(path))
    return [{"name": n, "path": p} for n, p in sorted(found.items(), key=lambda kv: kv[0].lower())]
