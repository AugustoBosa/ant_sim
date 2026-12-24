// Testes dos presets por URL: node --test tests-web/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPreset, presetUrl, diff } from '../web/preset.js';

test('readPreset: colisão', () => {
  assert.deepEqual(readPreset('?colisao=1'), { colisao: true });
  assert.deepEqual(readPreset('?colisao=0'), { colisao: false });
});

test('readPreset: clima', () => {
  assert.deepEqual(readPreset('?renasce=1&chuva=0'), { renasce: true, chuva: false });
});

test('readPreset: números conhecidos, crescimento', () => {
  assert.deepEqual(readPreset('?seed=7&colonias=2&noise=0.4&crescimento=1'),
    { seed: 7, colonias: 2, noise: 0.4, crescimento: true });
});

test('readPreset: ignora chaves desconhecidas e valores não numéricos', () => {
  assert.deepEqual(readPreset('?seed=abc&foo=1&turn=&crescimento=0'), { crescimento: false });
});

test('presetUrl: ida e volta', () => {
  const p = { seed: 3, colonias: 2, crescimento: true };
  assert.deepEqual(readPreset(presetUrl(p).split('?')[1]), p);
});

test('readPreset: mapa pronto, só com id conhecido', () => {
  assert.deepEqual(readPreset('?mapa=ponte'), { mapa: 'ponte' });
  for (const q of ['?mapa=xyz', '?mapa=', '?mapa=toString']) assert.deepEqual(readPreset(q), {});
  assert.deepEqual(readPreset(presetUrl({ mapa: 'ponte', seed: 2 }).split('?')[1]), { seed: 2, mapa: 'ponte' });
});

test('readPreset: posição dos ninhos', () => {
  assert.deepEqual(readPreset('?n0x=30&n0y=40&n1x=x'), { n0x: 30, n0y: 40 });
  const p = { n1x: 200, n1y: 20 };
  assert.deepEqual(readPreset(presetUrl(p).split('?')[1]), p);
});

test('diff: o link só leva o que muda, inclusive opção desligada', () => {
  const p = diff({ seed: 1, vel: 2, chuva: false, noise: 0.15, mapa: 'ponte' }, { seed: 1, vel: 0.5, chuva: true, noise: 0.15 });
  assert.deepEqual(p, { vel: 2, chuva: false, mapa: 'ponte' });
  assert.deepEqual(readPreset(presetUrl(p).split('?')[1]), p);
});
