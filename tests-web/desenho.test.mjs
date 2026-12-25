// O desenho refeito após "Reiniciar" é igual ao que foi pintado: node --test tests-web/
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDrawing } from '../web/desenho.js';
import { drops } from '../web/chuva.js';

let App;
before(async () => {
  const m = await import('../web/pkg/ant_sim.js');
  m.initSync({ module: readFileSync(new URL('../web/pkg/ant_sim_bg.wasm', import.meta.url)) });
  App = m.App;
});

const COMIDA = 2, PAREDE = 1, LAMA = 3, BORRACHA = 0;

test('refaz o desenho: comida sobre lama, lama sobre parede, borracha e bordas', () => {
  const strokes = [[40, 40, 8, LAMA], [40, 40, 4, COMIDA], [80, 40, 6, PAREDE], [80, 40, 3, LAMA], [44, 40, 3, BORRACHA], [2, 2, 5, PAREDE], [255, 143, 4, COMIDA], [192, 36, 3, BORRACHA], [120, 90, 9, 5], [124, 92, 4, 6], [120, 90, 2, COMIDA], [60, 100, 5, 9], [62, 100, 3, 4], [150, 20, 4, 6], [150, 20, 2, PAREDE]];
  const start = () => { const a = new App(1, 0); a.paint(192, 36, 6, COMIDA); return a; };
  const a = start(), b = start(), d = createDrawing();
  for (const s of strokes) { a.paint(...s); d.mark(...s); }
  d.replay((...s) => b.paint(...s));
  assert.deepEqual(b.map(), a.map());
  assert.deepEqual(b.render(), a.render()); // o chão só aparece no desenho
});

test('limpar: nada é refeito', () => {
  const d = createDrawing();
  d.mark(10, 10, 3, PAREDE);
  assert.equal(d.empty, false);
  d.clear();
  assert.equal(d.empty, true);
  d.replay(() => assert.fail('não devia pintar'));
});

test('chuva: gotas espalhadas pelo mapa e iguais no mesmo instante', () => {
  const now = drops(12.3);
  assert.deepEqual(now, drops(12.3));
  for (const k of ['x', 'y', 'phase']) {
    assert.ok(now.every((g) => g[k] >= 0 && g[k] < 1));
    assert.equal(new Set(now.map((g) => Math.floor(g[k] * 4))).size, 4, k);
  }
});

test('relevo pintado volta depois de Reiniciar, por cima do relevo do mapa', () => {
  const d = createDrawing(), before = new Int16Array(256 * 144).fill(10), after = before.slice();
  after[5] = 80; after[6] = 0; after[7] = -1; // um morro, um trecho aplainado e um vale
  d.raise(before, after);
  assert.equal(d.empty, false);
  assert.deepEqual([...d.relief(before.slice()).slice(4, 8)], [10, 80, 0, -1]);
  d.clear();
  assert.deepEqual(d.relief(before), before);
});
