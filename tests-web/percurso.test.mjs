// Testes da sobreimpressão (ninhos, controles e percurso): node --test tests-web/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { course, overprint, viaLength, W, H } from '../web/percurso.js';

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

test('course: comida restante por aglomerado', () => {
  const m = map();
  put(m, 10, 70, 2);
  for (let x = 30; x < 33; x++) put(m, x, 70, 13); // 3 células com 10 porções
  assert.equal(course(m).foods[0].left, 30);
});

test('viaLength: via em L tem o comprimento certo; sem ligação dá null', () => {
  const r = new Uint8Array(W * H);
  const nest = { x: 20.5, y: 20.5 }, food = { x: 60.5, y: 50.5, r: 1 };
  for (let x = 20; x <= 60; x++) r[20 * W + x] = 100; // horizontal
  assert.equal(viaLength(r, nest, food), null);
  for (let y = 20; y <= 50; y++) r[y * W + 60] = 100; // vertical até a comida
  const v = viaLength(r, nest, food);
  // L de 40 + 30 células, de centro a centro: ~70, e nunca menor que a reta (50).
  assert.ok(v && v.len > 66 && v.len < 74, JSON.stringify(v));
  assert.ok(Math.abs(v.strength - 100 / 255) < 1e-9);
});
