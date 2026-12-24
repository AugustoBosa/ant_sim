import './site.js';
import { createGpu, W, H } from './gpu.js';

const $ = (id) => document.getElementById(id);
const canvas = $('tela');
const count = () => Math.round(10 ** Number($('formigas').value));
let gpu = null, lendo = false, placar = '', paused = false, frames = 0, fps = 0, last = performance.now();

async function reset() {
  gpu?.free();
  gpu = await createGpu(canvas, { ants: count(), colonies: Number($('colonias').value), seed: 1 });
  if (!gpu) { $('aviso').hidden = false; return; }
  const k = gpu.colonies;
  $('ajustar').innerHTML = '<option value="-1">Todas</option>' + [...Array(k).keys()].map((c) => `<option value="${c}">Colônia ${c + 1}</option>`).join('');
  for (const el of sliders) gpu.setParam(-1, el.dataset.param, Number(el.value)); // os controles valem para a nova sim
  gpu.setGrowth($('crescimento').checked);
  gpu.setCollision($('colisao').checked);
}

// Cada slider mostra o valor e muda a colônia escolhida em "Ajustar" (ou todas).
const sliders = [...document.querySelectorAll('[data-param]')];
for (const el of sliders) {
  const out = el.parentElement.querySelector('output');
  const show = () => { out.textContent = el.value; };
  el.addEventListener('input', () => { show(); gpu?.setParam(Number($('ajustar').value), el.dataset.param, Number(el.value)); });
  show();
}

$('colisao').onchange = () => gpu?.setCollision($('colisao').checked);
$('crescimento').onchange = () => gpu?.setGrowth($('crescimento').checked);
$('formigas').addEventListener('input', () => {
  $('nformigas').textContent = count().toLocaleString('pt-BR');
  gpu?.setAnts(count());
});
$('nformigas').textContent = count().toLocaleString('pt-BR');
$('pausa').onclick = () => { paused = !paused; $('pausa').textContent = paused ? 'Continuar' : 'Pausar'; };
$('reiniciar').onclick = reset;
$('colonias').onchange = reset;

const cell = (e) => {
  const box = canvas.getBoundingClientRect();
  return [(e.clientX - box.left) * W / box.width, (e.clientY - box.top) * H / box.height];
};
const nestAt = (e) => {
  const [x, y] = cell(e);
  return gpu ? gpu.nests().findIndex(([nx, ny]) => Math.hypot(nx - x, ny - y) <= 6) : -1;
};
// Arrastar um ninho o move ao soltar (mover a cada passo apagaria o mapa no caminho); em qualquer outro
// ponto, o pincel pinta.
let grab = -1;
function paint(e) {
  const [x, y] = cell(e).map(Math.floor);
  gpu?.paint(x, y, 5, Number($('pincel').value));
}
canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); grab = nestAt(e); if (grab >= 0) canvas.style.cursor = 'grabbing'; else paint(e); });
canvas.addEventListener('pointermove', (e) => { if (e.buttons & 1) { if (grab < 0) paint(e); } else canvas.style.cursor = nestAt(e) >= 0 ? 'grab' : ''; });
canvas.addEventListener('pointerup', (e) => { if (grab >= 0) gpu.moveNest(grab, ...cell(e).map(Math.floor)); grab = -1; canvas.style.cursor = ''; });

// Mesma cena nos dois lados: a coleta da GPU tem de ficar perto da da CPU. Não é igualdade: a ordem das
// formigas e a matemática da placa mudam o resultado. 1 colônia: comida a 60 células, 600 formigas, 600
// ticks. Mais: comida no centro, 150 formigas por colônia, 1500 ticks.
$('comparar').onclick = async () => {
  const out = $('resultado');
  out.textContent = 'Rodando...';
  const { default: init, App } = await import('./pkg/ant_sim.js');
  await init();
  const k = Number($('colonias').value);
  const [ticks, ants] = k === 1 ? [600, 600] : [1500, 150];
  const lines = [];
  const cpu = Array(k).fill(0), gp = Array(k).fill(0);
  for (const seed of [1, 2, 3, 4, 5]) {
    const a = App.with_colonies(seed, ants, k);
    if (k === 1) a.paint(188, 52, 6, 2); else a.paint(128, 72, 8, 2);
    a.step(ticks);
    const c = [...Array(k).keys()].map((i) => a.collected_by(i));
    a.free();
    const g = await createGpu(document.createElement('canvas'), { ants, colonies: k, seed });
    g.step(ticks);
    const n = await g.collected();
    g.free();
    c.forEach((v, i) => { cpu[i] += v; gp[i] += n[i]; });
    lines.push(`seed ${seed}: CPU ${c.join(' / ')} · GPU ${n.join(' / ')}`);
  }
  const sum = (v) => v.reduce((x, y) => x + y, 0);
  out.textContent = `${lines.join('\n')}\nTotal em ${ticks} ticks, ${k} colônia(s): CPU ${sum(cpu)} · GPU ${sum(gp)} (GPU/CPU = ${(sum(gp) / sum(cpu)).toFixed(2)})`;
};

async function frame(now) {
  if (gpu) {
    const t = performance.now();
    if (!paused) gpu.step(1);
    gpu.draw();
    frames++;
    if (now - last >= 1000) { fps = frames; frames = 0; last = now; }
    if (frames % 30 === 1 && !lendo) {
      lendo = true;
      gpu.stats().then((s) => { placar = ` · coletada ${s.collected.join(' / ')}${s.alive.some(Boolean) ? ` · vivas ${s.alive.join(' / ')}` : ''}`; }).finally(() => { lendo = false; });
    }
    $('info').textContent = `${gpu.ants.toLocaleString('pt-BR')} formigas · tick ${gpu.tick.toLocaleString('pt-BR')} · ${fps} FPS${placar}`;
  }
  requestAnimationFrame(frame);
}
reset().then(() => requestAnimationFrame(frame));
