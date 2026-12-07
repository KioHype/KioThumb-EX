"use strict";

/* Recorte por laço poligonal: clique ponto a ponto, feche e exclua.
   "Inverter seleção" faz excluir tudo menos o que foi contornado. */
const Crop = {
  async open(layer) {
    const image = new Image();
    image.src = assetUrl(layer.asset, 2400);
    try { await image.decode(); } catch { toast("Não consegui abrir essa imagem.", true); return; }

    const original = clone(layer.cuts);
    let cuts = clone(layer.cuts);
    let points = [], closed = false, inverted = false, feather = 0;
    let zoom = 1, panX = 0, panY = 0, drag = null, hover = null, spaceHeld = false;

    const canvas = h("canvas", { "aria-label": "Área de recorte" });
    const area = h("div", { class: "crop-area" }, canvas);
    const status = h("span", { class: "hint" });
    const invertButton = h("button", { class: "btn soft-blue", onclick: () => { inverted = !inverted; sound("toggle"); update(); } }, icon("swap"), "Inverter seleção");
    const deleteButton = h("button", { class: "btn soft-rose", onclick: () => apply() }, icon("trash"), "Excluir seleção");
    const clearButton = h("button", { class: "btn", onclick: () => { points = []; closed = false; inverted = false; update(); } }, "Limpar pontos");
    const closeShape = h("button", { class: "btn", onclick: () => finish() }, "Fechar seleção");
    const undoButton = h("button", { class: "btn ghost", onclick: () => { cuts.pop(); sound("tap"); update(); } }, icon("undo"), "Desfazer corte");
    const restoreButton = h("button", { class: "btn ghost", onclick: () => { cuts = []; points = []; closed = false; sound("tap"); update(); } }, "Restaurar original");

    const range = h("input", { type: "range", min: 0, max: 40, step: 1, value: 0, "aria-label": "Suavizar borda" });
    range.addEventListener("input", () => { feather = +range.value / 4; range.style.setProperty("--fill", range.value / 40 * 100 + "%"); });
    const softness = h("div", { class: "slider", style: "grid-template-columns:1fr" }, h("label", {}, "Suavizar borda do próximo corte"), range);

    const shape = (kind) => {
      const list = [];
      const total = kind === "star" ? 10 : 48;
      const base = Math.min(image.width, image.height) * .36;
      for (let i = 0; i < total; i++) {
        const t = i / total * Math.PI * 2;
        let x, y;
        if (kind === "heart") {
          x = 16 * Math.sin(t) ** 3 / 16;
          y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2.500) / 16;
        } else {
          const r = kind === "star" && i % 2 ? .45 : 1;
          x = Math.sin(t) * r; y = -Math.cos(t) * r;
        }
        list.push([.5 + x * base / image.width, .5 + y * base / image.height]);
      }
      points = list; closed = true; inverted = true; sound("add"); update();
    };

    const finish = () => { if (points.length >= 3) { closed = true; sound("tap"); update(); } };
    const apply = () => {
      if (!closed) return;
      cuts.push({ points, mode: inverted ? "keep" : "erase", feather });
      points = []; closed = false; inverted = false; sound("add"); update();
    };

    const view = () => {
      const w = area.clientWidth, hh = area.clientHeight;
      const k = Math.min((w - 40) / image.width, (hh - 40) / image.height) * zoom;
      return { k, x: (w - image.width * k) / 2 + panX, y: (hh - image.height * k) / 2 + panY, w, h: hh };
    };

    // imagem com os cortes já aplicados
    const result = document.createElement("canvas");
    result.width = image.width; result.height = image.height;
    const trace = (ctx, list, w, hh) => {
      ctx.beginPath();
      list.forEach(([u, v], i) => ctx[i ? "lineTo" : "moveTo"](u * w, v * hh));
      ctx.closePath();
    };
    const buildResult = () => {
      const ctx = result.getContext("2d");
      ctx.globalCompositeOperation = "source-over";
      ctx.filter = "none";
      ctx.clearRect(0, 0, result.width, result.height);
      ctx.drawImage(image, 0, 0);
      for (const cut of cuts) {
        const soft = (cut.feather || 0) / 1000 * Math.max(image.width, image.height);
        ctx.filter = soft ? `blur(${soft}px)` : "none";
        ctx.globalCompositeOperation = cut.mode === "keep" ? "destination-in" : "destination-out";
        trace(ctx, cut.points, result.width, result.height);
        ctx.fill();
      }
    };

    const draw = () => {
      const v = view(), ratio = window.devicePixelRatio || 1;
      canvas.width = v.w * ratio; canvas.height = v.h * ratio;
      const ctx = canvas.getContext("2d");
      ctx.scale(ratio, ratio);
      const iw = image.width * v.k, ih = image.height * v.k;
      ctx.save();
      ctx.beginPath(); ctx.rect(v.x, v.y, iw, ih); ctx.clip();
      for (let y = 0; y < ih; y += 12) {
        for (let x = 0; x < iw; x += 12) {
          ctx.fillStyle = (x / 12 + y / 12) % 2 ? "#2a2d3d" : "#222432";
          ctx.fillRect(v.x + x, v.y + y, 12, 12);
        }
      }
      ctx.restore();
      ctx.globalAlpha = .18; ctx.drawImage(image, v.x, v.y, iw, ih); ctx.globalAlpha = 1;
      ctx.drawImage(result, v.x, v.y, iw, ih);
      ctx.save();
      ctx.translate(v.x, v.y);
      if (closed) {                                      // pinta o que será excluído
        ctx.beginPath();
        points.forEach(([u, w_], i) => ctx[i ? "lineTo" : "moveTo"](u * iw, w_ * ih));
        ctx.closePath();
        if (inverted) ctx.rect(0, 0, iw, ih);
        ctx.fillStyle = "rgba(213,120,150,.42)";
        ctx.fill("evenodd");
      }
      if (points.length) {
        ctx.beginPath();
        points.forEach(([u, w_], i) => ctx[i ? "lineTo" : "moveTo"](u * iw, w_ * ih));
        if (closed) ctx.closePath();
        else if (hover) ctx.lineTo(hover[0] * iw, hover[1] * ih);
        ctx.lineWidth = 3; ctx.strokeStyle = "rgba(20,18,35,.7)"; ctx.stroke();
        ctx.lineWidth = 1.5; ctx.strokeStyle = "#c9c2fa"; ctx.stroke();
        points.forEach(([u, w_], i) => {
          if (closed && points.length > 24 && i % 4) return;
          ctx.beginPath(); ctx.arc(u * iw, w_ * ih, i === 0 && !closed ? 6.500 : 3.500, 0, Math.PI * 2);
          ctx.fillStyle = i === 0 && !closed ? "#8bc2a5" : "#fff"; ctx.fill();
          ctx.lineWidth = 1; ctx.strokeStyle = "#4a4380"; ctx.stroke();
        });
      }
      ctx.restore();
    };

    const update = () => {
      buildResult();
      invertButton.disabled = deleteButton.disabled = !closed;
      closeShape.disabled = closed || points.length < 3;
      clearButton.disabled = !points.length;
      undoButton.disabled = restoreButton.disabled = !cuts.length;
      status.textContent = closed ? "O que está em rosa será excluído."
        : points.length ? "Continue clicando. Para fechar, clique no ponto verde ou aperte Enter."
          : "Clique ao redor do que quer selecionar. Roda do mouse: zoom. Espaço + arrastar: mover.";
      draw();
    };

    const position = (event) => {
      const rect = canvas.getBoundingClientRect(), v = view();
      const sx = event.clientX - rect.left, sy = event.clientY - rect.top;
      return { sx, sy, v, u: clamp((sx - v.x) / (image.width * v.k), 0, 1), w: clamp((sy - v.y) / (image.height * v.k), 0, 1) };
    };
    const near = (p, point) => Math.hypot(p.v.x + point[0] * image.width * p.v.k - p.sx, p.v.y + point[1] * image.height * p.v.k - p.sy) < 9;

    canvas.addEventListener("pointerdown", (event) => {
      canvas.setPointerCapture(event.pointerId);
      const p = position(event);
      if (event.button === 1 || spaceHeld) { drag = { type: "pan", x: event.clientX - panX, y: event.clientY - panY }; return; }
      if (event.button === 2) { points.pop(); closed = false; update(); return; }
      const index = points.findIndex((point) => near(p, point));
      if (!closed && index === 0 && points.length >= 3) { finish(); return; }
      if (index >= 0) { drag = { type: "point", index }; return; }
      if (closed) { drag = { type: "shape", u: p.u, w: p.w, from: clone(points) }; return; }
      points.push([p.u, p.w]);
      drag = { type: "point", index: points.length - 1 };
      update();
    });
    canvas.addEventListener("pointermove", (event) => {
      const p = position(event);
      hover = [p.u, p.w];
      if (drag && drag.type === "pan") { panX = event.clientX - drag.x; panY = event.clientY - drag.y; }
      else if (drag && drag.type === "point") points[drag.index] = [p.u, p.w];
      else if (drag && drag.type === "shape") {
        points = drag.from.map(([a, b]) => [a + p.u - drag.u, b + p.w - drag.w]);
      }
      draw();
    });
    canvas.addEventListener("pointerup", () => { drag = null; });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener("wheel", (event) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const mx = event.clientX - rect.left - rect.width / 2, my = event.clientY - rect.top - rect.height / 2;
      const next = clamp(zoom * Math.exp(-event.deltaY * .0016), .4, 12);
      panX = mx - (mx - panX) * next / zoom;
      panY = my - (my - panY) * next / zoom;
      zoom = next; draw();
    }, { passive: false });

    const keys = (event) => {
      if (event.code === "Space") { spaceHeld = event.type === "keydown"; event.preventDefault(); return; }
      if (event.type !== "keydown") return;
      if (event.key === "Enter") { event.preventDefault(); if (closed) apply(); else finish(); }
      else if (event.key === "Delete") apply();
      else if (event.key === "Backspace") { event.preventDefault(); points.pop(); closed = false; update(); }
      else if (event.key === "Escape") { if (points.length) { points = []; closed = false; update(); } else m.close(); }
    };
    const observer = new ResizeObserver(() => draw());
    const m = modal("Recortar: " + layer.name, {
      full: true,
      onClose: () => {
        window.removeEventListener("keydown", keys);
        window.removeEventListener("keyup", keys);
        observer.disconnect();
        this.active = false;
      },
    });
    this.active = true;
    m.body.replaceWith(area);
    m.foot.className = "crop-bar";
    const done = h("button", { class: "btn primary", onclick: async () => {
      if (closed && !(await confirmBox("Seleção não aplicada", "A seleção atual ainda não foi excluída. Concluir sem ela?", "Concluir"))) return;
      try { await this.save(layer, original, cuts); m.close(); } catch (error) { fail(error); }
    } }, "Concluir");
    m.foot.append(
      h("div", { class: "row", style: "width:100%" }, status, h("span", { class: "spacer" }),
        h("span", { class: "label" }, "Formas prontas"),
        h("button", { class: "btn small", onclick: () => shape("circle") }, "Círculo"),
        h("button", { class: "btn small", onclick: () => shape("heart") }, "Coração"),
        h("button", { class: "btn small", onclick: () => shape("star") }, "Estrela")),
      closeShape, invertButton, deleteButton, clearButton, softness, h("span", { class: "spacer" }),
      undoButton, restoreButton, h("button", { class: "btn", onclick: m.close }, "Cancelar"), done);
    window.addEventListener("keydown", keys);
    window.addEventListener("keyup", keys);
    observer.observe(area);
    update();
  },

  /** Grava os cortes e compensa a posição para a imagem não "pular" no preview. */
  async save(layer, before, after) {
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    const info = S.assets[layer.asset];
    const [a, b] = await Promise.all([before, after].map((cuts) => api("cutbox", { asset: layer.asset, cuts })));
    const dx = ((b.box[0] + b.box[2]) - (a.box[0] + a.box[2])) / 2 * info.w;
    const dy = ((b.box[1] + b.box[3]) - (a.box[1] + a.box[3])) / 2 * info.h;
    for (const place of placements(layer)) {
      const angle = place.rot * Math.PI / 180;
      const lx = dx * place.sx * (layer.flip ? -1 : 1), ly = dy * place.sy;
      place.x += lx * Math.cos(angle) - ly * Math.sin(angle);
      place.y += lx * Math.sin(angle) + ly * Math.cos(angle);
    }
    layer.cuts = after;
    layer.locked = false;
    changed();
  },
};
