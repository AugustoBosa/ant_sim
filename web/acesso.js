// Opções de acessibilidade, as mesmas em todas as páginas. Ficam salvas; sem escolha salva, contraste
// e movimento seguem o sistema. Cada uma ligada vira data-<nome> no <html>, para o CSS.
const KEY = 'ant_sim.acesso';
const SYSTEM = { cores: null, contraste: '(prefers-contrast: more)', movimento: '(prefers-reduced-motion: reduce)' };
export const prefs = { cores: false, contraste: false, movimento: false };

/** Menos movimento: demonstrações paradas, simulador começa pausado. */
export const still = () => prefs.movimento;

function apply() {
  for (const k in prefs) document.documentElement.toggleAttribute(`data-${k}`, prefs[k]);
}

/** Lê as escolhas e liga as caixas `[data-acesso]`. Dispara `acesso` a cada mudança. */
export function mountAccess() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* sem storage: segue o sistema */ }
  for (const k in prefs) prefs[k] = saved[k] ?? (SYSTEM[k] ? matchMedia(SYSTEM[k]).matches : false);
  apply();
  const box = document.querySelector('.acesso');
  if (!box) return;
  for (const el of box.querySelectorAll('[data-acesso]')) {
    const k = el.dataset.acesso;
    el.checked = prefs[k];
    el.onchange = () => {
      prefs[k] = saved[k] = el.checked;
      try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* sem storage: vale até recarregar */ }
      apply();
      dispatchEvent(new Event('acesso'));
    };
  }
}
