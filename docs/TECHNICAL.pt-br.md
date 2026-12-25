# Ant Sim: documentação técnica
[![en](https://img.shields.io/badge/lang-en-red.svg)](TECHNICAL.md) [![pt-br](https://img.shields.io/badge/lang-pt--br-green.svg)](TECHNICAL.pt-br.md)

[Voltar ao README](../README.pt-br.md)

Simulação de colônia de formigas no navegador. As formigas buscam comida sem mapa: seguem e deixam trilhas de feromônio, e as rotas até a comida surgem disso. Quem carrega comida segue só o feromônio de casa (e vice-versa), dá meia-volta quando a trilha enfraquece à frente e explora quando não há trilha. O feromônio de casa tem sempre prioridade; só quando quem carrega comida não cheira nenhum (ou anda há mais de 100 ticks, presa ou em círculos) ela usa o vetor do ninho, como formigas reais (integração de caminho), até achar trilha de novo. Esse vetor erra mais quanto mais ela anda. Até quatro colônias (azul, laranja, verde-água e ocre) podem disputar a mesma comida, crescer com o que levam ao ninho, morrer de fome e lutar. O texto original é em português do Brasil, com tradução para inglês, espanhol, francês, alemão e italiano.

> **Aviso:** as traduções foram feitas por IA e não foram revisadas por falantes nativos.

**Abrir:** https://augustobosa.github.io/ant_sim/

## O que dá para fazer

- **Páginas:** homepage com mapa ao vivo e como funciona, o simulador em `sim.html` e o guia (`guia.html`) em tela cheia: menu lateral com uma aba por assunto (uso, tutoriais que abrem o simulador já configurado pela URL, perguntas frequentes), mini-simulação ao vivo ou diagrama animado em cada aba e texto nos seis idiomas. O seletor de idioma (pt, en, es, fr, de, it) fica sempre à vista e traduz o site todo. 

- **No celular:** o mapa fica preso à tela enquanto as configurações rolam embaixo dele (ou ao lado, com o celular deitado), para você ver o efeito de cada slider. Duas abas dividem as configurações: Mapa e pincel, e Comportamento.
- **Acessibilidade:** um menu ao lado do idioma liga o modo daltônico (cores medidas para visão comum, protanopia, deuteranopia e tritanopia), mais contraste e menos movimento; os dois últimos seguem o sistema até você escolher. O mapa funciona sem mouse (setas, Enter, Shift com setas), e o leitor de tela recebe um resumo e o resultado de cada ação.
- **Assistir e desenhar:** a simulação é desenhada como um mapa de orientação. Pinte comida e paredes ou apague com o pincel; mude velocidade e formigas por colônia. Uma linha roxa tracejada mostra o percurso de cada ninho até a comida mais próxima, e as vias que as formigas criaram ficam destacadas. A legenda ao lado do mapa liga e desliga os percursos, mostra os números deles (distância reta, comprimento da via, força do feromônio) e escolhe quais feromônios aparecem: todos, só comida, só casa ou nenhum. A simulação começa em meia velocidade (0,25× a 10×).
- **Só o mapa e compartilhar:** botões nos cantos recolhem cada coluna, F abre em tela cheia e a barra de espaço pausa. **Copiar link** copia uma URL com o mapa e os ajustes gerais (sem o desenho feito à mão nem os ajustes de cada colônia). O que você pinta continua após Reiniciar, até usar **Limpar desenho**.
- **Acompanhar uma formiga:** a lupa (L) mostra ampliada a formiga em que você clica, os três sensores com o que cada um lê e o ramo da decisão que ela vai tomar no próximo tick. **+1 tick** avança passo a passo. O painel usa a mesma função que move as formigas, então nunca discorda delas.
- **Ajustar o comportamento:** persistência do feromônio, queda do depósito (quanto a marca enfraquece conforme a viagem se alonga), ângulo e distância dos sensores, força do giro, ruído, agressividade e erro do rumo ao ninho (quanto o senso de direção de quem carrega comida se desvia); com duas ou mais colônias, cada uma tem os seus valores. Cada slider tem um (?) com diagrama animado e duas mini-simulações reais, valor baixo × alto.
- **Paredes:** as formigas não atravessam paredes nem cheiram o outro lado: o alcance do sensor para na primeira parede. Quem bate numa parede segue rente a ela até dar a volta.
- **Terreno e clima:** pinte lama, que atrasa a formiga três vezes; ela não percebe a lama, mas a trilha se firma no caminho seco mais rápido. Mais três terrenos: areia (o cheiro some mais depressa), mato (o sensor alcança a metade) e espinhos (0,2% de chance de morrer por tick). Opcionais: comida que renasce onde foi posta e chuva a cada 1.500 ticks, que lava as trilhas, desenhada com gotas e uma contagem acima do mapa. Chaves de preset `renasce=1` e `chuva=1`.
- **Morros e maquete 3D:** o pincel **Morro** levanta o terreno: a formiga sobe na metade ou em um terço da velocidade e desce correndo, então a trilha se firma nas passagens baixas. O pincel **Vale** faz o contrário: rebaixa morros e cava abaixo do nível do chão, um pouco mais a cada pincelada. O mapa plano mostra curvas de nível. O botão **3D** (tecla 3) abre uma maquete que gira, aproxima e desloca, com formigas, paredes, comida, combates e chuva; é WebGL2 puro, sem biblioteca. Pintar continua no 2D.
- **Mover o ninho:** arraste qualquer ninho no mapa para outro lugar (não deixa encostar em outro ninho). Comida e parede por onde ele passa voltam ao mapa. O feromônio de casa da colônia é zerado, pois apontava para o lugar antigo. O novo lugar vale após Reiniciar, e um link pode defini-lo com `n0x=30&n0y=40` (ninhos 0 a 3).
- **De duas a quatro colônias:** cada uma começa com um perfil de comportamento diferente (Disciplinada, Farejadora, Cautelosa, Teimosa). Clique na colônia para abrir o card dela, trocar o perfil ou ajustar só os sliders dela. **Comparar colônias** abre um diálogo com o perfil, os ajustes e o resultado das que você escolher, lado a lado, com um gráfico da comida entregue por cada uma ao longo do tempo. O placar mostra quanto cada uma coletou e o tick da primeira entrega: dá para ver qual comportamento resolve um labirinto antes ou leva mais comida.
- **Mapas prontos:** 27 mapas no menu Mapa do simulador, cada um com uma frase sobre o que observar. Uma colônia: `ponte`, `labirinto`, `labirinto-dificil`, `labirinto-gigante`, `labirinto-circular`, `caverna`, `formigueiro`, `espiral`, `beco`, `pilares`, `salas`, `perto-longe`, `atalho`, `travessia`, `areia`, `mato`, `espinhos`, `serra`. De duas a quatro colônias: `corrida`, `corrida-labirinto`, `arena`, `duelo-labirinto`, `rio`, `fortaleza`, `pantano`, `morro`, `quadrantes`. Abre pela URL com `sim.html?mapa=ponte`; as outras chaves (`turn`, `noise`...) valem por cima, menos o número de colônias, que vem do mapa. Os labirintos grandes de uma colônia também ajustam a trilha para durar mais; com os valores padrão ela evapora antes de firmar.
- **Crescimento:** comida entregue vira formigas novas; sem comida, a reserva da colônia acaba e as formigas morrem (a colônia pode ser extinta).
- **Formiga morta vira comida:** quem morre em combate, de fome ou nos espinhos vira uma porção de comida onde caiu, além da que levava, e qualquer colônia pode recolher. Dentro de um ninho o corpo some. Na média de 5 rodadas e 5.000 ticks, sobraram mais formigas nos quatro mapas com briga (`rio`: 836 contra 290).
- **Soldados (opcional):** cada morte em combate aumenta o alarme da colônia, e até 30% das formigas viram soldados ao passar pelo ninho: não pegam comida, patrulham a até 40 células dele e atacam com o dobro da agressividade. Nas nossas medições, com 5 rodadas, sobrou cerca do dobro de formigas no mapa `rio` com a mesma comida entregue, mas a `arena` piorou nos dois números. Precisa de duas ou mais colônias e agressividade acima de 0. Chave de preset `soldados=1`.
- **Colisão entre formigas (opcional):** duas formigas nunca ocupam a mesma célula fora de um raio de 10 células em volta do ninho (a entrada não vira muralha); quem leva comida tem prioridade, como se observou em formigas-cortadeiras ([Dussutour et al. 2009](https://journals.biologists.com/jeb/article/212/4/499/18946/Priority-rules-govern-the-organization-of-traffic)): a vazia da mesma colônia abre caminho para o lado ou, sem espaço, troca de lugar. As demais desviam sem mudar de rumo ou esperam. Quem carrega comida há mais de 200 ticks (perdida) para de marcar trilha de comida, para as outras não a perseguirem. Chave de preset `colisao=1`.
- **Usar GPU (opcional):** o botão no simulador leva a simulação inteira para a placa de vídeo (WebGPU), com até 1 milhão de formigas no total em vez de 5.000 por colônia. O resto funciona igual: mapas, pincéis, soldados, colisão, lupa, maquete 3D (que desenha uma amostra de até 20 mil formigas), percursos e comparação. O resultado é próximo do modo normal, não igual; com colisão, as colônias entregam menos ali (75% a 93% nos nossos testes). Chave de preset `gpu=1`.
- **Quantidade automática:** com **Auto** ligado (o padrão), o simulador testa o aparelho e começa com uma quantidade que ele aguenta: a sugerida pelo mapa no modo normal, até 100 mil no total com a GPU. Se ficar pesado depois, segue com menos. Mexer no slider de formigas desliga o Auto, e um aviso diz quando a quantidade pode ser demais para o aparelho.
- **Combate:** formigas inimigas lado a lado lutam com a agressividade de cada colônia. A que perde morre e larga a comida, que nunca se perde. Um anel vermelho marca cada morte no mapa; um botão esconde ou mostra.

Tema claro e escuro (mapa noturno): segue o sistema, com botão para trocar que fica salvo.

Cada reinício é diferente: o resultado depende do acaso.

## Rodar localmente

Precisa de Rust (com o target `wasm32-unknown-unknown`), [wasm-pack](https://wasm-bindgen.github.io/wasm-pack/), Node e Python.

```bash
wasm-pack build sim --target web --out-dir ../web/pkg
python -m http.server 8000 -d web      # abra http://localhost:8000
cargo test --manifest-path sim/Cargo.toml
node --test tests-web/*.test.mjs       # precisa de web/pkg
```

## Deploy

Cada push na `main` confere formatação e clippy, roda os testes Rust e JS, compila o WASM e publica `web/` no GitHub Pages (`.github/workflows/pages.yml`).

Stack: Rust compilado para WebAssembly (`wasm-bindgen`), JavaScript puro, canvas, sem framework e sem servidor.

## Situação do projeto

Concluído em 25/12/2026. O site continua no ar. Ideias para o futuro, sem previsão:

- Testar em celulares de verdade (até aqui, só em telas emuladas).
- Aproximar a colisão do modo GPU da do modo normal (hoje as colônias entregam de 75% a 93%).
- Revisão das traduções por falantes nativos.

## Licença

[MIT](../LICENSE)
