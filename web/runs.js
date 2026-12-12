// As rodadas do experimento, separadas do worker para poderem ser testadas no Node.
// Devolvem curves[config][seed][amostra] (coleta acumulada) e ants[config][seed] (formigas no fim).

// Cada configuração sozinha no mapa, com as seeds de 1 a N.
export function separateRuns(App, { map, configs, seeds, ticks, every, growth }, progress = () => {}) {
  const total = configs.length * seeds;
  let done = 0;
  const ants = configs.map(() => []);
  const curves = configs.map((c, k) => {
    const runs = [];
    for (let seed = 1; seed <= seeds; seed++) {
      // Mapa desenhado no duelo: roda no ninho da esquerda com a outra colônia vazia, senão o
      // ninho único do centro cai em cima da comida central.
      const duelMap = map.some((v, i) => v === 2 && i % 256 < 100);
      const app = duelMap ? App.with_colonies(seed, c.ants, 2) : new App(seed, c.ants);
      if (duelMap) app.set_colony_ants(1, 0);
      app.set_map(map);
      app.set_growth(growth);
      for (const [name, value] of Object.entries(c.params)) app.set_colony_param(0, name, value);
      runs.push(Array.from(app.curve(ticks, every)));
      ants[k].push(app.ants_of(0));
      app.free();
      progress(++done, total);
    }
    return runs;
  });
  return { curves, ants };
}

// A e B no mesmo mapa, como colônias 0 e 1.
export function duelRuns(App, { map, configs, seeds, ticks, every, growth }, progress = () => {}) {
  const curves = configs.map(() => []);
  const ants = configs.map(() => []);
  for (let seed = 1; seed <= seeds; seed++) {
    // Cria com o maior número e reduz cada uma: assim cada reserva fica no alvo do seu tamanho.
    const app = App.with_colonies(seed, Math.max(...configs.map((c) => c.ants)), 2);
    configs.forEach((c, i) => app.set_colony_ants(i, c.ants));
    app.set_map(map);
    app.set_growth(growth);
    configs.forEach((c, i) => { for (const [name, value] of Object.entries(c.params)) app.set_colony_param(i, name, value); });
    const runs = configs.map(() => []);
    for (let t = every; t <= ticks; t += every) {
      app.step(every);
      runs.forEach((r, i) => r.push(app.collected_by(i)));
    }
    runs.forEach((r, i) => { curves[i].push(r); ants[i].push(app.ants_of(i)); });
    app.free();
    progress(seed, seeds);
  }
  return { curves, ants };
}
