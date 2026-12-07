"""Motor de renderização. O preview e a exportação usam exatamente este código."""
import json
import math
import threading
from collections import OrderedDict

import cv2
import numpy as np
from PIL import Image, ImageDraw

from . import blend
from .project import resolve_item

MAX_SPRITE_PIXELS = 40_000_000
TEXT_REFERENCE = 256


class LRU:
    def __init__(self, limit_bytes):
        self.limit = limit_bytes
        self.size = 0
        self.data = OrderedDict()

    def get(self, key):
        if key in self.data:
            self.data.move_to_end(key)
            return self.data[key][0]
        return None

    def put(self, key, value, size):
        if size > self.limit:
            return value
        if key in self.data:
            self.size -= self.data.pop(key)[1]
        self.data[key] = (value, size)
        self.size += size
        while self.size > self.limit:
            _, (_, removed) = self.data.popitem(last=False)
            self.size -= removed
        return value


def hex_rgb(value, default=(255, 255, 255)):
    try:
        value = value.lstrip("#")
        return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))
    except (ValueError, AttributeError, IndexError):
        return default


# ---------------------------------------------------------------- degradê

def gradient_array(w, h, spec):
    """Degradê linear com várias cores. Retorna RGBA float32 (h, w, 4), sem pré-multiplicar.
    O ângulo segue o CSS: 90 = esquerda para direita, 180 = de cima para baixo."""
    big = max(w, h)
    k = 1.0 if big <= 1500 else 1500 / big      # degradê é suave: calcula pequeno e amplia
    gw, gh = max(2, round(w * k)), max(2, round(h * k))
    stops = sorted(spec["stops"], key=lambda s: s["pos"])
    pos = np.array([s["pos"] / 100.0 for s in stops], np.float64)
    cols = np.array([[c / 255.0 for c in hex_rgb(s["color"])] + [s["alpha"] / 100.0]
                     for s in stops], np.float32)
    angle = math.radians(float(spec.get("angle", 90)))
    dx, dy = math.sin(angle), -math.cos(angle)
    ys, xs = np.mgrid[0:gh, 0:gw].astype(np.float32)
    extent = max(abs(gw * dx) + abs(gh * dy), 1e-6)
    t = np.clip(((xs - (gw - 1) / 2) * dx + (ys - (gh - 1) / 2) * dy) / extent + 0.5, 0, 1).ravel()
    out = np.empty((gh * gw, 4), np.float32)
    for channel in range(4):
        out[:, channel] = np.interp(t, pos, cols[:, channel])
    out = out.reshape(gh, gw, 4)
    if (gw, gh) != (w, h):
        out = cv2.resize(out, (w, h), interpolation=cv2.INTER_LINEAR)
    return out


def gradient_premul(w, h, spec, dither=False):
    out = gradient_array(w, h, spec)
    if dither:      # ruído mínimo evita faixas visíveis em degradês suaves de 8 bits
        noise = (np.random.default_rng(7).random((h, w, 1), dtype=np.float32) - 0.5) / 255.0
        out[..., :3] = np.clip(out[..., :3] + noise, 0, 1)
    out[..., :3] *= out[..., 3:4]
    return out


# ---------------------------------------------------------------- recorte

def cut_mask(cuts, width, height):
    """Máscara float 0..1 resultante de todos os recortes (pontos normalizados)."""
    mask = np.ones((height, width), np.float32)
    aa = 2 if width * height <= 6_000_000 else 1
    for cut in cuts:
        points = cut.get("points") or []
        if len(points) < 3:
            continue
        img = Image.new("L", (width * aa, height * aa), 0)
        ImageDraw.Draw(img).polygon(
            [(u * width * aa, v * height * aa) for u, v in points], fill=255)
        poly = np.asarray(img, np.float32) / 255.0
        if aa > 1:
            poly = cv2.resize(poly, (width, height), interpolation=cv2.INTER_AREA)
        feather = float(cut.get("feather") or 0)
        if feather > 0:
            sigma = feather / 1000.0 * max(width, height)
            poly = cv2.GaussianBlur(poly, (0, 0), sigma, borderType=cv2.BORDER_REPLICATE)
        mask *= poly if cut.get("mode") == "keep" else 1.0 - poly
    return mask


def cut_box(cuts, width, height):
    """Caixa (u0, v0, u1, v1) do que sobra depois do recorte."""
    if not cuts:
        return (0.0, 0.0, 1.0, 1.0)
    scale = min(1.0, 1024 / max(width, height))
    w, h = max(1, round(width * scale)), max(1, round(height * scale))
    mask = cut_mask(cuts, w, h)
    ys, xs = np.nonzero(mask > 0.01)
    if len(xs) == 0:
        return (0.0, 0.0, 1.0, 1.0)
    return (float(xs.min()) / w, float(ys.min()) / h,
            float(xs.max() + 1) / w, float(ys.max() + 1) / h)


# ---------------------------------------------------------------- ajustes

def is_neutral(adjust):
    return not any(adjust.get(k) for k in
                   ("exposure", "brightness", "contrast", "saturation", "sharpness"))


def apply_adjust(rgb, adjust, detail_scale=1.0, alpha=None):
    """Aplica ajustes de cor em um array float32 RGB (sem pré-multiplicação)."""
    sharp = float(adjust.get("sharpness", 0)) / 100.0
    if sharp:
        sigma = max(0.35, 1.3 * detail_scale)
        if alpha is None:
            soft = cv2.GaussianBlur(rgb, (0, 0), sigma, borderType=cv2.BORDER_REPLICATE)
        else:
            weight = cv2.GaussianBlur(alpha, (0, 0), sigma)
            soft = cv2.GaussianBlur(rgb * alpha[..., None], (0, 0), sigma)
            soft = np.where(weight[..., None] > 1e-4,
                            soft / np.maximum(weight[..., None], 1e-4), rgb)
        if sharp > 0:
            rgb = rgb + (rgb - soft) * (sharp * 1.8)
        else:
            rgb = rgb + (soft - rgb) * min(1.0, -sharp)
    exposure = float(adjust.get("exposure", 0)) / 100.0
    if exposure:
        rgb = rgb * np.float32(2.0 ** (exposure * 1.5))
    brightness = float(adjust.get("brightness", 0)) / 100.0
    if brightness:
        rgb = rgb + np.float32(brightness * 0.4)
    contrast = float(adjust.get("contrast", 0)) / 100.0
    if contrast:
        rgb = (rgb - 0.5) * np.float32(1 + contrast) + 0.5
    saturation = float(adjust.get("saturation", 0)) / 100.0
    if saturation:
        rgb = np.clip(rgb, 0, 1)
        lum = (0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2])[..., None]
        rgb = lum + (rgb - lum) * np.float32(1 + saturation)
    return np.clip(rgb, 0, 1).astype(np.float32)


# ---------------------------------------------------------------- efeitos

def dilate_alpha(alpha, radius):
    """Expande a silhueta em `radius` pixels com borda suave."""
    if radius <= 0 or not np.any(alpha >= 0.5):
        return alpha
    factor = 2 if alpha.size <= 5_000_000 else 1
    work = alpha
    if factor > 1:
        work = cv2.resize(alpha, None, fx=factor, fy=factor, interpolation=cv2.INTER_LINEAR)
    outside = (work < 0.5).astype(np.uint8)
    dist = cv2.distanceTransform(outside, cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
    grown = np.clip(radius * factor + 1.0 - dist, 0, 1).astype(np.float32)
    if factor > 1:
        grown = cv2.resize(grown, (alpha.shape[1], alpha.shape[0]), interpolation=cv2.INTER_AREA)
    return np.maximum(grown, alpha)


def inner_ring(alpha, radius):
    if radius <= 0:
        return np.zeros_like(alpha)
    inside = (alpha >= 0.5).astype(np.uint8)
    inside = cv2.copyMakeBorder(inside, 1, 1, 1, 1, cv2.BORDER_CONSTANT, value=0)
    dist = cv2.distanceTransform(inside, cv2.DIST_L2, cv2.DIST_MASK_PRECISE)[1:-1, 1:-1]
    return (np.clip(radius + 1.0 - dist, 0, 1) * alpha).astype(np.float32)


def blur_alpha(alpha, sigma):
    if sigma <= 0.05:
        return alpha
    if sigma <= 8:
        return cv2.GaussianBlur(alpha, (0, 0), sigma, borderType=cv2.BORDER_CONSTANT)
    # Desfoques grandes: reduzir, desfocar e ampliar é muito mais rápido.
    shrink = sigma / 5.0
    h, w = alpha.shape
    small = cv2.resize(alpha, (max(1, round(w / shrink)), max(1, round(h / shrink))),
                       interpolation=cv2.INTER_AREA)
    small = cv2.GaussianBlur(small, (0, 0), 5.0, borderType=cv2.BORDER_CONSTANT)
    return cv2.resize(small, (w, h), interpolation=cv2.INTER_LINEAR)


def tinted(alpha, color):
    rgb = np.array(hex_rgb(color), np.float32) / 255.0
    out = np.empty(alpha.shape + (4,), np.float32)
    out[..., :3] = rgb * alpha[..., None]
    out[..., 3] = alpha
    return out


def over(top, bottom):
    return top + bottom * (1 - top[..., 3:4])


# ---------------------------------------------------------------- renderer

class Renderer:
    def __init__(self, assets):
        self.assets = assets
        self.lock = threading.RLock()
        self.sources = LRU(500 * 1024 * 1024)
        self.sprites = LRU(500 * 1024 * 1024)

    # ----- fontes das camadas

    def _text_lines(self, layer, font_size):
        font = self.assets.font(layer["font"], font_size)
        spacing = font_size * 0.08
        probe = ImageDraw.Draw(Image.new("L", (1, 1)))
        text = layer["text"] if layer["text"].strip() else " "
        box = probe.multiline_textbbox((0, 0), text, font=font, spacing=spacing,
                                       align=layer["align"])
        return font, text, spacing, box

    def natural_size(self, layer, batch_fit="cover"):
        """Tamanho da camada em pixels do projeto com escala 1 (já recortada)."""
        if layer["type"] == "text":
            _, _, _, box = self._text_lines(layer, TEXT_REFERENCE)
            k = layer["size"] / TEXT_REFERENCE
            return (max(1.0, (box[2] - box[0]) * k), max(1.0, (box[3] - box[1]) * k))
        if layer["type"] == "gradient":
            return (1000.0, 1000.0)
        info = self.assets.info(layer["asset"])
        u0, v0, u1, v1 = cut_box(layer["cuts"], info["w"], info["h"])
        return (max(1.0, info["w"] * (u1 - u0)), max(1.0, info["h"] * (v1 - v0)))

    def _image_source(self, layer, batch_fit):
        """Pixels RGBA uint8 da camada, já encaixados (lote) e recortados."""
        base = self.assets.info(layer["asset"])
        source_id = layer.get("source") or layer["asset"]
        key = (source_id, base["w"], base["h"], batch_fit, json.dumps(layer["cuts"]))
        cached = self.sources.get(key)
        if cached is not None:
            return cached
        pixels = self.assets.pixels(source_id)
        if source_id != layer["asset"]:
            pixels = fit_to_aspect(pixels, base["w"] / base["h"], batch_fit)
        if layer["cuts"]:
            h, w = pixels.shape[:2]
            mask = cut_mask(layer["cuts"], w, h)
            u0, v0, u1, v1 = cut_box(layer["cuts"], base["w"], base["h"])
            x0, y0 = int(math.floor(u0 * w)), int(math.floor(v0 * h))
            x1, y1 = max(x0 + 1, int(math.ceil(u1 * w))), max(y0 + 1, int(math.ceil(v1 * h)))
            pixels = pixels[y0:y1, x0:x1].copy()
            pixels[..., 3] = np.round(pixels[..., 3] * mask[y0:y1, x0:x1]).astype(np.uint8)
        return self.sources.put(key, pixels, pixels.nbytes)

    def _text_source(self, layer, target_h, natural_h):
        quality = target_h / natural_h
        font_size = int(round(min(1800, max(8, layer["size"] * quality))))
        font, text, spacing, box = self._text_lines(layer, font_size)
        width, height = max(1, int(math.ceil(box[2] - box[0]))), max(1, int(math.ceil(box[3] - box[1])))
        mask = Image.new("L", (width, height), 0)
        ImageDraw.Draw(mask).multiline_text((-box[0], -box[1]), text, font=font, fill=255,
                                            spacing=spacing, align=layer["align"])
        out = np.empty((height, width, 4), np.uint8)
        if layer.get("fill") == "gradient":
            g = gradient_array(width, height, layer["gradient"])
            out[..., :3] = np.round(g[..., :3] * 255.0)
            out[..., 3] = np.round(np.asarray(mask, np.float32) * g[..., 3])
        else:
            out[..., :3] = hex_rgb(layer["color"])
            out[..., 3] = np.asarray(mask)
        return out

    # ----- sprite de uma camada

    def layer_parts(self, layer, scale, canvas_w, canvas_h, batch_fit):
        """Lista de (sprite, x, y, modo, opacidade) prontos para compor."""
        nat_w, nat_h = self.natural_size(layer, batch_fit)
        tw = max(1.0, nat_w * layer["sx"] * scale)
        th = max(1.0, nat_h * layer["sy"] * scale)
        rot = layer["rot"] % 360
        angle = math.radians(rot)
        cos, sin = math.cos(angle), math.sin(angle)
        stroke, shadow = layer["stroke"], layer["shadow"]
        stroke_w = stroke["width"] * scale if stroke["on"] else 0
        sigma = shadow["blur"] * scale / 2.0 if shadow["on"] else 0
        off_x = int(round(shadow["dx"] * scale)) if shadow["on"] else 0
        off_y = int(round(shadow["dy"] * scale)) if shadow["on"] else 0
        margin = int(math.ceil(stroke_w + sigma * 3 + 3))

        cx, cy = layer["x"] * scale, layer["y"] * scale
        if rot == 0:
            tw, th = float(max(1, round(tw))), float(max(1, round(th)))
            cx = round(cx - tw / 2) + tw / 2
            cy = round(cy - th / 2) + th / 2
        else:
            cx, cy = float(round(cx)), float(round(cy))

        half_w = (abs(tw * cos) + abs(th * sin)) / 2
        half_h = (abs(tw * sin) + abs(th * cos)) / 2
        full = [math.floor(cx - half_w) - margin, math.floor(cy - half_h) - margin,
                math.ceil(cx + half_w) + margin, math.ceil(cy + half_h) + margin]
        reach_x, reach_y = margin + abs(off_x) + 2, margin + abs(off_y) + 2
        roi = [max(full[0], -reach_x), max(full[1], -reach_y),
               min(full[2], canvas_w + reach_x), min(full[3], canvas_h + reach_y)]
        if roi[2] <= roi[0] or roi[3] <= roi[1]:
            return []
        clipped = roi != full
        origin = (int(round(cx - tw / 2)), int(round(cy - th / 2)))

        signature = {k: layer.get(k) for k in
                     ("type", "asset", "source", "cuts", "adjust", "text", "font", "color",
                      "align", "size", "flip", "stroke", "shadow", "opacity", "blend",
                      "fill", "gradient")}
        key = (json.dumps(signature, sort_keys=True), batch_fit, round(scale, 6),
               round(tw, 3), round(th, 3), round(rot, 3),
               (cx, cy, canvas_w, canvas_h) if clipped else None)
        cached = self.sprites.get(key)
        if cached is None:
            parts = self._build_parts(layer, batch_fit, scale, tw, th, cos, sin,
                                      cx, cy, roi, nat_h, stroke_w, sigma, off_x, off_y)
            relative = [(s, x - origin[0], y - origin[1], m, o) for s, x, y, m, o in parts]
            size = sum(p[0].nbytes for p in relative)
            cached = self.sprites.put(key, relative, size)
        return [(s, x + origin[0], y + origin[1], m, o) for s, x, y, m, o in cached]

    def _build_parts(self, layer, batch_fit, scale, tw, th, cos, sin, cx, cy, roi,
                     nat_h, stroke_w, sigma, off_x, off_y):
        shrink = min(1.0, math.sqrt(MAX_SPRITE_PIXELS / (tw * th)))
        pw, ph = max(1, int(round(tw * shrink))), max(1, int(round(th * shrink)))
        if layer["type"] == "gradient":
            premul = gradient_premul(pw, ph, layer["gradient"], dither=True)
        else:
            if layer["type"] == "text":
                pixels = self._text_source(layer, th, nat_h)
            else:
                pixels = self._image_source(layer, batch_fit)
            premul = pixels.astype(np.float32) / 255.0
            premul[..., :3] *= premul[..., 3:4]
            if (pw, ph) != (premul.shape[1], premul.shape[0]):
                shrinking = pw < premul.shape[1] and ph < premul.shape[0]
                premul = cv2.resize(premul, (pw, ph), interpolation=cv2.INTER_AREA
                                    if shrinking else cv2.INTER_CUBIC)
                premul = np.clip(premul, 0, 1)
                premul[..., :3] = np.minimum(premul[..., :3], premul[..., 3:4])

        if layer["type"] == "image" and not is_neutral(layer["adjust"]):
            alpha = premul[..., 3]
            straight = premul[..., :3] / np.maximum(alpha[..., None], 1e-5)
            straight = apply_adjust(np.clip(straight, 0, 1), layer["adjust"],
                                    detail_scale=scale, alpha=alpha)
            premul[..., :3] = straight * alpha[..., None]
        if layer["flip"]:
            premul = premul[:, ::-1]
        premul = np.ascontiguousarray(premul)

        # Transformação (contínua) do sprite para o canvas.
        ax, ay = tw / pw, th / ph
        matrix = np.array([[cos * ax, -sin * ay, 0], [sin * ax, cos * ay, 0]], np.float64)
        matrix[0, 2] = cx - (cos * tw / 2 - sin * th / 2)
        matrix[1, 2] = cy - (sin * tw / 2 + cos * th / 2)
        # Ajuste para a convenção do OpenCV (centro do pixel em coordenada inteira).
        matrix[0, 2] += (matrix[0, 0] + matrix[0, 1]) * 0.5 - 0.5 - roi[0]
        matrix[1, 2] += (matrix[1, 0] + matrix[1, 1]) * 0.5 - 0.5 - roi[1]
        size = (roi[2] - roi[0], roi[3] - roi[1])
        content = cv2.warpAffine(premul, matrix, size, flags=cv2.INTER_LINEAR,
                                 borderMode=cv2.BORDER_CONSTANT, borderValue=0)
        content = np.clip(content, 0, 1)

        opacity = layer["opacity"] / 100.0
        mode = layer["blend"]
        stroke, shadow = layer["stroke"], layer["shadow"]
        alpha = content[..., 3]
        silhouette = alpha
        parts = []
        body = [(content, roi[0], roi[1], mode, opacity)]

        if stroke["on"] and stroke_w > 0:
            stroke_op = stroke["opacity"] / 100.0
            smode = stroke["blend"]
            if stroke.get("position") == "inside":
                ring = tinted(inner_ring(alpha, stroke_w), stroke["color"])
                if mode == "normal" and smode == "normal":
                    merged = ring * stroke_op + content * (1 - ring[..., 3:4] * stroke_op)
                    merged[..., 3] = alpha
                    merged[..., :3] = np.minimum(merged[..., :3], alpha[..., None])
                    body = [(merged, roi[0], roi[1], mode, opacity)]
                else:
                    body.append((ring, roi[0], roi[1], smode, stroke_op * opacity))
            else:
                silhouette = dilate_alpha(alpha, stroke_w)
                if mode == "normal" and smode == "normal":
                    merged = over(content, tinted(silhouette, stroke["color"]) * stroke_op)
                    body = [(merged.astype(np.float32), roi[0], roi[1], mode, opacity)]
                else:
                    ring = tinted(np.clip(silhouette - alpha, 0, 1), stroke["color"])
                    body.insert(0, (ring, roi[0], roi[1], smode, stroke_op * opacity))

        if shadow["on"]:
            # A sombra sai só do número/imagem. O contorno só entra se a pessoa pedir.
            source = silhouette if shadow.get("withStroke") else alpha
            soft = np.clip(blur_alpha(source, sigma), 0, 1)
            parts.append((tinted(soft, shadow["color"]), roi[0] + off_x, roi[1] + off_y,
                          shadow["blend"], shadow["opacity"] / 100.0 * opacity))
        return parts + body

    # ----- imagem completa

    def render(self, project, index=0, width=None, max_side=None):
        """Renderiza a imagem `index`. Retorna (RGBA uint8, geometria)."""
        with self.lock:
            item = resolve_item(project, index, self.assets)
            canvas = item["canvas"]
            if width:
                scale = width / canvas["w"]
            elif max_side:
                scale = min(1.0, max_side / max(canvas["w"], canvas["h"]))
            else:
                scale = 1.0
            out_w = max(1, int(round(canvas["w"] * scale)))
            out_h = max(1, int(round(canvas["h"] * scale)))
            buffer = np.zeros((out_h, out_w, 4), np.float32)
            if canvas.get("bg"):
                buffer[..., :3] = np.array(hex_rgb(canvas["bg"]), np.float32) / 255.0
                buffer[..., 3] = 1.0

            geometry = {}
            for layer in item["layers"]:
                if layer["type"] == "image" and not self.assets.has(layer.get("asset")):
                    continue
                nat_w, nat_h = self.natural_size(layer, item["batch_fit"])
                geometry[layer["id"]] = {
                    "w": nat_w, "h": nat_h, "x": layer["x"], "y": layer["y"],
                    "sx": layer["sx"], "sy": layer["sy"], "rot": layer["rot"],
                    "visible": layer["visible"]}
                if not layer["visible"]:
                    continue
                for sprite, x, y, mode, opacity in self.layer_parts(
                        layer, scale, out_w, out_h, item["batch_fit"]):
                    blend.composite(buffer, sprite, x, y, mode, opacity)

            alpha = np.clip(buffer[..., 3], 0, 1)
            rgb = np.clip(buffer[..., :3] / np.maximum(alpha[..., None], 1e-5), 0, 1)
            if not is_neutral(item["adjust"]):
                rgb = apply_adjust(rgb, item["adjust"], detail_scale=scale,
                                   alpha=None if alpha.min() > 0.999 else alpha)
            out = np.empty((out_h, out_w, 4), np.uint8)
            out[..., :3] = (rgb * 255.0 + 0.5).astype(np.uint8)
            out[..., 3] = (alpha * 255.0 + 0.5).astype(np.uint8)
            meta = {"canvas": {"w": canvas["w"], "h": canvas["h"]}, "layers": geometry,
                    "number": item["number"], "variation": item["variation"],
                    "batchName": item["batch_name"]}
            return out, meta


def fit_to_aspect(pixels, aspect, mode):
    """Faz uma imagem do lote ocupar o mesmo formato da imagem original."""
    h, w = pixels.shape[:2]
    if abs(w / h - aspect) < 1e-3:
        return pixels
    wider = w / h > aspect
    if mode == "contain":
        new_w, new_h = (w, max(1, round(w / aspect))) if wider else (max(1, round(h * aspect)), h)
        out = np.zeros((new_h, new_w, 4), np.uint8)
        x, y = (new_w - w) // 2, (new_h - h) // 2
        out[y:y + h, x:x + w] = pixels
        return out
    new_w, new_h = (max(1, round(h * aspect)), h) if wider else (w, max(1, round(w / aspect)))
    x, y = (w - new_w) // 2, (h - new_h) // 2
    return pixels[y:y + new_h, x:x + new_w]
