// Idiomas do guia (os mesmos do particle_life_sim). O português fica no próprio HTML, em cada
// elemento com data-t="chave"; os outros idiomas são catálogos em i18n/ com as mesmas chaves.
// Chave faltando cai no inglês e depois no português. Para somar um idioma: um arquivo em i18n/,
// um import e uma linha em LANGS.
import en from './i18n/en.js';
import es from './i18n/es.js';
import fr from './i18n/fr.js';
import de from './i18n/de.js';
import it from './i18n/it.js';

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
const original = new Map(); // elemento → HTML em português

// Textos fora do HTML (aria-label), em português; os catálogos têm as mesmas chaves.
const PT = { lang: 'Idioma' };
export const t = (key) => (lang === 'pt' ? PT[key] : CATALOGS[lang][key] ?? en[key] ?? PT[key]) ?? key;

function apply(code) {
  lang = code;
  const info = LANGS.find((l) => l.code === code);
  document.documentElement.lang = info.bcp47;
  for (const [el, html] of original) {
    el.innerHTML = code === 'pt' ? html : CATALOGS[code][el.dataset.t] ?? en[el.dataset.t] ?? html;
  }
  const summary = document.querySelector('.lang summary');
  summary.innerHTML = `${FLAGS[info.flag]}<span>${code.toUpperCase()}</span>`;
  summary.setAttribute('aria-label', `${t('lang')}: ${info.name}`);
  for (const b of document.querySelectorAll('.lang button')) {
    if (b.dataset.lang === code) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
  }
}

export function mountLang() {
  for (const el of document.querySelectorAll('[data-t]')) original.set(el, el.innerHTML);
  const box = document.querySelector('.lang');
  box.querySelector('ul').innerHTML = LANGS.map((l) => `<li><button type="button" lang="${l.bcp47}" data-lang="${l.code}">${FLAGS[l.flag]}${l.name}</button></li>`).join('');
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-lang]');
    if (!b) return;
    try { localStorage.setItem(KEY, b.dataset.lang); } catch { /* sem storage: vale até recarregar */ }
    apply(b.dataset.lang);
    box.open = false;
  });
  addEventListener('pointerdown', (e) => { if (!box.contains(e.target)) box.open = false; });
  let saved;
  try { saved = localStorage.getItem(KEY); } catch { /* segue o navegador */ }
  const { lang: start, unsupported } = detect(saved, navigator.languages?.length ? navigator.languages : [navigator.language]);
  if (unsupported) { box.classList.add('pulse'); setTimeout(() => box.classList.remove('pulse'), 8000); }
  apply(start);
}
