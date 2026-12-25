// Idiomas: cada catálogo cobre exatamente as chaves do guia.html, app.js cobre as frases do início e do
// simulador, e a detecção do idioma inicial.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LANGS, detect } from '../web/idioma.js';
import app from '../web/i18n/app.js';
import { MAPS } from '../web/mapas.js';
import { PROFILES } from '../web/perfis.js';
import { HELP } from '../web/ajuda.js';

const html = readFileSync(new URL('../web/guia.html', import.meta.url), 'utf8');
const keys = new Set([...html.matchAll(/data-t="([^"]+)"/g)].map((m) => m[1]));
for (const [, list] of html.matchAll(/data-help-list="([^"]+)"/g)) {
  for (const k of list.split(' ')) keys.add(`help.${k}.title`).add(`help.${k}.text`);
}
keys.add('lang');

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

const file = (name) => readFileSync(new URL(`../web/${name}`, import.meta.url), 'utf8');

test('app.js: toda frase do início, do simulador e do laboratório GPU tem as 5 traduções, com os mesmos {campos}', () => {
  const used = new Set(['Personalizada', 'Valores escolhidos por você.']);
  for (const name of ['index.html', 'sim.html', 'gpu.html']) {
    const page = file(name).replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, '');
    for (const m of page.matchAll(/>([^<>]+)</g)) if (/\p{L}{2}/u.test(m[1]) && m[1].trim() !== 'ant_sim') used.add(m[1].trim());
    for (const m of page.matchAll(/(?:title|aria-label)="([^"]+)"/g)) if (m[1] !== 'ant_sim') used.add(m[1]);
  }
  for (const name of ['main.js', 'lupa.js', 'ajuda.js', 'grafico.js', 'site.js', 'gpu-page.js']) {
    for (const m of file(name).matchAll(/\btr\((?:[^'()]*\? )?'([^']+)'(?: : '([^']+)')?/g)) for (const s of m.slice(1)) if (s) used.add(s);
    for (const m of file(name).matchAll(/'((?:Recolher|Mostrar) a coluna [^']+|n[ao]s? (?:lama|areia|mato|espinhos))'/g)) used.add(m[1]);
  }
  for (const x of [...Object.values(MAPS), ...Object.values(PROFILES)]) used.add(x.name).add(x.hint);
  for (const h of Object.values(HELP)) { used.add(h.title); if (h.unit) used.add(h.unit); }
  used.delete(HELP.raio.title); // vem dos catálogos do guia
  assert.deepEqual([...used].filter((k) => !app[k]), [], 'faltando');
  const fields = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const k in app) {
    assert.equal(app[k].filter(Boolean).length, LANGS.length - 1, k);
    for (const v of app[k]) assert.equal(fields(v), fields(k), `${k} → ${v}`);
  }
});
