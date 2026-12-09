"use strict";

/* Preview central: mostra a imagem renderizada pelo Python e desenha por cima
   as alças de mover, redimensionar, esticar (Shift) e girar. */
const Preview = {
  zoom: 1, panX: 0, panY: 0, scale: 1,
  busy: false, wanted: null, drag: null, guides: [],
  stripTimer: null, stripRun: 0, thumbs: [],

  canvasSize() {
    const p = S.project;
    return this.originalMode() && S.meta ? S.meta.canvas : p.canvas;
  },
  originalMode() {
    const p = S.project;
    return p.export.perImageSize && p.batch.items.length > 0 && p.layers.some((l) => l.slot);
  },

  layout() {
    const stage = $("#stage"), board = $("#artboard");
    const empty = !S.project.layers.length;
    board.hidden = empty;
    $("#empty").hidden = !empty;
    if (empty) { Panels.empty(); this.tools(); return; }
    const size = this.canvasSize();
    const fit = Math.min((stage.clientWidth - 48) / size.w, (stage.clientHeight - 36) / size.h);
    this.scale = Math.max(0.005, fit * this.zoom);
    const w = size.w * this.scale, h_ = size.h * this.scale;
    board.style.width = w + "px";
    board.style.height = h_ + "px";
    board.style.left = (stage.clientWidth - w) / 2 + this.panX + "px";
    board.style.top = (stage.clientHeight - h_) / 2 + this.panY + "px";
    $("#safe-area").hidden = !S.settings.safeArea;
    this.drawOverlay();
    this.tools();
  },

  tools() {
    const bar = $("#stage-tools");
    bar.replaceChildren();
    if (!S.project.layers.length) return;
    const size = this.canvasSize();
    const total = Math.max(S.project.export.count, S.project.variations.length);
    let info = `${size.w} × ${size.h}   ·   imagem ${S.item + 1} de ${total}`;
    const shown = S.project.variations[S.item % S.project.variations.length];
    if (S.project.variations.length > 1) info += `   ·   ${shown.name}`;
    if (this.originalMode()) info += "   ·   tamanho original (mover camadas desativado)";
    let status = null, back = null;
    if (total > 1 && !this.originalMode()) {
      if (!editing()) status = h("span", { class: "badge warn" }, "Só visualizando · clique para editar");
      else if (variationIndex() === 0) status = h("span", { class: "badge master" }, icon("crown"), "Mestre · vale para todas");
      else status = h("span", { class: "badge warn" }, `Editando só: ${variation().name}`);
      if (!editing() || variationIndex() > 0) {
        back = h("button", { class: "btn small soft-peach", onclick: () => { sound("tap"); backToMaster(); } }, icon("crown"), "Voltar ao mestre");
      }
    }
    bar.append(...[h("span", { class: "info" }, info), status, h("span", { class: "spacer" }), back].filter(Boolean),
      h("button", {
        class: "btn ghost small" + (S.settings.safeArea ? " on" : ""), title: "Mostra onde o YouTube cobre a imagem com o tempo do vídeo",
        onclick: () => { saveSettings({ safeArea: !S.settings.safeArea }); sound("tap"); this.layout(); },
      }, icon("clock"), h("span", { class: "hide-narrow" }, "Área do tempo")),
      h("button", { class: "btn ghost small", title: "Ajustar à tela (Ctrl+0)", onclick: () => this.resetView() },
        icon("fit"), Math.round(this.zoom * 100) + "%"));
  },

  resetView() { this.zoom = 1; this.panX = this.panY = 0; this.layout(); this.request(); },

  // ---------------- renderização

  request(fast = false) {
    if (!S.project.layers.length) return;
    this.wanted = { fast };
    if (!this.busy) this.pump();
  },

  async pump() {
    this.busy = true;
    while (this.wanted) {
      const { fast } = this.wanted;
      this.wanted = null;
      const board = $("#artboard");
      const target = Math.max(board.clientWidth, board.clientHeight) * (window.devicePixelRatio || 1);
      const maxSide = Math.round(clamp(fast ? Math.min(target, 900) : target, 320, 2200));
      const project = S.project;
      try {
        const result = await api("preview", { project, index: S.item, maxSide });
        if (project !== S.project && !this.wanted) { this.wanted = { fast }; continue; }
        const before = this.canvasSize();
        const old = `${before.w}x${before.h}`;
        S.meta = result.meta;
        const image = $("#render");
        image.src = result.image;
        await image.decode().catch(() => {});
        const after = this.canvasSize();
        if (`${after.w}x${after.h}` !== old) this.layout(); else this.drawOverlay();
      } catch (error) { fail(error); }
    }
    this.busy = false;
  },

  // ---------------- geometria

  box(layer) {
    const natural = S.meta && S.meta.layers[layer.id];
    if (!natural) return null;
    const l = this.originalMode() ? natural : effective(layer);
    const c = this.originalMode() ? l : centerOf(l, natural.w);      // o motor já devolve o centro
    return { x: c.x, y: c.y, w: natural.w * l.sx, h: natural.h * l.sy, rot: l.rot, nw: natural.w, nh: natural.h };
  },

  world(box, lx, ly) {
    const a = box.rot * Math.PI / 180;
    return { x: box.x + lx * Math.cos(a) - ly * Math.sin(a), y: box.y + lx * Math.sin(a) + ly * Math.cos(a) };
  },
  local(box, point, origin = box) {
    const a = -box.rot * Math.PI / 180, dx = point.x - origin.x, dy = point.y - origin.y;
    return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
  },
  pointer(event) {
    const rect = $("#artboard").getBoundingClientRect();
    return { x: (event.clientX - rect.left) / this.scale, y: (event.clientY - rect.top) / this.scale };
  },

  handles(box) {
    const list = [];
    for (const [hx, hy] of [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]]) {
      list.push({ type: "size", hx, hy, at: this.world(box, hx * box.w / 2, hy * box.h / 2) });
    }
    list.push({ type: "rotate", at: this.world(box, 0, -box.h / 2 - 28 / this.scale), from: this.world(box, 0, -box.h / 2) });
    return list;
  },

  drawOverlay() {
    const svg = $("#overlay");
    svg.replaceChildren();
    const add = (tag, attrs) => {
      const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      svg.append(el);
    };
    const k = this.scale, size = this.canvasSize();
    for (const guide of this.guides) {
      add("line", guide.axis === "x"
        ? { class: "guide", x1: guide.at * k, x2: guide.at * k, y1: 0, y2: size.h * k }
        : { class: "guide", y1: guide.at * k, y2: guide.at * k, x1: 0, x2: size.w * k });
    }
    const layer = selectedLayer();
    if (!layer || !effective(layer).visible || this.originalMode() || !editing()) return;
    const box = this.box(layer);
    if (!box) return;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => this.world(box, a * box.w / 2, b * box.h / 2));
    add("polygon", { class: "box", points: corners.map((c) => `${c.x * k},${c.y * k}`).join(" "),
      "stroke-dasharray": layer.locked ? "5 4" : "none" });
    if (layer.locked) return;
    for (const handle of this.handles(box)) {
      if (handle.type === "rotate") {
        add("line", { class: "box", x1: handle.from.x * k, y1: handle.from.y * k, x2: handle.at.x * k, y2: handle.at.y * k });
        add("circle", { class: "handle", cx: handle.at.x * k, cy: handle.at.y * k, r: 6 });
      } else {
        const corner = handle.hx && handle.hy;
        add("circle", { class: "handle", cx: handle.at.x * k, cy: handle.at.y * k, r: corner ? 5.500 : 4 });
      }
    }
  },

  // ---------------- interação

  hitHandle(point) {
    const layer = selectedLayer();
    if (!layer || layer.locked || !effective(layer).visible) return null;
    const box = this.box(layer);
    if (!box) return null;
    const reach = 10 / this.scale;
    // cantos têm prioridade sobre as bordas
    const ordered = this.handles(box).sort((a, b) => Math.abs((b.hx || 0) * (b.hy || 0)) - Math.abs((a.hx || 0) * (a.hy || 0)));
    const found = ordered.find((c) => Math.hypot(c.at.x - point.x, c.at.y - point.y) <= reach);
    return found ? { ...found, layer, box } : null;
  },

  hitLayer(point) {
    for (let i = S.project.layers.length - 1; i >= 0; i--) {
      const layer = S.project.layers[i];
      if (layer.locked || !effective(layer).visible) continue;
      const box = this.box(layer);
      if (!box) continue;
      const p = this.local(box, point);
      if (Math.abs(p.x) <= box.w / 2 && Math.abs(p.y) <= box.h / 2) return layer;
    }
    return null;
  },

  down(event) {
    if (!S.project.layers.length) return;
    $("#stage").setPointerCapture(event.pointerId);
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    if (event.button === 1 || this.spaceHeld) {
      this.drag = { type: "pan", sx: event.clientX, sy: event.clientY, px: this.panX, py: this.panY };
      return;
    }
    if (event.button !== 0 || this.originalMode()) return;
    if (!editing()) { showItem(variationIndex()); return; }     // voltar a editar a posição certa
    const point = this.pointer(event);
    const handle = this.hitHandle(point);
    if (handle) {
      this.drag = { ...handle, start: point, moved: false };
      return;
    }
    const layer = this.hitLayer(point);
    if ((layer ? layer.id : null) !== S.selected) selectLayer(layer ? layer.id : null);
    if (layer) this.drag = { type: "move", layer, box: this.box(layer), start: point, moved: false, sx: event.clientX, sy: event.clientY };
  },

  move(event) {
    const d = this.drag;
    if (!d) { this.cursor(event); return; }
    if (d.type === "pan") {
      this.panX = d.px + event.clientX - d.sx;
      this.panY = d.py + event.clientY - d.sy;
      this.layout();
      return;
    }
    const point = this.pointer(event);
    if (!d.moved && Math.hypot(point.x - d.start.x, point.y - d.start.y) * this.scale < 3) return;
    d.moved = true;
    const box = d.box;
    if (d.type === "move") {
      let x = box.x + point.x - d.start.x, y = box.y + point.y - d.start.y;
      if (event.shiftKey) {
        if (Math.abs(point.x - d.start.x) > Math.abs(point.y - d.start.y)) y = box.y; else x = box.x;
      }
      this.guides = [];
      if (!event.altKey) ({ x, y } = this.snap(box, x, y));
      setCenter(d.layer, { x, y }, box.nw);
    } else if (d.type === "rotate") {
      const angle = (p) => Math.atan2(p.y - box.y, p.x - box.x) * 180 / Math.PI;
      let rot = box.rot + angle(point) - angle(d.start);
      rot = ((rot + 180) % 360 + 360) % 360 - 180;
      if (event.shiftKey) rot = Math.round(rot / 15) * 15;
      else if (Math.abs(rot - Math.round(rot / 90) * 90) < 2) rot = Math.round(rot / 90) * 90;
      setCenter(d.layer, { rot: Math.round(rot * 10) / 10 }, box.nw);
    } else {
      this.resize(d, point, event);
    }
    live();
  },

  resize(d, point, event) {
    const { box, hx, hy } = d;
    const fromCenter = event.altKey;
    const anchor = fromCenter ? { x: box.x, y: box.y } : this.world(box, -hx * box.w / 2, -hy * box.h / 2);
    const target = { x: point.x + d.at.x - d.start.x, y: point.y + d.at.y - d.start.y };
    const v = this.local(box, target, anchor);
    const factor = fromCenter ? 2 : 1;
    const minimum = 6;
    let w = hx ? Math.max(minimum, v.x * hx * factor) : box.w;
    let h_ = hy ? Math.max(minimum, v.y * hy * factor) : box.h;
    if (hx && hy && !event.shiftKey) {                  // canto: mantém a proporção
      const f = Math.max(minimum / Math.min(box.w, box.h),
        (v.x * hx * factor * box.w + v.y * hy * factor * box.h) / (box.w ** 2 + box.h ** 2));
      w = box.w * f;
      h_ = box.h * f;
    }
    const center = fromCenter ? anchor : this.world({ x: anchor.x, y: anchor.y, rot: box.rot }, hx * w / 2, hy * h_ / 2);
    setCenter(d.layer, { x: center.x, y: center.y, sx: w / box.nw, sy: h_ / box.nh }, box.nw);
  },

  snap(box, x, y) {
    const size = this.canvasSize();
    const reach = 7 / this.scale;
    const a = box.rot * Math.PI / 180;
    const half = {
      x: (Math.abs(box.w * Math.cos(a)) + Math.abs(box.h * Math.sin(a))) / 2,
      y: (Math.abs(box.w * Math.sin(a)) + Math.abs(box.h * Math.cos(a))) / 2,
    };
    const result = { x, y };
    for (const axis of ["x", "y"]) {
      const length = axis === "x" ? size.w : size.h;
      const margin = size.h * 0.04;
      const options = [[length / 2, 0], [0, -half[axis]], [length, half[axis]], [margin, -half[axis]], [length - margin, half[axis]]];
      let best = null;
      for (const [line, offset] of options) {
        const distance = Math.abs(result[axis] + offset - line);
        if (distance < reach && (!best || distance < best.distance)) best = { distance, line, offset };
      }
      if (best) { result[axis] = best.line - best.offset; this.guides.push({ axis, at: best.line }); }
    }
    return result;
  },

  up() {
    const d = this.drag;
    this.drag = null;
    this.guides = [];
    if (d && d.moved) { History.commit(); Panels.right(); Panels.left(); this.request(); }
    this.drawOverlay();
  },

  cursor(event) {
    const stage = $("#stage");
    if (this.spaceHeld) { stage.style.cursor = "grab"; return; }
    if (!S.project.layers.length || this.originalMode()) { stage.style.cursor = ""; return; }
    if (!editing()) { stage.style.cursor = "pointer"; return; }
    const point = this.pointer(event);
    const handle = this.hitHandle(point);
    if (handle && handle.type === "rotate") stage.style.cursor = "grab";
    else if (handle) {
      const angle = (Math.atan2(handle.hy, handle.hx) * 180 / Math.PI + handle.box.rot + 360) % 180;
      stage.style.cursor = ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"][Math.round(angle / 45) % 4];
    } else stage.style.cursor = this.hitLayer(point) ? "move" : "default";
  },

  wheel(event) {
    if (!S.project.layers.length) return;
    event.preventDefault();
    const stage = $("#stage").getBoundingClientRect();
    const mx = event.clientX - stage.left - stage.width / 2, my = event.clientY - stage.top - stage.height / 2;
    const next = clamp(this.zoom * Math.exp(-event.deltaY * 0.0015), 0.2, 8);
    const ratio = next / this.zoom;
    this.panX = mx - (mx - this.panX) * ratio;
    this.panY = my - (my - this.panY) * ratio;
    this.zoom = next;
    this.layout();
    clearTimeout(this.wheelTimer);
    this.wheelTimer = setTimeout(() => this.request(), 180);
  },

  // ---------------- tira com todas as imagens que serão geradas

  drawStrip() {
    const strip = $("#filmstrip");
    const p = S.project;
    const total = Math.max(p.export.count, p.variations.length);
    strip.hidden = !p.layers.length || total < 2;
    strip.replaceChildren();
    if (strip.hidden) return;
    const shown = Math.min(total, 40);
    for (let i = 0; i < shown; i++) {
      strip.append(h("button", {
        class: "frame" + (i === S.item ? " active" : "") + (i === 0 ? " master" : ""),
        "aria-label": i === 0 ? "Imagem mestre (1)" : "Ver imagem " + (i + 1),
        title: i === 0 ? "Imagem mestre: o que você edita aqui vale para todas" : "",
        onclick: () => showItem(i),
      }, frameContent(i, this.thumbs[i])));
    }
    if (total > shown) strip.append(h("span", { class: "hint" }, `+ ${total - shown} imagens`));
    this.scheduleStrip();
  },

  scheduleStrip() {
    this.stripRun++;
    clearTimeout(this.stripTimer);
    this.stripTimer = setTimeout(() => this.renderStrip(this.stripRun), 700);
  },

  async renderStrip(run) {
    const frames = [...document.querySelectorAll("#filmstrip .frame")];
    for (let i = 0; i < frames.length; i++) {
      while (this.busy || this.drag) await new Promise((r) => setTimeout(r, 120));
      if (run !== this.stripRun) return;
      try {
        const result = await api("preview", { project: S.project, index: i, maxSide: 220 });
        if (run !== this.stripRun) return;
        this.thumbs[i] = result.image;
        frames[i].replaceChildren(...frameContent(i, result.image));
      } catch (error) { console.error(error); return; }
    }
  },

  init() {
    const stage = $("#stage");
    stage.addEventListener("pointerdown", (e) => { if (!e.target.closest("#empty")) this.down(e); });
    stage.addEventListener("pointermove", (e) => this.move(e));
    stage.addEventListener("pointerup", () => this.up());
    stage.addEventListener("pointercancel", () => this.up());
    stage.addEventListener("wheel", (e) => { if (!e.target.closest("#empty")) this.wheel(e); }, { passive: false });
    let timer;
    new ResizeObserver(() => {
      this.layout();
      clearTimeout(timer);
      timer = setTimeout(() => this.request(), 200);
    }).observe(stage);
  },
};

function frameContent(i, src) {
  return [src ? h("img", { src, alt: "" }) : "…",
    i === 0 ? h("span", { class: "crown" }, icon("crown")) : null, h("b", {}, i + 1)];
}

function showItem(index) {
  S.item = index;
  sound("tap");
  Panels.left();
  Panels.right();
  Preview.layout();
  document.querySelectorAll("#filmstrip .frame").forEach((f, i) => f.classList.toggle("active", i === index));
  Preview.request();
}

function selectLayer(id) {
  S.selected = id;
  if (id) {
    const layer = layerById(id);
    const valid = layer.type === "text" ? ["text", "layer", "fx"]
      : layer.type === "gradient" ? ["gradient", "layer"] : ["layer", "fx", "color"];
    if (!valid.includes(S.rightTab)) S.rightTab = valid[0];
    if (S.leftTab !== "positions") S.leftTab = "layers";
  }
  Panels.left();
  Panels.right();
  Preview.drawOverlay();
}
