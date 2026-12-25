// Ajuda (?) de cada slider: texto, diagrama animado do mecanismo e, quando faz sentido,
// duas mini-simulações reais lado a lado (valor baixo × alto). O guia reusa HELP e os diagramas.
import { locale, t, tr } from './idioma.js';
import { prefs, still } from './acesso.js';

/** Lê uma cor do CSS (tokens do tema atual), para canvas. */
export const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const TAU = Math.PI * 2;

// Formiga esquemática: três segmentos e antenas, apontando para `a`.
export function ant(c, x, y, a, color) {
  c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = color; c.strokeStyle = color; c.lineWidth = 1.4;
  for (const [dx, r] of [[-7, 4], [0, 3], [6, 3.4]]) { c.beginPath(); c.arc(dx, 0, r, 0, TAU); c.fill(); }
  c.beginPath();
  for (const s of [-1, 1]) for (const dx of [-3, 0, 3]) { c.moveTo(dx, 0); c.lineTo(dx - 2, s * 7); }
  c.stroke(); c.restore();
}
const label = (c, text, x, y, color, align = 'left') => {
  c.fillStyle = color; c.font = '600 13px "Barlow Condensed", sans-serif'; c.textAlign = align; c.fillText(text, x, y);
};
// Faixa de feromônio na horizontal, com intensidade por x.
function band(c, w, y, color, alpha = 0.35) {
  c.globalAlpha = alpha; c.fillStyle = color; c.fillRect(0, y - 6, w, 12); c.globalAlpha = 1;
}
// Ruído determinístico para os diagramas (não é a simulação).
const wobble = (t, k) => Math.sin(t * 1.7 + k) * 0.6 + Math.sin(t * 3.1 + k * 2.3) * 0.4;

// Valor que vai e volta entre low e high, para o diagrama mostrar a faixa toda.
const sweep = (t, low, high) => low + (high - low) * (0.5 - 0.5 * Math.cos(t * 0.8));

export const HELP = {
  raio: {
    title: 'Tamanho do pincel',
    text: 'Raio, em células, do círculo que o pincel pinta a cada ponto do arraste. Raio 0 pinta uma célula só; 10 cobre uma mancha de 21 células de diâmetro. Serve para todos os pincéis.',
    low: 0, high: 10, unit: 'células', compare: null,
    diagram(c, w, h, t, ink) {
      const r = Math.round(sweep(t, 0, 10)), s = 6, cx = w / 2, cy = h / 2;
      c.strokeStyle = ink.rule; c.lineWidth = 1;
      for (let x = cx % s; x < w; x += s) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
      for (let y = cy % s; y < h; y += s) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
      c.fillStyle = ink.green;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r) c.fillRect(cx + dx * s - s / 2, cy + dy * s - s / 2, s, s);
      label(c, tr('raio {n}', { n: r }), 10, 20, ink.ink);
    },
  },
  formigas: {
    title: 'Formigas por colônia',
    text: 'Quantas formigas cada colônia tem. Mais formigas exploram mais terreno e reforçam as trilhas mais rápido; poucas formigas demoram para achar a comida e as trilhas somem antes de serem reforçadas.',
    low: 100, high: 2000, unit: 'formigas', compare: { param: 'ants' },
    diagram(c, w, h, t, ink) {
      const n = Math.round(sweep(t, 5, 120));
      for (let i = 0; i < n; i++) {
        const x = (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) % 1, y = (Math.sin(i * 78.233) * 12543.21 % 1 + 1) % 1;
        ant(c, 14 + x * (w - 28), 14 + y * (h - 28), i + t * 0.3, ink.blue);
      }
      label(c, tr('{n} formigas', { n: n * 10 }), 10, 20, ink.ink);
    },
  },
  evaporation: {
    title: 'Persistência do feromônio',
    text: 'Fração do feromônio que sobra a cada tick. Perto de 1, as trilhas duram muito: as formigas acham rotas estáveis, mas demoram a abandonar uma comida que acabou. Mais baixo, as trilhas somem rápido e só ficam as rotas muito usadas.',
    low: 0.975, high: 0.999, unit: '', digits: 3, compare: { param: 'evaporation' },
    diagram(c, w, h, t, ink) {
      const keep = sweep(t, 0.975, 0.999), x0 = (t * 60) % (w + 80) - 40;
      for (let x = 0; x < x0; x += 3) {
        const age = (x0 - x) * 2;
        c.globalAlpha = Math.pow(keep, age); c.fillStyle = ink.blue; c.fillRect(x, h / 2 - 5, 3, 10);
      }
      c.globalAlpha = 1; ant(c, x0 + 8, h / 2, 0, ink.ink);
      label(c, tr('sobra {n}% por tick', { n: fmt(keep * 100, 1) }), 10, 20, ink.ink);
    },
  },
  deposit: {
    title: 'Queda do depósito',
    text: 'Quanto a marca que a formiga deixa enfraquece a cada tick de viagem, contado desde o ninho ou a comida. É isso que indica o sentido da trilha: o cheiro fica mais forte perto de onde ela saiu. Em 0, toda marca sai igual e as formigas perdem esse sentido. Em 0,005, a marca cai à metade em 139 ticks; em 0,03, em 23, e viagens longas quase não deixam trilha.',
    low: 0, high: 0.015, unit: 'por tick', digits: 3, compare: { param: 'deposit' },
    diagram(c, w, h, t, ink) {
      const k = sweep(t, 0, 0.03), y = h / 2, x0 = 24;
      const x1 = x0 + (t * 60) % (w - x0 - 20);
      for (let x = x0; x < x1; x += 3) { c.globalAlpha = Math.exp(-k * (x - x0)); c.fillStyle = ink.blue; c.fillRect(x, y - 5, 3, 10); }
      c.globalAlpha = 1; c.fillStyle = ink.blue;
      c.beginPath(); c.arc(x0, y, 9, 0, TAU); c.fill();
      ant(c, x1 + 8, y, 0, ink.ink);
      label(c, tr('queda {n} por tick', { n: fmt(k, 3) }), 10, 20, ink.ink);
    },
  },
  sensor_angle: {
    title: 'Ângulo dos sensores',
    text: 'Cada formiga cheira três pontos à frente: um no centro e dois abertos por esse ângulo (em radianos). Ângulo pequeno faz a formiga seguir trilhas retas e perder curvas; ângulo grande pega curvas fechadas, mas a formiga se distrai com trilhas vizinhas.',
    low: 0.2, high: 1.3, unit: 'rad', digits: 2, compare: { param: 'sensor_angle' },
    diagram(c, w, h, t, ink) {
      const a = sweep(t, 0.2, 1.3), x = w * 0.35, y = h / 2, d = 70;
      band(c, w, y, ink.blue, 0.2);
      c.strokeStyle = ink.purple; c.lineWidth = 1.5; c.setLineDash([4, 3]);
      for (const s of [-1, 0, 1]) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(s * a) * d, y + Math.sin(s * a) * d); c.stroke(); }
      c.setLineDash([]); c.fillStyle = ink.purple;
      for (const s of [-1, 0, 1]) { c.beginPath(); c.arc(x + Math.cos(s * a) * d, y + Math.sin(s * a) * d, 4, 0, TAU); c.fill(); }
      c.beginPath(); c.strokeStyle = ink.ink2; c.arc(x, y, 26, -a, a); c.stroke();
      ant(c, x, y, 0, ink.ink);
      label(c, tr('{n} rad', { n: fmt(a, 2) }), x + 30, y - 4, ink.ink);
    },
  },
  sensor_dist: {
    title: 'Distância dos sensores',
    text: 'A que distância, em células, a formiga cheira à frente. Perto, ela reage só ao que está colado nela e segue cada desvio da trilha; longe, ela antecipa curvas e corta caminho, mas perde detalhes e passagens estreitas. O alcance para na primeira parede: ela não cheira o outro lado.',
    low: 2, high: 14, unit: 'células', compare: { param: 'sensor_dist' },
    diagram(c, w, h, t, ink) {
      const d = sweep(t, 2, 14), x = 40, y = h / 2, s = 7;
      band(c, w, y, ink.blue, 0.2);
      c.strokeStyle = ink.purple; c.lineWidth = 1.5; c.setLineDash([4, 3]);
      for (const k of [-1, 0, 1]) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(k * 0.6) * d * s, y + Math.sin(k * 0.6) * d * s); c.stroke(); }
      c.setLineDash([]); c.fillStyle = ink.purple;
      for (const k of [-1, 0, 1]) { c.beginPath(); c.arc(x + Math.cos(k * 0.6) * d * s, y + Math.sin(k * 0.6) * d * s, 4, 0, TAU); c.fill(); }
      ant(c, x, y, 0, ink.ink);
      label(c, tr('{n} células', { n: Math.round(d) }), w - 10, 20, ink.ink, 'right');
    },
  },
  turn: {
    title: 'Força do giro',
    text: 'Quanto a formiga gira (em radianos por tick) quando um sensor lateral cheira mais que o central. Giro fraco dá curvas largas e a formiga demora a entrar na trilha; giro forte faz ela grudar na trilha, mas também ziguezaguear.',
    low: 0.1, high: 0.9, unit: 'rad', digits: 2, compare: { param: 'turn' },
    diagram(c, w, h, t, ink) {
      const k = sweep(t, 0.1, 0.9), ty = 30;
      band(c, w, ty, ink.blue, 0.3);
      let x = 20, y = h - 20, a = -0.2;
      c.strokeStyle = ink.ink2; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y);
      for (let i = 0; i < 120 && x < w - 10; i++) {
        const want = Math.atan2(ty - y, 30);
        a += Math.max(-k * 0.25, Math.min(k * 0.25, want - a));
        x += Math.cos(a) * 3; y += Math.sin(a) * 3; c.lineTo(x, y);
      }
      c.stroke(); ant(c, x, y, a, ink.ink);
      label(c, tr('giro {n}', { n: fmt(k, 2) }), w - 10, h - 10, ink.ink, 'right');
    },
  },
  aggression: {
    title: 'Agressividade',
    text: 'Chance, a cada encontro com uma formiga inimiga vizinha, de atacar. Só vale com duas ou mais colônias. A que perde morre e vira uma porção de comida no chão, junto com a que carregava. Com crescimento ligado, cada formiga custa mais, então brigar demais esvazia a colônia.',
    low: 0, high: 0.8, unit: '', digits: 2, compare: { param: 'aggression', duel: true },
    diagram(c, w, h, t, ink) {
      const p = sweep(t, 0, 0.8), phase = (t * 0.9) % 2, y = h / 2;
      const gap = Math.max(0, 1 - phase) * (w / 2 - 40);
      const fight = phase > 1 && ((Math.floor(t * 0.45) * 0.618) % 1) < p;
      ant(c, w / 2 - 12 - gap, y, 0, ink.blue);
      if (!(fight && phase > 1.4)) ant(c, w / 2 + 12 + gap, y, Math.PI, ink.brown);
      if (fight && phase > 1 && phase < 1.4) {
        c.strokeStyle = ink.purple; c.lineWidth = 2;
        for (let i = 0; i < 8; i++) { const a = i * TAU / 8; c.beginPath(); c.moveTo(w / 2 + Math.cos(a) * 6, y + Math.sin(a) * 6); c.lineTo(w / 2 + Math.cos(a) * 14, y + Math.sin(a) * 14); c.stroke(); }
      }
      label(c, tr('chance de atacar: {n}%', { n: Math.round(p * 100) }), 10, 20, ink.ink);
    },
  },
  noise: {
    title: 'Ruído',
    text: 'Quanto de giro aleatório entra em cada passo. Sem ruído, as formigas repetem sempre as mesmas trilhas e podem nunca achar uma comida nova; com muito ruído, elas exploram bastante, mas não conseguem seguir trilha nenhuma.',
    low: 0, high: 0.8, unit: '', digits: 2, compare: { param: 'noise' },
    diagram(c, w, h, t, ink) {
      const r = sweep(t, 0, 0.8), y0 = h / 2;
      c.strokeStyle = ink.ink2; c.lineWidth = 1.5; c.beginPath();
      let y = y0, last = [0, y0];
      for (let x = 0; x <= w - 20; x += 3) { y = y0 + wobble(x * 0.08 + t, 1) * r * 50; c.lineTo(x, y); last = [x, y]; }
      c.stroke(); ant(c, last[0], last[1], 0, ink.ink);
      label(c, tr('ruído {n}', { n: fmt(r, 2) }), 10, 20, ink.ink);
    },
  },
  drift: {
    title: 'Erro do rumo ao ninho',
    text: 'Sem feromônio de casa à vista, quem carrega comida usa o vetor do ninho, como formigas reais (integração de caminho). O feromônio sempre tem prioridade: o vetor só vale sem trilha ou quando a formiga está presa (mais de 100 ticks de viagem). Esse rumo ganha um pequeno erro aleatório a cada passo, até este valor em radianos, e zera no ninho. Com erro alto, a saída pelo vetor sai torta.',
    low: 0, high: 0.15, unit: 'rad', digits: 2, compare: { param: 'drift' },
    diagram(c, w, h, t, ink) {
      // Volta da comida (direita) ao ninho (esquerda) com o rumo errado por um ângulo que cresce com o caminho.
      const d = sweep(t, 0, 0.15), nx = 30, ny = h / 2, steps = 140, done = Math.floor(((t * 0.35) % 1) * steps);
      c.fillStyle = ink.blue; c.beginPath(); c.arc(nx, ny, 9, 0, TAU); c.fill(); /* o ninho, como no mapa */
      let x = w - 30, y = h / 2 - 10, a = 0;
      c.strokeStyle = ink.purple; c.lineWidth = 1.2; c.setLineDash([4, 3]); c.beginPath(); c.moveTo(x, y); c.lineTo(nx, ny); c.stroke(); c.setLineDash([]);
      c.strokeStyle = ink.ink2; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y);
      for (let i = 0; i < done && Math.hypot(nx - x, ny - y) > 6; i++) {
        a = Math.atan2(ny - y, nx - x) + d * 7 * Math.sqrt(i / steps);
        x += Math.cos(a) * 2.2; y += Math.sin(a) * 2.2; c.lineTo(x, y);
      }
      c.stroke(); ant(c, x, y, a, ink.ink);
      label(c, tr('erro {n} rad/passo', { n: fmt(d, 2) }), 10, 20, ink.ink);
    },
  },
};

const inkColors = () => ({
  ink: token('--ink'), ink2: token('--ink-2'), rule: token('--rule'), paper: token('--paper'),
  blue: token('--blue'), brown: token('--brown'), green: token('--green'), purple: token('--purple'),
});

// Anima um diagrama num canvas enquanto `alive()` for verdadeiro.
function animate(canvas, draw, alive) {
  const c = canvas.getContext('2d'), t0 = performance.now();
  (function frame(now) {
    if (!alive()) return;
    const dpr = devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    draw(c, w, h, still() ? 2 : (now - t0) / 1000, inkColors());
    requestAnimationFrame(frame);
  })(t0);
}

/** Anima os diagramas `[data-diagram]` da página, cada um só enquanto está visível. */
export function animateVisible() {
  for (const cv of document.querySelectorAll('[data-diagram]')) {
    let on = false;
    new IntersectionObserver(([e]) => {
      const was = on; on = e.isIntersecting;
      if (on && !was) animate(cv, HELP[cv.dataset.diagram].diagram, () => on);
    }).observe(cv);
  }
}

const fmt = (v, d = 0) => Number(v).toLocaleString(locale(), { minimumFractionDigits: d, maximumFractionDigits: d });

// Uma mini-sim real com o parâmetro no valor dado.
function mini(App, cfg, value) {
  const a = cfg.duel ? App.with_colonies(1, 300, 2) : new App(1, cfg.param === 'ants' ? value : 400);
  if (cfg.duel) a.paint(128, 72, 8, 2); else a.paint(192, 36, 6, 2);
  if (cfg.param !== 'ants') a.set_param(cfg.param, value);
  a.step(250);
  return a;
}

// Cria o (?) e o pop-up de cada campo com data-help.
export function mountHelp(App) {
  for (const field of document.querySelectorAll('[data-help]')) {
    const key = field.dataset.help, h = HELP[key];
    if (!h) continue;
    const id = `ajuda-${key}`;
    const btn = document.createElement('button');
    Object.assign(btn, { className: 'help', textContent: '?', type: 'button' });
    btn.setAttribute('popovertarget', id);
    field.querySelector('output').after(btn);

    const pop = document.createElement('div');
    Object.assign(pop, { id, className: 'pop' });
    pop.setAttribute('popover', '');
    pop.setAttribute('role', 'dialog');
    const fill = () => {
      const title = t(`help.${key}.title`, h.title), unit = h.unit && tr(h.unit);
      btn.setAttribute('aria-label', `${tr('Ajuda')}: ${title}`);
      pop.setAttribute('aria-label', title);
      const range = `${fmt(h.low, h.digits)} × ${fmt(h.high, h.digits)}${unit ? ` ${unit}` : ''}`;
      pop.innerHTML = `<header><h3>${title}</h3><button class="close" popovertarget="${id}" popovertargetaction="hide" aria-label="${tr('Fechar')}"><svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="m3 3 10 10M13 3 3 13"/></svg></button></header>
      <p>${t(`help.${key}.text`, h.text)}</p>
      <h4>${tr('Como funciona')}</h4><canvas class="diagram" aria-label="${tr('Diagrama animado')}: ${title}"></canvas>
      ${h.compare ? `<h4>${tr('Na simulação real')}: ${range}</h4><div class="pair">
        <figure><canvas width="256" height="144" aria-label="${tr('Simulação com valor baixo')}"></canvas><figcaption><b>${fmt(h.low, h.digits)}</b> ${unit}</figcaption></figure>
        <figure><canvas width="256" height="144" aria-label="${tr('Simulação com valor alto')}"></canvas><figcaption><b>${fmt(h.high, h.digits)}</b> ${unit}</figcaption></figure></div>`
        : `<h4>${tr('Na simulação real')}</h4><p>${tr('Este controle não muda o comportamento das formigas, só o pincel; por isso não há comparação.')}</p>`}`;
    };
    fill();
    addEventListener('idioma', fill);
    document.body.append(pop);

    let open = false, apps = [];
    pop.addEventListener('toggle', (e) => {
      open = e.newState === 'open';
      if (!open) { apps.forEach((a) => a.free()); apps = []; return; }
      animate(pop.querySelector('.diagram'), h.diagram, () => open);
      if (!h.compare) return;
      apps = [mini(App, h.compare, h.low), mini(App, h.compare, h.high)];
      const ctxs = [...pop.querySelectorAll('.pair canvas')].map((cv) => cv.getContext('2d'));
      const frame = () => {
        if (!open || !apps.length) return;
        apps.forEach((a, i) => {
          if (!still()) a.step(2);
          a.set_dark(document.documentElement.dataset.theme === 'dark');
          a.set_cvd(prefs.cores);
          ctxs[i].putImageData(new ImageData(new Uint8ClampedArray(a.render()), 256, 144), 0, 0);
        });
        requestAnimationFrame(frame);
      };
      frame();
    });
  }
}
