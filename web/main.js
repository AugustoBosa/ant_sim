import { setup } from './experimento.js';
import { course, overprint, viaLength, viaImage, dist } from './percurso.js';
import { isDark } from './site.js';
import { readPreset, PARAMS } from './preset.js';
import { mountHelp } from './ajuda.js';

const $ = (id) => document.getElementById(id);
const params = [...document.querySelectorAll('[data-param]')];
const fmt = (n, d = 0) => n.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });

// Preset da URL (links do guia): aplica nos controles antes de criar a simulação.
const preset = readPreset(location.search);
const setVal = (id, v) => { const el = $(id); if (el && v !== undefined) el.value = v; };
for (const k of ['seed', 'colonias', 'formigas', ...PARAMS]) setVal(k, preset[k]);
setVal('velocidade', preset.vel);
if (preset.crescimento !== undefined) $('crescimento').checked = preset.crescimento;

// Cada slider mostra seu valor no <output> ao lado.
for (const el of document.querySelectorAll('input[type=range]')) {
  const out = document.querySelector(`output[for="${el.id}"]`);
  const show = () => { out.textContent = fmt(Number(el.value), Number(el.dataset.digits || 0)); };
  el.addEventListener('input', show);
  show();
}

// Legenda do rodapé liga/desliga cada camada da sobreimpressão; a escolha fica salva.
const layers = { nests: true, foods: true, legs: true, ...JSON.parse(localStorage.getItem('camadas') || '{}') };
for (const b of document.querySelectorAll('[data-layer]')) {
  b.setAttribute('aria-pressed', layers[b.dataset.layer]);
  b.onclick = () => {
    layers[b.dataset.layer] = !layers[b.dataset.layer];
    b.setAttribute('aria-pressed', layers[b.dataset.layer]);
    localStorage.setItem('camadas', JSON.stringify(layers));
    dispatchEvent(new Event('camadas'));
  };
}

// Abas Simulação / Experimento: trocam o painel do trilho e a vista principal.
const tabs = [$('t-sim'), $('t-exp')];
function select(exp) {
  document.body.classList.toggle('exp-on', exp);
  tabs.forEach((t, i) => {
    const on = (i === 1) === exp;
    t.setAttribute('aria-selected', on);
    t.tabIndex = on ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = !on;
  });
  dispatchEvent(new Event('resize')); // o gráfico redesenha no tamanho visível
}
tabs.forEach((t, i) => {
  t.onclick = () => select(i === 1);
  t.onkeydown = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    select(i === 0);
    tabs[i === 0 ? 1 : 0].focus();
  };
});

try {
  const { default: init, App } = await import('./pkg/ant_sim.js');
  await init();
  start(App);
  mountHelp(App);
  if (preset.aba) select(true);
} catch (e) {
  $('info').textContent = '';
  $('erro').textContent = `Não foi possível carregar a simulação: ${e.message}. Recarregue a página; se continuar, o navegador pode não ter suporte a WebAssembly.`;
}

function start(App) {
  const canvas = $('tela');
  const ctx = canvas.getContext('2d');
  // `base` recebe as mesmas pinceladas, mas não roda: guarda o mapa sem a comida já consumida.
  // Ninhos movidos pelo usuário (ou vindos da URL): sobrevivem a "Reiniciar" e à troca de colônias.
  const kept = [0, 1, 2, 3].map((c) => (preset[`n${c}x`] !== undefined && preset[`n${c}y`] !== undefined ? [preset[`n${c}x`], preset[`n${c}y`]] : null));
  let app, base, seed = 0, paused = false, frames = 0, fps = 0, last = performance.now(), n = 0;

  const draw = (x, y, r, brush) => { app.paint(x, y, r, brush); base.paint(x, y, r, brush); };
  const brush = () => Number(document.querySelector('[name=pincel]:checked').value);
  const target = () => Number(document.querySelector('[name=ajustar]:checked').value);
  const count = () => Number($('colonias').value);
  const two = () => count() > 1; // há competição (combate, nomes por cor)
  const NAMES = ['azul', 'laranja', 'verde-água', 'ocre'], SW = ['a', 'b', 'c', 'd'];

  function reset() {
    app?.free();
    base?.free();
    const k = Number($('colonias').value);
    seed = Number($('seed').value) >>> 0;
    app = App.with_colonies(seed, Number($('formigas').value), k);
    base = App.with_colonies(seed, 0, k);
    for (const el of params) app.set_param(el.dataset.param, Number(el.value));
    app.set_growth($('crescimento').checked);
    app.set_dark(isDark());
    // Comida inicial: no meio, à mesma distância dos dois ninhos; com 1 colônia, a meio caminho da borda.
    if (k > 1) draw(canvas.width / 2, canvas.height / 2, 8, 2);
    else draw(canvas.width * 3 / 4, canvas.height / 4, 6, 2);
    kept.forEach((p, c) => { if (p && c < k) { app.move_nest(c, p[0], p[1]); base.move_nest(c, p[0], p[1]); } });
    $('ajustar').hidden = k < 2;
    for (let c = 1; c < 4; c++) $('team' + c).hidden = k <= c;
    for (const c of [2, 3]) $('aj' + c).hidden = k <= c;
    document.querySelector('[name=ajustar][value="-1"]').checked = true;
    n = 0;
  }

  function setParam(el) {
    const c = two() ? target() : -1;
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
    const steps = Math.max(Math.abs(x - x0), Math.abs(y - y0), 1);
    for (let i = 1; i <= steps; i++) {
      draw(Math.round(x0 + (x - x0) * i / steps), Math.round(y0 + (y - y0) * i / steps), Number($('raio').value), brush());
    }
    [lastX, lastY] = [x, y];
    n = 0; // redesenha a sobreimpressão logo
  }

  // Arrastar um ninho o muda de lugar; em qualquer outro ponto, o pincel pinta.
  let grab = -1;
  const cell = (e) => {
    const box = canvas.getBoundingClientRect();
    return [(e.clientX - box.left) * canvas.width / box.width, (e.clientY - box.top) * canvas.height / box.height];
  };
  const nestAt = (e) => {
    const [x, y] = cell(e), at = app.nests();
    return [...Array(at.length / 2).keys()].find((c) => Math.hypot(at[2 * c] - x, at[2 * c + 1] - y) <= 6) ?? -1;
  };
  const moveNest = (e) => {
    const [x, y] = cell(e).map(Math.floor);
    if (app.move_nest(grab, x, y)) { base.move_nest(grab, x, y); kept[grab] = [x, y]; }
    n = 0;
  };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    grab = nestAt(e);
    if (grab >= 0) { canvas.style.cursor = 'grabbing'; moveNest(e); } else paint(e, false);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons & 1) { if (grab >= 0) moveNest(e); else paint(e, true); }
    else canvas.style.cursor = nestAt(e) >= 0 ? 'grab' : '';
  });
  canvas.addEventListener('pointerup', () => { grab = -1; canvas.style.cursor = ''; });
  $('pausa').onclick = () => {
    paused = !paused;
    $('pausa').querySelector('span').textContent = paused ? 'Continuar' : 'Pausar';
    $('pausa').querySelector('svg').innerHTML = paused ? '<path d="M4 2.5v11l9-5.5z"/>' : '<rect x="3" y="2" width="3.5" height="12"/><rect x="9.5" y="2" width="3.5" height="12"/>';
  };
  $('reiniciar').onclick = reset;
  $('colonias').onchange = reset;
  $('crescimento').onchange = (e) => app.set_growth(e.target.checked);
  $('formigas').addEventListener('input', (e) => app.set_ants(Number(e.target.value)));
  for (const el of params) el.addEventListener('input', () => setParam(el));
  addEventListener('theme', (e) => { app.set_dark(e.detail); n = 0; });
  addEventListener('camadas', () => { n = 0; });

  // Barra de escala: 50 células na largura atual do mapa.
  new ResizeObserver(() => { document.querySelector('.scale i').style.width = `${50 * canvas.clientWidth / canvas.width}px`; }).observe(canvas);

  const team = (c) => {
    const ants = app.ants_of(c);
    $('v' + c).textContent = fmt(app.collected_by(c));
    // Com crescimento ou duelo (onde há combate), mostra quantas formigas cada colônia tem agora.
    const counts = $('crescimento').checked || two();
    const name = two() ? NAMES[c] : 'coletada';
    $('s' + c).textContent = counts ? `${name} · ${ants ? `${fmt(ants)} formiga${ants > 1 ? 's' : ''}` : 'extinta'}` : name;
  };

  // Sobreimpressão, vias e números da legenda. Mudam devagar: 2x por segundo.
  const vias = $('vias').getContext('2d');
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const swatch = (c) => (two() ? `<i class="sw ${SW[c]}"></i>` : '');
  const row = (head, rest) => `<p>${head}<span>${rest}</span></p>`;
  function legend() {
    const c = course(app.map());
    // O mapa não diz de que colônia é cada ninho: pareia cada um com o centro mais próximo.
    const at = app.nests();
    const id = c.nests.map((n) => [...Array(at.length / 2).keys()].reduce((a, b) => (Math.hypot(n.x - at[2 * b], n.y - at[2 * b + 1]) < Math.hypot(n.x - at[2 * a], n.y - at[2 * a + 1]) ? b : a)));
    $('over').innerHTML = overprint(c, layers);
    const routes = layers.legs ? app.routes() : null;
    vias.clearRect(0, 0, 256, 144);
    if (routes) vias.putImageData(new ImageData(viaImage(routes, rgb(getComputedStyle(document.documentElement).getPropertyValue('--purple').trim())), 256, 144), 0, 0);
    const growth = $('crescimento').checked;
    $('st-nests').innerHTML = c.nests.map((_, i) => { const k = id[i]; return row(`${swatch(k)}<b>${fmt(app.collected_by(k))}</b> coletadas`,
      `${fmt(app.ants_of(k))} formigas · ${fmt(app.carrying_of(k))} carregando${growth ? ` · reserva ${fmt(app.store_of(k))}` : ''}`); }).join('');
    $('st-foods').innerHTML = c.foods.length ? c.foods.map((f, i) => row(`<em>${i + 1}</em><b>${fmt(f.left)}</b> restantes`,
      `${fmt(Math.min(...c.nests.map((nest) => dist(nest, f))))} células do ninho`)).join('') : '<p><span>Nenhum monte de comida (3+ células).</span></p>';
    $('st-legs').innerHTML = c.legs.length ? c.legs.map(([nest, f], i) => {
      const v = viaLength(routes ?? app.routes(), nest, f);
      return row(`${swatch(id[i])}<em>${c.foods.indexOf(f) + 1}</em> reta <b>${fmt(dist(nest, f))}</b>`,
        v ? `via ${fmt(v.len)} células · força ${fmt(v.strength, 2)}` : 'sem via ainda');
    }).join('') : '<p><span>Sem percurso: pinte comida.</span></p>';
  }

  function frame(now) {
    if (!paused) app.step(Number($('velocidade').value));
    ctx.putImageData(new ImageData(new Uint8ClampedArray(app.render()), canvas.width, canvas.height), 0, 0);
    frames++;
    if (now - last >= 1000) { fps = frames; frames = 0; last = now; }
    // Ninhos, controles e percurso mudam devagar: recalcula a cada meio segundo (n = 0 força já).
    if (now >= n) { legend(); n = now + 500; }
    for (let c = 0; c < count(); c++) team(c);
    $('info').textContent = `seed ${seed} · tick ${fmt(app.tick())} · ${fps} FPS`;
    requestAnimationFrame(frame);
  }

  reset();
  requestAnimationFrame(frame);
  setup({ map: () => base.map() });
}
