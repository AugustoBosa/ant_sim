// Roda os experimentos fora da thread da página, para ela continuar respondendo.
import init, { App } from './pkg/ant_sim.js';
import { separateRuns, duelRuns } from './runs.js';

const ready = init();

onmessage = async ({ data }) => {
  try {
    await ready;
    const progress = (done, total) => postMessage({ type: 'progress', done, total });
    const result = (data.duel ? duelRuns : separateRuns)(App, data, progress);
    postMessage({ type: 'done', ...result });
  } catch (e) {
    postMessage({ type: 'error', message: e.message });
  }
};
