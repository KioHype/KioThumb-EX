"""Projetos de exemplo usados pelo tutorial. As artes são geradas por código."""
import io
import random

from PIL import Image, ImageDraw, ImageFilter

from .project import normalize

W, H = 1920, 1080


def _png(image):
    buffer = io.BytesIO()
    image.save(buffer, "PNG")
    return buffer.getvalue()


def _scene(seed, top, bottom, hills):
    rng = random.Random(seed)
    column = Image.new("RGB", (1, H))
    for y in range(H):
        t = y / H
        column.putpixel((0, y), tuple(int(a + (b - a) * t) for a, b in zip(top, bottom)))
    image = column.resize((W, H))
    draw = ImageDraw.Draw(image)
    for _ in range(140):
        x, y, r = rng.randrange(W), rng.randrange(H // 2), rng.choice((1, 2, 2, 3))
        draw.ellipse((x - r, y - r, x + r, y + r), fill=(235, 232, 255))
    sx = rng.randrange(500, 1400)
    glow = Image.new("L", (W, H), 0)
    ImageDraw.Draw(glow).ellipse((sx - 260, 190, sx + 260, 710), fill=170)
    image.paste((255, 214, 170), mask=glow.filter(ImageFilter.GaussianBlur(90)))
    draw = ImageDraw.Draw(image)
    draw.ellipse((sx - 170, 280, sx + 170, 620), fill=(250, 208, 168))
    for level, color in enumerate(hills):
        base = 620 + level * 140
        points = [(0, H)]
        for x in range(0, W + 240, 240):
            points.append((x, base + rng.randrange(-130, 90)))
        points.append((W, H))
        draw.polygon(points, fill=color)
    return image


def _badge():
    image = Image.new("RGBA", (640, 360), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((20, 60, 620, 300), radius=120, fill=(142, 134, 216, 255))
    draw.ellipse((70, 110, 210, 250), fill=(244, 241, 255, 255))
    draw.polygon([(118, 140), (118, 220), (182, 180)], fill=(142, 134, 216, 255))
    for i, width in enumerate((320, 250, 290)):
        draw.rounded_rectangle((250, 118 + i * 48, 250 + width, 146 + i * 48),
                               radius=14, fill=(244, 241, 255, 255))
    return image


SCENES = [
    ("cena-noite.png", 7, (24, 26, 60), (118, 82, 130),
     [(74, 62, 108), (49, 44, 82), (28, 28, 52)]),
    ("cena-bosque.png", 11, (18, 42, 52), (96, 138, 120),
     [(58, 100, 92), (38, 70, 68), (22, 44, 48)]),
    ("cena-deserto.png", 23, (66, 34, 56), (206, 128, 104),
     [(150, 86, 82), (108, 60, 68), (66, 40, 52)]),
]


def build(name, assets):
    """Cria o projeto de exemplo `name`. Retorna (projeto, assets)."""
    backgrounds = [assets.add(_png(_scene(seed, top, bottom, hills)), filename)
                   for filename, seed, top, bottom, hills in
                   (SCENES if name in ("lote", "completo", "ajustes") else SCENES[:1])]
    infos = list(backgrounds)

    def image_layer(layer_id, label, info, x, y, scale=1.0, **extra):
        return {"id": layer_id, "type": "image", "name": label, "asset": info["id"],
                "x": x, "y": y, "sx": scale, "sy": scale, **extra}

    background = image_layer("bg", "Imagem principal", backgrounds[0], W / 2, H / 2,
                             slot=True, locked=name != "coracao")
    number = {"id": "num", "type": "text", "name": "Número do episódio", "text": "#{n}",
              "font": "arial-bold", "size": 380, "color": "#ffffff", "x": 150, "y": 780, "anchor": "left",
              "stroke": {"on": True, "color": "#1d1b33", "width": 14},
              "shadow": {"on": True, "blur": 8, "dx": 14, "dy": 20, "opacity": 65}}
    project = {"name": "Exemplo", "canvas": {"w": W, "h": H}, "layers": [background],
               "export": {"count": 5, "width": 0, "pattern": "thumb_{n}"}}

    def add_logo(x=1540, y=220):
        logo = assets.add(_png(_badge()), "logo-exemplo.png")
        infos.append(logo)
        project["layers"].append(image_layer(
            "logo", "Logo", logo, x, y, 0.8,
            shadow={"on": True, "blur": 20, "dx": 8, "dy": 12, "opacity": 55}))

    def positions(layer_ids):
        mirrored = {}
        for layer in project["layers"]:
            if layer["id"] in layer_ids:
                mirrored[layer["id"]] = {"x": W - layer["x"], "y": layer["y"]}
                flipped = {"left": "right", "right": "left"}.get(layer.get("anchor"))
                if flipped:
                    mirrored[layer["id"]]["anchor"] = flipped
        project["variations"] = [
            {"id": "base", "name": "Posição 1", "overrides": {}},
            {"id": "v2", "name": "Posição 2", "overrides": mirrored}]

    if name == "numero":
        project["layers"].append(number)
    elif name == "posicao":
        project["layers"].append(number)
        positions(["num"])
        project["export"]["count"] = 4
    elif name == "logo":
        project["layers"].append(number)
        add_logo()
        positions(["logo", "num"])
        project["export"]["count"] = 4
    elif name in ("lote", "completo"):
        project["layers"].append(number)
        project["batch"] = {"fit": "cover", "items": [
            {"asset": i["id"], "name": i["name"]} for i in backgrounds]}
        project["export"]["count"] = 3
        if name == "completo":
            add_logo()
            positions(["logo", "num"])
            background["adjust"] = {"saturation": 30, "sharpness": 25, "brightness": 4}
            project["export"]["count"] = 6
    elif name == "ajustes":
        project["batch"] = {"fit": "cover", "items": [
            {"asset": i["id"], "name": i["name"]} for i in backgrounds]}
        project["adjust"] = {"saturation": 45}
        project["export"].update(count=3, pattern="{nome}_editada", perImageSize=True)
    elif name == "coracao":
        import math
        points = []
        for i in range(36):
            t = i / 36 * math.tau
            x = 16 * math.sin(t) ** 3
            y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
            points.append([0.5 + x / 16 * 0.23, 0.5 - (y + 2.5) / 17 * 0.42])
        background.update(name="Foto em coração", slot=False, sx=0.9, sy=0.9,
                          cuts=[{"points": points, "mode": "keep", "feather": 0}],
                          stroke={"on": True, "color": "#f3eefe", "width": 16},
                          shadow={"on": True, "blur": 40, "dx": 0, "dy": 24, "opacity": 60})
        project["canvas"]["bg"] = "#2a2640"
        project["export"].update(count=1, pattern="coracao")
    else:
        raise ValueError("Exemplo desconhecido.")
    return normalize(project), infos
