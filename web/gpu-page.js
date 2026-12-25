// Página do laboratório GPU: liga os controles ao motor de gpu.js.
import { isDark } from './site.js';
import { createGpu, rainAt, W, H } from './gpu.js';
import { drawRain } from './chuva.js';
import { locale, tr } from './idioma.js';
import { prefs, still } from './acesso.js';

const $ = (id) => document.getElementById(id);
const canvas = $('tela');
const count = () => Math.round(10 ** Number($('formigas').value));
const fmt = (n, d = 0) => n.toLocaleString(locale(), { minimumFractionDigits: d, maximumFractionDigits: d });
const NAMES = ['Azul', 'Laranja', 'Verde-água', 'Ocre'];
const announce = (text) => { $('anuncio').textContent = text + ($('anuncio').textContent === text ? ' ' : ''); };
let gpu = null, App = null, lendo = false, stats = null, paused = still(), frames = 0, fps = 0, last = performance.now(), before = last;

const paintColors = () => { if (gpu && App) gpu.setPalette(App.palette(isDark(), prefs.cores)); };
const SWITCHES = { crescimento: 'setGrowth', colisao: 'setCollision', renasce: 'setRegrow', chuva: 'setRain' };
const sliders = [...document.querySelectorAll('[data-param]')];

async function reset() {
  gpu?.free();
  gpu = null;
  stats = null;
  gpu = await createGpu(canvas, { ants: count(), colonies: Number($('colonias').value), seed: 1 });
  if (!gpu) { $('aviso').hidden = false; return; }
  $('ajustar').replaceChildren(new Option('', -1), ...Array.from({ length: gpu.colonies }, (_, c) => new Option('', c)));
  relabel();
  for (const el of sliders) gpu.setParam(-1, el.dataset.param, Number(el.value)); // os controles valem para a nova sim
  for (const id in SWITCHES) gpu[SWITCHES[id]]($(id).checked);
  paintColors();
}

// Cada slider mostra o valor e muda a colônia escolhida (ou todas). Trocar a colônia mostra os valores dela.
const show = (el) => { el.parentElement.querySelector('output').textContent = fmt(Number(el.value), Number(el.dataset.digits)); };
for (const el of sliders) el.addEventListener('input', () => { show(el); gpu?.setParam(Number($('ajustar').value), el.dataset.param, Number(el.value)); });
$('ajustar').onchange = () => { for (const el of sliders) { el.value = gpu.params[Math.max(0, Number($('ajustar').value))][el.dataset.param]; show(el); } };
for (const id in SWITCHES) $(id).onchange = () => gpu?.[SWITCHES[id]]($(id).checked);
$('formigas').addEventListener('input', () => { $('nformigas').textContent = fmt(count()); gpu?.setAnts(count()); });
$('pausa').onclick = () => { paused = !paused; relabel(); announce(paused ? tr('Em pausa.') : tr('Rodando.')); };
$('reiniciar').onclick = async () => { await reset(); announce(tr('Simulação reiniciada.')); };
$('colonias').onchange = reset;

/** Textos escritos pelo JS, refeitos quando o idioma muda. */
function relabel() {
  $('pausa').textContent = paused ? tr('Continuar') : tr('Pausar');
  $('nformigas').textContent = fmt(count());
  sliders.forEach(show);
  [...$('ajustar').options].forEach((o) => { o.textContent = o.value < 0 ? tr('Todos') : tr(NAMES[o.value]); });
}
addEventListener('idioma', relabel);
addEventListener('theme', paintColors);
addEventListener('acesso', paintColors);
relabel();

const cell = (e) => {
  const box = canvas.getBoundingClientRect();
  return [(e.clientX - box.left) * W / box.width, (e.clientY - box.top) * H / box.height];
};
const nestAt = ([x, y]) => (gpu ? gpu.nests().findIndex(([nx, ny]) => Math.hypot(nx - x, ny - y) <= 6) : -1);

/** Pinta de `from` (ou só o ponto) até `to`. Sem `from` começa uma pincelada. */
function paint(to, from) {
  if (!gpu) return;
  if (!from) gpu.beginStroke();
  const [x0, y0] = from ?? to, steps = Math.max(Math.abs(to[0] - x0), Math.abs(to[1] - y0), 1);
  for (let i = 1; i <= steps; i++) gpu.paint(Math.round(x0 + (to[0] - x0) * i / steps), Math.round(y0 + (to[1] - y0) * i / steps), Number($('raio').value), Number($('pincel').value));
}

// Arrastar um ninho o move ao soltar (mover a cada passo apagaria o mapa no caminho); em qualquer outro
// ponto, o pincel pinta.
let grab = -1, tip = null;
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  grab = nestAt(cell(e));
  if (grab >= 0) canvas.style.cursor = 'grabbing'; else { tip = cell(e).map(Math.floor); paint(tip); }
});
canvas.addEventListener('pointermove', (e) => {
  if (!(e.buttons & 1)) { canvas.style.cursor = nestAt(cell(e)) >= 0 ? 'grab' : ''; return; }
  if (grab >= 0 || !tip) return;
  const to = cell(e).map(Math.floor);
  paint(to, tip);
  tip = to;
});
canvas.addEventListener('pointerup', (e) => { if (grab >= 0) gpu?.moveNest(grab, ...cell(e).map(Math.floor)); grab = -1; tip = null; canvas.style.cursor = ''; });

// Teclado: a mesma mira do simulador. Aqui o ninho só se move ao soltar.
const aim = [W / 2, H / 2];
let line = false; // Shift + setas seguidas são uma pincelada só
const showAim = () => { $('mira').style.left = `${100 * (aim[0] + 0.5) / W}%`; $('mira').style.top = `${100 * (aim[1] + 0.5) / H}%`; };
showAim();
canvas.addEventListener('blur', () => { grab = -1; line = false; });
canvas.addEventListener('focus', () => { if (canvas.matches(':focus-visible')) announce(`${paused ? tr('Em pausa.') : tr('Rodando.')} ${$('info').textContent}`); });
canvas.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const [dx, dy] = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key] ?? [0, 0];
  if (dx || dy) {
    e.preventDefault();
    const old = [...aim], paints = e.shiftKey && grab < 0;
    aim[0] = Math.min(W - 1, Math.max(0, aim[0] + dx)); aim[1] = Math.min(H - 1, Math.max(0, aim[1] + dy));
    showAim();
    if (paints) { if (!line) paint(old); paint([...aim], old); }
    line = paints;
  } else if (e.key === 'Enter' && !e.repeat) {
    line = false;
    if (grab >= 0) { gpu?.moveNest(grab, ...aim); grab = -1; announce(tr('Ninho solto.')); return; }
    grab = nestAt(aim);
    if (grab >= 0) { announce(tr('Ninho na mão: mova com as setas e solte com Enter.')); return; }
    paint([...aim]);
    announce(`${tr('Pintou')}: ${$('pincel').selectedOptions[0].textContent}`);
  }
});
addEventListener('keydown', (e) => {
  if (e.key === ' ' && !e.repeat && !e.target.matches('button, input, select, a, summary')) { e.preventDefault(); $('pausa').click(); }
});

// Mesma cena nos dois lados: a coleta da GPU tem de ficar perto da da CPU. Não é igualdade: a ordem das
// formigas e a matemática da placa mudam o resultado. 1 colônia: comida a 60 células, 600 formigas, 600
// ticks. Mais: comida no centro, 150 formigas por colônia, 1500 ticks.
$('comparar').onclick = async () => {
  const out = $('resultado');
  if (!App) return;
  out.textContent = tr('Rodando...');
  const k = Number($('colonias').value);
  const [ticks, ants] = k === 1 ? [600, 600] : [1500, 150];
  const lines = [], cpu = Array(k).fill(0), gp = Array(k).fill(0);
  for (const seed of [1, 2, 3, 4, 5]) {
    const a = App.with_colonies(seed, ants, k);
    if (k === 1) a.paint(188, 52, 6, 2); else a.paint(128, 72, 8, 2);
    a.step(ticks);
    const c = [...Array(k).keys()].map((i) => a.collected_by(i));
    a.free();
    const g = await createGpu(document.createElement('canvas'), { ants, colonies: k, seed });
    if (!g) { out.textContent = ''; return; }
    g.step(ticks);
    const n = await g.collected();
    g.free();
    c.forEach((v, i) => { cpu[i] += v; gp[i] += n[i]; });
    lines.push(`seed ${seed}: CPU ${c.map((v) => fmt(v)).join(' / ')} · GPU ${n.map((v) => fmt(v)).join(' / ')}`);
  }
  const sum = (v) => v.reduce((x, y) => x + y, 0);
  out.textContent = `${lines.join('\n')}\n${tr('Comida entregue em {n} ticks', { n: fmt(ticks) })}: CPU ${fmt(sum(cpu))} · GPU ${fmt(sum(gp))} (GPU/CPU = ${fmt(sum(gp) / sum(cpu), 2)})`;
};

const drops = $('gotas').getContext('2d');
let wetness = 0, clock = 0;
function rain(dt) {
  const { wet, change } = rainAt(gpu.tick), on = $('chuva').checked, old = wetness;
  wetness = Math.min(1, Math.max(0, wetness + (on && wet ? dt : -dt) / 400));
  if (!paused && !still()) clock += dt / 1000;
  if (wetness || old) drawRain(drops, clock, wetness, isDark() ? { ink: '#a9d8f5', shade: 'rgb(91 150 200 / 0.12)' } : { ink: '#1f6fa8', shade: 'rgb(40 80 120 / 0.2)' });
  return on ? ` · ${tr(wet ? 'Chovendo: para em {n} ticks' : 'Chuva em {n} ticks', { n: fmt(change) })}` : '';
}

function frame(now) {
  if (gpu) {
    if (!paused) gpu.step(1);
    gpu.draw();
    frames++;
    if (now - last >= 1000) { fps = frames; frames = 0; last = now; }
    if (frames % 30 === 1 && !lendo) {
      lendo = true;
      const from = gpu;
      from.stats().then((s) => { if (gpu === from) stats = s; }).catch(() => { /* reiniciada no meio da leitura */ }).finally(() => { lendo = false; });
    }
    const alive = stats?.alive.some(Boolean) ? stats.alive : null, ants = alive ? alive.reduce((a, b) => a + b) : gpu.ants;
    $('info').textContent = `${tr('{n} formigas', { n: fmt(ants) })} · tick ${fmt(gpu.tick)} · ${fps} FPS${stats ? ` · ${tr('coletada')} ${stats.collected.map((v) => fmt(v)).join(' / ')}` : ''}${alive && gpu.colonies > 1 ? ` · ${tr('Formigas')} ${alive.map((v) => fmt(v)).join(' / ')}` : ''}${rain(now - before)}`;
  }
  before = now;
  requestAnimationFrame(frame);
}
const wasm = await import('./pkg/ant_sim.js');
await wasm.default();
App = wasm.App;
await reset();
requestAnimationFrame(frame);
