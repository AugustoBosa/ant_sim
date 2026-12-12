# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Dois perfis, com peso igual:
- **Curioso de passagem:** abre o link (portfólio, rede social), assiste às formigas, pinta comida e paredes, mexe em alguns ajustes por poucos minutos.
- **Experimentador:** quer entender o comportamento; ajusta parâmetros por colônia, roda o Experimento A×B em várias seeds e lê curvas e tabelas.

## Product Purpose
Simulação de colônia de formigas no navegador. As formigas buscam comida sem mapa e sem memória: seguem e deixam trilhas de feromônio, e as rotas até a comida surgem disso. Sucesso: o curioso vê rotas surgirem em segundos; o experimentador consegue comparar configurações de forma reproduzível.

## Positioning
Comportamento rico e reproduzível, não milhões de agentes. Toda aleatoriedade vem de uma seed: mesma seed e mesmos ajustes dão o mesmo resultado, o que torna o Experimento A×B honesto.

## Operating Context
Página única estática (GitHub Pages), desktop e celular. Interação principal: pincel no canvas da simulação (256×144 células) e sliders de parâmetros. O Experimento roda num Web Worker sobre o mapa desenhado pelo usuário.

## Capabilities and Constraints
- Pincel: comida, parede, borracha; tamanho do pincel.
- Pausar/continuar, reiniciar, seed, 1 ou 2 colônias (azul e laranja, ninhos à esquerda e à direita), crescimento (comida vira formigas; sem comida morrem; colônia pode ser extinta), velocidade, formigas por colônia (0–5000).
- Parâmetros, para ambas ou por colônia: persistência do feromônio, ângulo e distância dos sensores, força do giro, agressividade (combate), ruído.
- Placar: tick, comida coletada por colônia, formigas vivas/extinta, FPS.
- Experimento: configurações A e B, modo separado ou duelo, com/sem crescimento, N seeds, ticks; gráfico de comida acumulada (média + faixa mín–máx), tempo até metade da comida, vitórias por seed, formigas no fim, tabela.
- Stack: Rust → WebAssembly (`wasm-bindgen`), JavaScript puro, canvas; sem framework, sem servidor.
- Determinismo obrigatório: nada de aleatoriedade fora do RNG com seed.

## Brand Commitments
Nome `ant_sim`. Interface em português (pt-BR); README em inglês e pt-BR. Colônias identificadas como "azul" e "laranja" na UI atual (nomes, não necessariamente as cores finais).

## Evidence on Hand
Simulação real rodando (`web/pkg`). Não existem depoimentos, métricas de uso ou benchmarks; não inventar.

## Product Principles
1. A simulação é o conteúdo: ela aparece primeiro e funciona sem ler nada.
2. Profundidade sob demanda: todos os ajustes existem, mas não bloqueiam o curioso.
3. Reproduzível por padrão: seed e configuração sempre visíveis e copiáveis.
4. Mostrar, não afirmar: os resultados do Experimento vêm de execuções reais.
