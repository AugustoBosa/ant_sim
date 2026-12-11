// Testes das contas do painel de experimento: node --test tests-web/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stats, wins, niceMax, EVERY } from '../web/experimento.js';

test('stats: média, faixa e desvio do valor final', () => {
  const s = stats([[1, 4, 10], [3, 6, 20]], 100);
  assert.deepEqual(s.mean, [2, 5, 15]);
  assert.deepEqual(s.min, [1, 4, 10]);
  assert.deepEqual(s.max, [3, 6, 20]);
  assert.deepEqual(s.final, { mean: 15, sd: 5, min: 10, max: 20 });
});

test('stats: tick até metade da comida e runs que esgotaram', () => {
  const s = stats([[10, 50, 100], [10, 20, 40]], 100);
  // A primeira run chega a 50 na amostra 2 (tick 2·EVERY); a segunda nunca chega.
  assert.deepEqual(s.half, { mean: 2 * EVERY, reached: 1, runs: 2 });
  assert.equal(s.exhausted, 1);
});

test('stats: mapa sem comida não conta metade', () => {
  assert.equal(stats([[0, 0]], 0).half.reached, 0);
});

test('wins: conta vitórias pela coleta final de cada seed', () => {
  const a = [[1, 9], [1, 2], [1, 5]];
  const b = [[1, 3], [1, 8], [1, 5]];
  assert.deepEqual(wins([a, b]), { a: 1, b: 1, tie: 1, n: 3 });
});

test('niceMax: teto redondo que divide em 4 marcas', () => {
  assert.equal(niceMax(830), 1000);
  assert.equal(niceMax(2100), 2400);
  assert.equal(niceMax(1), 1);
});
