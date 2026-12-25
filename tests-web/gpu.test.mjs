import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hash32 } from '../web/gpu.js';
import { initSync, App } from '../web/pkg/ant_sim.js';

initSync({ module: readFileSync(new URL('../web/pkg/ant_sim_bg.wasm', import.meta.url)) });
const W = 256, H = 144, NEST = 0x10000, at = (x, y) => y * W + x;

// O mesmo vetor está em sim/tests/formigas.rs: o shader, o JS e o Rust têm de dar o mesmo hash.
test('hash32 igual ao da CPU (Rust)', () => {
  assert.deepEqual([1, 12345, 4294967295].map(hash32), [1753845952,2435775735,1734902346]);
});

test('palette: 28 cores com 4 números', () => {
  for (const dark of [false, true]) for (const cvd of [false, true]) assert.equal(App.palette(dark, cvd).length, 28 * 4);
});

// A ponte do modo GPU: o que o Rust manda para os shaders.
test('cells, land e columns: formato dos shaders', () => {
  const app = App.with_colonies(1, 0, 2);
  app.paint(20, 20, 0, 1); app.paint(30, 20, 0, 2); app.paint(30, 20, 0, 4); app.begin_stroke(); app.paint(200, 120, 5, 8);
  app.set_colony_param(1, 'aggression', 0.5);
  app.move_nest(1, 180, 60);
  const cells = app.cells(), land = app.land(), cols = app.columns();
  assert.deepEqual([cells[at(20, 20)], cells[at(30, 20)], cells[at(64, 72)], cells[at(180, 60)], cells[0]], [1, 23, NEST, NEST + 1, 0]);
  assert.equal(land[at(30, 20)], 8 | 2, 'areia, com comida que renasce');
  assert.equal(land[at(200, 120)] >> 16, app.heights()[at(200, 120)]);
  assert.ok(land[at(200, 120)] >> 16 < 0, 'vale é negativo');
  assert.equal(cols.length, 24);
  assert.deepEqual([...cols.slice(18, 21)], [180, 60, 0.5]);
});

// E o que volta da placa: o mapa, os feromônios e a formiga da lupa.
test('load e load_ant: a lupa e as vias respondem com o que veio da GPU', () => {
  const app = App.with_colonies(1, 0, 2), cells = app.cells(), home = new Float32Array(2 * W * H), food = home.slice();
  cells[at(108, 50)] = 1; cells[at(10, 10)] = 3 + 7;
  home[W * H + at(40, 40)] = 0.5; food[W * H + at(40, 40)] = 0.25;
  app.load(cells, home, food);
  assert.deepEqual([...app.cells()], [...cells]);
  assert.equal(app.map()[at(10, 10)], 10);
  assert.equal(app.routes()[at(40, 40)], 63);
  const ant = new Uint32Array(8), f = new Float32Array(ant.buffer);
  [f[0], f[1], f[2], ant[3], ant[4], ant[5], f[6], ant[7]] = [105.5, 50.5, 0, 1 | 4, 12, 2_000_042, 0.1, 1];
  app.load_ant(ant);
  const seen = app.inspect(2_000_042);
  assert.deepEqual([...seen.slice(0, 6)], [105.5, 50.5, 0, 1, 12, 1]);
  assert.equal(seen[9], -1, 'o sensor da frente vê a parede');
  app.load_ant(new Uint32Array());
  assert.equal(app.inspect(2_000_042).length, 0);
  ant[7] = 255; app.load_ant(ant); // vaga vazia
  assert.equal(app.inspect(2_000_042).length, 0);
  app.load(cells.slice(1), home, food); // tamanho errado: ignora
  assert.equal(app.map()[at(10, 10)], 10);
});
