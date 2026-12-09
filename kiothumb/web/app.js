"use strict";

function saveSettings(changes) {
  Object.assign(S.settings, changes);
  api("settings", changes).catch(console.error);
}

function updateTopbar() {
  const name = $("#project-name");
  if (!name) return;
  name.textContent = S.project.name;
  $("#undo").disabled = History.index <= 0;
  $("#redo").disabled = History.index >= History.stack.length - 1;
}

function buildTopbar() {
  const mute = h("button", { class: "btn ghost icon", title: "Sons", "aria-label": "Ligar ou desligar sons", onclick: () => {
    saveSettings({ sound: !S.settings.sound });
    mute.replaceChildren(icon(S.settings.sound ? "sound" : "mute"));
    sound("toggle");
  } }, icon(S.settings.sound ? "sound" : "mute"));
  $("#topbar").replaceChildren(
    h("div", { class: "brand" }, h("img", { src: "/static/icon.svg", alt: "" }), h("span", {}, "KioThumb", h("em", {}, "-EX"))),
    h("span", { id: "project-name", class: "project-name" }),
    h("span", { class: "spacer" }),
    h("button", { id: "undo", class: "btn ghost icon", title: "Desfazer  Ctrl+Z", "aria-label": "Desfazer", onclick: () => History.step(-1) }, icon("undo")),
    h("button", { id: "redo", class: "btn ghost icon", title: "Refazer  Ctrl+Y", "aria-label": "Refazer", onclick: () => History.step(1) }, icon("redo")),
    h("span", { class: "sep" }),
    h("div", { id: "preset-buttons", class: "row" },
      h("button", { class: "btn ghost", onclick: () => Actions.newProject() }, icon("file"), h("span", { class: "hide-narrow" }, "Novo")),
      h("button", { class: "btn ghost", title: "Ctrl+O", onclick: () => Actions.openPreset() }, icon("open"), "Abrir preset"),
      h("button", { class: "btn soft-blue", title: "Ctrl+S  ·  Salvar como: Ctrl+Shift+S", onclick: () => Actions.savePreset() }, icon("save"), "Salvar preset"),
      h("span", { class: "sep" }), mute,
      h("button", { class: "btn ghost icon", title: "Ajuda e tutoriais", "aria-label": "Ajuda", onclick: () => Help.open() }, icon("help"))));
}

const Actions = {

  load(project, assets = [], path = null) {
    assets.forEach((a) => { S.assets[a.id] = a; });
    S.project = project;
    S.presetPath = path;
    S.selected = null;
    S.item = 0;
    S.editVar = 0;
    S.meta = null;
    S.leftTab = "layers";
    Preview.thumbs = [];
    Preview.zoom = 1;
    Preview.panX = Preview.panY = 0;
    $("#render").removeAttribute("src");
    History.reset();
    refresh();
  },

  async newProject() {
    if (S.project.layers.length && !(await confirmBox("Novo projeto", "O projeto atual sai da tela. Salve como preset antes se quiser guardar.", "Novo projeto"))) return;
    sound("tap");
    this.load(blankProject());
  },

  async demo(name) {
    try {
      const result = await api("demo", { name });
      this.load(result.project, result.assets);
      if (name !== "coracao" && name !== "ajustes") selectLayer("num");
      if (name === "posicao" || name === "logo" || name === "completo") S.leftTab = "positions";
      if (name === "lote" || name === "ajustes") S.leftTab = "batch";
      Panels.left();
      sound("add");
    } catch (error) { fail(error); }
  },

  // ---------------- camadas

  async addImages(files) {
    files = files || await pickFiles("image/*", true);
    if (!files.length) return;
    try {
      for (const file of files) {
        const info = await uploadAsset(file);
        this.insertImage(info);
      }
      sound("add");
      changed();
    } catch (error) { fail(error); changed(); }
  },

  insertImage(info) {
    const first = !S.project.layers.length;
    if (first) {
      const format = FORMATS.find((f) => f.id === S.format);
      let w = format.w, height = format.h;
      if (!w) {
        const k = Math.min(1, 8192 / Math.max(info.w, info.h));
        w = Math.max(16, Math.round(info.w * k)); height = Math.max(16, Math.round(info.h * k));
      }
      Object.assign(S.project.canvas, { w, h: height });
    }
    const { w, h: height } = S.project.canvas;
    const layer = baseLayer("image", first ? "Imagem principal" : info.name.replace(/\.[^.]+$/, ""));
    layer.asset = info.id;
    layer.slot = first;
    layer.locked = false;
    const k = first ? Math.max(w / info.w, height / info.h) : Math.min(w * .35 / info.w, height * .35 / info.h);
    layer.sx = layer.sy = k;
    S.project.layers.push(layer);
    if (!first) S.selected = layer.id;
    S.rightTab = "layer";
  },

  addText(content) {
    const first = !S.project.layers.length;
    const { w, h: height } = S.project.canvas;
    const isNumber = content.includes("{n}");
    const layer = baseLayer("text", isNumber ? "Número" : "Texto");
    Object.assign(layer, {
      text: content, font: "arial-bold", color: "#ffffff", align: "center",
      anchor: isNumber ? "left" : "center",
      size: Math.round(Math.min(w, height) * (isNumber ? .38 : .2)),
      numbering: { start: 1, step: 1, pad: 1 },
      x: isNumber ? Math.round(w * .06) : w / 2, y: Math.round(height * (isNumber ? .72 : .5)),
    });
    layer.stroke.on = layer.shadow.on = true;
    layer.stroke.color = "#17162a";
    layer.stroke.width = Math.max(2, Math.round(Math.min(w, height) * .012));
    S.project.layers.push(layer);
    if (first && !S.project.canvas.bg) S.project.canvas.bg = "#2a2c42";
    S.editVar = 0;
    S.item = 0;
    S.selected = layer.id;
    S.rightTab = "text";
    if (isNumber && S.project.export.count === 1) {
      S.project.export.count = 10;
      toast("Quantidade ajustada para 10. Você pode mudar ali embaixo.");
    }
    sound("add");
    changed();
  },

  addGradient() {
    const { w, h: height } = S.project.canvas;
    const layer = baseLayer("gradient", "Degradê");
    Object.assign(layer, { sx: w / 1000, sy: height / 1000, gradient: presetGradient(3) });
    const firstImage = S.project.layers.findIndex((l) => l.type === "image");
    S.project.layers.splice(firstImage + 1 || S.project.layers.length, 0, layer);   // logo acima da imagem
    S.editVar = 0;
    S.item = 0;
    S.stopIndex = 0;
    S.selected = layer.id;
    S.rightTab = "gradient";
    sound("add");
    changed();
  },

  remove() {
    const layer = selectedLayer();
    if (!layer) return;
    S.project.layers = S.project.layers.filter((l) => l !== layer);
    S.project.variations.forEach((v) => delete v.overrides[layer.id]);
    S.selected = null;
    sound("tap");
    changed();
  },

  duplicate() {
    const layer = selectedLayer();
    if (!layer) return;
    const copy = { ...clone(layer), id: uid(), name: layer.name + " (cópia)", slot: false, locked: false };
    const offset = Math.round(S.project.canvas.h * .03);
    copy.x += offset; copy.y += offset;
    for (const v of S.project.variations) {
      const o = v.overrides[layer.id];
      if (o) v.overrides[copy.id] = { ...o, x: o.x + offset, y: o.y + offset };
    }
    S.project.layers.splice(S.project.layers.indexOf(layer) + 1, 0, copy);
    S.selected = copy.id;
    sound("add");
    changed();
  },

  shift(direction) {
    const list = S.project.layers, index = list.indexOf(selectedLayer()), next = index + direction;
    if (index < 0 || next < 0 || next >= list.length) return;
    [list[index], list[next]] = [list[next], list[index]];
    sound("tap");
    changed();
  },

  moveLayerTo(id, targetId) {
    const list = S.project.layers;
    const from = list.findIndex((l) => l.id === id), to = list.findIndex((l) => l.id === targetId);
    if (from < 0 || to < 0 || from === to) return;
    const [layer] = list.splice(from, 1);
    list.splice(to, 0, layer);
    changed();
  },

  place(col, row) {
    const layer = selectedLayer(), box = layer && Preview.box(layer);
    if (!box) return;
    const size = S.project.canvas, margin = size.h * .04;
    const a = box.rot * Math.PI / 180;
    const bw = Math.abs(box.w * Math.cos(a)) + Math.abs(box.h * Math.sin(a));
    const bh = Math.abs(box.w * Math.sin(a)) + Math.abs(box.h * Math.cos(a));
    setCenter(layer, {
      x: [margin + bw / 2, size.w / 2, size.w - margin - bw / 2][col],
      y: [margin + bh / 2, size.h / 2, size.h - margin - bh / 2][row],
    }, box.nw);
    sound("tap");
    changed();
  },

  setAnchor(layer, mode) {
    const box = Preview.box(layer);
    if (!box) return;
    setCenter(layer, { anchor: mode }, box.nw);       // o número não se mexe na tela; só muda a borda presa
    sound("tap");
    changed();
  },

  fill(mode) {
    const layer = selectedLayer(), box = layer && Preview.box(layer);
    if (!box) return;
    const { w, h: height } = S.project.canvas;
    const k = (mode === "cover" ? Math.max : Math.min)(w / box.nw, height / box.nh);
    setPosition(layer, { x: w / 2, y: height / 2, sx: k, sy: k, rot: 0 });
    sound("tap");
    changed();
  },

  async replaceImage(layer) {
    const [file] = await pickFiles("image/*");
    if (!file) return;
    try {
      const old = S.assets[layer.asset];
      const info = await uploadAsset(file);
      const pick = layer.slot ? Math.max : Math.min;
      for (const place of placements(layer)) {
        const k = pick(old.w * place.sx / info.w, old.h * place.sy / info.h);
        place.sx = place.sy = k;
      }
      layer.asset = info.id;
      sound("add");
      changed();
    } catch (error) { fail(error); }
  },

  async setFont(layer, value) {
    try {
      if (value === "upload") {
        const [file] = await pickFiles(".ttf,.otf");
        if (file) layer.font = "asset:" + (await uploadAsset(file, "font")).id;
      } else if (value === "system") {
        await this.systemFonts(layer);
        return;
      } else layer.font = value;
    } catch (error) { fail(error); }
    changed();
  },

  async systemFonts(layer) {
    const { fonts } = await api("system-fonts");
    if (!fonts.length) { toast("Não encontrei fontes instaladas.", true); Panels.right(); return; }
    const m = modal("Fontes do computador", { onClose: () => Panels.right() });
    const search = h("input", { type: "text", placeholder: "Procurar fonte…" });
    const list = h("div", { class: "list", style: "height:320px;overflow-y:auto" });
    const draw = () => {
      const query = search.value.toLowerCase();
      list.replaceChildren(...fonts.filter((f) => f.name.toLowerCase().includes(query)).slice(0, 200).map((f) => h("button", {
        class: "item", onclick: async () => {
          try {
            const info = await api("system-fonts/use", { path: f.path });
            S.assets[info.id] = info;
            layer.font = "asset:" + info.id;
            m.close();
            changed();
          } catch (error) { fail(error); }
        },
      }, h("span", { class: "name" }, f.name))));
    };
    search.addEventListener("input", draw);
    m.body.append(search, list);
    draw();
    search.focus();
  },

  // ---------------- posições

  showVariation(index) {
    S.editVar = index;
    showItem(index);
  },

  addVariation(overrides) {
    const p = S.project;
    const copy = overrides || clone(variation().overrides);
    p.variations.push({ id: uid(), name: `Posição ${p.variations.length + 1}`, overrides: copy });
    if (p.export.count < p.variations.length) p.export.count = p.variations.length;
    S.item = p.variations.length - 1;
    S.editVar = S.item;
    S.leftTab = "positions";
    sound("add");
    changed();
    if (!overrides) toast("Agora arraste as camadas: o que mudar vale só nesta posição.");
  },

  mirrorVariation() {
    const layer = selectedLayer();
    if (!layer) return;
    const view = effective(layer);
    const overrides = clone(variation().overrides);
    overrides[layer.id] = {};
    for (const key of POSITION_KEYS) overrides[layer.id][key] = view[key];
    overrides[layer.id].x = S.project.canvas.w - view.x;
    // Espelhar também troca a borda presa: o número passa a crescer para o lado do meio da tela.
    const flipped = { left: "right", right: "left" }[view.anchor];
    if (view.type === "text" && flipped) overrides[layer.id].anchor = flipped;
    // Se a posição 2 já existe e não mexe nesta camada, junta nela em vez de criar outra.
    const second = S.project.variations[1];
    if (S.project.variations.length === 2 && variationIndex() === 0 && !second.overrides[layer.id]) {
      second.overrides[layer.id] = overrides[layer.id];
      S.item = 1;
      S.editVar = 1;
      sound("add");
      changed();
      return;
    }
    this.addVariation(overrides);
  },

  removeVariation(index) {
    S.project.variations.splice(index, 1);
    S.project.variations.forEach((v, i) => { if (/^Posição \d+$/.test(v.name)) v.name = `Posição ${i + 1}`; });
    S.item = 0;
    S.editVar = 0;
    sound("tap");
    changed();
  },

  async renameVariation(index) {
    const name = await promptBox("Renomear posição", "Nome", S.project.variations[index].name);
    if (name) { S.project.variations[index].name = name; changed(); }
  },

  // ---------------- lote

  async addBatch(files) {
    files = files || await pickFiles("image/*", true);
    if (!files.length) return;
    files.sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true }));
    const p = S.project;
    try {
      for (const file of files) {
        const info = await uploadAsset(file);
        if (!p.layers.some((l) => l.type === "image")) this.insertImage(info);
        p.batch.items.push({ asset: info.id, name: info.name });
      }
      sound("add");
    } catch (error) { fail(error); }
    if (!p.layers.some((l) => l.slot)) {
      const first = p.layers.find((l) => l.type === "image");
      if (first) first.slot = true;
    }
    if (p.batch.items.length) p.export.count = Math.min(999, p.batch.items.length);
    S.leftTab = "batch";
    S.item = 0;
    changed();
  },

  // ---------------- projeto

  async setFormat(id) {
    const p = S.project;
    let target = FORMATS.find((f) => f.id === id);
    if (!target || !target.w) {
      const answer = await promptBox("Tamanho do projeto", "Largura x altura em pixels", `${p.canvas.w}x${p.canvas.h}`);
      const match = answer && answer.match(/^\s*(\d+)\s*[x×*]\s*(\d+)\s*$/i);
      if (!match) { if (answer !== null) toast("Escreva no formato 1920x1080.", true); Panels.right(); return; }
      target = { w: clamp(+match[1], 16, 8192), h: clamp(+match[2], 16, 8192) };
    }
    const kx = target.w / p.canvas.w, ky = target.h / p.canvas.h, k = Math.min(kx, ky);
    for (const layer of p.layers) {
      let cover = null;
      const info = layer.type === "image" && S.assets[layer.asset];
      if (info && layer.slot && !layer.cuts.length) cover = Math.max(target.w / info.w, target.h / info.h);
      for (const place of placements(layer)) {
        place.x *= kx; place.y *= ky;
        if (layer.type === "gradient") { place.sx *= kx; place.sy *= ky; }
        else if (cover) { place.sx = place.sy = cover; } else { place.sx *= k; place.sy *= k; }
      }
      layer.stroke.width *= k;
      for (const key of ["blur", "dx", "dy"]) layer.shadow[key] *= k;
    }
    Object.assign(p.canvas, { w: target.w, h: target.h });
    p.export.width = 0;
    Preview.resetView();
    sound("tap");
    changed();
  },

  async savePreset(asNew = false) {
    if (!S.project.layers.length) { toast("Adicione algo antes de salvar."); return; }
    try {
      const result = await api("preset/save", { project: S.project, path: asNew ? null : S.presetPath });
      if (result.cancelled) return;
      if (result.fallback) {
        const name = await promptBox("Salvar preset", "Nome do preset (vai para a pasta de Downloads)", S.project.name);
        if (!name) return;
        S.project.name = name;
        const blob = await api("preset/pack", { project: S.project }, { blob: true });
        const link = h("a", { href: URL.createObjectURL(blob), download: name.replace(/[<>:"/\\|?*]/g, "_") + ".kiothumb" });
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 5000);
      } else {
        S.presetPath = result.path;
        S.project.name = result.path.split(/[\\/]/).pop().replace(/\.kiothumb$/i, "");
        S.settings.recent = [result.path, ...(S.settings.recent || []).filter((p) => p !== result.path)].slice(0, 6);
      }
      History.commit();
      updateTopbar();
      sound("save");
      toast("Preset salvo.");
    } catch (error) { fail(error); }
  },

  async openPreset() {
    sound("tap");
    try {
      const result = await api("preset/dialog");
      if (result.cancelled) return;
      if (result.fallback) {
        const [file] = await pickFiles(".kiothumb");
        if (file) await this.openFile(file);
        return;
      }
      this.load(result.project, result.assets, result.path);
    } catch (error) { fail(error); }
  },

  async openFile(file) {
    try {
      const result = await api("preset/upload", null, { raw: file,
        headers: { "X-Name": encodeURIComponent(file.name), "Content-Type": "application/octet-stream" } });
      this.load(result.project, result.assets);
      sound("add");
    } catch (error) { fail(error); }
  },

  async openRecent(path) {
    try {
      const result = await api("preset/path", { path });
      this.load(result.project, result.assets, result.path);
      sound("add");
    } catch (error) { fail(error); }
  },

  async restore() {
    try {
      const result = await api("autosave/load");
      this.load(result.project, result.assets);
      sound("add");
    } catch (error) { fail(error); }
  },

  // ---------------- exportação

  async chooseFolder() {
    const current = S.settings.folder || S.defaultFolder;
    try {
      const result = await api("dialog/folder", { initial: current });
      let path = result.path;
      if (!result.available) path = await promptBox("Pasta das imagens", "Cole o caminho completo da pasta", current);
      if (path) { S.settings.folder = path; saveSettings({ folder: path }); Panels.bottom(); }
    } catch (error) { fail(error); }
  },

  async generate() {
    if (!S.project.layers.length || this.generating) return;
    this.generating = true;
    sound("generate");
    try {
      let status = await api("export", { project: S.project, folder: S.settings.folder || S.defaultFolder });
      const bar = h("i"), label = h("p", {}, "Preparando…");
      let finished = false;
      const m = modal("Gerando imagens", { onClose: () => { if (!finished) api("export/cancel").catch(console.error); } });
      const cancel = h("button", { class: "btn", onclick: m.close }, "Cancelar");
      m.body.append(label, h("div", { class: "progress" }, bar));
      m.foot.append(cancel);
      while (!status.finished) {
        await new Promise((r) => setTimeout(r, 220));
        status = await api("export/status");
        label.textContent = `${status.done} de ${status.total} prontas`;
        bar.style.width = status.done / status.total * 100 + "%";
      }
      finished = true;
      if (!m.veil.isConnected) { toast(`Geração cancelada. ${status.done} imagem(ns) ficaram na pasta.`); return; }
      bar.style.width = status.done / status.total * 100 + "%";
      if (status.error) {
        label.textContent = `Parou em ${status.done} de ${status.total}. ${status.error}`;
        sound("error");
        cancel.textContent = "Fechar";
        return;
      }
      sound("done");
      m.box.querySelector("h3").textContent = "Pronto!";
      label.textContent = `${status.done} imagem(ns) salva(s) em ${status.folder}`;
      label.style.userSelect = "text";
      cancel.textContent = "Fechar";
      m.foot.append(h("button", { class: "btn primary", onclick: () => api("open-folder", { path: status.folder }).catch(fail) }, icon("open"), "Abrir pasta"));
    } catch (error) { fail(error); } finally { this.generating = false; }
  },
};

// ------------------------------------------------------------ teclado, arquivos

function keyboard(event) {
  if (event.code === "Space" && !event.target.matches("input, textarea, select, button")) {
    Preview.spaceHeld = true;
    event.preventDefault();
  }
  const modalOpen = $("#modals").childElementCount > 0;
  if (modalOpen) {
    if (event.key === "Escape" && !Crop.active && !Help.touring) $("#modals").lastElementChild.close?.();
    return;
  }
  const ctrl = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  if (ctrl && key === "s") { event.preventDefault(); document.activeElement.blur(); Actions.savePreset(event.shiftKey); return; }
  if (ctrl && key === "o") { event.preventDefault(); Actions.openPreset(); return; }
  if (ctrl && key === "g") { event.preventDefault(); document.activeElement.blur(); Actions.generate(); return; }
  if (event.target.matches("textarea, input:not([type=range]):not([type=checkbox]), select")) return;
  if (ctrl && key === "z") { event.preventDefault(); History.step(event.shiftKey ? 1 : -1); }
  else if (ctrl && key === "y") { event.preventDefault(); History.step(1); }
  else if (ctrl && key === "d") { event.preventDefault(); Actions.duplicate(); }
  else if (ctrl && key === "0") { event.preventDefault(); Preview.resetView(); }
  else if (key === "delete") Actions.remove();
  else if (key === "escape") selectLayer(null);
  else if (key === "[") Actions.shift(-1);
  else if (key === "]") Actions.shift(1);
  else if (key.startsWith("arrow") && !event.target.matches("input")) {
    const layer = selectedLayer();
    if (!layer || layer.locked || Preview.originalMode()) return;
    event.preventDefault();
    const step = event.shiftKey ? 10 : 1, view = effective(layer);
    setPosition(layer, {
      x: view.x + (key === "arrowright" ? step : key === "arrowleft" ? -step : 0),
      y: view.y + (key === "arrowdown" ? step : key === "arrowup" ? -step : 0),
    });
    live();
    clearTimeout(keyboard.timer);
    keyboard.timer = setTimeout(() => { commit(); Panels.right(); }, 350);
  }
}

function fileHandling() {
  const veil = $("#dropveil");
  let depth = 0;
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes("Files");
  window.addEventListener("dragenter", (e) => { if (hasFiles(e)) { depth++; veil.hidden = false; } });
  window.addEventListener("dragleave", (e) => { if (hasFiles(e) && --depth <= 0) { depth = 0; veil.hidden = true; } });
  window.addEventListener("dragover", (e) => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener("drop", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    veil.hidden = true;
    if ($("#modals").childElementCount) return;
    const files = [...e.dataTransfer.files];
    const preset = files.find((f) => /\.kiothumb$/i.test(f.name));
    if (preset) { Actions.openFile(preset); return; }
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (!images.length) { toast("Esse tipo de arquivo não é uma imagem.", true); return; }
    if (S.leftTab === "batch" && e.target.closest("#left")) Actions.addBatch(images);
    else Actions.addImages(images);
  });
  window.addEventListener("paste", (e) => {
    if ($("#modals").childElementCount || e.target.matches("input, textarea")) return;
    const images = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith("image/"));
    if (images.length) Actions.addImages(images);
  });
}

async function start() {
  S.project = blankProject();
  History.reset();
  let state;
  try {
    const response = await fetch("/api/state?token=" + encodeURIComponent(TOKEN));
    if (!response.ok) throw new Error();
    state = await response.json();
  } catch {
    document.body.textContent = "Não consegui falar com o programa. Abra o KioThumb-EX novamente.";
    return;
  }
  Object.assign(S, { settings: state.settings, fonts: state.fonts, defaultFolder: state.defaultFolder, hasAutosave: state.hasAutosave });
  // Enquanto esta conexão existir, o programa continua aberto.
  new EventSource("/api/alive?token=" + encodeURIComponent(TOKEN));
  buildTopbar();
  Preview.init();
  window.addEventListener("keydown", keyboard);
  window.addEventListener("keyup", (e) => { if (e.code === "Space") Preview.spaceHeld = false; });
  window.addEventListener("blur", () => { Preview.spaceHeld = false; });
  fileHandling();
  if (state.startup) Actions.load(state.startup.project, state.startup.assets, state.startup.path);
  else refresh();
  if (!S.settings.tutorialSeen) Help.tour();
}

start();
