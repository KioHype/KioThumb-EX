"use strict";

const TOKEN = new URLSearchParams(location.search).get("token") || "";

const S = {
  project: null,
  assets: {},
  selected: null,
  item: 0,              // qual imagem do lote está no preview
  presetPath: null,
  meta: null,
  settings: { sound: true, recent: [] },
  fonts: [],
  defaultFolder: "",
  hasAutosave: false,
  leftTab: "layers",
  rightTab: "layer",
  format: "yt",
  editVar: 0,           // posição que está sendo editada (0 = mestre)
  stopIndex: 0,
};

const GRADIENT_PRESETS = [
  { name: "Azul · Amarelo · Vermelho", angle: 180, stops: [{ pos: 0, color: "#3d7be0", alpha: 100 }, { pos: 50, color: "#ffd93b", alpha: 100 }, { pos: 100, color: "#e5402f", alpha: 100 }] },
  { name: "Dourado", angle: 180, stops: [{ pos: 0, color: "#fff1c9", alpha: 100 }, { pos: 55, color: "#f0c14b", alpha: 100 }, { pos: 100, color: "#c98a2b", alpha: 100 }] },
  { name: "Rosa · Roxo", angle: 135, stops: [{ pos: 0, color: "#f2a6c0", alpha: 100 }, { pos: 100, color: "#7f6ad8", alpha: 100 }] },
  { name: "Escurecer embaixo", angle: 180, stops: [{ pos: 35, color: "#000000", alpha: 0 }, { pos: 100, color: "#000000", alpha: 85 }] },
];

const presetGradient = (n) => ({ angle: GRADIENT_PRESETS[n].angle, stops: JSON.parse(JSON.stringify(GRADIENT_PRESETS[n].stops)) });

const FORMATS = [
  { id: "yt", name: "YouTube Thumbnail", w: 3840, h: 2160 },
  { id: "yt-hd", name: "YouTube leve", w: 1280, h: 720 },
  { id: "fhd", name: "Full HD", w: 1920, h: 1080 },
  { id: "shorts", name: "Shorts / Reels", w: 2160, h: 3840 },
  { id: "square", name: "Quadrado", w: 1080, h: 1080 },
  { id: "portrait", name: "Instagram retrato", w: 1080, h: 1350 },
  { id: "image", name: "Igual à minha imagem" },
];

const BLENDS = [
  ["Normal", [["normal", "Normal"]]],
  ["Escurecer", [["darken", "Escurecer"], ["multiply", "Multiplicar"], ["color-burn", "Subexposição de cor"], ["linear-burn", "Subexposição linear"]]],
  ["Clarear", [["lighten", "Clarear"], ["screen", "Tela (divisão)"], ["color-dodge", "Superexposição de cor"], ["add", "Adicionar"]]],
  ["Contraste", [["overlay", "Sobrepor"], ["soft-light", "Luz suave"], ["hard-light", "Luz forte"], ["vivid-light", "Luz viva"], ["linear-light", "Luz linear"], ["pin-light", "Luz pontual"]]],
  ["Comparação", [["difference", "Diferença"], ["exclusion", "Exclusão"], ["subtract", "Subtrair"], ["divide", "Dividir"]]],
  ["Cor", [["hue", "Matiz"], ["saturation", "Saturação"], ["color", "Cor"], ["luminosity", "Luminosidade"]]],
];

const ADJUSTS = [
  ["exposure", "Exposição"], ["brightness", "Brilho"], ["contrast", "Contraste"],
  ["saturation", "Saturação"], ["sharpness", "Nitidez"],
];

// ------------------------------------------------------------ DOM

const $ = (selector) => document.querySelector(selector);

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key === "class") el.className = value;
    else if (key === "html") el.innerHTML = value;   // só conteúdo fixo do programa
    else if (key in el && key !== "list") el[key] = value;
    else el.setAttribute(key, value);
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child.nodeType ? child : document.createTextNode(child));
  }
  return el;
}

const ICONS = {
  plus: "M12 5v14M5 12h14",
  image: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9h.01",
  hash: "M9 4 7 20M17 4l-2 16M4 9h17M3 15h17",
  text: "M5 6V4h14v2M12 4v16M9 20h6",
  eye: "M2 12s3.5-6 10-6 10 6 10 6-3.500 6-10 6S2 12 2 12zM12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z",
  eyeOff: "M4 4l16 16M9.500 6.300A11 11 0 0 1 12 6c6.500 0 10 6 10 6a17 17 0 0 1-3 3.600M6.200 7.800C3.500 9.600 2 12 2 12s3.500 6 10 6a11 11 0 0 0 3-.4",
  lock: "M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3",
  unlock: "M6 11h12v9H6zM9 11V8a3 3 0 0 1 5.700-1.300",
  trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  up: "M6 14l6-6 6 6",
  down: "M6 10l6 6 6-6",
  undo: "M9 7 4 12l5 5M4 12h10a6 6 0 0 1 6 6",
  redo: "M15 7l5 5-5 5M20 12H10a6 6 0 0 0-6 6",
  save: "M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6",
  open: "M3 7V5h6l2 2h10v12H3z",
  file: "M7 3h7l4 4v14H7zM14 3v4h4",
  sound: "M4 10v4h4l5 4V6L8 10zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12",
  mute: "M4 10v4h4l5 4V6L8 10zM17 9l5 6M22 9l-5 6",
  help: "M9.500 9a2.500 2.500 0 1 1 3.500 2.300c-.7.3-1 .9-1 1.700v.5M12 17h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  crop: "M7 3v14h14M3 7h14v14",
  mirror: "M12 3v18M8 7l-5 5 5 5zM16 7l5 5-5 5z",
  swap: "M4 8h13l-3-3M20 16H7l3 3",
  close: "M6 6l12 12M18 6 6 18",
  fit: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2",
  spark: "M12 3l2 6 6 3-6 3-2 6-2-6-6-3 6-3z",
  crown: "M3 8l4.500 4L12 5l4.500 7L21 8l-2 11H5z",
  gradient: "M4 4h16v16H4zM4 12h16M4 8h16M4 16h16",
};

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "i");
  svg.setAttribute("viewBox", "0 0 24 24");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}

// ------------------------------------------------------------ servidor

async function api(route, body, { raw, headers = {}, blob } = {}) {
  const options = { method: "POST", headers: { "X-Token": TOKEN, ...headers } };
  if (raw) options.body = raw;
  else {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body || {});
  }
  let response;
  try { response = await fetch("/api/" + route, options); }
  catch { throw new Error("Perdi a conexão com o programa. Feche a janela e abra o KioThumb-EX de novo."); }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Algo deu errado.");
  }
  return blob ? response.blob() : response.json();
}

const assetUrl = (id, max = 96) => `/api/asset/${id}?max=${max}&token=${encodeURIComponent(TOKEN)}`;

async function uploadAsset(file, kind = "image") {
  const info = await api("asset", null, {
    raw: file,
    headers: { "X-Name": encodeURIComponent(file.name || "colada.png"), "X-Kind": kind,
               "Content-Type": "application/octet-stream" },
  });
  S.assets[info.id] = info;
  return info;
}

function pickFiles(accept, multiple = false) {
  return new Promise((resolve) => {
    const input = $("#file-input");
    input.accept = accept;
    input.multiple = multiple;
    input.value = "";
    input.onchange = () => resolve([...input.files]);
    input.click();
  });
}

// ------------------------------------------------------------ avisos e sons

function toast(message, isError = false) {
  const el = h("div", { class: "toast" + (isError ? " error" : "") }, message);
  $("#toasts").append(el);
  setTimeout(() => el.remove(), isError ? 6500 : 3200);
  if (isError) sound("error");
}

const fail = (error) => { console.error(error); toast(error.message || String(error), true); };

let audio = null;
const SOUNDS = {
  tap: [[620, 0, .05]],
  toggle: [[480, 0, .045], [640, .035, .05]],
  add: [[520, 0, .07], [780, .06, .09]],
  generate: [[392, 0, .09], [523, .07, .09], [659, .14, .12]],
  done: [[523, 0, .16], [659, .1, .16], [784, .2, .18], [1047, .31, .3]],
  save: [[660, 0, .08], [990, .075, .14]],
  error: [[260, 0, .12], [196, .1, .18]],
};

function sound(name) {
  if (!S.settings.sound) return;
  try {
    audio = audio || new AudioContext();
    if (audio.state === "suspended") audio.resume();
    for (const [frequency, delay, length] of SOUNDS[name] || SOUNDS.tap) {
      const start = audio.currentTime + delay;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = "sine";
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.035, start + 0.008);   // bem baixinho
      gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
      osc.connect(gain).connect(audio.destination);
      osc.start(start);
      osc.stop(start + length + 0.02);
    }
  } catch { /* sem áudio disponível */ }
}

// ------------------------------------------------------------ projeto

const uid = () => Math.random().toString(36).slice(2, 10);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clone = (value) => JSON.parse(JSON.stringify(value));

function blankProject(w = 3840, h_ = 2160) {
  return {
    version: 1, name: "Sem título", canvas: { w, h: h_, bg: null }, layers: [],
    adjust: { exposure: 0, brightness: 0, contrast: 0, saturation: 0, sharpness: 0 },
    variations: [{ id: "base", name: "Posição 1", overrides: {} }],
    batch: { items: [], fit: "cover" },
    export: { count: 1, format: "png", quality: 95, width: 0, perImageSize: false, pattern: "thumb_{n}" },
  };
}

function baseLayer(type, name) {
  const H = S.project.canvas.h;
  return {
    id: uid(), type, name, visible: true, locked: false, flip: false,
    x: S.project.canvas.w / 2, y: H / 2, sx: 1, sy: 1, rot: 0, opacity: 100, blend: "normal",
    adjust: { exposure: 0, brightness: 0, contrast: 0, saturation: 0, sharpness: 0 },
    stroke: { on: false, color: "#ffffff", width: Math.max(2, Math.round(H * .008)), position: "outside", opacity: 100, blend: "normal", corners: "sharp" },
    shadow: { on: false, color: "#000000", blur: Math.round(H * .006), dx: Math.round(H * .012), dy: Math.round(H * .016), opacity: 70, blend: "normal", withStroke: false },
    cuts: [], fill: "solid", gradient: presetGradient(1),
  };
}

const layerById = (id) => S.project.layers.find((l) => l.id === id);
const selectedLayer = () => layerById(S.selected);
const variationIndex = () => Math.min(S.editVar || 0, S.project.variations.length - 1);
/** Só dá para mexer na imagem que está na posição em edição; as outras são só visualização. */
const editing = () => S.item % S.project.variations.length === variationIndex();
function snapToEdit() {
  if (editing()) return;
  S.item = variationIndex();
  document.querySelectorAll("#filmstrip .frame").forEach((f, i) => f.classList.toggle("active", i === S.item));
  Preview.layout();
}
function backToMaster() { S.editVar = 0; showItem(0); }
const variation = () => S.project.variations[variationIndex()];
const POSITION_KEYS = ["x", "y", "sx", "sy", "rot", "visible", "anchor"];

/** Camada com a posição da variação que está sendo vista. */
function effective(layer) {
  return { ...layer, ...(variation().overrides[layer.id] || {}) };
}

/** Grava posição/tamanho: na posição 1 altera a base; nas outras, só aquela posição. */
function setPosition(layer, values) {
  snapToEdit();
  if (variationIndex() === 0) { Object.assign(layer, values); return; }
  let override = variation().overrides[layer.id];
  if (!override) {
    override = {};
    for (const key of POSITION_KEYS) override[key] = layer[key];
    variation().overrides[layer.id] = override;
  }
  Object.assign(override, values);
}

/**
 * Texto preso por uma borda: x,y guardados = meio da borda esquerda (ou direita) do texto.
 * Assim, quando o número cresce (9 -> 10) a borda presa não sai do lugar.
 * Estas funções convertem entre esse ponto guardado e o CENTRO que se vê na tela.
 */
const anchorDir = (view) => (view.type === "text" ? ({ left: 1, right: -1 }[view.anchor] || 0) : 0);

function centerOf(view, naturalW) {
  const half = anchorDir(view) * naturalW * view.sx / 2, a = view.rot * Math.PI / 180;
  return { x: view.x + half * Math.cos(a), y: view.y + half * Math.sin(a) };
}

/** Como setPosition, mas x,y recebidos são o CENTRO visível da caixa. */
function setCenter(layer, values, naturalW) {
  const view = effective(layer);
  const c = centerOf(view, naturalW);
  const next = { ...view, x: c.x, y: c.y, ...values };
  const half = anchorDir(next) * naturalW * next.sx / 2, a = next.rot * Math.PI / 180;
  setPosition(layer, { ...values, x: next.x - half * Math.cos(a), y: next.y - half * Math.sin(a) });
}

/** A base e todas as posições próprias de uma camada. */
function placements(layer) {
  return [layer, ...S.project.variations.map((v) => v.overrides[layer.id]).filter(Boolean)];
}

// ------------------------------------------------------------ histórico

const History = {
  stack: [], index: -1, autosaveTimer: null,
  reset() {
    this.stack = [JSON.stringify(S.project)];
    this.index = 0;
  },
  commit() {
    const snapshot = JSON.stringify(S.project);
    if (snapshot === this.stack[this.index]) return;
    this.stack.length = this.index + 1;
    this.stack.push(snapshot);
    if (this.stack.length > 120) this.stack.shift();
    this.index = this.stack.length - 1;
    this.afterChange();
  },
  step(direction) {
    const next = this.index + direction;
    if (next < 0 || next >= this.stack.length) return;
    this.index = next;
    S.project = JSON.parse(this.stack[next]);
    if (!selectedLayer()) S.selected = null;
    sound("tap");
    refresh();
    this.afterChange();
  },
  afterChange() {
    updateTopbar();
    Preview.scheduleStrip();
    clearTimeout(this.autosaveTimer);
    if (!S.project.layers.length) return;
    this.autosaveTimer = setTimeout(() => {
      api("autosave", { project: S.project }).then(() => { S.hasAutosave = true; }).catch(console.error);
    }, 2000);
  },
};

/** Mudança ao vivo (arrastando um controle): só atualiza o preview. */
function live() { Preview.request(true); Preview.drawOverlay(); }
/** Mudança concluída: preview em qualidade cheia e entrada no histórico. */
function commit() { History.commit(); Preview.request(); Preview.drawOverlay(); }
/** Mudança de estrutura: além disso reconstrói os painéis. */
function changed() { History.commit(); refresh(); }

function refresh() {
  const total = S.project.export.count;
  if (S.item >= Math.max(total, S.project.variations.length)) S.item = 0;
  if (S.editVar >= S.project.variations.length) S.editVar = 0;
  updateTopbar();
  Panels.left();
  Panels.right();
  Panels.bottom();
  Preview.layout();
  Preview.drawStrip();
  Preview.request();
}

// ------------------------------------------------------------ controles

function field(label, control, extra) {
  return h("div", { class: "field" + (extra ? " " + extra : "") }, h("label", {}, label), control);
}

function slider(label, value, min, max, onValue, { step = 1, reset } = {}) {
  const range = h("input", { type: "range", min, max, step, "aria-label": label });
  const number = h("input", { type: "number", step, "aria-label": label });
  const paint = (v) => range.style.setProperty("--fill", clamp((v - min) / (max - min) * 100, 0, 100) + "%");
  const show = (v) => { range.value = v; number.value = Math.round(v * 100) / 100; paint(v); };
  show(value);
  range.addEventListener("input", () => { const v = +range.value; number.value = v; paint(v); onValue(v); live(); });
  range.addEventListener("change", commit);
  number.addEventListener("change", () => {
    if (number.value === "" || !isFinite(+number.value)) { number.value = range.value; return; }
    const v = +number.value; range.value = v; paint(v); onValue(v); commit();
  });
  const caption = h("label", { title: "Dois cliques para voltar ao padrão" }, label);
  if (reset !== undefined) caption.addEventListener("dblclick", () => { show(reset); onValue(reset); commit(); });
  return h("div", { class: "slider" }, caption, range, number);
}

function toggle(label, value, onValue) {
  const input = h("input", { type: "checkbox", checked: value, "aria-label": label });
  input.addEventListener("change", () => { sound("toggle"); onValue(input.checked); });
  return h("span", { class: "switch" }, input, h("span"));
}

function select(options, value, onValue, label) {
  const el = h("select", { "aria-label": label });
  for (const [first, second] of options) {
    if (Array.isArray(second)) el.append(h("optgroup", { label: first }, second.map(([v, n]) => h("option", { value: v }, n))));
    else el.append(h("option", { value: first }, second));
  }
  el.value = value;
  el.addEventListener("change", () => onValue(el.value));
  return el;
}

const blendSelect = (value, onValue) => field("Modo de mesclagem",
  select(BLENDS, value, (v) => { onValue(v); commit(); }, "Modo de mesclagem"));

function colorPicker(value, onValue) {
  const presets = ["#ffffff", "#111118", "#fff1c9", "#e8a0a8", "#e7b48c", "#9fcdb0", "#8fb3e0", "#aaa0e8"];
  const input = h("input", { type: "color", value, title: "Outra cor", "aria-label": "Outra cor" });
  const buttons = presets.map((color) => h("button", {
    class: "swatch" + (color === value ? " active" : ""), style: `background:${color}`, "aria-label": "Cor " + color,
    onclick: () => { input.value = color; mark(color); onValue(color); commit(); },
  }));
  const mark = (color) => buttons.forEach((b, i) => b.classList.toggle("active", presets[i] === color));
  input.addEventListener("input", () => { mark(input.value); onValue(input.value); live(); });
  input.addEventListener("change", commit);
  return h("div", { class: "swatches" }, buttons, input);
}

function segmented(options, value, onValue) {
  return h("div", { class: "segmented" }, options.map(([id, label]) => h("button", {
    class: id === value ? "active" : "", onclick: () => { sound("tap"); onValue(id); },
  }, label)));
}

function modal(title, { wide, full, onClose } = {}) {
  const body = h("div", { class: "modal-body" });
  const foot = h("div", { class: "modal-foot" });
  const closeButton = h("button", { class: "btn ghost icon", "aria-label": "Fechar", onclick: () => close() }, icon("close"));
  const box = h("div", { class: "modal" + (wide ? " wide" : "") + (full ? " full" : ""), role: "dialog", "aria-label": title },
    h("div", { class: "modal-head" }, h("h3", {}, title), closeButton), body, foot);
  const veil = h("div", { class: "veil" }, box);
  let open = true;
  function close() {
    if (!open) return;
    open = false;
    veil.remove();
    if (onClose) onClose();
  }
  veil.close = close;
  $("#modals").append(veil);
  return { box, body, foot, close, closeButton, veil };
}

function confirmBox(title, message, yes = "Continuar") {
  return new Promise((resolve) => {
    let answer = false;
    const m = modal(title, { onClose: () => resolve(answer) });
    m.body.append(h("p", {}, message));
    m.foot.append(h("button", { class: "btn", onclick: m.close }, "Cancelar"),
      h("button", { class: "btn primary", onclick: () => { answer = true; m.close(); } }, yes));
  });
}

function promptBox(title, label, value) {
  return new Promise((resolve) => {
    let answer = null;
    const m = modal(title, { onClose: () => resolve(answer) });
    const input = h("input", { type: "text", value });
    const ok = () => { answer = input.value.trim(); m.close(); };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") ok(); });
    m.body.append(field(label, input));
    m.foot.append(h("button", { class: "btn", onclick: m.close }, "Cancelar"),
      h("button", { class: "btn primary", onclick: ok }, "OK"));
    input.focus();
    input.select();
  });
}

// ------------------------------------------------------------ degradê

function rgbaCss(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${alpha / 100})`;
}

function gradientCss(grad, angle = 90) {
  const stops = [...grad.stops].sort((a, b) => a.pos - b.pos);
  return `linear-gradient(${angle}deg, ${stops.map((s) => `${rgbaCss(s.color, s.alpha)} ${s.pos}%`).join(",")})`;
}

function sampleGradient(grad, pos) {
  const stops = [...grad.stops].sort((a, b) => a.pos - b.pos);
  if (pos <= stops[0].pos) return { ...stops[0] };
  for (let i = 1; i < stops.length; i++) {
    if (pos <= stops[i].pos) {
      const a = stops[i - 1], b = stops[i], t = (pos - a.pos) / Math.max(b.pos - a.pos, 1e-6);
      const ca = parseInt(a.color.slice(1), 16), cb = parseInt(b.color.slice(1), 16);
      const mix = (shift) => Math.round(((ca >> shift & 255) * (1 - t)) + ((cb >> shift & 255) * t));
      const hex = "#" + [16, 8, 0].map((sh) => mix(sh).toString(16).padStart(2, "0")).join("");
      return { color: hex, alpha: Math.round(a.alpha * (1 - t) + b.alpha * t) };
    }
  }
  return { ...stops[stops.length - 1] };
}

/** Editor de degradê: barra com as cores, clique para adicionar, arraste para mudar o lugar. */
function gradientEditor(grad) {
  if (S.stopIndex >= grad.stops.length) S.stopIndex = 0;
  const wrap = h("div", { class: "gradient-editor" });
  const fill = h("div", { class: "gradfill" });
  const bar = h("div", { class: "gradbar", title: "Clique na barra para adicionar uma cor" }, fill);
  const marks = [];
  const sortKeepingSelection = () => {
    const current = grad.stops[S.stopIndex];
    grad.stops.sort((a, b) => a.pos - b.pos);
    S.stopIndex = Math.max(0, grad.stops.indexOf(current));
  };
  const paint = () => {
    fill.style.background = gradientCss(grad, 90);
    marks.forEach((mark, i) => { mark.style.left = grad.stops[i].pos + "%"; });
  };

  grad.stops.forEach((stop, i) => {
    const mark = h("button", {
      class: "stopmark" + (i === S.stopIndex ? " active" : ""), style: `background:${stop.color}`,
      "aria-label": "Cor " + (i + 1) + " do degradê", title: "Arraste para mover",
    });
    mark.addEventListener("pointerdown", (event) => {
      event.stopPropagation();
      mark.setPointerCapture(event.pointerId);
      S.stopIndex = i;
      marks.forEach((m, n) => m.classList.toggle("active", n === i));
      showDetail();
      mark.dragging = true;
    });
    mark.addEventListener("pointermove", (event) => {
      if (!mark.dragging) return;
      const rect = bar.getBoundingClientRect();
      stop.pos = clamp(Math.round((event.clientX - rect.left) / rect.width * 100), 0, 100);
      paint();
      posInput.value = stop.pos;
      live();
    });
    mark.addEventListener("pointerup", () => {
      if (!mark.dragging) return;
      mark.dragging = false;
      sortKeepingSelection();
      History.commit();
      Panels.right();
      Panels.left();
    });
    marks.push(mark);
    bar.append(mark);
  });
  bar.addEventListener("pointerdown", (event) => {
    if (event.target !== bar && event.target !== fill) return;
    const rect = bar.getBoundingClientRect();
    const pos = clamp(Math.round((event.clientX - rect.left) / rect.width * 100), 0, 100);
    grad.stops.push({ pos, ...sampleGradient(grad, pos) });
    grad.stops.sort((a, b) => a.pos - b.pos);
    S.stopIndex = grad.stops.findIndex((s) => s.pos === pos);
    sound("add");
    changed();
  });

  const detail = h("div", { class: "stop-detail" });
  const colorInput = h("input", { type: "color", "aria-label": "Cor selecionada" });
  const posInput = h("input", { type: "number", min: 0, max: 100, "aria-label": "Posição da cor (%)" });
  const alphaInput = h("input", { type: "number", min: 0, max: 100, "aria-label": "Opacidade da cor (%)" });
  const removeButton = h("button", { class: "btn small soft-rose", onclick: () => {
    if (grad.stops.length <= 2) return;
    grad.stops.splice(S.stopIndex, 1);
    S.stopIndex = 0;
    sound("tap");
    changed();
  } }, icon("trash"), "Remover");
  const showDetail = () => {
    const stop = grad.stops[S.stopIndex];
    colorInput.value = stop.color;
    posInput.value = stop.pos;
    alphaInput.value = stop.alpha;
    removeButton.disabled = grad.stops.length <= 2;
  };
  colorInput.addEventListener("input", () => {
    const stop = grad.stops[S.stopIndex];
    stop.color = colorInput.value;
    marks[S.stopIndex].style.background = stop.color;
    paint();
    live();
  });
  colorInput.addEventListener("change", () => { commit(); Panels.left(); });
  posInput.addEventListener("change", () => {
    grad.stops[S.stopIndex].pos = clamp(Math.round(+posInput.value || 0), 0, 100);
    sortKeepingSelection();
    changed();
  });
  alphaInput.addEventListener("change", () => {
    grad.stops[S.stopIndex].alpha = clamp(Math.round(+alphaInput.value), 0, 100);
    changed();
  });
  detail.append(h("div", { class: "grid-3" },
    field("Cor", colorInput), field("Lugar %", posInput), field("Opacidade %", alphaInput)), removeButton);
  showDetail();
  paint();

  const presets = h("div", { class: "chips left" }, GRADIENT_PRESETS.map((preset) => h("button", {
    class: "chip", onclick: () => { grad.angle = preset.angle; grad.stops = clone(preset.stops); S.stopIndex = 0; sound("tap"); changed(); },
  }, preset.name)));
  wrap.append(h("div", { class: "gradwrap" }, bar), detail,
    slider("Ângulo", grad.angle, 0, 360, (v) => { grad.angle = v; }, { reset: 90 }),
    h("div", { class: "row" },
      h("button", { class: "btn small", onclick: () => { grad.stops.forEach((s) => { s.pos = 100 - s.pos; }); grad.stops.sort((a, b) => a.pos - b.pos); S.stopIndex = 0; sound("tap"); changed(); } }, icon("swap"), "Inverter cores"),
      h("span", { class: "hint grow" }, "Opacidade menor que 100 faz a cor sumir.")),
    h("div", { class: "label" }, "Modelos"), presets);
  return wrap;
}
