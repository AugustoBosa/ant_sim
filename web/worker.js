// Roda os experimentos fora da thread da página, para ela continuar respondendo.
import init, { App } from './pkg/ant_sim.js';

const ready = init();

onmessage = async ({ data }) => {
  try {
    await ready;
    const { map, configs, seeds, ticks, every, duel, growth } = data;
    if (duel) return postMessage({ type: 'done', ...duelCurves(map, configs, seeds, ticks, every, growth) });
    const total = configs.length * seeds;
    let done = 0;
    const ants = configs.map(() => []);
    const curves = configs.map((c, k) => {
      const runs = [];
      for (let seed = 1; seed <= seeds; seed++) {
        const app = new App(seed, c.ants);
        app.set_map(map);
        app.set_growth(growth);
        for (const [name, value] of Object.entries(c.params)) app.set_param(name, value);
        runs.push(Array.from(app.curve(ticks, every)));
        ants[k].push(app.ants_of(0));
        app.free();
        postMessage({ type: 'progress', done: ++done, total });
      }
      return runs;
    });
    postMessage({ type: 'done', curves, ants });
  } catch (e) {
    postMessage({ type: 'error', message: e.message });
  }
};

// A e B no mesmo mapa, como colônias 0 e 1. Devolve o mesmo formato do modo separado:
// curves[config][seed][amostra], e ants[config][seed] com as formigas no fim.
function duelCurves(map, configs, seeds, ticks, every, growth) {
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
    postMessage({ type: 'progress', done: seed, total: seeds });
  }
  return { curves, ants };
}
