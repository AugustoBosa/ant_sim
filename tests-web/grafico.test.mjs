// Gráfico da coleta: node --test tests-web/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHistory, step, spread, chart, pointAt } from '../web/grafico.js';

test('histórico: um ponto a cada 50 ticks e nunca mais de 400', () => {
  const h = createHistory(2);
  for (let t = 1; t <= 500; t++) h.add(t, (c) => t * (c + 1));
  assert.deepEqual([h.lines[0].length, h.lines[1].at(-1)], [11, 1000]);
  for (let t = 501; t <= 200000; t++) h.add(t, () => t);
  assert.ok(h.lines[0].length <= 401 && h.lines[0].length > 190);
  // Depois de juntar, cada ponto segue no tick certo.
  h.lines[0].slice(1).forEach((v, i) => assert.equal(v, (i + 1) * h.every));
});

test('eixo: passo redondo e até 4 partes', () => {
  assert.deepEqual([4, 90, 100, 5211].map(step), [1, 50, 50, 2000]);
});

test('rótulos: não se sobrepõem, mantêm a ordem e ficam no quadro', () => {
  assert.deepEqual(spread([100, 20, 101], 15, 146), [100, 20, 115]);
  assert.deepEqual(spread([146, 146, 146, 146], 15, 146), [101, 116, 131, 146]);
});

test('desenho: uma linha por colônia escolhida, e o mouse acha o ponto', () => {
  const h = createHistory(3);
  for (let t = 1; t <= 1000; t++) h.add(t, (c) => t * c);
  const svg = chart(h, [0, 2], { width: 600, names: ['Azul', 'Laranja', 'Verde-água'], color: () => 'red', fmt: String, at: 5 });
  assert.equal(svg.match(/<polyline/g).length, 2);
  assert.ok(!svg.includes('NaN') && !svg.includes('Laranja'));
  assert.deepEqual([pointAt(h, 0, 600), pointAt(h, 600, 600)], [0, 20]);
  assert.ok(!chart(createHistory(2), [0, 1], { width: 300, names: ['a', 'b'], color: () => 'red', fmt: String, at: null }).includes('NaN'));
});
