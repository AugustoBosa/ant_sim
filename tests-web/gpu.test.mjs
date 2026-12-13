import test from 'node:test';
import assert from 'node:assert/strict';
import { hash32, nestSpot } from '../web/gpu.js';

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
