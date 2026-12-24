// Lupa: os números de App.inspect viram nomes e frases certos: node --test tests-web/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initSync, App } from '../web/pkg/ant_sim.js';
import { read, doing, reading } from '../web/lupa.js';

initSync({ module: readFileSync(new URL('../web/pkg/ant_sim_bg.wasm', import.meta.url)) });

test('acompanha uma formiga até ela entregar: previsão, frases e ramos existem no painel', () => {
  const app = new App(1, 200), html = readFileSync(new URL('../web/sim.html', import.meta.url), 'utf8');
  app.paint(160, 72, 6, 2);
  const seen = new Set();
  for (let t = 0; t < 1200; t++) {
    const id = t % 200, a = read(app.inspect(id));
    seen.add(doing(a));
    for (const k of [a.course, a.homing, a.step]) assert.ok(html.includes(`data-ramo="${k}"`), k);
    app.step(1);
    const b = read(app.inspect(id));
    assert.deepEqual([b.x, b.y], a.next);
  }
  assert.ok(seen.has('Explora, sem trilha.') && seen.has('Leva comida pela trilha de casa.') && seen.has('Segue a trilha de comida.'), [...seen].join(' | '));
  assert.equal(read(app.inspect(9999)), null);
});

test('leitura: parede, alvo à vista e força', () => {
  assert.deepEqual([reading(-1), reading(Infinity, true), reading(Infinity, false), reading(0.256)], ['parede', 'ninho', 'comida', '0,26']);
});
