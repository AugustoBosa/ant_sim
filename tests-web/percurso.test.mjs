// Testes da sobreimpressão (ninhos, controles e percurso): node --test tests-web/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { course, overprint, W, H } from '../web/percurso.js';

const map = () => new Uint8Array(W * H);
const put = (m, x, y, v) => { m[y * W + x] = v; };

test('course: ninhos e aglomerados de comida, cada ninho ligado ao controle mais próximo', () => {
  const m = map();
  put(m, 10, 70, 2); put(m, 240, 70, 2);
  for (let x = 30; x < 33; x++) put(m, x, 70, 5); // perto do ninho da esquerda
  for (let x = 200; x < 204; x++) put(m, x, 20, 4); // perto do ninho da direita
  put(m, 128, 100, 6); // grão solto: não vira controle
  const c = course(m);
  assert.equal(c.nests.length, 2);
  assert.equal(c.foods.length, 2);
  assert.equal(c.legs[0][1], c.foods[0]);
  assert.equal(c.legs[1][1], c.foods[1]);
});

test('overprint: camadas desligadas somem do SVG', () => {
  const m = map();
  put(m, 10, 70, 2);
  for (let x = 30; x < 34; x++) put(m, x, 70, 5);
  const c = course(m);
  const svg = overprint(c, { nests: true, foods: false, legs: false });
  assert.doesNotMatch(svg, /<circle/);
  assert.match(svg, /<path/);
  assert.equal(overprint(c, { nests: false, foods: false, legs: false }), '');
});

test('course: sem comida, só os ninhos e nenhum percurso', () => {
  const m = map();
  put(m, 10, 70, 2);
  const c = course(m);
  assert.deepEqual([c.nests.length, c.foods.length, c.legs.length], [1, 0, 0]);
  assert.match(overprint(c), /^<path/);
});
