// Maquete 3D: malha, altura e câmera (o desenho em si precisa de navegador): node --test tests-web/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { corners, heightAt, terrain, view, camera } from '../web/maquete.js';
import { buildRelief } from '../web/mapas.js';
import { W, H } from '../web/percurso.js';

const flat = new Uint8Array(W * H);

test('malha: chão plano, base na borda e parede com quatro lados', () => {
  const v = corners(flat, []), plain = terrain(flat, v).length, map = flat.slice();
  assert.equal(plain, (W * H + 2 * (W + H)) * 6 * 8);
  map[70 * W + 100] = 1;
  assert.equal(terrain(map, v).length, plain + 4 * 6 * 8);
  map[70 * W + 101] = 1; // vizinhas: o lado entre as duas não é desenhado
  assert.equal(terrain(map, v).length, plain + 6 * 6 * 8);
});

test('vale: a base da maquete fica abaixo do fundo', () => {
  const deep = new Int16Array(W * H).fill(-200), mesh = terrain(flat, corners(deep, []));
  let low = 0;
  for (let i = 1; i < mesh.length; i += 8) low = Math.min(low, mesh[i]);
  assert.equal(low, -30);
});

test('altura: acompanha o relevo e a cúpula do ninho', () => {
  const v = corners(buildRelief('morro'), [196, 72]);
  assert.ok(Math.abs(heightAt(v, 60.5, 72.5) - 22) < 0.2);
  assert.ok(heightAt(v, 196, 72) > 2.4 && heightAt(v, 230, 20) === 0);
});

test('câmera: o alvo fica no centro e o mapa inteiro cabe na tela', () => {
  for (const [aspect, yaw] of [[16 / 9, 0], [1, 0]]) {
    const cam = { ...camera(aspect), yaw }, m = view(cam, aspect);
    const at = (x, y, z) => { const [a, b, , w] = [0, 1, 2, 3].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]); return [a / w, b / w, w]; };
    const [cx, cy, w] = at(W / 2, 0, H / 2);
    assert.ok(Math.hypot(cx, cy) < 1e-6 && Math.abs(w - cam.dist) < 1e-6);
    for (const [x, z] of [[0, 0], [W, 0], [0, H], [W, H]]) assert.ok(at(x, 0, z).slice(0, 2).every((p) => Math.abs(p) < 1), `${x},${z}`);
    assert.ok(at(W / 2, 10, H / 2)[1] > 0 && at(W, 0, H / 2)[0] > 0, 'para cima e para a direita');
  }
});
