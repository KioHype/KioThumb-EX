"""Modos de mesclagem seguindo a especificação W3C Compositing and Blending.

Convenção: cb = cor de baixo, cs = cor da camada, ambas float32 0..1 (H, W, 3),
sem alfa pré-multiplicado.
"""
import numpy as np

EPS = 1e-6


def _screen(cb, cs):
    return cb + cs - cb * cs


def _hard_light(cb, cs):
    return np.where(cs <= 0.5, cb * (2 * cs), _screen(cb, 2 * cs - 1))


def _soft_light(cb, cs):
    d = np.where(cb <= 0.25, ((16 * cb - 12) * cb + 4) * cb, np.sqrt(cb))
    return np.where(cs <= 0.5,
                    cb - (1 - 2 * cs) * cb * (1 - cb),
                    cb + (2 * cs - 1) * (d - cb))


def _color_dodge(cb, cs):
    out = np.minimum(1.0, cb / np.maximum(1 - cs, EPS))
    return np.where(cb <= 0, 0.0, out)


def _color_burn(cb, cs):
    out = 1 - np.minimum(1.0, (1 - cb) / np.maximum(cs, EPS))
    return np.where(cb >= 1, 1.0, out)


def _vivid_light(cb, cs):
    return np.where(cs <= 0.5, _color_burn(cb, 2 * cs), _color_dodge(cb, 2 * cs - 1))


def _lum(c):
    return (0.3 * c[..., 0] + 0.59 * c[..., 1] + 0.11 * c[..., 2])[..., None]


def _clip_color(c):
    lum = _lum(c)
    low = c.min(axis=-1, keepdims=True)
    high = c.max(axis=-1, keepdims=True)
    c = np.where(low < 0, lum + (c - lum) * lum / np.maximum(lum - low, EPS), c)
    return np.where(high > 1, lum + (c - lum) * (1 - lum) / np.maximum(high - lum, EPS), c)


def _set_lum(c, lum):
    return _clip_color(c + (lum - _lum(c)))


def _sat(c):
    return (c.max(axis=-1) - c.min(axis=-1))[..., None]


def _set_sat(c, sat):
    low = c.min(axis=-1, keepdims=True)
    span = c.max(axis=-1, keepdims=True) - low
    return np.where(span > EPS, (c - low) * sat / np.maximum(span, EPS), 0.0)


MODES = {
    "normal": lambda cb, cs: cs,
    "darken": np.minimum,
    "multiply": lambda cb, cs: cb * cs,
    "color-burn": _color_burn,
    "linear-burn": lambda cb, cs: np.clip(cb + cs - 1, 0, 1),
    "lighten": np.maximum,
    "screen": _screen,
    "color-dodge": _color_dodge,
    "add": lambda cb, cs: np.minimum(cb + cs, 1),
    "overlay": lambda cb, cs: _hard_light(cs, cb),
    "soft-light": _soft_light,
    "hard-light": _hard_light,
    "vivid-light": _vivid_light,
    "linear-light": lambda cb, cs: np.clip(cb + 2 * cs - 1, 0, 1),
    "pin-light": lambda cb, cs: np.where(
        cs <= 0.5, np.minimum(cb, 2 * cs), np.maximum(cb, 2 * cs - 1)),
    "difference": lambda cb, cs: np.abs(cb - cs),
    "exclusion": lambda cb, cs: cb + cs - 2 * cb * cs,
    "subtract": lambda cb, cs: np.clip(cb - cs, 0, 1),
    "divide": lambda cb, cs: np.clip(cb / np.maximum(cs, EPS), 0, 1),
    "hue": lambda cb, cs: _set_lum(_set_sat(cs, _sat(cb)), _lum(cb)),
    "saturation": lambda cb, cs: _set_lum(_set_sat(cb, _sat(cs)), _lum(cb)),
    "color": lambda cb, cs: _set_lum(cs, _lum(cb)),
    "luminosity": lambda cb, cs: _set_lum(cb, _lum(cs)),
}

# Processar em faixas evita picos enormes de memória em imagens 4K.
_BAND = 256


def composite(canvas, sprite, x, y, mode="normal", opacity=1.0):
    """Desenha `sprite` (RGBA pré-multiplicado) sobre `canvas` (idem), no lugar."""
    if opacity <= 0 or sprite is None:
        return
    ch, cw = canvas.shape[:2]
    sh, sw = sprite.shape[:2]
    x0, y0 = max(x, 0), max(y, 0)
    x1, y1 = min(x + sw, cw), min(y + sh, ch)
    if x1 <= x0 or y1 <= y0:
        return
    func = MODES.get(mode, MODES["normal"])
    for top in range(y0, y1, _BAND):
        bottom = min(top + _BAND, y1)
        dst = canvas[top:bottom, x0:x1]
        src = sprite[top - y:bottom - y, x0 - x:x1 - x] * np.float32(opacity)
        sa = src[..., 3:4]
        if mode == "normal" or mode not in MODES:
            dst *= (1 - sa)
            dst += src
            continue
        da = dst[..., 3:4]
        cs = np.clip(src[..., :3] / np.maximum(sa, EPS), 0, 1)
        cb = np.clip(dst[..., :3] / np.maximum(da, EPS), 0, 1)
        mixed = np.clip(func(cb, cs), 0, 1).astype(np.float32)
        color = src[..., :3] * (1 - da) + sa * da * mixed + dst[..., :3] * (1 - sa)
        alpha = sa + da * (1 - sa)
        dst[..., :3] = color
        dst[..., 3:4] = alpha
