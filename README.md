# KioThumb-EX

**Gere dezenas de thumbnails de uma vez só.** Você monta a arte uma vez e o KioThumb-EX cria todas as variações: número do episódio, posição de logo e número, imagem de fundo e cores. Feito para quem faz séries e _long plays_ e cansou de trocar o número do episódio em cada imagem.

![KioThumb-EX](docs/screenshot.png)

## Baixar e usar

1. Vá em [**Releases**](../../releases/latest) e baixe o `KioThumb-EX.exe`.
2. Dê dois cliques. Não precisa instalar nada.
3. Na primeira vez, o programa mostra um tutorial rápido. O botão **?** traz de volta o tutorial e exemplos prontos.

> O Windows pode mostrar "O Windows protegeu seu computador" porque o programa é novo e não tem assinatura digital. Clique em **Mais informações** e depois em **Executar assim mesmo**.

O programa usa o Microsoft Edge (ou o Chrome) que já vem no computador para desenhar a janela.

## O que ele faz

| | |
|---|---|
| **Número automático** | Escreva `{n}` em um texto e cada imagem gerada ganha o número seguinte (1, 2, 3…). Dá para começar em qualquer número e usar 1, 01 ou 001. |
| **Imagem mestre** | A primeira imagem da tira (com a coroa) dita como todas são geradas: o que você edita nela vale para todas. |
| **Posições** | As imagens alternam entre posições (número e logo na esquerda, depois na direita…). |
| **Várias imagens** | Coloque várias fotos e todas recebem a mesma edição, cada uma com o seu número. |
| **Camadas** | Imagem, logo, número, texto e degradê, com opacidade e modos de mesclagem (Multiplicar, Tela, Luz suave…). |
| **Contorno e sombra** | Cor, espessura, raio, deslocamento, opacidade e mesclagem. Contorno com **cantos vivos** (ou arredondado, à escolha); a sombra segue só o número e, com raio 0, fica dura e cheia de quinas. |
| **Degradê** | Com quantas cores quiser, no texto ou como camada, com opacidade por cor. |
| **Recorte por laço** | Clique ponto a ponto, exclua ou inverta a seleção. Formas prontas: círculo, coração e estrela. |
| **Cores** | Exposição, brilho, contraste, saturação e nitidez, por camada ou na imagem final. |
| **Presets** | Salve a série em um arquivo `.kiothumb` (com as imagens dentro) e abra na próxima. |
| **Exportação** | PNG ou JPEG, pasta e resolução à escolha, com formatos prontos: YouTube (3840×2160), Full HD, Shorts, quadrado… A imagem gerada é idêntica à do preview. |

## Atalhos principais

`Ctrl+S` salvar preset · `Ctrl+O` abrir · `Ctrl+G` gerar · `Ctrl+Z` / `Ctrl+Y` desfazer / refazer · `Ctrl+D` duplicar · `Delete` excluir · `Shift` estica a camada · `Alt` redimensiona pelo centro

## Rodar pelo código

```
pip install -r requirements.txt
python KioThumb-EX.py
```

No Windows, também dá para usar o `Abrir KioThumb-EX.bat`.

## Criar o .exe

No Windows, dê dois cliques em `build_exe.bat`. O programa fica em `dist\KioThumb-EX.exe`.

## Testes

```
pip install -r requirements-dev.txt
python -m pytest tests
```

## Fontes e licenças

O código é [MIT](LICENSE). As fontes embutidas (Anton, Archivo Black, Montserrat, Poppins, Inter e Liberation Sans) usam a licença SIL OFL e ficam em `kiothumb/fonts` com os respectivos textos. O padrão **Arial Bold** vem do próprio Windows; fora dele, o programa usa a Liberation Sans Bold, que tem as mesmas medidas.
