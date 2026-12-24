// Comum às páginas: tema claro/escuro. O <head> de cada página já aplica o tema antes de pintar;
// aqui ficam o botão e o evento `theme` (detail: true quando escuro) para quem desenha em canvas.
import { mountAccess } from './acesso.js';
import { mountLang, tr } from './idioma.js';

mountAccess();
mountLang();
// Menus do topo (idioma e acessibilidade): clicar fora ou Esc fecha.
for (const m of document.querySelectorAll('.menu')) {
  addEventListener('pointerdown', (e) => { if (!m.contains(e.target)) m.open = false; });
  m.addEventListener('focusout', (e) => { if (e.relatedTarget && !m.contains(e.relatedTarget)) m.open = false; });
  m.addEventListener('keydown', (e) => { if (e.key === 'Escape' && m.open) { m.open = false; m.querySelector('summary').focus(); } });
}

const root = document.documentElement;
const media = matchMedia('(prefers-color-scheme: dark)');

export const isDark = () => root.dataset.theme === 'dark';

function apply(theme) {
  root.dataset.theme = theme;
  for (const b of document.querySelectorAll('[data-theme-toggle]')) {
    b.setAttribute('aria-pressed', theme === 'dark');
    b.title = theme === 'dark' ? tr('Mudar para o mapa claro') : tr('Mudar para o mapa noturno');
  }
  dispatchEvent(new CustomEvent('theme', { detail: theme === 'dark' }));
}

for (const b of document.querySelectorAll('[data-theme-toggle]')) {
  b.addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    localStorage.setItem('theme', next);
    apply(next);
  });
}
// Sem escolha salva, acompanha o sistema.
media.addEventListener('change', (e) => { if (!localStorage.getItem('theme')) apply(e.matches ? 'dark' : 'light'); });
apply(root.dataset.theme || (media.matches ? 'dark' : 'light'));
addEventListener('idioma', () => apply(root.dataset.theme));

// Lê uma cor do CSS (tokens do tema atual), para canvas.
export const token = (name) => getComputedStyle(root).getPropertyValue(name).trim();
