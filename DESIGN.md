---
name: ant_sim
description: Simulação de colônia de formigas lida como um mapa de orientação.
colors:
  map-paper: "#ffffff"
  open-land: "#f6cf5d"
  open-land-tint: "#fbe7a6"
  map-black: "#1a1a1a"
  ink-muted: "#4b4436"
  rule: "#e7dcb8"
  colony-blue: "#1f8fd0"
  colony-brown: "#b8611d"
  food-green: "#49a447"
  overprint: "#b0247a"
  overprint-deep: "#941d66"
  error: "#b3261e"
typography:
  display:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "40px"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1
  label:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    letterSpacing: "0.07em"
  body:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.45
  figure:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "26px"
    fontWeight: 700
    fontFeature: "tnum"
rounded:
  control: "6px"
spacing:
  xs: "6px"
  sm: "12px"
  md: "16px"
  lg: "24px"
components:
  button-primary:
    backgroundColor: "{colors.overprint}"
    textColor: "{colors.map-paper}"
    rounded: "{rounded.control}"
    padding: "7px 14px"
  button-primary-hover:
    backgroundColor: "{colors.overprint-deep}"
  button:
    backgroundColor: "{colors.map-paper}"
    textColor: "{colors.map-black}"
    rounded: "{rounded.control}"
    padding: "7px 14px"
  button-hover:
    backgroundColor: "{colors.open-land-tint}"
  rail:
    backgroundColor: "{colors.open-land}"
    width: "320px"
  brush-selected:
    backgroundColor: "{colors.overprint}"
    textColor: "{colors.map-paper}"
---

# ant_sim — design

## Overview
**North Star: o mapa de orientação.** A simulação é o mapa; as rotas que as formigas descobrem são o percurso. O mundo empresta quatro coisas e só elas: paleta de mapa (cores da norma de mapas de orientação), tipo (Barlow), densidade de legenda e a sobreimpressão roxa como gesto de assinatura. Layout, navegação e controles são os padrões da web: trilho lateral, sliders, selects.

## Colors
- `map-paper` é o fundo do mapa e dos painéis. O render do WASM (`sim/src/wasm.rs`) usa as mesmas cores: paredes `map-black`, comida `food-green`, ninhos `colony-blue` / `colony-brown`; rastros são misturas do papel com versões claras dessas cores.
- `open-land` só no trilho de controles (o amarelo de campo aberto). `open-land-tint` é o hover.
- `colony-blue` (água) e `colony-brown` (curva de nível) identificam as colônias azul e laranja: uma cor por time em toda a página.
- `overprint` é reservado ao que é percurso (a linha tracejada ninho→comida), à ação principal (Pausar, pincel ativo) e ao foco. Nunca como decoração.
- Texto secundário é `ink-muted`, um marrom tirado do mundo, não cinza.
- **Mapa noturno** (`:root[data-theme=dark]` em `web/style.css`, `DARK` em `wasm.rs`): papel #1b1d1a, trilho ocre escuro #3a3117, tinta creme #ece6d6, texto secundário #bdb39b; azul #5bb3e6, marrom #d98a4a, verde #6cc36a, roxo #e05aa8 (sobre o roxo, texto escuro). Segue o sistema por padrão; o botão de tema salva a escolha em `localStorage`. É o mesmo mapa impresso em papel escuro, não um tema neon.

## Typography
Barlow Condensed para títulos, rótulos de seção (caixa alta, tracking 0.07em) e números do placar; Barlow para corpo e controles. Números tabulares em placar, tabela, sliders e info.

## Layout
Desktop: grade `320px | 1fr`; trilho ocupa a altura toda; o mapa é 16:9 com moldura preta de 1.5px; à direita, a coluna da legenda com ferramentas, camadas com números e barra de escala real (50 células na largura atual); rodapé com o placar.
Abaixo de 900px: mapa primeiro, placar, depois o trilho; a página rola.
Páginas: `index.html` (homepage como folha de mapa: mapa ao vivo à esquerda, título e uma tabela com os destinos à direita, sem símbolos; abaixo, as três regras com diagramas animados), `sim.html` (simulador) e `guia.html` (índice fixo + guia de uso, tutoriais com presets por URL e FAQ). Navegação Início · Simulação · Guia em todas.

## Elevation & Depth
Plano, como papel impresso. Separação por bordas pretas de 1.5–2px e regras `rule`; sem sombras. Única exceção: o pop-up de ajuda (?) flutua sobre o mapa com sombra e fundo escurecido.

## Shapes
Controles com raio de 6px. Sobreimpressão: só a linha tracejada do percurso, traço de ~0.9 célula.

## Components
- **Botão**: borda preta 1.5px sobre papel; primário em `overprint`. Desabilitado = 55% de opacidade.
- **Pincel**: nove botões-rádio em duas linhas, com ícone desenhado; o ativo vira `overprint`.
- **Segmentado** (Todos/Comida/Casa/Nenhum): o ativo fica preto.
- **Card da colônia**: popover sobre a coluna da direita (284px; no celular, preso embaixo), com perfil e sliders de uma colônia. Abre pela lista em Comportamento ou pelo botão no placar.
- **Comparar colônias**: `<dialog>` com caixas para escolher as colônias e uma tabela: uma coluna por colônia, barra na cor dela em cada ajuste. Linha igual em todas fica em `ink-2`. Acima, o gráfico da coleta: linhas de 2px na cor da colônia, com o nome no fim de cada uma, porque verde-água e ocre são próximas demais para depender só da cor.
- **Slider**: `accent-color: overprint`, valor no `<output>` ao lado do rótulo.
- **Ajuda (?)**: botão redondo roxo ao lado do valor de cada slider; abre um `popover` nativo com texto, diagrama animado do mecanismo e duas mini-simulações reais (valor baixo × alto).
- **Colunas do simulador**: 312px de cada lado, sem rolagem a partir de 680px de altura. Esquerda monta o mundo (mapa, pincel, colônias, regras); direita é a execução (Pausar/velocidade, feromônios, comportamento, percursos, combates, escala). No celular (até 900px) o cabeçalho vai no topo, o mapa fica preso à tela (até 45% da altura) e as colunas viram duas abas embaixo dele, uma por vez; deitado, as abas rolam ao lado do mapa.
- **Cantos do mapa**: botões de 34px com ícone recolhem as colunas e abrem a tela cheia; ligado fica preto. Sem as duas colunas, vão para os lados e o mapa ganha altura.
- **Chuva**: gotas e respingos na cor da água e chão mais escuro, num canvas sobre o mapa; aviso com a contagem acima dele. Parada na pausa e com movimento reduzido.
- **Ação de seção** (Copiar link, Limpar desenho): texto sublinhado ao lado do título, sem ocupar altura.
- **Lupa**: card no lugar do card da colônia; formiga e sensores em `overprint`, X em `--fight` onde o sensor bate na parede. Todos os ramos da decisão ficam visíveis, e o escolhido fica preto.
- **Usar GPU**: botão `aria-pressed` ao lado de Colônias; ligado, fica com fundo tinta e texto claro. O slider de formigas passa a ser logarítmico, até 1 milhão no total.
- **Combate**: anel e ponto em `--fight` (vermelho) que somem em 0,7 s num canvas sobre o mapa; liga e desliga pelo botão Combates.
- **Lama**: linhas horizontais, como o brejo dos mapas de orientação.
- **Outros terrenos**: cada um com fundo claro e traço próprio, para não depender só da cor: pontos na areia, tufos verticais no mato, X nos espinhos.
- **Idioma e Acessibilidade**: dois `<details class="menu">` lado a lado, com bandeira e sigla e com o ícone de pessoa. Na barra do topo no início e no guia; no canto do mapa no simulador, onde continuam visíveis com as colunas recolhidas e em tela cheia.
- **Modo daltônico** (`data-cores`): colônias `#0825ac #662d03 #36a1a1 #959519` e comida `#307c58` no claro; `#446da2 #9a5740 #36a0a6 #a39001` e `#4ee517` no escuro. As mesmas cores ficam em `sim/src/wasm.rs`, e `tests-web/acesso.test.mjs` confere a igualdade e a distância entre elas nas quatro visões. `data-contraste` e `data-movimento` seguem o sistema até a pessoa escolher.
- **Perguntas frequentes**: seções em uma coluna, separadas por uma linha fina, sem cards.
- **Relevo**: curva de nível marrom a cada 3 células de altura e sombra nas encostas viradas para longe da luz (alto, à esquerda). Abaixo do nível do chão, o fundo escurece com a profundidade.
- **Maquete 3D**: a pintura do chão é a do mapa plano; fundo em `--row`, base em `--dash`, formigas na cor da colônia, soldado 1,5 vez maior. Os controles ficam escritos embaixo do mapa.
- **Legenda**: Feromônios é um segmentado (Todos/Comida/Casa/Nenhum). Percursos é um botão `aria-pressed` com borda roxa; embaixo dele, a reta, a via e a força de cada percurso. Desligado fica riscado.
- **Percurso**: reta ninho→comida tracejada; vias (células com `min(casa, comida)` alto, de `App.routes()`) em roxo translúcido num canvas sobre o mapa. Ambos são sobreimpressão.
- **Placar**: barra de cor do time + número grande em Barlow Condensed + linha pequena com nome e formigas.

## Do's and Don'ts
- Não faça: triângulo de ninho ou círculos numerados de comida. Saíram do mapa; o ninho é o disco na cor da colônia, também na ajuda e no guia.
- Faça: use `overprint` apenas para percurso, ação principal e foco.
- Faça: mantenha as cores dos times idênticas no mapa, no placar e no gráfico.
- Não faça: modo escuro "de simulador" ou brilhos neon; o mapa noturno continua sendo papel.
- Não faça: rótulos tipo kicker acima de títulos, ou sombras para separar áreas.
