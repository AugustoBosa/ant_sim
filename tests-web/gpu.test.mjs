import test from 'node:test';
import assert from 'node:assert/strict';
import { hash32 } from '../web/gpu.js';

// O mesmo vetor está em sim/tests/formigas.rs: o shader, o JS e o Rust têm de dar o mesmo hash.
test('hash32 igual ao da CPU (Rust)', () => {
  assert.deepEqual([1, 12345, 4294967295].map(hash32), [1753845952,2435775735,1734902346]);
});
