"use strict";

/* Tour da primeira abertura e central de ajuda (botão "?"). Textos fixos. */
const TOUR = [
  { title: "Bem-vindo ao KioThumb-EX", text: "Você monta uma thumbnail uma vez e o programa gera várias, trocando o número, a posição ou a imagem." },
  { target: "#left", title: "1. O que tem na imagem", text: "Em Camadas você adiciona imagem, logo, número e texto. A camada de cima da lista fica na frente." },
  { target: "#center", title: "2. Preview", text: "Clique e arraste para mover. Os cantos redimensionam, com Shift esticam. A bolinha de cima gira. Na tira embaixo, a primeira imagem (com a coroa) é a mestre: o que você editar nela vale para todas." },
  { target: "#right", title: "3. Como cada coisa fica", text: "Selecionou uma camada, as opções dela aparecem aqui: opacidade, mesclagem, contorno, sombra, cores e recorte." },
  { target: "#left", title: "4. Alternar posições e imagens", text: "Na aba Posições, o número ou a logo trocam de lugar a cada imagem. Na aba Imagens, você coloca várias fotos para receber a mesma edição." },
  { target: "#exportbar", title: "5. Gerar tudo", text: "Escolha quantidade, PNG ou JPEG, resolução e pasta. Um clique gera todas." },
  { target: "#preset-buttons", title: "6. Salve seu preset", text: "Salve a série pronta. Na próxima, abra o preset, troque a imagem e gere de novo. O “?” ao lado traz este tour e os exemplos." },
];

const TOPICS = {
  basico: { group: "Básico", name: "Como funciona", html: `
    <h2>Como o programa funciona</h2>
    <ol>
      <li><b>Arraste uma imagem</b> para a tela inicial. Ela vira o fundo, no formato escolhido.</li>
      <li>Adicione <b>número</b>, <b>logo</b> ou <b>texto</b> pela aba Camadas.</li>
      <li>Ajuste cada camada no painel da direita.</li>
      <li>Escolha a <b>quantidade</b> embaixo. A tira abaixo do preview mostra como cada imagem vai sair.</li>
      <li>Clique em <b>Gerar</b>.</li>
    </ol>
    <div class="tip">O número é um texto com <b>{n}</b>. Você pode escrever “EP {n}”, “#{n}” ou “Parte {n}”.</div>` },
  camadas: { group: "Básico", name: "Camadas e efeitos", html: `
    <h2>Camadas e efeitos</h2>
    <ul>
      <li><b>Opacidade e mesclagem</b> (Multiplicar, Tela, Luz suave…) ficam na aba Camada.</li>
      <li><b>Contorno</b> e <b>sombra</b> ficam na aba Efeitos. Cada um tem cor, opacidade e mesclagem próprias.</li>
      <li>O contorno tem <b>Cantos vivos</b> (esquinas de verdade, ótimo para números) ou <b>Arredondado</b>. A sombra copia só o número; com <b>Raio 0</b> ela fica dura, com todas as quinas.</li>
      <li><b>Cores</b>: exposição, brilho, contraste, saturação e nitidez, só daquela camada.</li>
      <li>Sem nenhuma camada selecionada, os ajustes valem para a <b>imagem inteira</b>.</li>
      <li>O <b>cadeado</b> evita mover o fundo sem querer.</li>
      <li>Dois cliques no nome de um controle deslizante voltam ao valor padrão.</li>
    </ul>` },
  recorte: { group: "Básico", name: "Recorte por laço", html: `
    <h2>Recorte por laço</h2>
    <ol>
      <li>Selecione a imagem e clique em <b>Recortar (laço)</b>.</li>
      <li>Clique ponto a ponto ao redor da área. Feche no <b>ponto verde</b> ou com <kbd>Enter</kbd>.</li>
      <li><b>Excluir seleção</b> apaga o que está dentro.</li>
      <li><b>Inverter seleção</b> antes de excluir apaga tudo <i>menos</i> o que você contornou.</li>
      <li><b>Concluir</b> salva. A imagem original nunca é alterada: dá para restaurar quando quiser.</li>
    </ol>
    <p><kbd>Backspace</kbd> ou botão direito tiram o último ponto.</p>` },
  atalhos: { group: "Básico", name: "Atalhos", html: `
    <h2>Atalhos</h2>
    <table class="keys">
      <tr><td>Arrastar canto</td><td>redimensiona mantendo a proporção</td></tr>
      <tr><td><kbd>Shift</kbd> + canto</td><td>estica livremente</td></tr>
      <tr><td>Arrastar borda</td><td>estica em uma direção</td></tr>
      <tr><td><kbd>Alt</kbd></td><td>redimensiona pelo centro; ao mover, desliga o encaixe</td></tr>
      <tr><td><kbd>Shift</kbd> + girar</td><td>gira de 15 em 15 graus</td></tr>
      <tr><td>Setas</td><td>move 1 px (com <kbd>Shift</kbd>, 10 px)</td></tr>
      <tr><td><kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd></td><td>desfazer / refazer</td></tr>
      <tr><td><kbd>Ctrl</kbd>+<kbd>D</kbd> · <kbd>Delete</kbd></td><td>duplicar · excluir camada</td></tr>
      <tr><td><kbd>[</kbd> · <kbd>]</kbd></td><td>mandar para trás · para frente</td></tr>
      <tr><td><kbd>Ctrl</kbd>+<kbd>S</kbd> · <kbd>Ctrl</kbd>+<kbd>O</kbd></td><td>salvar · abrir preset</td></tr>
      <tr><td><kbd>Ctrl</kbd>+<kbd>V</kbd></td><td>colar uma imagem copiada</td></tr>
      <tr><td><kbd>Ctrl</kbd>+<kbd>G</kbd></td><td>gerar</td></tr>
      <tr><td>Roda do mouse · <kbd>Espaço</kbd> + arrastar</td><td>zoom · mover a vista</td></tr>
    </table>` },

  mestre: { group: "Básico", name: "Imagem mestre", html: `
    <h2>A imagem mestre (coroa)</h2>
    <p>Na tira embaixo do preview, a <b>primeira imagem tem uma coroa</b>: é a mestre. Ela dita como todas as outras são geradas.</p>
    <ul>
      <li>Mexeu em tamanho, cor, contorno, sombra ou posição na mestre? Vale para <b>todas</b> as imagens.</li>
      <li>Clicar nas outras imagens da tira é só <b>visualizar</b>. Se você tentar editar, o programa volta para a mestre sozinho.</li>
      <li>Só quando você escolhe uma posição na aba <b>Posições</b> é que a edição vale apenas para ela. O aviso amarelo no topo do preview mostra isso. “Voltar ao mestre” desfaz.</li>
    </ul>
    <div class="tip">Você não precisa mais diminuir a quantidade para editar: o número de imagens fica como está.</div>` },
  degrade: { group: "Básico", name: "Degradê", html: `
    <h2>Degradê com várias cores</h2>
    <ul>
      <li><b>No número ou texto:</b> aba Texto, trocar “Cor” por <b>Degradê</b>.</li>
      <li><b>Como camada:</b> botão <b>Degradê</b> em Camadas. Combine com Multiplicar, Sobrepor, Luz suave etc.</li>
      <li><b>Adicionar cor:</b> clique na barra. <b>Mover:</b> arraste a bolinha. <b>Trocar:</b> escolha a bolinha e mude a cor.</li>
      <li><b>Opacidade menor que 100</b> faz a cor sumir. Com preto indo a 0%, você escurece só a parte de baixo da imagem.</li>
      <li>O ângulo muda a direção (180 é de cima para baixo).</li>
    </ul>` },
  numero: { group: "Avançado: situações", name: "Só trocar o número", demo: "numero", html: `
    <h2>Quero 10 thumbnails, de 1 a 10</h2>
    <ol>
      <li>Coloque a imagem de fundo.</li>
      <li>Em <b>Camadas</b>, clique em <b>Número</b> e posicione.</li>
      <li>Na aba <b>Texto</b>, ajuste “Começa em” (ex.: 11 para continuar a série) e o formato 1, 01 ou 001.</li>
      <li>Embaixo, quantidade <b>10</b> e <b>Gerar</b>.</li>
    </ol>
    <div class="tip">Quando o número ganha mais um algarismo (9 → 10), ele cresce a partir da <b>borda esquerda</b>, que não sai do lugar. Para fixar pela direita (ou pelo centro), use <b>Fixar pela borda</b> na aba Texto.</div>` },
  posicao: { group: "Avançado: situações", name: "Número alternando de lado", demo: "posicao", html: `
    <h2>Número ora na esquerda, ora na direita</h2>
    <ol>
      <li>Posicione o número em um dos lados.</li>
      <li>Com ele selecionado, abra <b>Posições</b> e clique em <b>Alternar de lado</b>.</li>
      <li>Gere 4: saem 1 (esquerda), 2 (direita), 3 (esquerda), 4 (direita).</li>
    </ol>
    <div class="tip">Ao alternar de lado, a borda presa também troca: na esquerda o número cresce para a direita; na direita, para a esquerda (sempre para o meio da imagem).</div>
    <div class="tip">Quer três ou mais lugares? Use <b>Nova posição</b>, arraste as camadas e repita. O ciclo segue a ordem da lista.</div>` },
  logo: { group: "Avançado: situações", name: "Logo e número trocando", demo: "logo", html: `
    <h2>Logo e número trocando de lado</h2>
    <ol>
      <li>Adicione a logo (<b>Imagem</b>) e o número.</li>
      <li>Em <b>Posições</b>, clique em <b>Nova posição</b>.</li>
      <li>Com a Posição 2 selecionada, arraste a logo e o número para os novos lugares.</li>
      <li>Volte à Posição 1 para conferir e gere.</li>
    </ol>
    <div class="tip">O olho da camada também vale por posição: dá para mostrar uma logo só em algumas imagens.</div>` },
  lote: { group: "Avançado: situações", name: "Imagem diferente em cada uma", demo: "lote", html: `
    <h2>Fundo diferente e número em cada thumbnail</h2>
    <ol>
      <li>Monte a thumbnail com a primeira imagem.</li>
      <li>Em <b>Imagens</b>, adicione todos os fundos, na ordem dos episódios.</li>
      <li>Confira em “Camada que será trocada” se é o fundo.</li>
      <li>Clique em “Gerar N (uma de cada)” e depois em <b>Gerar</b>.</li>
    </ol>
    <p>Os arquivos são ordenados pelo nome ao adicionar (cena 2 vem antes de cena 10).</p>` },
  completo: { group: "Avançado: situações", name: "Tudo combinado", demo: "completo", html: `
    <h2>Número + posições + imagens + cores</h2>
    <ol>
      <li>Coloque o lote na aba <b>Imagens</b>.</li>
      <li>Adicione número e logo e crie as <b>Posições</b>.</li>
      <li>No fundo, aba <b>Cores</b>, ajuste saturação, nitidez e brilho: vale para todas as imagens do lote.</li>
      <li>Escolha a quantidade. Cada ciclo é independente: com 3 imagens e 2 posições, a 4ª usa a imagem 1 na posição 2, com o número 4.</li>
    </ol>` },
  ajustes: { group: "Avançado: situações", name: "Só mudar cores de várias fotos", demo: "ajustes", html: `
    <h2>10 imagens, só quero mudar a saturação</h2>
    <ol>
      <li>Arraste uma das imagens para começar.</li>
      <li>Em <b>Imagens</b>, adicione as 10 e ligue <b>Manter o tamanho de cada imagem</b>.</li>
      <li>Clique fora das camadas e mexa em <b>Cores da imagem final</b>.</li>
      <li>No nome dos arquivos use <b>{nome}_editada</b> e clique em <b>Gerar</b>.</li>
    </ol>
    <div class="tip">Salve como preset: da próxima vez é só abrir, limpar o lote, adicionar as novas fotos e gerar.</div>` },
  coracao: { group: "Avançado: situações", name: "Foto em formato de coração", demo: "coracao", html: `
    <h2>Recortar uma foto em coração</h2>
    <ol>
      <li>Selecione a foto e clique em <b>Recortar (laço)</b>.</li>
      <li>Contorne o coração clicando, ou use a forma pronta <b>Coração</b> e arraste para o lugar.</li>
      <li>Deixe a seleção <b>invertida</b> (o rosa fica por fora) e clique em <b>Excluir seleção</b>.</li>
      <li><b>Concluir</b>. Depois adicione contorno e sombra na aba Efeitos.</li>
    </ol>` },
  serie: { group: "Avançado: situações", name: "Reaproveitar em outra série", html: `
    <h2>Nova série com o mesmo visual</h2>
    <ol>
      <li>Com tudo pronto, clique em <b>Salvar preset</b>. O arquivo <b>.kiothumb</b> guarda imagens, posições, tamanhos e efeitos.</li>
      <li>Na próxima série, <b>Abrir preset</b>.</li>
      <li>Selecione o fundo e clique em <b>Trocar imagem</b>.</li>
      <li>Ajuste “Começa em” se precisar e gere. Use <b>Salvar como</b> (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd>) para não substituir o antigo.</li>
    </ol>` },
};

const Help = {
  open(topic = "basico") {
    sound("tap");
    const m = modal("Ajuda", { wide: true });
    const nav = h("div", { class: "help-nav" });
    const text = h("div", { class: "help-text" });
    const layout = h("div", { class: "help-layout" }, nav, text);
    m.body.replaceWith(layout);
    m.foot.append(h("button", { class: "btn", onclick: () => { m.close(); this.tour(); } }, "Rever o tour"),
      h("button", { class: "btn primary", onclick: m.close }, "Fechar"));
    const show = (id) => {
      const data = TOPICS[id];
      nav.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.id === id));
      text.innerHTML = data.html;
      if (data.demo) {
        text.append(h("div", {}, h("button", { class: "btn primary", onclick: async () => {
          if (S.project.layers.length && !(await confirmBox("Abrir exemplo", "O exemplo substitui o que está na tela. Salve antes se quiser guardar.", "Abrir exemplo"))) return;
          m.close();
          Actions.demo(data.demo);
        } }, icon("spark"), "Abrir este exemplo pronto")));
      }
      text.scrollTop = 0;
    };
    let group = null;
    for (const [id, data] of Object.entries(TOPICS)) {
      if (data.group !== group) { group = data.group; nav.append(h("div", { class: "label" }, group)); }
      const button = h("button", { onclick: () => show(id) }, data.name);
      button.dataset.id = id;
      nav.append(button);
    }
    show(topic);
  },

  tour() {
    let index = 0;
    const block = h("div", { class: "tour-block" });
    const spot = h("div", { class: "tour-spot" });
    const card = h("div", { class: "tour-card", role: "dialog" });
    $("#modals").append(block, spot, card);
    this.touring = true;
    const end = () => {
      block.remove(); spot.remove(); card.remove();
      this.touring = false;
      window.removeEventListener("resize", show);
      saveSettings({ tutorialSeen: true });
    };
    const show = () => {
      const step = TOUR[index];
      const target = step.target && $(step.target);
      const rect = target ? target.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0, right: innerWidth / 2, bottom: innerHeight / 2 };
      Object.assign(spot.style, { left: rect.left + 3 + "px", top: rect.top + 3 + "px",
        width: Math.max(0, rect.width - 6) + "px", height: Math.max(0, rect.height - 6) + "px" });
      card.replaceChildren(h("span", { class: "label" }, `${index + 1} de ${TOUR.length}`), h("h3", {}, step.title), h("p", {}, step.text),
        h("div", { class: "row" }, h("button", { class: "btn ghost small", onclick: end }, "Pular"), h("span", { class: "spacer" }),
          index ? h("button", { class: "btn small", onclick: () => { index--; sound("tap"); show(); } }, "Voltar") : null,
          h("button", { class: "btn primary small", onclick: () => {
            sound("tap");
            if (index === TOUR.length - 1) end(); else { index++; show(); }
          } }, index === TOUR.length - 1 ? "Começar" : "Próximo")));
      const cw = 330, ch = card.offsetHeight;
      let x = (innerWidth - cw) / 2, y = (innerHeight - ch) / 2;
      if (target) {
        if (innerWidth - rect.right > cw + 24) { x = rect.right + 12; y = rect.top + 40; }
        else if (rect.left > cw + 24) { x = rect.left - cw - 12; y = rect.top + 40; }
        else if (rect.top > ch + 24) { x = rect.left + rect.width / 2 - cw / 2; y = rect.top - ch - 12; }
        else if (rect.bottom < innerHeight / 3) { x = rect.left; y = rect.bottom + 12; }
      }
      card.style.left = clamp(x, 12, innerWidth - cw - 12) + "px";
      card.style.top = clamp(y, 12, innerHeight - ch - 12) + "px";
    };
    window.addEventListener("resize", show);
    show();
  },
};
