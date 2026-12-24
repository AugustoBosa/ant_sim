// Idiomas do site (os mesmos do particle_life_sim). O português é o texto original, no HTML e no JS.
// - Textos do guia e da ajuda (longos): catálogos por idioma em i18n/, pela chave de data-t.
// - Textos do início e do simulador (curtos): i18n/app.js, uma linha por frase, pela frase em português.
// Tradução faltando cai no inglês e depois no português. Para somar um idioma: um arquivo em i18n/, uma
// coluna em app.js, um import e uma linha em LANGS.
import en from './i18n/en.js';
import es from './i18n/es.js';
import fr from './i18n/fr.js';
import de from './i18n/de.js';
import it from './i18n/it.js';
import app from './i18n/app.js';

// Bandeiras em SVG 3×2 (sem dependência).
const stripes = (dir, colors) => colors.map((c, i) => dir === 'v'
  ? `<rect x="${i * 30 / colors.length}" width="${30 / colors.length}" height="20" fill="${c}"/>`
  : `<rect y="${i * 20 / colors.length}" width="30" height="${20 / colors.length}" fill="${c}"/>`).join('');
const svg = (body) => `<svg viewBox="0 0 30 20" aria-hidden="true">${body}</svg>`;
const FLAGS = {
  BR: svg('<rect width="30" height="20" fill="#009c3b"/><path d="M15 2.5 27 10 15 17.5 3 10z" fill="#ffdf00"/><circle cx="15" cy="10" r="4.6" fill="#002776"/>'),
  US: svg(`${stripes('h', Array.from({ length: 13 }, (_, i) => (i % 2 ? '#fff' : '#b22234')))}<rect width="13" height="10.8" fill="#3c3b6e"/>`),
  ES: svg('<rect width="30" height="20" fill="#aa151b"/><rect y="5" width="30" height="10" fill="#f1bf00"/>'),
  FR: svg(stripes('v', ['#002395', '#fff', '#ed2939'])),
  DE: svg(stripes('h', ['#000', '#dd0000', '#ffce00'])),
  IT: svg(stripes('v', ['#009246', '#fff', '#ce2b37'])),
};

export const LANGS = [
  { code: 'pt', name: 'Português', bcp47: 'pt-BR', flag: 'BR' },
  { code: 'en', name: 'English', bcp47: 'en-US', flag: 'US' },
  { code: 'es', name: 'Español', bcp47: 'es-ES', flag: 'ES' },
  { code: 'fr', name: 'Français', bcp47: 'fr-FR', flag: 'FR' },
  { code: 'de', name: 'Deutsch', bcp47: 'de-DE', flag: 'DE' },
  { code: 'it', name: 'Italiano', bcp47: 'it-IT', flag: 'IT' },
];
const CATALOGS = { en, es, fr, de, it };
const KEY = 'ant_sim.idioma';
const isLang = (s) => LANGS.some((l) => l.code === s);

// salvo > idioma do navegador (só o prefixo: pt-PT → pt) > inglês, com o seletor destacado.
export function detect(saved, browser = []) {
  if (isLang(saved)) return { lang: saved, unsupported: false };
  for (const l of browser) {
    const c = String(l).toLowerCase().split('-')[0];
    if (isLang(c)) return { lang: c, unsupported: false };
  }
  return { lang: 'en', unsupported: true };
}

let lang = 'pt';
const info = () => LANGS.find((l) => l.code === lang);
/** Idioma atual no formato de toLocaleString. */
export const locale = () => info().bcp47;

/** Texto com chave dos catálogos; `pt` é o original. */
export const t = (key, pt) => (lang === 'pt' ? pt : CATALOGS[lang][key] ?? en[key] ?? pt);

/** Frase curta de app.js. `vars` preenche {nome}. */
export function tr(pt, vars) {
  const s = lang === 'pt' ? pt : app[pt]?.[LANGS.findIndex((l) => l.code === lang) - 1] ?? pt;
  return vars ? s.replace(/\{(\w+)\}/g, (_, k) => vars[k]) : s;
}

// Guarda o português de cada texto traduzido, para poder trocar de idioma de novo.
const originals = new WeakMap(); // elemento ou nó de texto → { campo: português }
const ATTRS = ['title', 'aria-label', 'label'];

/** Traduz a página: elementos com data-t e todo texto ou rótulo que esteja em app.js. Chamar de novo
 *  depois de criar elementos em português. */
export function translate() {
  const swap = (node, field, now, set) => {
    const kept = originals.get(node) ?? {}, trim = now.trim(), pt = kept[field] ?? (Object.hasOwn(app, trim) ? trim : null);
    if (pt === null) return;
    originals.set(node, { ...kept, [field]: pt });
    set(now.replace(trim, () => tr(pt)));
  };
  for (const el of document.querySelectorAll('*')) {
    for (const a of ATTRS) if (el.hasAttribute(a)) swap(el, a, el.getAttribute(a), (v) => el.setAttribute(a, v));
    if (el.dataset?.t) {
      if (!originals.get(el)?.html) originals.set(el, { ...originals.get(el), html: el.innerHTML });
      el.innerHTML = t(el.dataset.t, originals.get(el).html);
    } else if (!el.closest('[data-t], script, style')) {
      for (const n of el.childNodes) if (n.nodeType === 3 && n.data.trim()) swap(n, 'text', n.data, (v) => { n.data = v; });
    }
  }
}

function apply(code) {
  lang = code;
  document.documentElement.lang = locale();
  translate();
  const box = document.querySelector('.lang');
  if (box) {
    box.querySelector('summary').innerHTML = `${FLAGS[info().flag]}<span>${code.toUpperCase()}</span>`;
    box.querySelector('summary').setAttribute('aria-label', `${t('lang', 'Idioma')}: ${info().name}`);
    for (const b of box.querySelectorAll('button')) {
      if (b.dataset.lang === code) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    }
  }
  dispatchEvent(new Event('idioma')); // quem escreve textos pelo JS os refaz
}

/** Monta o seletor e aplica o idioma inicial. Página sem seletor (gpu.html) fica em português. */
export function mountLang() {
  const box = document.querySelector('.lang');
  if (!box) return;
  box.querySelector('ul').innerHTML = LANGS.map((l) => `<li><button type="button" lang="${l.bcp47}" data-lang="${l.code}">${FLAGS[l.flag]}${l.name}</button></li>`).join('');
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-lang]');
    if (!b) return;
    try { localStorage.setItem(KEY, b.dataset.lang); } catch { /* sem storage: vale até recarregar */ }
    apply(b.dataset.lang);
    box.open = false;
    box.querySelector('summary').focus();
  });
  let saved;
  try { saved = localStorage.getItem(KEY); } catch { /* segue o navegador */ }
  const { lang: start, unsupported } = detect(saved, navigator.languages?.length ? navigator.languages : [navigator.language]);
  if (unsupported) { box.classList.add('pulse'); setTimeout(() => box.classList.remove('pulse'), 8000); }
  apply(start);
}
