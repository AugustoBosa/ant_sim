// Guia: uma aba por assunto (o hash escolhe), visual ao vivo em cada aba e troca de idioma.
import { isDark } from './site.js';
import { HELP, animate } from './ajuda.js';
import { course, overprint } from './percurso.js';
import { mountLang, t } from './guia-i18n.js';

const WALL = 1, FOOD = 2;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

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
// make → apps; warm = ticks antes do primeiro quadro; cycle = recomeça depois de N quadros;
// every(apps, frame) = ação extra por quadro.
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
  t1: { make: (App) => { const a = new App(1, 600); a.paint(215, 30, 7, FOOD); return [a]; }, warm: 0, cycle: 1500 },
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
  t4: {
    make: (App) => [0.15, 0.6].map((noise) => { const a = new App(1, 500); a.paint(215, 30, 7, FOOD); a.set_param('noise', noise); return a; }),
    warm: 200,
  },
};

// Esboço animado do gráfico do Experimento: duas curvas (A azul, B laranja) com a faixa mín–máx.
function chart(c, w, h, time, ink) {
  const p = still ? 1 : Math.min(1, (time % 8) / 6), pad = 28, x0 = pad, x1 = w - 12, y0 = h - pad, y1 = 14;
  c.strokeStyle = ink.rule; c.lineWidth = 1;
  for (let k = 0; k <= 4; k++) { const y = y0 + (y1 - y0) * k / 4; c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke(); }
  const curve = (s, k) => 1 - Math.exp(-s * k); // fração da comida coletada no tempo s (0..1)
  [[ink.blue, 3.2, 0.08], [ink.brown, 2.1, 0.16]].forEach(([color, k, spread]) => {
    const n = Math.max(2, Math.round(80 * p)), X = (i) => x0 + (x1 - x0) * (i / 80), Y = (v) => y0 + (y1 - y0) * v;
    c.globalAlpha = 0.18; c.fillStyle = color; c.beginPath();
    for (let i = 0; i < n; i++) c.lineTo(X(i), Y(curve(i / 80, k * (1 + spread))));
    for (let i = n - 1; i >= 0; i--) c.lineTo(X(i), Y(curve(i / 80, k * (1 - spread))));
    c.fill(); c.globalAlpha = 1;
    c.strokeStyle = color; c.lineWidth = 2; c.beginPath();
    for (let i = 0; i < n; i++) c.lineTo(X(i), Y(curve(i / 80, k)));
    c.stroke();
  });
  c.font = '600 13px "Barlow Condensed", sans-serif';
  c.fillStyle = ink.blue; c.fillText('A', x1 - 30, y1 + 14);
  c.fillStyle = ink.brown; c.fillText('B', x1 - 14, y1 + 14);
  c.fillStyle = ink.ink2; c.fillText(t('chart.x'), x0, h - 8);
}

let App = null, stop = () => {};
const frameOf = (a) => new ImageData(new Uint8ClampedArray(a.render()), 256, 144);

function play(pane) {
  stop();
  const fig = pane.querySelector('.live');
  if (!fig) return;
  if (fig.dataset.scene === 'experimento') {
    let on = true;
    animate(fig.querySelector('canvas'), chart, () => on);
    stop = () => { on = false; };
    return;
  }
  const scene = SCENES[fig.dataset.scene];
  if (!App || !scene) return;
  const ctxs = [...fig.querySelectorAll('canvas')].map((cv) => cv.getContext('2d'));
  const over = fig.querySelector('.over');
  let apps = [], f = 0, raf = 0;
  const start = () => { apps.forEach((a) => a.free()); apps = scene.make(App); apps.forEach((a) => a.step(scene.warm)); f = 0; };
  const draw = () => {
    apps.forEach((a, i) => { a.set_dark(isDark()); ctxs[i].putImageData(frameOf(a), 0, 0); });
    if (over && f % 30 === 0) over.innerHTML = overprint(course(apps[0].map()));
  };
  const frame = () => {
    if (scene.cycle && f >= scene.cycle) start();
    scene.every?.(apps, f);
    apps.forEach((a) => a.step(2));
    draw(); f++;
    raf = requestAnimationFrame(frame);
  };
  start();
  if (still) { scene.every?.(apps, 0); apps.forEach((a) => a.step(300)); draw(); } else frame();
  stop = () => { cancelAnimationFrame(raf); apps.forEach((a) => a.free()); apps = []; };
}

// Abas: o hash escolhe a seção visível; sem hash (ou hash inválido), a primeira.
const panes = [...document.querySelectorAll('.pane')], narrow = matchMedia('(max-width: 900px)');
function show() {
  const id = location.hash.slice(1);
  const cur = panes.find((p) => p.id === id) || panes[0];
  for (const p of panes) p.hidden = p !== cur;
  for (const a of document.querySelectorAll('.toc a')) a.toggleAttribute('aria-current', a.hash === '#' + cur.id);
  // Celular: o menu fica em cima do conteúdo, então rola até a seção; tela larga: volta ao topo.
  if (narrow.matches && location.hash) cur.scrollIntoView(); else scrollTo(0, 0);
  play(cur);
}
addEventListener('hashchange', show);
mountLang(); // depois dos cards, para traduzir também os textos deles
show();

try {
  const wasm = await import('./pkg/ant_sim.js');
  await wasm.default();
  App = wasm.App;
  show();
} catch {
  // Sem WebAssembly o guia continua útil: os quadros ao vivo somem.
  for (const fig of document.querySelectorAll('.live:not([data-scene=experimento])')) fig.hidden = true;
}
