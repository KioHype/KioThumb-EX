import io, sys, tempfile, zipfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import numpy as np
from PIL import Image
from kiothumb import demo, project as proj
from kiothumb.assets import AssetStore
from kiothumb.export import ExportJob, file_stem, safe_filename
from kiothumb.render import Renderer, cut_mask


def png(color, size=(640, 360)):
    b = io.BytesIO(); Image.new("RGB", size, color).save(b, "PNG"); return b.getvalue()


def setup(count=4):
    a = AssetStore(); r = Renderer(a)
    bg = a.add(png((40, 60, 100)), "bg.png")
    p = proj.normalize({
        "canvas": {"w": 1280, "h": 720},
        "layers": [
            {"id": "bg", "type": "image", "asset": bg["id"], "x": 640, "y": 360, "sx": 2, "sy": 2, "slot": True},
            {"id": "n", "type": "text", "text": "{n}", "size": 200, "x": 200, "y": 360,
             "numbering": {"start": 1, "step": 1, "pad": 1}}],
        "variations": [{"id": "base", "name": "P1", "overrides": {}},
                       {"id": "v2", "name": "P2", "overrides": {"n": {"x": 1080, "y": 360, "sx": 1, "sy": 1, "rot": 0, "visible": True}}}],
        "export": {"count": count}})
    return a, r, p


def test_numbers_and_positions_cycle():
    a, r, p = setup(4)
    items = [proj.resolve_item(p, i, a) for i in range(4)]
    assert [i["number"] for i in items] == ["1", "2", "3", "4"]
    xs = [next(l for l in i["layers"] if l["id"] == "n")["x"] for i in items]
    assert xs == [200, 1080, 200, 1080]


def test_number_actually_drawn_on_left_then_right():
    a, r, p = setup(2)
    img0, _ = r.render(p, 0); img1, _ = r.render(p, 1)
    def bright(img, x0, x1): return (img[:, x0:x1, :3].astype(int).sum(axis=2) > 500).sum()
    assert bright(img0, 0, 640) > 1000 and bright(img0, 640, 1280) == 0
    assert bright(img1, 640, 1280) > 1000 and bright(img1, 0, 640) == 0


def test_output_size_matches_project_and_scaling():
    a, r, p = setup(1)
    assert r.render(p, 0)[0].shape[:2] == (720, 1280)
    assert r.render(p, 0, width=640)[0].shape[:2] == (360, 640)
    assert r.render(p, 0, width=1920)[0].shape[:2] == (1080, 1920)


def test_preview_equals_export_pixels():
    a, r, p = setup(2)
    first = r.render(p, 1)[0]
    with tempfile.TemporaryDirectory() as d:
        job = ExportJob(r, p, d); job.run()
        assert job.error is None and len(job.files) == 2
        saved = np.asarray(Image.open(job.files[1]).convert("RGB"))
    assert np.array_equal(saved, first[..., :3])


def test_batch_images_swap_slot():
    a, r, p = setup(3)
    items = [a.add(png(c), f"{n}.png") for c, n in (((255, 0, 0), "a"), ((0, 255, 0), "b"), ((0, 0, 255), "c"))]
    p["batch"]["items"] = [{"asset": i["id"], "name": i["name"]} for i in items]
    p["layers"] = [l for l in p["layers"] if l["type"] != "text"]
    px = [r.render(p, i)[0][360, 640, :3].tolist() for i in range(3)]
    assert px == [[255, 0, 0], [0, 255, 0], [0, 0, 255]]


def test_adjust_saturation_changes_color_only_when_asked():
    a, r, p = setup(1)
    p["layers"] = p["layers"][:1]
    base = r.render(p, 0)[0][100, 100, :3].astype(int)
    p["adjust"]["saturation"] = -100
    gray = r.render(p, 0)[0][100, 100, :3].astype(int)
    assert abs(gray[0] - gray[1]) <= 1 and abs(gray[1] - gray[2]) <= 1 and not np.array_equal(base, gray)


def test_stroke_and_shadow_add_pixels():
    a, r, p = setup(1)
    p["layers"] = [p["layers"][1]]
    plain = (r.render(p, 0)[0][..., 3] > 0).sum()
    p["layers"][0]["stroke"].update(on=True, width=20)
    stroked = (r.render(p, 0)[0][..., 3] > 0).sum()
    p["layers"][0]["shadow"].update(on=True, blur=30, dx=20, dy=20)
    shadowed = (r.render(p, 0)[0][..., 3] > 0).sum()
    assert plain < stroked < shadowed


def test_blend_modes_basic_math():
    a, r, p = setup(1)
    p["layers"] = [{"id": "bg", "type": "image", "asset": next(iter(a._items)), "x": 640, "y": 360, "sx": 2, "sy": 2},
                   {"id": "top", "type": "image", "asset": a.add(png((128, 128, 128)), "g.png")["id"],
                    "x": 640, "y": 360, "sx": 2, "sy": 2, "blend": "multiply"}]
    out = r.render(p, 0)[0][10, 10, :3].astype(int)
    assert abs(out[0] - 40 * 128 / 255) <= 2 and abs(out[2] - 100 * 128 / 255) <= 2


def test_cut_keep_vs_erase_are_inverse():
    pts = [[.25, .25], [.75, .25], [.75, .75], [.25, .75]]
    erase = cut_mask([{"points": pts, "mode": "erase"}], 100, 100)
    keep = cut_mask([{"points": pts, "mode": "keep"}], 100, 100)
    assert erase[50, 50] < .01 and keep[50, 50] > .99
    assert erase[5, 5] > .99 and keep[5, 5] < .01


def test_preset_roundtrip_with_assets():
    a, r, p = setup(3)
    data = proj.pack(p, a)
    b = AssetStore()
    q, infos = proj.unpack(data, b)
    assert q["layers"] == p["layers"] and q["variations"] == p["variations"]
    assert np.array_equal(r.render(p, 1)[0], Renderer(b).render(q, 1)[0])


def test_bad_preset_rejected():
    try: proj.unpack(b"not a zip", AssetStore()); assert False
    except ValueError: pass


def test_filenames_safe_and_never_overwrite():
    assert safe_filename('a/b:c*?.png') == "a_b_c__.png"
    assert safe_filename("con").startswith("_")
    assert file_stem("ep_{n}", 0, 10, "01", None) == "ep_01"
    assert file_stem("capa", 1, 10, None, None).endswith("_02")


def test_demos_all_render():
    for name in ("numero", "posicao", "logo", "lote", "completo", "ajustes", "coracao"):
        a = AssetStore(); r = Renderer(a)
        p, _ = demo.build(name, a)
        assert r.render(p, 0, max_side=400)[0].shape[2] == 4


def test_jpeg_export_and_per_image_size():
    a, r, p = setup(2)
    items = [a.add(png((9, 9, 9), (800, 450)), "w.png"), a.add(png((9, 9, 9), (500, 500)), "q.png")]
    p["batch"]["items"] = [{"asset": i["id"], "name": i["name"]} for i in items]
    p["export"].update(format="jpg", perImageSize=True, pattern="{nome}_ok")
    with tempfile.TemporaryDirectory() as d:
        job = ExportJob(r, p, d); job.run()
        assert job.error is None
        sizes = sorted((Path(f).name, Image.open(f).size) for f in job.files)
    assert sizes == [("q_ok.jpg", (500, 500)), ("w_ok.jpg", (800, 450))]


# ---------------------------------------------------------------- v1.1

def _text_project(**shadow):
    layer = {"id": "n", "type": "text", "text": "8", "size": 300, "x": 300, "y": 300,
             "stroke": {"on": True, "width": 30},
             "shadow": {"on": True, "blur": 2, "dx": 0, "dy": 0, "opacity": 100, **shadow}}
    return proj.normalize({"canvas": {"w": 600, "h": 600}, "layers": [layer]})


def test_shadow_follows_only_the_number_not_the_outline():
    a = AssetStore(); r = Renderer(a)
    base = _text_project(); base["layers"][0]["shadow"]["on"] = False
    no_shadow = r.render(base, 0)[0][..., 3]
    # sombra deslocada para o lado: com a opção desligada, ela só aparece onde o número
    # (sem contorno) chegaria; com a opção ligada, cobre também a área do contorno
    only_number = r.render(_text_project(dx=60, dy=0), 0)[0][..., 3]
    with_stroke = r.render(_text_project(dx=60, dy=0, withStroke=True), 0)[0][..., 3]
    assert (with_stroke > 0).sum() > (only_number > 0).sum() > (no_shadow > 0).sum()


def test_arial_bold_is_default_and_loads():
    a = AssetStore()
    p = proj.normalize({"layers": [{"id": "t", "type": "text", "text": "1"}]})
    assert p["layers"][0]["font"] == "arial-bold"
    assert a.font("arial-bold", 100).getbbox("1")[2] > 0


def test_gradient_text_uses_all_stops():
    a = AssetStore(); r = Renderer(a)
    grad = {"angle": 180, "stops": [{"pos": 0, "color": "#ff0000", "alpha": 100},
                                    {"pos": 50, "color": "#00ff00", "alpha": 100},
                                    {"pos": 100, "color": "#0000ff", "alpha": 100}]}
    layer = {"id": "t", "type": "text", "text": "I", "size": 500, "x": 300, "y": 300,
             "fill": "gradient", "gradient": grad}
    img = r.render(proj.normalize({"canvas": {"w": 600, "h": 600}, "layers": [layer]}), 0)[0]
    ys, xs = np.nonzero(img[..., 3] > 250)
    col = int(np.median(xs))
    top, mid, bottom = (img[int(np.percentile(ys, q)), col, :3].astype(int) for q in (3, 50, 97))
    assert top[0] > 200 and top[2] < 60            # vermelho em cima
    assert mid[1] > 200 and mid[0] < 70            # verde no meio
    assert bottom[2] > 200 and bottom[0] < 60      # azul embaixo


def test_gradient_layer_alpha_and_blend():
    a = AssetStore(); r = Renderer(a)
    fade = {"angle": 180, "stops": [{"pos": 0, "color": "#000000", "alpha": 0},
                                    {"pos": 100, "color": "#000000", "alpha": 100}]}
    layers = [{"id": "bg", "type": "image", "asset": a.add(png((200, 200, 200)), "x.png")["id"],
               "x": 320, "y": 180, "sx": 1, "sy": 1},
              {"id": "g", "type": "gradient", "x": 320, "y": 180, "sx": .64, "sy": .36, "gradient": fade}]
    img = r.render(proj.normalize({"canvas": {"w": 640, "h": 360}, "layers": layers}), 0)[0]
    assert img[2, 320, 0] > 190 and img[357, 320, 0] < 12 and 60 < img[180, 320, 0] < 140


def test_gradient_survives_preset_and_resizes_with_canvas():
    a = AssetStore()
    g = {"id": "g", "type": "gradient", "gradient": {"angle": 45, "stops": [
        {"pos": 0, "color": "#112233", "alpha": 100}, {"pos": 30, "color": "#445566", "alpha": 50},
        {"pos": 100, "color": "#778899", "alpha": 100}]}}
    p = proj.normalize({"layers": [g]})
    q, _ = proj.unpack(proj.pack(p, a), AssetStore())
    assert q["layers"][0]["gradient"] == p["layers"][0]["gradient"]
    bad = proj.normalize({"layers": [{"id": "x", "type": "gradient", "gradient": {"stops": [{"pos": "?"}]}}]})
    assert len(bad["layers"][0]["gradient"]["stops"]) >= 2


def _ink_columns(rgba, threshold=200):
    mask = (rgba[..., 3] > 0) & (rgba[..., :3].min(axis=2) > threshold)
    cols = np.nonzero(mask.any(axis=0))[0]
    rows = np.nonzero(mask.any(axis=1))[0]
    return cols.min(), cols.max(), rows.min(), rows.max()


def _number_project(anchor, x, start=8, count=5, **extra):
    a = AssetStore(); r = Renderer(a)
    layer = {"id": "n", "type": "text", "text": "{n}", "size": 300, "x": x, "y": 360,
             "color": "#ffffff", "anchor": anchor,
             "numbering": {"start": start, "step": 1, "pad": 1}, **extra}
    p = proj.normalize({"canvas": {"w": 1280, "h": 720, "bg": "#000000"}, "layers": [layer],
                        "export": {"count": count}})
    return r, p


def test_number_anchored_left_keeps_left_edge_when_it_grows():
    r, p = _number_project("left", 200)
    edges = []
    for i in range(5):                      # 8, 9, 10, 11, 12
        img, _ = r.render(p, i)
        left, right, top, bottom = _ink_columns(img)
        edges.append((left, top, bottom))
    assert max(e[0] for e in edges) - min(e[0] for e in edges) <= 2   # 8, 9, 10, 11, 12: mesma borda
    img9, _ = r.render(p, 1); img10, _ = r.render(p, 2)
    assert _ink_columns(img10)[1] > _ink_columns(img9)[1] + 50      # cresceu para a direita
    tops = [e[1] for e in edges]; bottoms = [e[2] for e in edges]
    assert max(tops) - min(tops) <= 12 and max(bottoms) - min(bottoms) <= 12


def test_number_anchored_right_keeps_right_edge_and_center_moves():
    r, p = _number_project("right", 1000)
    rights = [_ink_columns(r.render(p, i)[0])[1] for i in (2, 3, 4)]
    assert max(rights) - min(rights) <= 2
    r2, p2 = _number_project("center", 640)
    c9 = _ink_columns(r2.render(p2, 1)[0]); c10 = _ink_columns(r2.render(p2, 2)[0])
    assert abs((c9[0] + c9[1]) - (c10[0] + c10[1])) <= 3           # centro fixo
    assert c10[0] < c9[0]                                          # esquerda recuou


def test_anchor_rotates_around_stored_point_and_mirrors_in_demo():
    from kiothumb.render import anchored_center
    layer = {"type": "text", "x": 100.0, "y": 100.0, "sx": 2.0, "rot": 90.0, "anchor": "left"}
    moved = anchored_center(layer, 50.0)
    assert abs(moved["x"] - 100) < 1e-6 and abs(moved["y"] - 150) < 1e-6
    a = AssetStore()
    project, _ = demo.build("posicao", a)
    override = project["variations"][1]["overrides"]["num"]
    assert override["anchor"] == "right"
    left = next(l for l in project["layers"] if l["id"] == "num")
    assert left["anchor"] == "left" and abs(override["x"] - (1920 - left["x"])) < 1e-6


def test_sharp_outline_has_corners_and_round_does_not():
    from kiothumb.render import sharp_grow, dilate_alpha
    a = np.zeros((200, 200), np.float32); a[70:130, 70:130] = 1
    sharp = np.maximum(a, sharp_grow(a, 16)); soft = np.maximum(a, dilate_alpha(a, 16))
    assert sharp[56, 56] > 0.9           # quina do quadrado crescido
    assert soft[56, 56] < 0.3                                      # o arredondado corta a quina
    inner = sharp_grow(a, 10, invert=True) * a
    assert inner[71, 71] > 0.9 and inner[100, 100] < 0.1


def test_stroke_corners_option_changes_render():
    r, p = _number_project("left", 200, start=7, stroke={"on": True, "color": "#ff0000", "width": 30})
    sharp, _ = r.render(p, 0)
    p["layers"][0]["stroke"]["corners"] = "round"
    soft, _ = r.render(p, 0)
    red = lambda im: int(((im[..., 0] > 200) & (im[..., 1] < 60)).sum())
    assert red(sharp) > red(soft) * 1.005
