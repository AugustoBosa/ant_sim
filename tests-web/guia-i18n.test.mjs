// Idiomas do guia: cada catálogo cobre exatamente as chaves do guia.html; detecção do idioma inicial.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LANGS, detect } from '../web/guia-i18n.js';

const html = readFileSync(new URL('../web/guia.html', import.meta.url), 'utf8');
const keys = new Set([...html.matchAll(/data-t="([^"]+)"/g)].map((m) => m[1]));
for (const [, list] of html.matchAll(/data-help-list="([^"]+)"/g)) {
  for (const k of list.split(' ')) keys.add(`help.${k}.title`).add(`help.${k}.text`);
}
keys.add('chart.x').add('lang');

for (const { code } of LANGS.filter((l) => l.code !== 'pt')) {
  test(`catálogo ${code}: mesmas chaves do guia`, async () => {
    const cat = (await import(`../web/i18n/${code}.js`)).default;
    assert.deepEqual([...keys].filter((k) => !cat[k]), [], 'faltando');
    assert.deepEqual(Object.keys(cat).filter((k) => !keys.has(k)), [], 'sobrando');
  });
}

test('detect: salvo > navegador (prefixo) > inglês destacado', () => {
  assert.deepEqual(detect('de', ['fr-FR']), { lang: 'de', unsupported: false });
  assert.deepEqual(detect(null, ['ja-JP', 'pt-PT']), { lang: 'pt', unsupported: false });
  assert.deepEqual(detect('xx', ['ja']), { lang: 'en', unsupported: true });
});
