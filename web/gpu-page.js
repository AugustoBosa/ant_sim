import './site.js';
import { createGpu, W, H } from './gpu.js';

const $ = (id) => document.getElementById(id);
const canvas = $('tela');
const count = () => Math.round(10 ** Number($('formigas').value));
let gpu = null, paused = false, frames = 0, fps = 0, last = performance.now();

async function reset() {
  gpu?.free();
  gpu = await createGpu(canvas, { ants: count(), seed: 1 });
  if (!gpu) { $('aviso').hidden = false; return; }
}

$('formigas').addEventListener('input', () => {
  $('nformigas').textContent = count().toLocaleString('pt-BR');
  gpu?.setAnts(count());
});
$('nformigas').textContent = count().toLocaleString('pt-BR');
$('pausa').onclick = () => { paused = !paused; $('pausa').textContent = paused ? 'Continuar' : 'Pausar'; };
$('reiniciar').onclick = reset;

function paint(e) {
  const box = canvas.getBoundingClientRect();
  gpu?.paint(Math.floor((e.clientX - box.left) * W / box.width), Math.floor((e.clientY - box.top) * H / box.height), 5, Number($('pincel').value));
}
canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); paint(e); });
canvas.addEventListener('pointermove', (e) => { if (e.buttons & 1) paint(e); });

// Mesma cena nos dois lados (comida a 60 células do ninho, 600 formigas): a coleta da GPU tem de
// ficar perto da da CPU. Não é igualdade: a ordem das formigas e a matemática da placa mudam o resultado.
$('comparar').onclick = async () => {
  const out = $('resultado');
  out.textContent = 'Rodando...';
  const { default: init, App } = await import('./pkg/ant_sim.js');
  await init();
  const ticks = 600, ants = 600, seeds = [1, 2, 3, 4, 5];
  let cpu = 0, gp = 0;
  const lines = [];
  for (const seed of seeds) {
    const a = new App(seed, ants);
    a.paint(188, 52, 6, 2);
    a.step(ticks);
    const c = a.collected();
    a.free();
    const g = await createGpu(document.createElement('canvas'), { ants, seed });
    g.step(ticks);
    const n = await g.collected();
    g.free();
    cpu += c; gp += n;
    lines.push(`seed ${seed}: CPU ${c} · GPU ${n}`);
  }
  out.textContent = `${lines.join('\n')}\nTotal em ${ticks} ticks: CPU ${cpu} · GPU ${gp} (GPU/CPU = ${(gp / cpu).toFixed(2)})`;
};

async function frame(now) {
  if (gpu) {
    const t = performance.now();
    if (!paused) gpu.step(1);
    gpu.draw();
    frames++;
    if (now - last >= 1000) { fps = frames; frames = 0; last = now; }
    $('info').textContent = `${gpu.ants.toLocaleString('pt-BR')} formigas · tick ${gpu.tick.toLocaleString('pt-BR')} · ${fps} FPS`;
  }
  requestAnimationFrame(frame);
}
reset().then(() => requestAnimationFrame(frame));
