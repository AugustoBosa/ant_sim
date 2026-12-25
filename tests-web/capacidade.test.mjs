import test from 'node:test';
import assert from 'node:assert/strict';
import { LEAST, createGuard, estimate, measure } from '../web/capacidade.js';

// Aparelho de mentira: `k` ms por tick a cada 10 mil formigas.
const device = (k) => async (n) => k * n / 10000;
const clock = () => { let t = 0; return () => (t += 50); };

test('aparelho mais rápido recebe mais formigas, dentro dos limites', async () => {
  const fits = (k, max = 1e6) => measure(device(k), 5000, max, clock());
  assert.deepEqual(await Promise.all([fits(40), fits(1), fits(1e6), fits(1e-6), fits(1, 20000)]), [2700, 110000, LEAST, 1e6, 20000]);
});

test('a quantidade estimada cabe no tempo do quadro', async () => {
  for (const k of [1, 5, 12, 60]) assert.ok(await device(k)(estimate(10000, k, 1e6)) <= 11.01, `k=${k}`);
});

test('guarda: reage a lentidão contínua, ignora engasgos', () => {
  const heavy = createGuard();
  let n = 0;
  for (let i = 0; i < 600; i++) if (heavy(i % 10 ? 8 : 80)) n++;
  assert.equal(n, 0);
  for (let i = 0; i < 60; i++) if (heavy(25)) n++;
  assert.equal(n, 2);
});
