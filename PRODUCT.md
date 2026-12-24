# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Dois perfis, com peso igual:
- **Curioso de passagem:** abre o link (portfólio, rede social), assiste às formigas, pinta comida e paredes, mexe em alguns ajustes por poucos minutos.
- **Experimentador:** quer entender o comportamento; ajusta parâmetros por colônia, muda a seed, move ninhos e lê os feromônios e os percursos no mapa.

## Product Purpose
Simulação de colônia de formigas no navegador. As formigas buscam comida sem mapa e sem memória: seguem e deixam trilhas de feromônio, e as rotas até a comida surgem disso. Sucesso: o curioso vê rotas surgirem em segundos; o experimentador consegue comparar configurações de forma reproduzível.

## Positioning
Comportamento rico e reproduzível, não milhões de agentes. Toda aleatoriedade vem de uma seed: mesma seed e mesmos ajustes dão o mesmo resultado, o que torna as comparações honestas.

## Operating Context
Página única estática (GitHub Pages), desktop e celular. Interação principal: pincel no canvas da simulação (256×144 células) e sliders de parâmetros.

## Capabilities and Constraints
- Pincel: comida, parede, borracha; tamanho do pincel.
- Pausar/continuar, reiniciar, seed, 1 a 4 colônias (azul, laranja, verde-água e ocre), crescimento (comida vira formigas; sem comida morrem; colônia pode ser extinta), velocidade, formigas por colônia (0–5000).
- Parâmetros, para todas ou por colônia: persistência do feromônio, ângulo e distância dos sensores, força do giro, agressividade (combate), ruído.
- Placar: tick, comida coletada por colônia, formigas vivas/extinta, FPS.
- Visualização: feromônios (todos, comida, casa, nenhum) e percursos ligáveis; velocidade inicial 0,5×.
- Stack: Rust → WebAssembly (`wasm-bindgen`), JavaScript puro, canvas; sem framework, sem servidor.
- Determinismo obrigatório: nada de aleatoriedade fora do RNG com seed.

## Brand Commitments
Nome `ant_sim`. Interface em português (pt-BR); README em inglês e pt-BR. Colônias identificadas como "azul", "laranja", "verde-água" e "ocre" na UI atual (nomes, não necessariamente as cores finais).

## Evidence on Hand
Simulação real rodando (`web/pkg`). Não existem depoimentos, métricas de uso ou benchmarks; não inventar.

## Product Principles
1. A simulação é o conteúdo: ela aparece primeiro e funciona sem ler nada.
2. Profundidade sob demanda: todos os ajustes existem, mas não bloqueiam o curioso.
3. Reproduzível por padrão: seed e configuração sempre visíveis e copiáveis.
4. Mostrar, não afirmar: as comparações da ajuda e do guia vêm de simulações reais.
