"""Formato do projeto, variações e preset (.kiothumb)."""
import copy
import io
import json
import math
import zipfile

PRESET_EXT = ".kiothumb"
FORMAT_VERSION = 1
POSITION_KEYS = ("x", "y", "sx", "sy", "rot", "visible", "anchor")
ANCHORS = ("center", "left", "right")

DEFAULT_ADJUST = {"exposure": 0, "brightness": 0, "contrast": 0,
                  "saturation": 0, "sharpness": 0}
DEFAULT_STROKE = {"on": False, "color": "#ffffff", "width": 12, "position": "outside",
                  "opacity": 100, "blend": "normal", "corners": "sharp"}
DEFAULT_SHADOW = {"on": False, "color": "#000000", "blur": 24, "dx": 12, "dy": 16,
                  "opacity": 70, "blend": "normal", "withStroke": False}
DEFAULT_GRADIENT = {"angle": 90, "stops": [
    {"pos": 0, "color": "#fff1c9", "alpha": 100}, {"pos": 100, "color": "#e7b48c", "alpha": 100}]}


def normalize_gradient(value):
    g = value if isinstance(value, dict) else {}
    stops = []
    for s in g.get("stops") or []:
        if isinstance(s, dict):
            stops.append({"pos": _num(s.get("pos"), 0, 0, 100),
                          "color": str(s.get("color") or "#ffffff")[:7],
                          "alpha": _num(s.get("alpha"), 100, 0, 100)})
    if len(stops) < 2:
        return copy.deepcopy(DEFAULT_GRADIENT)
    return {"angle": _num(g.get("angle"), 90), "stops": sorted(stops, key=lambda s: s["pos"])}


def _num(value, default, low=None, high=None):
    try:
        value = float(value)
    except (TypeError, ValueError):
        return default
    if not math.isfinite(value):
        return default
    if low is not None:
        value = max(low, value)
    if high is not None:
        value = min(high, value)
    return value


def normalize(project: dict) -> dict:
    """Preenche campos que faltam e limita valores, sem alterar o original."""
    p = copy.deepcopy(project) if isinstance(project, dict) else {}
    p["version"] = FORMAT_VERSION
    p.setdefault("name", "Meu projeto")
    canvas = p.setdefault("canvas", {})
    canvas["w"] = int(_num(canvas.get("w"), 3840, 16, 8192))
    canvas["h"] = int(_num(canvas.get("h"), 2160, 16, 8192))
    canvas.setdefault("bg", None)
    p["adjust"] = {**DEFAULT_ADJUST, **(p.get("adjust") or {})}

    layers = []
    for layer in p.get("layers") or []:
        layer.setdefault("type", "image")
        layer.setdefault("name", "Camada")
        layer.setdefault("visible", True)
        layer.setdefault("locked", False)
        layer.setdefault("flip", False)
        layer.setdefault("blend", "normal")
        layer["x"] = _num(layer.get("x"), canvas["w"] / 2, -100000, 100000)
        layer["y"] = _num(layer.get("y"), canvas["h"] / 2, -100000, 100000)
        layer["sx"] = _num(layer.get("sx"), 1.0, 0.002, 200)
        layer["sy"] = _num(layer.get("sy"), 1.0, 0.002, 200)
        layer["rot"] = _num(layer.get("rot"), 0.0)
        layer["opacity"] = _num(layer.get("opacity"), 100, 0, 100)
        layer["adjust"] = {**DEFAULT_ADJUST, **(layer.get("adjust") or {})}
        layer["stroke"] = {**DEFAULT_STROKE, **(layer.get("stroke") or {})}
        layer["shadow"] = {**DEFAULT_SHADOW, **(layer.get("shadow") or {})}
        layer["cuts"] = layer.get("cuts") or []
        layer["gradient"] = normalize_gradient(layer.get("gradient"))
        if layer["type"] == "gradient":
            layer["cuts"] = []
        if layer["type"] == "text":
            layer["text"] = str(layer.get("text", "{n}"))[:400]
            layer["fill"] = "gradient" if layer.get("fill") == "gradient" else "solid"
            layer.setdefault("font", "arial-bold")
            layer.setdefault("color", "#ffffff")
            layer.setdefault("align", "center")
            if layer.get("anchor") not in ANCHORS:
                layer["anchor"] = "center"
            layer["size"] = _num(layer.get("size"), 400, 4, 4000)
            numbering = layer.get("numbering") or {}
            layer["numbering"] = {
                "start": int(_num(numbering.get("start"), 1, -999999, 999999)),
                "step": int(_num(numbering.get("step"), 1, -9999, 9999)),
                "pad": int(_num(numbering.get("pad"), 1, 1, 8)),
            }
        elif layer["type"] == "image":
            layer.setdefault("slot", False)
        layers.append(layer)
    p["layers"] = layers

    variations = p.get("variations") or []
    if not variations:
        variations = [{"id": "base", "name": "Posição 1", "overrides": {}}]
    for variation in variations:
        variation.setdefault("overrides", {})
    variations[0]["overrides"] = {}
    p["variations"] = variations

    batch = p.get("batch") or {}
    batch.setdefault("items", [])
    batch.setdefault("fit", "cover")
    p["batch"] = batch

    export = p.get("export") or {}
    export["count"] = int(_num(export.get("count"), 1, 1, 999))
    export.setdefault("format", "png")
    export["quality"] = int(_num(export.get("quality"), 95, 40, 100))
    export["width"] = int(_num(export.get("width"), 0, 0, 8192))
    export.setdefault("perImageSize", False)
    export.setdefault("pattern", "thumb_{n}")
    p["export"] = export
    return p


def format_number(numbering: dict, index: int) -> str:
    value = numbering["start"] + index * numbering["step"]
    sign = "-" if value < 0 else ""
    return sign + str(abs(value)).zfill(numbering["pad"])


def resolve_item(project: dict, index: int, assets) -> dict:
    """Projeto "achatado" da imagem número `index` (começando em 0)."""
    p = normalize(project)
    variations = p["variations"]
    variation = variations[index % len(variations)]
    batch = p["batch"]["items"]
    batch_item = batch[index % len(batch)] if batch else None

    layers = []
    first_number = None
    for layer in p["layers"]:
        override = variation["overrides"].get(layer.get("id"), {})
        layer.update({k: v for k, v in override.items() if k in POSITION_KEYS})
        if layer["type"] == "text":
            if "{n}" in layer["text"]:
                number = format_number(layer["numbering"], index)
                layer["text"] = layer["text"].replace("{n}", number)
                if first_number is None:
                    first_number = number
        elif layer.get("slot") and batch_item and assets.has(batch_item["asset"]):
            layer["source"] = batch_item["asset"]
        layers.append(layer)

    canvas = dict(p["canvas"])
    adjust = p["adjust"]
    slot = next((l for l in layers if l["type"] == "image" and l.get("slot")), None)
    if p["export"]["perImageSize"] and slot and slot.get("source"):
        info = assets.info(slot["source"])
        new_w, new_h = info["w"], info["h"]
        k = min(new_w / canvas["w"], new_h / canvas["h"])
        for layer in layers:
            layer["x"] *= new_w / canvas["w"]
            layer["y"] *= new_h / canvas["h"]
            if layer is slot:
                layer.update(x=new_w / 2, y=new_h / 2, sx=1.0, sy=1.0, rot=0.0,
                             asset=slot["source"])
                layer.pop("source")
            elif layer["type"] == "gradient":
                layer["sx"] *= new_w / canvas["w"]
                layer["sy"] *= new_h / canvas["h"]
            else:
                layer["sx"] *= k
                layer["sy"] *= k
            layer["stroke"]["width"] *= k
            for key in ("blur", "dx", "dy"):
                layer["shadow"][key] *= k
        canvas.update(w=new_w, h=new_h)

    return {"canvas": canvas, "layers": layers, "adjust": adjust,
            "number": first_number,
            "batch_name": batch_item["name"] if batch_item else None,
            "batch_fit": p["batch"]["fit"],
            "variation": index % len(variations)}


def referenced_assets(project: dict) -> set:
    ids = set()
    for layer in project.get("layers", []):
        if layer.get("asset"):
            ids.add(layer["asset"])
        font = layer.get("font", "")
        if font.startswith("asset:"):
            ids.add(font[6:])
    for item in project.get("batch", {}).get("items", []):
        ids.add(item["asset"])
    return ids


def pack(project: dict, assets) -> bytes:
    """Gera o arquivo .kiothumb: um zip com o projeto e todas as imagens."""
    project = normalize(project)
    manifest = []
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as zf:
        for asset_id in sorted(referenced_assets(project)):
            if not assets.has(asset_id):
                continue
            item = assets.item(asset_id)
            manifest.append({"id": asset_id, "name": item["name"], "kind": item["kind"]})
            zf.writestr(f"assets/{asset_id}", item["data"], zipfile.ZIP_STORED)
        zf.writestr("project.json",
                    json.dumps({"project": project, "assets": manifest},
                               ensure_ascii=False, indent=1),
                    zipfile.ZIP_DEFLATED)
    return buffer.getvalue()


def unpack(data: bytes, assets):
    """Lê um .kiothumb. Retorna (projeto, lista de informações dos assets)."""
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            if sum(i.file_size for i in zf.infolist()) > 1_500_000_000:
                raise ValueError("Preset grande demais.")
            payload = json.loads(zf.read("project.json").decode("utf-8"))
            infos = []
            for entry in payload.get("assets", []):
                info = assets.add(zf.read(f"assets/{entry['id']}"), entry["name"],
                                  entry.get("kind", "image"))
                infos.append(info)
    except (zipfile.BadZipFile, KeyError, json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise ValueError("Este arquivo não é um preset válido do KioThumb-EX.") from exc
    return normalize(payload["project"]), infos
