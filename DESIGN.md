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
**North Star: o mapa de orientação.** A simulação é o mapa; as rotas que as formigas descobrem são o percurso. O mundo empresta quatro coisas e só elas: paleta de mapa (cores da norma de mapas de orientação), tipo (Barlow), densidade de legenda e a sobreimpressão roxa como gesto de assinatura. Layout, navegação e controles são os padrões da web: trilho lateral com abas, sliders, selects, tabela.

## Colors
- `map-paper` é o fundo do mapa e dos painéis. O render do WASM (`sim/src/wasm.rs`) usa as mesmas cores: paredes `map-black`, comida `food-green`, ninhos `colony-blue` / `colony-brown`; rastros são misturas do papel com versões claras dessas cores.
- `open-land` só no trilho de controles (o amarelo de campo aberto). `open-land-tint` é o hover.
- `colony-blue` (água) e `colony-brown` (curva de nível) identificam as colônias azul e laranja **e** as configurações A e B do experimento: uma cor por time em toda a página.
- `overprint` é reservado ao que é percurso: triângulo de largada, círculos de controle, linha ninho→comida, a ação principal (Pausar, Rodar experimento, pincel ativo) e o foco. Nunca como decoração.
- Texto secundário é `ink-muted`, um marrom tirado do mundo, não cinza.
- **Mapa noturno** (`:root[data-theme=dark]` em `web/style.css`, `DARK` em `wasm.rs`): papel #1b1d1a, trilho ocre escuro #3a3117, tinta creme #ece6d6, texto secundário #bdb39b; azul #5bb3e6, marrom #d98a4a, verde #6cc36a, roxo #e05aa8 (sobre o roxo, texto escuro). Segue o sistema por padrão; o botão de tema salva a escolha em `localStorage`. É o mesmo mapa impresso em papel escuro, não um tema neon.

## Typography
Barlow Condensed para títulos, rótulos de seção (caixa alta, tracking 0.07em) e números do placar; Barlow para corpo e controles. Números tabulares em placar, tabela, sliders e info.

## Layout
Desktop: grade `320px | 1fr`; trilho ocupa a altura toda; o mapa é 16:9 com moldura preta de 1.5px; à direita, a coluna da legenda com ferramentas, camadas com números e barra de escala real (50 células na largura atual); rodapé com o placar. A aba Experimento troca o painel do trilho (configurações e execução) e a vista principal (gráfico, resumo, tabela).
Abaixo de 900px: mapa primeiro, placar, depois o trilho; a página rola.
Páginas: `index.html` (homepage como folha de mapa: mapa ao vivo à esquerda, título e uma tabela de descrição de controles com os destinos à direita; abaixo, as três regras com diagramas animados), `sim.html` (simulador) e `guia.html` (índice fixo + guia de uso, tutoriais com presets por URL e FAQ). Navegação Início · Simulação · Guia em todas.

## Elevation & Depth
Plano, como papel impresso. Separação por bordas pretas de 1.5–2px e regras `rule`; sem sombras. Única exceção: o pop-up de ajuda (?) flutua sobre o mapa com sombra e fundo escurecido.

## Shapes
Controles com raio de 6px; abas com cantos superiores arredondados e a faixa roxa de 3px no topo da aba ativa. Símbolos da sobreimpressão: triângulo, círculo e linha, traço de ~0.9 célula.

## Components
- **Botão**: borda preta 1.5px sobre papel; primário em `overprint`. Desabilitado = 55% de opacidade.
- **Pincel**: três botões-rádio com ícone desenhado; o ativo vira `overprint`.
- **Segmentado** (Ambas/Azul/Laranja): o ativo fica preto.
- **Slider**: `accent-color: overprint`, valor no `<output>` ao lado do rótulo.
- **Ajuda (?)**: botão redondo roxo ao lado do valor de cada slider; abre um `popover` nativo com texto, diagrama animado do mecanismo e duas mini-simulações reais (valor baixo × alto).
- **Legenda**: coluna de 260px à direita do mapa (abaixo dele no celular), com Pausar/velocidade no topo e a escala no fim. Ninho, Comida e Percurso são botões `aria-pressed` com borda roxa; ligado, cada um mostra seus números (coletadas, formigas, carregando, reserva; comida restante e distância; reta, via e força). Desligado fica riscado e esconde os números.
- **Percurso**: reta ninho→comida tracejada; vias (células com `min(casa, comida)` alto, de `App.routes()`) em roxo translúcido num canvas sobre o mapa. Ambos são sobreimpressão.
- **Placar**: barra de cor do time + número grande em Barlow Condensed + linha pequena com nome e formigas.

## Do's and Don'ts
- Faça: use `overprint` apenas para percurso, ação principal e foco.
- Faça: mantenha as cores dos times idênticas no mapa, no placar e no gráfico.
- Não faça: modo escuro "de simulador" ou brilhos neon; o mapa noturno continua sendo papel.
- Não faça: rótulos tipo kicker acima de títulos, ou sombras para separar áreas.
