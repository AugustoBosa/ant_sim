import { setup } from './experimento.js';

const $ = (id) => document.getElementById(id);
const params = [...document.querySelectorAll('[data-param]')];

try {
  const { default: init, App } = await import('./pkg/ant_sim.js');
  await init();
  start(App);
} catch (e) {
  $('info').textContent = '';
  $('erro').textContent = `Não foi possível carregar a simulação: ${e.message}`;
}

function start(App) {
  const canvas = $('tela');
  const ctx = canvas.getContext('2d');
  // `base` recebe as mesmas pinceladas, mas não roda: guarda o mapa sem a comida já consumida.
  let app, base, paused = false, frames = 0, fps = 0, last = performance.now();

  const draw = (x, y, r, brush) => { app.paint(x, y, r, brush); base.paint(x, y, r, brush); };

  function reset() {
    app?.free();
    base?.free();
    const k = Number($('colonias').value);
    const seed = Number($('seed').value) >>> 0;
    app = App.with_colonies(seed, Number($('formigas').value), k);
    base = App.with_colonies(seed, 0, k);
    for (const el of params) app.set_param(el.dataset.param, Number(el.value));
    app.set_growth($('crescimento').checked);
    // Comida inicial: no meio, à mesma distância dos dois ninhos; com 1 colônia, a meio caminho da borda.
    if (k > 1) draw(canvas.width / 2, canvas.height / 2, 8, 2);
    else draw(canvas.width * 3 / 4, canvas.height / 4, 6, 2);
    $('ajustar-label').hidden = k < 2;
  }

  function setParam(el) {
    const c = Number($('ajustar').value);
    if (c < 0) app.set_param(el.dataset.param, Number(el.value));
    else app.set_colony_param(c, el.dataset.param, Number(el.value));
  }

  let lastX, lastY;
  function paint(e, from) {
    const box = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - box.left) * canvas.width / box.width);
    const y = Math.floor((e.clientY - box.top) * canvas.height / box.height);
    const [x0, y0] = from ? [lastX, lastY] : [x, y];
    // Preenche a linha desde o último ponto, para um arraste rápido não deixar buracos.
    const n = Math.max(Math.abs(x - x0), Math.abs(y - y0), 1);
    for (let i = 1; i <= n; i++) {
      draw(Math.round(x0 + (x - x0) * i / n), Math.round(y0 + (y - y0) * i / n), Number($('raio').value), Number($('pincel').value));
    }
    [lastX, lastY] = [x, y];
  }

  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); paint(e, false); });
  canvas.addEventListener('pointermove', (e) => { if (e.buttons & 1) paint(e, true); });
  $('pausa').onclick = () => { paused = !paused; $('pausa').textContent = paused ? 'Continuar' : 'Pausar'; };
  $('reiniciar').onclick = reset;
  $('colonias').onchange = reset;
  $('crescimento').onchange = (e) => app.set_growth(e.target.checked);
  $('formigas').oninput = (e) => app.set_ants(Number(e.target.value));
  for (const el of params) el.oninput = () => setParam(el);

  function frame(now) {
    if (!paused) app.step(Number($('velocidade').value));
    ctx.putImageData(new ImageData(new Uint8ClampedArray(app.render()), canvas.width, canvas.height), 0, 0);
    frames++;
    if (now - last >= 1000) { fps = frames; frames = 0; last = now; }
    // Com crescimento ou duelo (onde há combate), mostra quantas formigas cada colônia tem agora.
    const counts = $('crescimento').checked || $('colonias').value === '2';
    const team = (name, c) => {
      const n = app.ants_of(c);
      return `${name}${app.collected_by(c)}${counts ? ` (${n ? `${n} formiga${n > 1 ? 's' : ''}` : 'extinta'})` : ''}`;
    };
    const placar = $('colonias').value === '2'
      ? `${team('azul ', 0)} · ${team('laranja ', 1)}`
      : team('coletada ', 0);
    $('info').textContent = `tick ${app.tick()} · ${placar} · ${fps} FPS`;
    requestAnimationFrame(frame);
  }

  reset();
  requestAnimationFrame(frame);
  setup({ map: () => base.map() });
}
