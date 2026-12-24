import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PROFILES, startProfile } from '../web/perfis.js';
import { PARAMS } from '../web/preset.js';

test('cada colônia começa com um perfil diferente', () => {
  const sets = [0, 1, 2, 3].map((c) => JSON.stringify(PROFILES[startProfile(c)].set));
  assert.equal(new Set(sets).size, 4);
});

// Fora da faixa ou do passo, o slider mostraria um valor diferente do que a colônia usa.
test('perfis só usam valores que o slider consegue mostrar', () => {
  const html = readFileSync(new URL('../web/sim.html', import.meta.url), 'utf8');
  for (const [id, p] of Object.entries(PROFILES)) for (const [k, v] of Object.entries(p.set)) {
    assert.ok(PARAMS.includes(k), `${id}: ${k}`);
    const tag = html.match(new RegExp(`<input id="${k}"[^>]*>`))[0];
    const [min, max, step] = ['min', 'max', 'step'].map((a) => Number(tag.match(new RegExp(`${a}="([^"]*)"`))[1]));
    const n = (v - min) / step;
    assert.ok(v >= min && v <= max && Math.abs(n - Math.round(n)) < 1e-6, `${id}: ${k} = ${v}`);
  }
});
