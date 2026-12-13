# Ant Sim: simulador de colônia de formigas online
[![en](https://img.shields.io/badge/lang-en-red.svg)](README.md) [![pt-br](https://img.shields.io/badge/lang-pt--br-green.svg)](README.pt-br.md)

Simulação de colônia de formigas no navegador. As formigas buscam comida sem mapa: seguem e deixam trilhas de feromônio, e as rotas até a comida surgem disso. Quem carrega comida segue só o feromônio de casa (e vice-versa), dá meia-volta quando a trilha enfraquece à frente e explora quando não há trilha. Como formigas reais, quem carrega comida também sabe mais ou menos para que lado fica o ninho (integração de caminho) e puxa para lá, a menos que haja parede no caminho. Esse rumo erra mais quanto mais ela anda, então a trilha de casa continua importando: corrige o erro e guia o contorno de paredes. Até quatro colônias (azul, laranja, verde-água e ocre) podem disputar a mesma comida, crescer com o que levam ao ninho, morrer de fome e lutar.

**Abrir:** https://augustobosa.github.io/ant_sim/

## O que dá para fazer

- **Páginas:** homepage com mapa ao vivo e como funciona, o simulador em `sim.html` e o guia (`guia.html`) em tela cheia: menu lateral com uma aba por assunto (uso, tutoriais que abrem o simulador já configurado pela URL, perguntas frequentes), mini-simulação ao vivo ou diagrama animado em cada aba e seletor de idioma (pt, en, es, fr, de, it). `gpu.html` é um laboratório opcional em WebGPU para 100 mil a 1 milhão de formigas (até 4 colônias, sliders por colônia e ninhos arrastáveis; sem combate nem crescimento); não é determinístico, e o simulador na CPU continua sendo o modo oficial.

- **Assistir e desenhar:** a simulação é desenhada como um mapa de orientação. Pinte comida e paredes ou apague com o pincel; mude velocidade, seed e formigas por colônia. A sobreimpressão roxa marca cada ninho (triângulo de largada), cada aglomerado de comida (círculo de controle numerado) e o percurso do ninho até a comida mais próxima; o percurso é uma linha reta tracejada, e as vias que as formigas criaram ficam destacadas. A legenda ao lado do mapa liga e desliga cada camada e mostra os números dela: comida coletada, formigas e formigas carregando por ninho; comida restante e distância por monte; distância reta, comprimento da via e força do feromônio por percurso.
- **Ajustar o comportamento:** persistência do feromônio, ângulo e distância dos sensores, força do giro, ruído, agressividade e erro do rumo ao ninho (quanto o senso de direção de quem carrega comida se desvia), para as duas colônias ou para a azul e a laranja em separado. Cada slider tem um (?) com diagrama animado e duas mini-simulações reais, valor baixo × alto.
- **Mover o ninho:** arraste qualquer ninho no mapa para outro lugar (não deixa encostar em outro ninho). O feromônio de casa da colônia é zerado, pois apontava para o lugar antigo. O novo lugar vale após Reiniciar, e um link pode defini-lo com `n0x=30&n0y=40` (ninhos 0 a 3).
- **Duas colônias:** ninhos à esquerda e à direita, disputando a mesma comida. O placar mostra o que cada uma coletou.
- **Crescimento:** comida entregue vira formigas novas; sem comida, a reserva da colônia acaba e as formigas morrem (a colônia pode ser extinta).
- **Combate:** formigas inimigas lado a lado lutam com a agressividade de cada colônia. A que perde morre e larga a comida, que nunca se perde.
- **Experimento** (em aba própria): compare as configurações A e B em várias seeds, cada uma sozinha no mapa ou as duas em duelo no mesmo mapa. Curvas de coleta com média e faixa, tempo até metade da comida, vitórias por seed e formigas no fim. Roda num Web Worker, no mapa que você desenhou, mas com a comida inteira.

Tema claro e escuro (mapa noturno): segue o sistema, com botão para trocar que fica salvo.

A simulação é determinística: mesma seed e mesmos ajustes dão o mesmo resultado.

## Rodar localmente

Precisa de Rust (com o target `wasm32-unknown-unknown`), [wasm-pack](https://rustwasm.github.io/wasm-pack/), Node e Python.

```bash
wasm-pack build sim --target web --out-dir ../web/pkg
python -m http.server 8000 -d web      # abra http://localhost:8000
cargo test --manifest-path sim/Cargo.toml
node --test tests-web/*.test.mjs       # precisa de web/pkg
```

## Deploy

Cada push na `main` roda os testes Rust e JS, compila o WASM e publica `web/` no GitHub Pages (`.github/workflows/pages.yml`).

Stack: Rust compilado para WebAssembly (`wasm-bindgen`), JavaScript puro, canvas, sem framework e sem servidor.
