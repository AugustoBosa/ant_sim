// Testes dos mapas prontos (só o desenho, sem WASM): node --test tests-web/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, buildMap } from '../web/mapas.js';
import { W, H } from '../web/percurso.js';

/** Células que uma formiga alcança a partir do ninho: 8 vizinhos, sem cruzar entre duas paredes. */
function reach(map, [x0, y0]) {
  const seen = new Set([y0 * W + x0]), todo = [[x0, y0]];
  const free = (x, y) => x >= 0 && y >= 0 && x < W && y < H && map[y * W + x] !== 1;
  while (todo.length) {
    const [x, y] = todo.pop();
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy, i = ny * W + nx;
      if (!free(nx, ny) || seen.has(i) || (!free(nx, y) && !free(x, ny))) continue;
      seen.add(i);
      todo.push([nx, ny]);
    }
  }
  return seen;
}

for (const [id, m] of Object.entries(MAPS)) {
  test(`mapa ${id}`, () => {
    const map = buildMap(id);
    assert.equal(map.length, W * H);
    assert.ok(map.every((v) => v === 0 || v === 1 || (v > 3 && v <= 23)), 'valores válidos');
    assert.deepEqual(buildMap(id), map, 'mesmo desenho sempre');
    assert.ok(m.name && m.hint);
    assert.ok(m.nests.length >= 1 && m.nests.length <= 4);
    m.nests.forEach(([x, y], c) => {
      assert.ok(x >= 7 && y >= 7 && x <= W - 8 && y <= H - 8, `ninho ${c} dentro do mapa`);
      for (const [ox, oy] of m.nests.slice(c + 1)) assert.ok(Math.hypot(x - ox, y - oy) > 14, 'ninhos afastados');
      for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) assert.equal(map[(y + dy) * W + x + dx], 0, `ninho ${c} livre`);
      assert.ok([...reach(map, [x, y])].some((i) => map[i] > 3), `ninho ${c} alcança comida`);
    });
  });
}

test('corrida: pistas separadas', () => {
  const map = buildMap('corrida'), [a, b] = MAPS.corrida.nests;
  assert.ok(!reach(map, a).has(b[1] * W + b[0]));
});
