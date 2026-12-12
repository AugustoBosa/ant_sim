// Rodadas do experimento com o WASM de verdade. Precisa de web/pkg (wasm-pack build antes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import init, { App } from '../web/pkg/ant_sim.js';
import { separateRuns, duelRuns } from '../web/runs.js';

await init({ module_or_path: readFileSync(new URL('../web/pkg/ant_sim_bg.wasm', import.meta.url)) });

// Mapa com um monte de comida no meio, à mesma distância dos dois ninhos do duelo.
const base = App.with_colonies(1, 0, 2);
base.paint(128, 72, 8, 2);
const job = {
  map: base.map(),
  configs: [{ ants: 150, params: {} }, { ants: 60, params: { noise: 1 } }],
  seeds: 3, ticks: 1000, every: 100, growth: false,
};

test('duelo: formato, formigas por colônia e progresso', () => {
  const calls = [];
  const r = duelRuns(App, job, (done, total) => calls.push([done, total]));
  assert.equal(r.curves.length, 2);
  assert.equal(r.curves[0].length, 3);
  assert.equal(r.curves[0][0].length, 10);
  assert.deepEqual(r.ants, [[150, 150, 150], [60, 60, 60]]);
  assert.deepEqual(calls.at(-1), [3, 3]);
  // A coleta acumulada nunca cai.
  for (const run of r.curves.flat()) run.forEach((v, i) => assert.ok(i === 0 || v >= run[i - 1]));
});

test('duelo: determinístico', () => {
  assert.deepEqual(duelRuns(App, job), duelRuns(App, job));
});

test('duelo: B com ruído 1 e menos formigas coleta menos', () => {
  const r = duelRuns(App, job);
  const sum = (runs) => runs.reduce((s, run) => s + run.at(-1), 0);
  assert.ok(sum(r.curves[0]) > sum(r.curves[1]));
});

test('separado: uma sim por config e seed', () => {
  const r = separateRuns(App, { ...job, seeds: 2 });
  assert.equal(r.curves[0].length, 2);
  assert.deepEqual(r.ants, [[150, 150], [60, 60]]);
});

test('separado: no mapa do duelo não começa em cima da comida', () => {
  const food = job.map.reduce((s, v) => s + (v >= 3 ? v - 3 : 0), 0);
  const r = separateRuns(App, { ...job, seeds: 1 });
  // Antes, o ninho único do centro coletava tudo no primeiro ponto.
  assert.ok(r.curves[0][0][0] < food / 4, `${r.curves[0][0][0]} de ${food}`);
});
