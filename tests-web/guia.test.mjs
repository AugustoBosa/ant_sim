// guia.html e guia.js têm de concordar: toda cena e todo card de ajuda usados no HTML existem no JS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../web/guia.html', import.meta.url), 'utf8');
const js = readFileSync(new URL('../web/guia.js', import.meta.url), 'utf8');
const help = readFileSync(new URL('../web/ajuda.js', import.meta.url), 'utf8');

test('guia: toda data-scene do HTML tem cena em guia.js', () => {
  const scenes = new Set([...js.matchAll(/^  (\w+): \{/gm)].map((m) => m[1]).concat('experimento'));
  const used = [...html.matchAll(/data-scene="(\w+)"/g)].map((m) => m[1]);
  assert.ok(used.length > 0);
  for (const s of used) assert.ok(scenes.has(s), `cena sem código: ${s}`);
});

test('guia: todo data-help-list aponta para um HELP existente', () => {
  const used = [...html.matchAll(/data-help-list="([^"]+)"/g)].flatMap((m) => m[1].split(' '));
  assert.ok(used.length > 0);
  for (const k of used) assert.match(help, new RegExp(`\\b${k}\\s*:`), `HELP sem ${k}`);
});
