// Roda os experimentos fora da thread da página, para ela continuar respondendo.
import init, { App } from './pkg/ant_sim.js';

const ready = init();

onmessage = async ({ data }) => {
  try {
    await ready;
    const { map, configs, seeds, ticks, every } = data;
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
