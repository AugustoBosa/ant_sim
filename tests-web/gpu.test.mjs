import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hash32, nestSpot, sculpt, rainAt } from '../web/gpu.js';
import { initSync, App } from '../web/pkg/ant_sim.js';

initSync({ module: readFileSync(new URL('../web/pkg/ant_sim_bg.wasm', import.meta.url)) });

// O mesmo vetor está em sim/tests/formigas.rs: o shader, o JS e o Rust têm de dar o mesmo hash.
test('hash32 igual ao da CPU (Rust)', () => {
  assert.deepEqual([1, 12345, 4294967295].map(hash32), [1753845952,2435775735,1734902346]);
});

// Mesma regra de `Sim::move_nest` (sim/tests/colonias.rs): clampa à borda e recusa encostar em outro ninho.
test('nestSpot: clampa à borda, recusa sobreposição e colônia inválida', () => {
  const nests = [[64, 72], [192, 72]];
  assert.deepEqual(nestSpot(nests, 0, 100, 50), [100, 50]);
  assert.deepEqual(nestSpot(nests, 0, -10, 500), [5, 138]);
  assert.equal(nestSpot(nests, 0, 195, 72), null);
  assert.equal(nestSpot(nests, 2, 100, 50), null);
});

// O laboratório GPU esculpe o relevo em JS. A diferença de 1/8 de célula é do arredondamento (f32 no Rust).
test('sculpt: morros e vales iguais aos do Rust', () => {
  const app = new App(1, 0), heights = new Int16Array(256 * 144);
  for (const [x, y, r, brush] of [[200, 40, 5, 7], [205, 44, 3, 8], [60, 100, 10, 8], [60, 100, 10, 8], [64, 96, 4, 7], [2, 2, 6, 8]]) {
    app.begin_stroke();
    const start = heights.slice();
    for (const dx of [0, 3]) { app.paint(x + dx, y, r, brush); sculpt(heights, start, x + dx, y, r, brush === 7); }
  }
  const rust = app.heights();
  assert.ok(Math.min(...rust) < -100 && Math.max(...rust) > 60);
  assert.ok(rust.every((h, i) => Math.abs(h - heights[i]) <= 3), 'relevo diferente');
});

test('rainAt: mesma chuva do Rust', () => {
  const app = new App(1, 0);
  app.set_rain(true);
  for (let t = 0; t < 3400; t += 100) {
    assert.deepEqual(rainAt(t), { wet: app.raining(), change: app.rain_change() }, `tick ${t}`);
    app.step(100);
  }
});

test('palette: 28 cores com 4 números', () => {
  for (const dark of [false, true]) for (const cvd of [false, true]) assert.equal(App.palette(dark, cvd).length, 28 * 4);
});
