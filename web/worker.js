// Roda os experimentos fora da thread da página, para ela continuar respondendo.
import init, { App } from './pkg/ant_sim.js';

const ready = init();

onmessage = async ({ data }) => {
  try {
    await ready;
    const { map, configs, seeds, ticks, every, duel } = data;
    if (duel) return postMessage({ type: 'done', curves: duelCurves(map, configs, seeds, ticks, every) });
    const total = configs.length * seeds;
    let done = 0;
    const curves = configs.map((c) => {
      const runs = [];
      for (let seed = 1; seed <= seeds; seed++) {
        const app = new App(seed, c.ants);
        app.set_map(map);
        for (const [name, value] of Object.entries(c.params)) app.set_param(name, value);
        runs.push(Array.from(app.curve(ticks, every)));
        app.free();
        postMessage({ type: 'progress', done: ++done, total });
      }
      return runs;
    });
    postMessage({ type: 'done', curves });
  } catch (e) {
    postMessage({ type: 'error', message: e.message });
  }
};

// A e B no mesmo mapa, como colônias 0 e 1. Formigas por colônia: o valor de A.
// Devolve o mesmo formato do modo separado: curves[config][seed][amostra].
function duelCurves(map, configs, seeds, ticks, every) {
  const curves = configs.map(() => []);
  for (let seed = 1; seed <= seeds; seed++) {
    const app = App.with_colonies(seed, configs[0].ants, 2);
    app.set_map(map);
    configs.forEach((c, i) => { for (const [name, value] of Object.entries(c.params)) app.set_colony_param(i, name, value); });
    const runs = configs.map(() => []);
    for (let t = every; t <= ticks; t += every) {
      app.step(every);
      runs.forEach((r, i) => r.push(app.collected_by(i)));
    }
    runs.forEach((r, i) => curves[i].push(r));
    app.free();
    postMessage({ type: 'progress', done: seed, total: seeds });
  }
  return curves;
}
