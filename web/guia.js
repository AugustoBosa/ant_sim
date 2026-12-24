// Guia: uma aba por assunto (o hash escolhe), visual ao vivo em cada aba e troca de idioma.
import { isDark } from './site.js';
import { HELP, animate } from './ajuda.js';
import { course, overprint } from './percurso.js';
import { translate } from './idioma.js';
import { prefs, still } from './acesso.js';

const WALL = 1, FOOD = 2;

// Cards dos controles: diagrama animado (o mesmo do pop-up ? do simulador), título e texto.
for (const box of document.querySelectorAll('[data-help-list]')) {
  box.outerHTML = `<div class="cards">${box.dataset.helpList.split(' ').map((k) => `<article>
    <canvas class="diagram" data-diagram="${k}" aria-hidden="true"></canvas>
    <h3 data-t="help.${k}.title">${HELP[k].title}</h3><p data-t="help.${k}.text">${HELP[k].text}</p></article>`).join('')}</div>`;
}
// Só anima o diagrama visível (os das abas escondidas não cruzam a tela).
for (const cv of document.querySelectorAll('[data-diagram]')) {
  let on = false;
  new IntersectionObserver(([e]) => {
    const was = on; on = e.isIntersecting;
    if (on && !was) animate(cv, HELP[cv.dataset.diagram].diagram, () => on);
  }).observe(cv);
}

// Cenas ao vivo: simulação real (WASM), sempre a mesma seed e o mesmo desenho.
// make → apps; warm = ticks antes do primeiro quadro; every(apps, frame) = ação extra por quadro.
// Sem `every`, a cena recomeça quando a comida acaba.
const SPOTS = [[215, 30], [45, 112], [210, 115], [50, 32], [128, 125], [128, 18]];
const SCENES = {
  tela: { make: (App) => { const a = new App(1, 600); a.paint(215, 30, 7, FOOD); return [a]; }, warm: 300 },
  pincel: {
    make: (App) => [new App(2, 600)], warm: 0,
    every([a], f) { if (f % 240 === 0) { const [x, y] = SPOTS[(f / 240) % SPOTS.length]; a.paint(x, y, 6, FOOD); } },
  },
  colonias: { make: (App) => { const a = App.with_colonies(1, 500, 2); a.paint(128, 72, 8, FOOD); return [a]; }, warm: 300 },
  placar: {
    make: (App) => { const a = new App(3, 700); a.paint(205, 32, 6, FOOD); a.paint(48, 108, 5, FOOD); a.paint(212, 116, 4, FOOD); return [a]; },
    warm: 400, overlay: true,
  },
  t1: { make: (App) => { const a = new App(1, 600); a.paint(215, 30, 7, FOOD); return [a]; }, warm: 0 },
  t2: {
    make: (App) => {
      const a = new App(1, 1200);
      for (let y = 0; y < 144; y += 2) if (y < 62 || y > 82) a.paint(175, y, 2, WALL);
      a.paint(228, 72, 7, FOOD);
      return [a];
    },
    warm: 200,
  },
  t3: {
    make: (App) => {
      const a = App.with_colonies(1, 400, 2);
      a.set_growth(true); a.set_param('aggression', 0.3);
      a.paint(128, 72, 8, FOOD); a.paint(128, 20, 5, FOOD); a.paint(128, 124, 5, FOOD);
      return [a];
    },
    warm: 300,
  },
};

let App = null, stop = () => {};
const frameOf = (a) => new ImageData(new Uint8ClampedArray(a.render()), 256, 144);

function play(pane) {
  stop();
  const fig = pane.querySelector('.live');
  if (!fig) return;
  const scene = SCENES[fig.dataset.scene];
  if (!App || !scene) return;
  const ctxs = [...fig.querySelectorAll('canvas')].map((cv) => cv.getContext('2d'));
  const over = fig.querySelector('.over');
  let apps = [], f = 0, raf = 0;
  const start = () => { apps.forEach((a) => a.free()); apps = scene.make(App); apps.forEach((a) => a.step(scene.warm)); f = 0; };
  const draw = () => {
    apps.forEach((a, i) => { a.set_dark(isDark()); a.set_cvd(prefs.cores); ctxs[i].putImageData(frameOf(a), 0, 0); });
    if (over && f % 30 === 0) over.innerHTML = overprint(course(apps[0].map()));
  };
  const frame = () => {
    if (!scene.every && f % 30 === 0 && !course(apps[0].map()).foods.length) start();
    scene.every?.(apps, f);
    apps.forEach((a) => a.step(2));
    draw(); f++;
    raf = requestAnimationFrame(frame);
  };
  start();
  if (still()) { scene.every?.(apps, 0); apps.forEach((a) => a.step(300)); draw(); } else frame();
  stop = () => { cancelAnimationFrame(raf); apps.forEach((a) => a.free()); apps = []; };
}

// Abas: o hash escolhe a seção visível; sem hash (ou hash inválido), a primeira.
const panes = [...document.querySelectorAll('.pane')], narrow = matchMedia('(max-width: 900px)');
function show() {
  const id = location.hash.slice(1);
  const cur = panes.find((p) => p.id === id) || panes[0];
  for (const p of panes) p.hidden = p !== cur;
  for (const a of document.querySelectorAll('.toc a')) if (a.hash === '#' + cur.id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
  // Celular: o menu fica em cima do conteúdo, então rola até a seção; tela larga: volta ao topo.
  if (narrow.matches && location.hash) cur.scrollIntoView(); else scrollTo(0, 0);
  play(cur);
}
addEventListener('hashchange', show);
for (const k of ['acesso', 'theme']) addEventListener(k, () => { if (App) play(panes.find((p) => !p.hidden)); });
translate(); // os cards foram criados em português
show();

try {
  const wasm = await import('./pkg/ant_sim.js');
  await wasm.default();
  App = wasm.App;
  show();
} catch {
  // Sem WebAssembly o guia continua útil: os quadros ao vivo somem.
  for (const fig of document.querySelectorAll('.live')) fig.hidden = true;
}
