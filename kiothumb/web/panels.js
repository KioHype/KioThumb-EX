"use strict";

const Panels = {

  // ============================================================ esquerda

  left() {
    const root = $("#left");
    const scroll = root.querySelector(".panel-body");
    const top = scroll ? scroll.scrollTop : 0;
    root.replaceChildren(h("div", { class: "panel-head" }, segmented(
      [["layers", "Camadas"], ["positions", "Posições"], ["batch", "Imagens"]], S.leftTab,
      (tab) => { S.leftTab = tab; this.left(); })));
    const body = h("div", { class: "panel-body" });
    root.append(body);
    ({ layers: this.layers, positions: this.positions, batch: this.batch })[S.leftTab].call(this, body, root);
    body.scrollTop = top;
  },

  layers(body, root) {
    body.append(h("div", { class: "grid-2" },
      h("button", { class: "btn soft-blue small", title: "Adicionar imagem ou logo", onclick: () => Actions.addImages() }, icon("image"), "Imagem"),
      h("button", { class: "btn soft-peach small", title: "Número que muda em cada imagem", onclick: () => Actions.addText("{n}") }, icon("hash"), "Número"),
      h("button", { class: "btn soft-green small", onclick: () => Actions.addText("TEXTO") }, icon("text"), "Texto"),
      h("button", { class: "btn soft-rose small", title: "Degradê com várias cores", onclick: () => Actions.addGradient() }, icon("gradient"), "Degradê")));
    const list = h("div", { class: "list" });
    body.append(list);
    if (!S.project.layers.length) list.append(h("div", { class: "empty-note" }, "As camadas aparecem aqui. A de cima fica na frente."));
    for (const layer of [...S.project.layers].reverse()) {
      const view = effective(layer);
      const thumb = layer.type === "text" ? h("div", { class: "thumb text" }, layer.text.includes("{n}") ? "#" : "Aa")
        : layer.type === "gradient" ? h("div", { class: "thumb", style: `background:${gradientCss(layer.gradient, 90)}, repeating-conic-gradient(#33374b 0 25%, #272a3a 0 50%) 0 / 10px 10px` })
          : h("img", { class: "thumb", src: assetUrl(layer.asset), alt: "" });
      const notes = [];
      if (layer.slot && S.project.batch.items.length) notes.push("recebe o lote");
      if (variationIndex() > 0 && variation().overrides[layer.id]) notes.push("posição própria");
      const row = h("div", {
        class: "item" + (layer.id === S.selected ? " active" : ""), draggable: true, tabIndex: 0,
        onclick: () => selectLayer(layer.id),
        onkeydown: (e) => { if (e.key === "Enter") selectLayer(layer.id); },
        ondragstart: (e) => e.dataTransfer.setData("application/x-layer", layer.id),
        ondragover: (e) => { if (e.dataTransfer.types.includes("application/x-layer")) { e.preventDefault(); row.classList.add("dragover"); } },
        ondragleave: () => row.classList.remove("dragover"),
        ondrop: (e) => { e.preventDefault(); e.stopPropagation(); Actions.moveLayerTo(e.dataTransfer.getData("application/x-layer"), layer.id); },
      }, thumb,
        h("div", { class: "name" }, layer.name, notes.length ? h("small", {}, notes.join(" · ")) : null),
        h("button", {
          class: "mini" + (layer.locked ? "" : " off"), title: layer.locked ? "Destravar" : "Travar (não move no preview)",
          "aria-label": "Travar camada",
          onclick: (e) => { e.stopPropagation(); layer.locked = !layer.locked; sound("toggle"); changed(); },
        }, icon(layer.locked ? "lock" : "unlock")),
        h("button", {
          class: "mini" + (view.visible ? "" : " off"), title: view.visible ? "Esconder" : "Mostrar", "aria-label": "Mostrar camada",
          onclick: (e) => { e.stopPropagation(); setPosition(layer, { visible: !view.visible }); sound("toggle"); changed(); },
        }, icon(view.visible ? "eye" : "eyeOff")));
      list.append(row);
    }
    const none = !selectedLayer();
    root.append(h("div", { class: "panel-foot" },
      h("button", { class: "btn icon small", title: "Trazer para frente  ]", "aria-label": "Trazer para frente", disabled: none, onclick: () => Actions.shift(1) }, icon("up")),
      h("button", { class: "btn icon small", title: "Mandar para trás  [", "aria-label": "Mandar para trás", disabled: none, onclick: () => Actions.shift(-1) }, icon("down")),
      h("span", { class: "spacer" }),
      h("button", { class: "btn icon small", title: "Duplicar  Ctrl+D", "aria-label": "Duplicar", disabled: none, onclick: () => Actions.duplicate() }, icon("copy")),
      h("button", { class: "btn icon small soft-rose", title: "Excluir  Delete", "aria-label": "Excluir", disabled: none, onclick: () => Actions.remove() }, icon("trash"))));
  },

  positions(body) {
    const p = S.project;
    body.append(h("p", { class: "hint" }, "As imagens geradas alternam entre estas posições, em ordem."));
    const list = h("div", { class: "list" });
    const colors = ["var(--lilac)", "var(--peach)", "var(--green)", "var(--blue)", "var(--rose)"];
    p.variations.forEach((v, i) => {
      const map = h("div", { class: "variation-map" });
      p.layers.forEach((layer, n) => {
        const l = { ...layer, ...(v.overrides[layer.id] || {}) };
        if (!l.visible || layer.slot) return;
        map.append(h("i", { style: `left:${clamp(l.x / p.canvas.w * 100, 5, 95)}%;top:${clamp(l.y / p.canvas.h * 100, 8, 92)}%;background:${colors[n % colors.length]}` }));
      });
      const own = Object.keys(v.overrides).length;
      list.append(h("div", {
        class: "item" + (i === variationIndex() ? " active" : ""), tabIndex: 0,
        onclick: () => Actions.showVariation(i),
        ondblclick: () => Actions.renameVariation(i),
        onkeydown: (e) => { if (e.key === "Enter") Actions.showVariation(i); },
      }, map, h("div", { class: "name" }, v.name,
        h("small", {}, i === 0 ? "posição padrão" : own ? `${own} camada${own > 1 ? "s" : ""} diferente${own > 1 ? "s" : ""}` : "igual à padrão")),
        i === 0 ? null : h("button", {
          class: "mini", title: "Excluir posição", "aria-label": "Excluir posição",
          onclick: (e) => { e.stopPropagation(); Actions.removeVariation(i); },
        }, icon("trash"))));
    });
    const layer = selectedLayer();
    body.append(list,
      h("button", { class: "btn soft-blue block", disabled: !p.layers.length, onclick: () => Actions.addVariation() }, icon("plus"), "Nova posição"),
      h("button", {
        class: "btn soft-peach block", disabled: !layer,
        title: layer ? "Cria uma posição com a camada selecionada no lado oposto" : "Selecione uma camada primeiro",
        onclick: () => Actions.mirrorVariation(),
      }, icon("mirror"), "Alternar de lado"),
      h("div", { class: "card" }, h("div", { class: "hint" }, p.variations.length === 1
        ? "Para alternar esquerda e direita: clique no número (ou logo) e depois em “Alternar de lado”."
        : variationIndex() === 0
          ? "Você está no mestre: o que mudar aqui vale para todas as imagens, menos as posições com ajuste próprio."
          : `Você está em “${variation().name}”: só esta posição muda. Para voltar a mexer em todas, clique em “Voltar ao mestre”.`)));
  },

  batch(body) {
    const p = S.project;
    body.append(h("p", { class: "hint" }, "Várias imagens com a mesma edição: cada resultado usa uma delas."),
      h("button", { class: "btn soft-blue block", onclick: () => Actions.addBatch() }, icon("plus"), "Adicionar imagens"));
    if (!p.batch.items.length) {
      body.append(h("div", { class: "empty-note" }, "Nenhuma imagem em lote. Você também pode arrastar vários arquivos para cá."));
      return;
    }
    const images = p.layers.filter((l) => l.type === "image");
    const slot = images.find((l) => l.slot);
    const options = h("div", { class: "card" });
    options.append(field("Camada que será trocada", select(images.map((l) => [l.id, l.name]), slot ? slot.id : "", (id) => {
      images.forEach((l) => { l.slot = l.id === id; });
      changed();
    }, "Camada que será trocada")));
    if (!p.export.perImageSize) {
      options.append(field("Quando o formato for diferente", segmented([["cover", "Preencher"], ["contain", "Mostrar inteira"]], p.batch.fit,
        (v) => { p.batch.fit = v; changed(); })));
    }
    options.append(h("div", { class: "row" }, h("span", { class: "grow" }, "Manter o tamanho de cada imagem"),
      toggle("Manter o tamanho de cada imagem", p.export.perImageSize, (v) => { p.export.perImageSize = v; S.selected = null; changed(); })));
    if (p.export.count !== p.batch.items.length) {
      options.append(h("button", { class: "btn small block", onclick: () => { p.export.count = p.batch.items.length; sound("tap"); changed(); } },
        `Gerar ${p.batch.items.length} (uma de cada)`));
    }
    body.append(options);
    const list = h("div", { class: "list" });
    p.batch.items.forEach((item, i) => {
      list.append(h("div", {
        class: "item" + (S.item % p.batch.items.length === i ? " active" : ""), tabIndex: 0, onclick: () => showItem(i),
      }, h("img", { class: "thumb", src: assetUrl(item.asset), alt: "" }),
        h("div", { class: "name" }, item.name, h("small", {}, S.assets[item.asset] ? `${S.assets[item.asset].w} × ${S.assets[item.asset].h}` : "")),
        h("button", {
          class: "mini", title: "Tirar do lote", "aria-label": "Tirar do lote",
          onclick: (e) => { e.stopPropagation(); p.batch.items.splice(i, 1); S.item = 0; sound("tap"); changed(); },
        }, icon("close"))));
    });
    body.append(list, h("button", { class: "btn ghost small", onclick: () => { p.batch.items = []; p.export.perImageSize = false; S.item = 0; changed(); } }, "Limpar lote"));
  },

  // ============================================================ direita

  right() {
    const root = $("#right");
    const old = root.querySelector(".panel-body");
    const top = old && root.dataset.key === `${S.selected}-${S.rightTab}` ? old.scrollTop : 0;
    root.dataset.key = `${S.selected}-${S.rightTab}`;
    root.replaceChildren();
    const body = h("div", { class: "panel-body" });
    const layer = selectedLayer();
    if (!layer) {
      root.append(h("div", { class: "panel-head" }, h("div", { class: "title" }, "Imagem inteira")), body);
      this.whole(body);
    } else {
      const tabs = layer.type === "text" ? [["text", "Texto"], ["layer", "Camada"], ["fx", "Efeitos"]]
        : layer.type === "gradient" ? [["gradient", "Degradê"], ["layer", "Camada"]]
          : [["layer", "Camada"], ["fx", "Efeitos"], ["color", "Cores"]];
      const name = h("input", { type: "text", value: layer.name, "aria-label": "Nome da camada" });
      name.addEventListener("change", () => { layer.name = name.value.trim() || layer.name; History.commit(); this.left(); });
      root.append(h("div", { class: "panel-head" }, name,
        segmented(tabs, S.rightTab, (tab) => { S.rightTab = tab; this.right(); })), body);
      if (variationIndex() > 0 && variation().overrides[layer.id]) {
        body.append(h("div", { class: "card" }, h("div", { class: "row" },
          h("span", { class: "grow hint" }, `Posição própria em “${variation().name}”`),
          h("button", { class: "btn small", onclick: () => { delete variation().overrides[layer.id]; changed(); } }, "Usar padrão"))));
      }
      ({ text: this.textTab, layer: this.layerTab, fx: this.effectsTab, color: this.colorTab, gradient: this.gradientTab })[S.rightTab].call(this, body, layer);
    }
    body.scrollTop = top;
  },

  whole(body) {
    const p = S.project;
    if (!p.layers.length) {
      body.append(h("div", { class: "empty-note" }, "Os ajustes aparecem aqui quando você adicionar uma imagem."));
      return;
    }
    const current = FORMATS.find((f) => f.w === p.canvas.w && f.h === p.canvas.h);
    const options = FORMATS.filter((f) => f.w).map((f) => [f.id, `${f.name} · ${f.w}×${f.h}`]);
    options.push(["custom", current ? "Outro tamanho…" : `Personalizado · ${p.canvas.w}×${p.canvas.h}`]);
    body.append(h("div", { class: "card" },
      field("Formato do projeto", select(options, current ? current.id : "custom", (id) => Actions.setFormat(id), "Formato do projeto")),
      h("div", { class: "row" }, h("span", { class: "grow" }, "Cor de fundo"),
        p.canvas.bg ? h("input", { type: "color", value: p.canvas.bg, "aria-label": "Cor de fundo",
          oninput: (e) => { p.canvas.bg = e.target.value; live(); }, onchange: commit }) : h("span", { class: "hint" }, "transparente"),
        toggle("Cor de fundo", !!p.canvas.bg, (v) => { p.canvas.bg = v ? "#1c1d2b" : null; changed(); }))));
    body.append(this.adjustCard("Cores da imagem final", p.adjust));
    body.append(h("p", { class: "hint" }, "Clique em uma camada para ver as opções dela."));
  },

  adjustCard(title, target) {
    return h("div", { class: "card" },
      h("div", { class: "card-title" }, title, h("button", {
        class: "btn small", onclick: () => { ADJUSTS.forEach(([k]) => { target[k] = 0; }); sound("tap"); changed(); },
      }, "Zerar")),
      ADJUSTS.map(([key, label]) => slider(label, target[key] || 0, -100, 100, (v) => { target[key] = v; }, { reset: 0 })));
  },

  textTab(body, layer) {
    const view = effective(layer);
    const area = h("textarea", { value: layer.text, "aria-label": "Texto" });
    area.addEventListener("input", () => { layer.text = area.value; live(); });
    area.addEventListener("change", () => { commit(); this.left(); });
    const hasNumber = layer.text.includes("{n}");
    const fonts = S.fonts.map((f) => [f.id, f.name]);
    for (const l of S.project.layers) {
      if (l.font && l.font.startsWith("asset:") && !fonts.some((f) => f[0] === l.font)) {
        const info = S.assets[l.font.slice(6)];
        fonts.push([l.font, info ? info.name : "Fonte importada"]);
      }
    }
    fonts.push(["system", "Fontes do computador…"], ["upload", "Carregar arquivo de fonte…"]);
    body.append(h("div", { class: "card" },
      field("Texto  ({n} vira o número)", area),
      hasNumber ? null : h("button", { class: "btn small", onclick: () => { layer.text += " {n}"; changed(); } }, icon("hash"), "Inserir número"),
      field("Fonte", select(fonts, layer.font, (v) => Actions.setFont(layer, v), "Fonte")),
      slider("Tamanho da fonte", layer.size, 20, Math.round(S.project.canvas.h), (v) => { layer.size = clamp(v, 4, 4000); }),
      segmented([["solid", "Cor"], ["gradient", "Degradê"]], layer.fill || "solid", (v) => { layer.fill = v; changed(); }),
      layer.fill === "gradient" ? gradientEditor(layer.gradient) : colorPicker(layer.color, (v) => { layer.color = v; }),
      field("Fixar pela borda (quando o número cresce)",
        segmented([["left", "Esquerda"], ["center", "Centro"], ["right", "Direita"]], view.anchor || "center", (v) => Actions.setAnchor(layer, v))),
      layer.text.includes("\n") ? segmented([["left", "Esquerda"], ["center", "Centro"], ["right", "Direita"]], layer.align, (v) => { layer.align = v; changed(); }) : null));
    if (hasNumber) {
      const n = layer.numbering;
      const input = (key, label) => {
        const el = h("input", { type: "number", value: n[key], step: 1, "aria-label": label });
        el.addEventListener("change", () => { n[key] = Math.round(+el.value || (key === "step" ? 1 : 0)); commit(); Preview.drawStrip(); });
        return field(label, el);
      };
      body.append(h("div", { class: "card" }, h("div", { class: "card-title" }, "Numeração"),
        h("div", { class: "grid-2" }, input("start", "Começa em"), input("step", "Aumenta de")),
        field("Formato", segmented([[1, "1"], [2, "01"], [3, "001"]], n.pad, (v) => { n.pad = v; changed(); }))));
    }
  },

  layerTab(body, layer) {
    const view = effective(layer);
    body.append(h("div", { class: "card" },
      slider("Opacidade", layer.opacity, 0, 100, (v) => { layer.opacity = clamp(v, 0, 100); }, { reset: 100 }),
      blendSelect(layer.blend, (v) => { layer.blend = v; })));

    const number = (label, value, onValue) => {
      const el = h("input", { type: "number", value: Math.round(value * 10) / 10, "aria-label": label });
      el.addEventListener("change", () => { if (isFinite(+el.value) && el.value !== "") { onValue(+el.value); commit(); } });
      return field(label, el);
    };
    const nine = h("div", { class: "nine" });
    for (const row of [0, 1, 2]) {
      for (const col of [0, 1, 2]) {
        nine.append(h("button", { "aria-label": "Posição rápida", title: "Posição rápida", onclick: () => Actions.place(col, row) }));
      }
    }
    body.append(h("div", { class: "card" },
      h("div", { class: "grid-2" },
        number(anchorDir(view) ? `X da borda ${view.anchor === "left" ? "esquerda" : "direita"}` : "Posição X", view.x, (v) => setPosition(layer, { x: v })),
        number("Posição Y", view.y, (v) => setPosition(layer, { y: v }))),
      h("div", { class: "grid-3" },
        number("Largura %", view.sx * 100, (v) => setPosition(layer, { sx: clamp(v / 100, .002, 200) })),
        number("Altura %", view.sy * 100, (v) => setPosition(layer, { sy: clamp(v / 100, .002, 200) })),
        number("Girar °", view.rot, (v) => setPosition(layer, { rot: v }))),
      h("div", { class: "row" }, nine, h("div", { class: "grow field" },
        h("button", { class: "btn small", onclick: () => Actions.fill("cover") }, "Preencher tela"),
        h("button", { class: "btn small", onclick: () => Actions.fill("contain") }, "Caber na tela"))),
      h("button", { class: "btn small", onclick: () => { layer.flip = !layer.flip; sound("tap"); changed(); } }, icon("mirror"), "Espelhar horizontalmente")));

    if (layer.type === "image") {
      body.append(h("div", { class: "card" },
        h("button", { class: "btn primary block", onclick: () => Crop.open(layer) }, icon("crop"), "Recortar (laço)"),
        h("button", { class: "btn block", onclick: () => Actions.replaceImage(layer) }, icon("swap"), "Trocar imagem"),
        h("div", { class: "row" }, h("span", { class: "grow" }, "Recebe as imagens do lote"),
          toggle("Recebe as imagens do lote", !!layer.slot, (v) => {
            S.project.layers.forEach((l) => { if (l.type === "image") l.slot = false; });
            layer.slot = v;
            changed();
          }))));
    }
  },

  effectsTab(body, layer) {
    const card = (title, data, content) => h("div", { class: "card" },
      h("div", { class: "card-title" }, h("span", {}, title),
        toggle(title, data.on, (v) => { data.on = v; changed(); })),
      data.on ? content() : null);
    const big = Math.round(S.project.canvas.h * .08);
    const stroke = layer.stroke, shadow = layer.shadow;
    body.append(card("Contorno", stroke, () => [
      colorPicker(stroke.color, (v) => { stroke.color = v; }),
      segmented([["outside", "Por fora"], ["inside", "Por dentro"]], stroke.position, (v) => { stroke.position = v; changed(); }),
      segmented([["sharp", "Cantos vivos"], ["round", "Arredondado"]], stroke.corners || "sharp", (v) => { stroke.corners = v; changed(); }),
      slider("Espessura", stroke.width, 0, big, (v) => { stroke.width = Math.max(0, v); }),
      slider("Opacidade do contorno", stroke.opacity, 0, 100, (v) => { stroke.opacity = clamp(v, 0, 100); }, { reset: 100 }),
      blendSelect(stroke.blend, (v) => { stroke.blend = v; }),
    ]));
    body.append(card("Sombra", shadow, () => [
      colorPicker(shadow.color, (v) => { shadow.color = v; }),
      slider("Raio (desfoque)", shadow.blur, 0, big * 2, (v) => { shadow.blur = Math.max(0, v); }),
      slider("Deslocamento horizontal", shadow.dx, -big, big, (v) => { shadow.dx = v; }, { reset: 0 }),
      slider("Deslocamento vertical", shadow.dy, -big, big, (v) => { shadow.dy = v; }, { reset: 0 }),
      slider("Opacidade da sombra", shadow.opacity, 0, 100, (v) => { shadow.opacity = clamp(v, 0, 100); }, { reset: 70 }),
      stroke.on ? h("div", { class: "row" }, h("span", { class: "grow" }, "Incluir o contorno na sombra"),
        toggle("Incluir o contorno na sombra", !!shadow.withStroke, (v) => { shadow.withStroke = v; changed(); })) : null,
      blendSelect(shadow.blend, (v) => { shadow.blend = v; }),
    ]));
  },

  gradientTab(body, layer) {
    body.append(h("div", { class: "card" }, h("div", { class: "card-title" }, "Cores do degradê"), gradientEditor(layer.gradient)),
      h("p", { class: "hint" }, "Dica: use o modo de mesclagem na aba Camada (Multiplicar, Sobrepor…) para combinar com a imagem."));
  },

  colorTab(body, layer) {
    body.append(this.adjustCard("Cores desta camada", layer.adjust),
      h("p", { class: "hint" }, "Para mudar a imagem inteira, clique fora das camadas (ou aperte Esc)."));
  },

  // ============================================================ exportação

  bottom() {
    const root = $("#exportbar");
    root.replaceChildren();
    const p = S.project, options = p.export;
    const setCount = (value) => {
      options.count = Math.round(clamp(+value || 1, 1, 999));
      History.commit(); this.bottom(); this.left(); Preview.drawStrip(); Preview.tools();
    };
    const count = h("input", { type: "number", value: options.count, min: 1, max: 999, "aria-label": "Quantidade de imagens" });
    count.addEventListener("change", () => setCount(count.value));

    const original = Preview.originalMode();
    const { w, h: height } = p.canvas;
    const sizes = [[0, `Máxima · ${w}×${height}`]];
    for (const width of [2560, 1920, 1280, 854]) {
      if (width < w) sizes.push([width, `${width}×${Math.round(height * width / w)}`]);
    }
    if (options.width && !sizes.some((s) => s[0] === options.width)) sizes.push([options.width, `${options.width}×${Math.round(height * options.width / w)}`]);
    sizes.push(["custom", "Outra largura…"]);
    const resolution = original ? select([["o", "Original de cada imagem"]], "o", () => {}, "Resolução")
      : select(sizes, String(options.width), async (v) => {
        if (v === "custom") {
          const answer = await promptBox("Resolução final", `Largura em pixels (a altura acompanha o formato ${w}×${height})`, String(options.width || w));
          const value = Math.round(+answer);
          if (answer !== null && value >= 16) options.width = Math.min(value, Math.floor(8192 * Math.min(1, w / height)));
        } else options.width = +v;
        History.commit(); this.bottom();
      }, "Resolução");

    const pattern = h("input", { type: "text", value: options.pattern, "aria-label": "Nome dos arquivos", title: "{n} = número do episódio · {i} = ordem · {nome} = nome da imagem do lote" });
    pattern.addEventListener("change", () => { options.pattern = pattern.value; History.commit(); });
    const folder = S.settings.folder || S.defaultFolder;

    root.append(
      field("Quantidade", h("div", { class: "stepper" },
        h("button", { "aria-label": "Menos", onclick: () => { sound("tap"); setCount(options.count - 1); } }, "−"), count,
        h("button", { "aria-label": "Mais", onclick: () => { sound("tap"); setCount(options.count + 1); } }, "+")), "qty"),
      field("Formato", segmented([["png", "PNG"], ["jpg", "JPEG"]], options.format, (v) => { options.format = v; History.commit(); this.bottom(); })),
    );
    if (options.format === "jpg") {
      root.append(field("Qualidade", select([[100, "Máxima"], [95, "Ótima"], [85, "Boa"], [70, "Leve"]], options.quality,
        (v) => { options.quality = +v; History.commit(); }, "Qualidade")));
    }
    root.append(
      field("Resolução final", resolution),
      field("Nome dos arquivos", pattern, "hide-narrow"),
      field("Salvar em", h("button", { class: "btn", title: folder, onclick: () => Actions.chooseFolder() }, icon("open"), h("span", {}, "‎" + folder)), "folder"),
      h("button", { id: "generate", class: "btn primary", disabled: !p.layers.length, title: "Ctrl+G", onclick: () => Actions.generate() },
        icon("spark"), options.count > 1 ? `Gerar ${options.count} imagens` : "Gerar imagem"));
  },

  // ============================================================ tela inicial

  empty() {
    const root = $("#empty");
    const recent = (S.settings.recent || []).slice(0, 4);
    root.replaceChildren(h("div", { class: "inner" },
      h("div", { class: "dropzone", tabIndex: 0, role: "button", onclick: () => Actions.addImages(),
        onkeydown: (e) => { if (e.key === "Enter") Actions.addImages(); } },
        h("img", { src: "/static/icon.svg", width: 54, height: 54, alt: "" }),
        h("h2", {}, "Arraste sua imagem aqui"),
        h("span", { class: "hint" }, "ou clique para escolher. Ela vira o fundo da sua thumbnail."),
      ),
      h("div", { class: "chips" }, FORMATS.map((f) => h("button", {
        class: "chip" + (S.format === f.id ? " active" : ""),
        onclick: () => { S.format = f.id; sound("tap"); this.empty(); },
      }, f.w ? `${f.name} ${f.w}×${f.h}` : f.name))),
      h("div", { class: "chips" },
        h("button", { class: "btn soft-blue", onclick: () => Actions.openPreset() }, icon("open"), "Abrir preset"),
        S.hasAutosave ? h("button", { class: "btn soft-green", onclick: () => Actions.restore() }, icon("undo"), "Continuar de onde parei") : null,
        h("button", { class: "btn soft-peach", onclick: () => Help.open("numero") }, icon("spark"), "Ver exemplos")),
      recent.length ? h("div", { class: "card" }, h("div", { class: "label" }, "Presets recentes"), recent.map((path) => h("button", {
        class: "btn small", title: path, onclick: () => Actions.openRecent(path),
      }, icon("file"), path.split(/[\\/]/).pop()))) : null));
  },
};
