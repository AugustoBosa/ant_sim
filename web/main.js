import { course, overprint, viaLength, viaImage, dist } from './percurso.js';
import { isDark } from './site.js';
import { readPreset, presetUrl, diff, PARAMS, SWITCHES } from './preset.js';
import { mountHelp } from './ajuda.js';
import { MAPS, startMap, W, H } from './mapas.js';
import { PROFILES, startProfile } from './perfis.js';
import { drawRain } from './chuva.js';
import { createDrawing } from './desenho.js';
import { createModel, controls, camera } from './maquete.js';
import { createHistory, chart, pointAt } from './grafico.js';
import { read, doing, reading, drawLens, drawFocus } from './lupa.js';
import { locale, tr, translate } from './idioma.js';
import { loadGpu, SLOTS } from './gpu.js';
import { createGuard, LEAST, measure } from './capacidade.js';
import { prefs, still } from './acesso.js';

const $ = (id) => document.getElementById(id);
const params = [...document.querySelectorAll('[data-param]')];
const fmt = (n, d = 0) => n.toLocaleString(locale(), { minimumFractionDigits: d, maximumFractionDigits: d });

// Formigas por colônia. Com a GPU o slider vai até 1 milhão no total, em escala logarítmica: o valor dele é a
// potência de 10, e o número é arredondado para dois algarismos.
let gpu = false;
const mostAnts = () => (gpu ? Math.floor(SLOTS / Number($('colonias').value)) : 5000);
function antsOf() {
  const v = Number($('formigas').value), unit = 10 ** (Math.floor(v) - 1);
  if (!gpu) return v;
  return v === 2 ? 0 : Math.min(mostAnts(), Math.round(10 ** v / unit) * unit);
}
function setAnts(n) {
  Object.assign($('formigas'), gpu ? { min: 2, max: Math.log10(mostAnts()), step: 0.005 } : { min: 0, max: 5000, step: 100 });
  $('formigas').value = gpu ? Math.log10(Math.max(100, n)) : n;
  showOut($('formigas'));
}
// Auto: a quantidade sugerida (a do mapa; com GPU, 100 mil no total), ou menos se o aparelho não aguentar.
// `fits` é quantas formigas ele aguenta no total em cada modo, medido uma vez por visita.
const fits = {}, mode = () => (gpu ? 'gpu' : 'cpu');
function fitsEach() {
  const n = (fits[mode()] ?? Infinity) / Number($('colonias').value), unit = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1);
  return n === Infinity ? n : Math.floor(n / unit) * unit;
}
const suggested = () => (gpu ? 100000 / Number($('colonias').value) : MAPS[$('mapa').value]?.set?.formigas ?? 1000);
const autoAnts = () => Math.min(suggested(), fitsEach());
function saveFits(m, n) {
  fits[m] = n;
  try { sessionStorage.setItem(`ant_sim.capacidade.${m}`, n); } catch { /* sem storage: mede de novo na próxima página */ }
}
/** Mede o aparelho com a `Engine` do modo `m` (ou usa a medida desta visita). */
async function findFits(m, Engine) {
  try { fits[m] ??= Number(sessionStorage.getItem(`ant_sim.capacidade.${m}`)) || undefined; } catch { /* idem */ }
  if (fits[m]) return;
  let sim;
  try {
    saveFits(m, await measure(async (n, fresh) => {
      if (fresh) { sim?.free(); sim = Engine.with_colonies(1, n, 1); sim.step(20); await sim.sync?.(); }
      const start = performance.now();
      sim.step(1);
      if (sim.sync) { sim.draw(); await sim.sync(); } else sim.render();
      const ms = performance.now() - start;
      if (!sim.sync) await new Promise((done) => setTimeout(done)); // no processador, a página respira entre os ticks
      return ms;
    }, 5000, m === 'gpu' ? SLOTS : 20000));
  } finally { sim?.free(); }
}

// Cada slider mostra seu valor no <output> ao lado.
function showOut(el) {
  if (el.id === 'formigas') {
    $('muitas').hidden = antsOf() <= fitsEach() * 1.02; // folga: o slider anda em passos de 1%
    $('muitas').textContent = tr('Acima de {n} pode ficar lento neste aparelho.', { n: fmt(fitsEach()) });
  }
  const text = el.id === 'formigas' ? fmt(antsOf()) : fmt(Number(el.value), Number(el.dataset.digits || 0));
  document.querySelector(`output[for="${el.id}"]`).textContent = text;
  if (el.id === 'formigas') el.setAttribute('aria-valuetext', text);
}

for (const [label, many] of [['Uma colônia', false], ['Várias colônias', true]]) {
  const group = document.createElement('optgroup');
  group.label = label;
  for (const id in MAPS) if (MAPS[id].nests.length > 1 === many) group.append(new Option(MAPS[id].name, id));
  $('mapa').append(group);
}
function pickMap(id) {
  $('mapa').value = id;
  $('mapa-hint').textContent = id && tr(MAPS[id].hint);
}
/** Escolhe o mapa e volta os controles ao padrão, com os ajustes dele. Velocidade e pincel ficam; com GPU, também o
 *  número de formigas. */
function useMap(id) {
  pickMap(id);
  const { nests = [0], set = {} } = MAPS[id] ?? {};
  $('colonias').value = nests.length;
  if (!gpu) $('auto').checked = true;
  setAnts($('auto').checked ? autoAnts() : antsOf());
  for (const k of PARAMS) $(k).value = set[k] ?? $(k).defaultValue;
  for (const k of SWITCHES) $(k).checked = set[k] ?? $(k).defaultChecked;
}

// Preset da URL (links do guia): aplica nos controles antes de criar a simulação.
const preset = readPreset(location.search);
// Um <select> só aceita valor que tem opção: outro o deixaria vazio (velocidade 0, sem colônias).
const setVal = (id, v) => {
  const el = $(id);
  if (!el || v === undefined || (el.options && ![...el.options].some((o) => Number(o.value) === v))) return;
  el.value = v;
};
// O número de colônias vem do mapa pronto, quando há um; o resto da URL vale por cima dele.
if (preset.mapa) { useMap(preset.mapa); delete preset.colonias; }
const pickParams = (o = {}) => Object.fromEntries(PARAMS.filter((k) => k in o).map((k) => [k, o[k]]));
for (const k of ['colonias', 'formigas', ...PARAMS]) setVal(k, preset[k]);
setVal('velocidade', preset.vel);
$('auto').checked = preset.formigas === undefined; // o link pede a quantidade dele
for (const k of SWITCHES) if (preset[k] !== undefined) $(k).checked = preset[k];

for (const el of document.querySelectorAll('input[type=range]')) {
  el.addEventListener('input', () => showOut(el));
  showOut(el);
}
// Lido pelo leitor de tela. O espaço no fim alterna para a mesma frase ser lida de novo.
const announce = (text) => { $('anuncio').textContent = text + ($('anuncio').textContent === text ? ' ' : ''); };

// Legenda do rodapé liga/desliga cada camada da sobreimpressão; a escolha fica salva.
const layers = { legs: true, fights: true, ...JSON.parse(localStorage.getItem('camadas') || '{}') };
for (const b of document.querySelectorAll('[data-layer]')) {
  b.setAttribute('aria-pressed', layers[b.dataset.layer]);
  b.onclick = () => {
    layers[b.dataset.layer] = !layers[b.dataset.layer];
    b.setAttribute('aria-pressed', layers[b.dataset.layer]);
    localStorage.setItem('camadas', JSON.stringify(layers));
    dispatchEvent(new Event('camadas'));
  };
}

// Colunas recolhidas: a escolha fica salva. Em tela cheia as duas somem, mas os botões ainda as abrem.
const bars = { esq: ['Recolher a coluna da esquerda', 'Mostrar a coluna da esquerda'], dir: ['Recolher a coluna da direita', 'Mostrar a coluna da direita'] };
const saved = JSON.parse(localStorage.getItem('barras') || '{}');
function showBar(k, on) {
  document.body.classList.toggle(`sem-${k}`, !on);
  const b = $(`ver-${k}`);
  b.setAttribute('aria-expanded', on);
  b.title = tr(bars[k][on ? 0 : 1]);
  b.setAttribute('aria-label', b.title);
}
const isFull = () => document.body.classList.contains('cheia');
for (const k in bars) {
  showBar(k, saved[k] ?? true);
  $(`ver-${k}`).onclick = () => {
    const on = document.body.classList.contains(`sem-${k}`);
    showBar(k, on);
    if (isFull()) return;
    saved[k] = on;
    localStorage.setItem('barras', JSON.stringify(saved));
  };
}
function setFull(on) {
  document.body.classList.toggle('cheia', on);
  $('cheia').setAttribute('aria-pressed', on);
  $('cheia').title = on ? tr('Sair da tela cheia (F)') : tr('Tela cheia (F)');
  for (const k in bars) showBar(k, !on && (saved[k] ?? true));
}
// O iPhone não tem tela cheia para páginas: lá, só recolhe os painéis.
$('cheia').onclick = async () => {
  const on = !isFull();
  setFull(on);
  try { await (on ? document.documentElement.requestFullscreen?.() : document.fullscreenElement && document.exitFullscreen()); } catch { /* recusada pelo navegador: ficam os painéis recolhidos */ }
};
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) setFull(false); });
// Textos escritos pelo JS, refeitos quando o idioma muda.
function relabel() {
  for (const k in bars) showBar(k, !document.body.classList.contains(`sem-${k}`));
  $('cheia').title = isFull() ? tr('Sair da tela cheia (F)') : tr('Tela cheia (F)');
  for (const o of $('velocidade').options) o.textContent = `${Number(o.value).toLocaleString(locale())}×`;
  for (const el of document.querySelectorAll('input[type=range]')) showOut(el);
  pickMap($('mapa').value);
}
addEventListener('idioma', relabel);
relabel();

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || $('comparar').open || e.target.matches('select, input[type=number]')) return;
  if (e.key.toLowerCase() === 'f') $('cheia').click();
  if (e.key.toLowerCase() === 'l') $('ver-lupa').click();
  if (e.key === '3') $('ver-3d').click();
  // O espaço já aciona o botão, a caixa ou o link em foco.
  if (e.key === ' ' && !e.target.matches('button, input, a, summary')) { e.preventDefault(); $('pausa').click(); }
});

try {
  const { default: init, App } = await import('./pkg/ant_sim.js');
  await init();
  start(App);
  mountHelp(App);
  translate(); // o que foi criado em português
} catch (e) {
  $('info').textContent = '';
  $('erro').textContent = tr('Não foi possível carregar a simulação: {erro}. Recarregue a página; se continuar, o navegador pode não ter suporte a WebAssembly.', { erro: e.message });
}

function start(App) {
  const canvas = $('tela');
  const ctx = canvas.getContext('2d');
  // Ninhos movidos pelo usuário (ou vindos da URL): sobrevivem a "Reiniciar" e à troca de colônias.
  const kept = [0, 1, 2, 3].map((c) => (preset[`n${c}x`] !== undefined && preset[`n${c}y`] !== undefined ? [preset[`n${c}x`], preset[`n${c}y`]] : null));
  let history; // comida entregue por colônia ao longo do tempo
  let app, paused = still(), frames = 0, fps = 0, last = performance.now(), n = 0, owed = 0, first = [], born = 0; // first: tick da 1ª entrega de cada colônia; born: formigas no início
  let marks = []; // combates recentes: [célula, instante]
  const drawing = createDrawing(); // o que o usuário pintou: refeito a cada "Reiniciar"

  const draw = (x, y, r, brush) => app.paint(x, y, r, brush);
  const HILL = 7, VALLEY = 8, shapes = (b) => b === HILL || b === VALLEY;
  const brush = () => Number(document.querySelector('[name=pincel]:checked').value);
  const view = () => Number(document.querySelector('[name=feromonio]:checked').value);
  const count = () => Number($('colonias').value);
  const two = () => count() > 1; // há competição (combate, nomes por cor)
  const NAMES = ['azul', 'laranja', 'verde-água', 'ocre'], SW = ['a', 'b', 'c', 'd'];

  // Uma colônia: os sliders ficam no painel. Duas ou mais: cada uma começa com o seu perfil e os
  // sliders vão para o card da que foi aberta. `extra` (mapa ou URL) vale para todas, sobre o perfil.
  const DEFAULTS = Object.fromEntries(params.map((el) => [el.id, Number(el.defaultValue)]));
  const readSolo = () => Object.fromEntries(params.map((el) => [el.id, Number(el.value)]));
  const profiles = (extra) => [0, 1, 2, 3].map((c) => ({ ...DEFAULTS, ...PROFILES[startProfile(c)].set, ...extra }));
  let solo = readSolo(), vals = profiles({ ...pickParams(MAPS[preset.mapa]?.set), ...pickParams(preset) }), opened = -1;
  const valsOf = (c) => (two() ? vals[c] : solo);
  /** Perfil com estes valores, ou undefined se alguém mexeu. A agressividade não conta: é do mapa ou do usuário. */
  const profileOf = (v) => Object.keys(PROFILES).find((id) => PARAMS.every((k) => k === 'aggression' || v[k] === (PROFILES[id].set[k] ?? DEFAULTS[k])));

  $('perfil').append(...Object.entries(PROFILES).map(([id, p]) => new Option(p.name, id)), new Option('Personalizada', '', false, false));
  $('perfil').lastChild.hidden = true;
  const TITLES = ['Azul', 'Laranja', 'Verde-água', 'Ocre'], title = (c) => tr(TITLES[c]);
  const profileName = (v) => tr(PROFILES[profileOf(v)]?.name ?? 'Personalizada');
  for (let c = 0; c < 4; c++) {
    const b = document.createElement('button');
    b.innerHTML = `<i class="sw ${SW[c]}"></i><b>${TITLES[c]}</b><span></span>`;
    $('lista').append(b);
    for (const el of [b, $('cfg' + c)]) { el.dataset.card = c; el.onclick = () => openCard(opened === c ? -1 : c); }
  }
  /** No celular, rola até o mapa ficar preso no topo: o card abre logo abaixo dele. */
  const showMap = () => scrollTo(0, Math.max(scrollY, $('sim').offsetTop));
  /** Abre o card da colônia `c`; -1 fecha. */
  function openCard(c) {
    const back = opened;
    if (c >= 0) { openLens(false); showMap(); }
    opened = c;
    $('card').togglePopover(c >= 0);
    showParams();
    if (c >= 0) $('perfil').focus();
    else if (back >= 0 && $('card').contains(document.activeElement)) $('lista').children[back].focus();
  }
  $('card-fechar').onclick = () => openCard(-1);
  $('card').addEventListener('keydown', (e) => { if (e.key === 'Escape') openCard(-1); });

  // Lupa: `watched` é o id da formiga acompanhada. Aberta, o clique no mapa escolhe outra em vez de pintar.
  let watched = null, yielded = false;
  const lensOn = () => $('lupa').matches(':popover-open');
  function openLens(on) {
    if (on === lensOn()) return;
    if (on) { openCard(-1); showMap(); }
    $('lupa').togglePopover(on);
    $('ver-lupa').setAttribute('aria-pressed', on);
    canvas.style.cursor = '';
    if (!on) { drawFocus($('foco').getContext('2d'), null, {}); return; }
    // Já abre com uma formiga: a de antes ou a mais perto do meio do mapa.
    if (watched === null || !app.inspect(watched).length) { watched = null; pick(128, 72, 300); }
  }
  /** Passa a acompanhar a formiga mais perto do ponto, se houver uma. Com GPU a resposta demora uns milissegundos. */
  async function pick(x, y, r) {
    const id = await app.ant_near(x, y, r);
    if (id !== undefined) { watched = id; yielded = false; }
  }
  $('ver-lupa').onclick = () => openLens(!lensOn());
  $('lupa-fechar').onclick = () => { openLens(false); $('ver-lupa').focus(); };
  $('lupa').addEventListener('keydown', (e) => { if (e.key === 'Escape') $('lupa-fechar').click(); });
  $('leituras').innerHTML = ['Esquerda', 'Frente', 'Direita', 'Onde está'].map((t) => `<dt>${t}</dt><i></i><dd></dd>`).join('');
  $('um-tick').onclick = () => { if (!paused) $('pausa').click(); advance(1, performance.now()); };
  function lens() {
    if (!lensOn()) return;
    const a = watched === null ? null : read(app.inspect(watched)), css = getComputedStyle(document.documentElement), color = (k) => css.getPropertyValue(k).trim();
    const colors = { focus: color('--purple'), wall: color('--fight'), paper: color('--row'), body: color('--ink') };
    drawFocus($('foco').getContext('2d'), a, colors);
    $('lupa-nome').textContent = watched === null ? tr('Lupa') : tr('Formiga {n}', { n: watched + 1 });
    for (const id of ['lupa-meta', 'leituras', 'arvore', 'um-tick']) $(id).hidden = !a;
    if (!a) { $('lupa-faz').textContent = watched === null ? tr('Nenhuma formiga aqui. Clique em outra no mapa.') : tr('Esta formiga morreu. Clique em outra no mapa.'); return; }
    $('lupa-cor').className = `sw ${SW[a.colony]}`;
    drawLens($('lente').getContext('2d'), gpu ? $('tela-gpu') : canvas, a, colors);
    $('lupa-faz').textContent = doing(a);
    $('lupa-meta').textContent = `${tr(a.carrying ? 'Pegou comida há {n} ticks' : 'Saiu do ninho há {n} ticks', { n: fmt(a.age) })} · ${tr('desvio {n}', { n: fmt(Math.abs(a.drift), 2) })}${a.ground ? ` · ${tr(a.ground)}` : ''}`;
    const values = [...a.sensors.map((s) => s.value), a.here], stuck = a.course === 'stuck';
    [...$('leituras').querySelectorAll('dd')].forEach((dd, i) => {
      dd.textContent = stuck ? '—' : reading(values[i], a.carrying);
      dd.previousElementSibling.style.setProperty('--v', `${stuck ? 0 : 100 * Math.min(1, Math.max(0, values[i]))}%`);
    });
    const on = new Set([a.course, ...(stuck ? [] : [a.homing, a.step]), yielded && 'yielded', a.ran && 'ran']);
    for (const li of $('arvore').querySelectorAll('li')) li.classList.toggle('on', on.has(li.dataset.ramo));
  }

  // Comparar: escolhe as colônias e mostra perfil, ajustes e resultados delas lado a lado.
  $('escolha').innerHTML = NAMES.map((_, c) => `<label class="check"><input type="checkbox" value="${c}" checked><i class="sw ${SW[c]}"></i>${TITLES[c]}</label>`).join('');
  const picks = [...$('escolha').querySelectorAll('input')];
  for (const b of document.querySelectorAll('[data-comparar]')) b.onclick = () => { $('comparar').showModal(); compare(); };
  $('escolha').onchange = compare;
  let mouse = null; // posição do mouse no gráfico
  $('linhas').onpointermove = $('linhas').onpointerdown = (e) => { mouse = e.clientX - $('linhas').getBoundingClientRect().left; compare(); };
  $('linhas').onpointerleave = () => { mouse = null; compare(); };
  function plot(on) {
    const width = $('linhas').clientWidth;
    if (!width) return;
    const at = mouse === null ? null : pointAt(history, mouse, width);
    $('linhas').innerHTML = chart(history, on, { width, names: NAMES.map((_, c) => title(c)), color: (c) => `var(--${['blue', 'brown', 'teal', 'ochre'][c]})`, fmt, at });
    $('ponto').innerHTML = at === null ? '' : `tick ${fmt(at * history.every)}` + on.map((c) => `<i class="sw ${SW[c]}"></i>${fmt(history.lines[c][at])}`).join('');
  }
  function compare() {
    const on = picks.filter((p) => p.checked && Number(p.value) < count()).map((p) => Number(p.value));
    $('grafico').hidden = on.length < 2;
    if (on.length < 2) { $('comparacao').innerHTML = `<p>${tr('Escolha pelo menos duas colônias.')}</p>`; return; }
    // Linha igual em todas fica apagada: o destaque é o que difere.
    const line = (label, cells, extra = () => '') => `<tr${new Set(cells).size > 1 ? '' : ' class="igual"'}><th scope="row">${label}</th>${cells.map((v, i) => `<td>${v}${extra(on[i])}</td>`).join('')}</tr>`;
    const group = (name, rows) => `<tbody><tr><th colspan="${on.length + 1}" scope="rowgroup">${name}</th></tr>${rows.join('')}</tbody>`;
    $('comparacao').innerHTML = `<table style="--n:${on.length}"><thead><tr><td></td>${on.map((c) => `<th scope="col"><i class="sw ${SW[c]}"></i> ${title(c)}</th>`).join('')}</tr></thead>`
      + group(tr('Comportamento'), [
        line(tr('Perfil'), on.map((c) => profileName(vals[c]))),
        ...params.map((el) => line(document.querySelector(`label[for="${el.id}"]`).textContent, on.map((c) => fmt(vals[c][el.id], Number(el.dataset.digits || 0))),
          (c) => `<i class="barra"><i class="sw ${SW[c]}" style="width:${100 * (vals[c][el.id] - el.min) / (el.max - el.min)}%"></i></i>`)),
      ])
      + group(tr('Resultado até agora'), [
        line(tr('Comida entregue'), on.map((c) => fmt(app.collected_by(c)))),
        line(tr('Formigas'), on.map((c) => fmt(app.ants_of(c)))),
        ...($('soldados').checked ? [line(tr('Soldados'), on.map((c) => fmt(app.soldiers_of(c))))] : []),
        line(tr('1ª entrega (tick)'), on.map((c) => (first[c] ? fmt(first[c]) : '—'))),
      ]) + '</table>';
    plot(on);
  }

  function showParams() {
    // Só move quando muda de lugar: recolocar a cada ajuste soltaria o slider no meio do arraste.
    if (two() !== $('card').contains($('ajustes'))) { if (two()) $('card').append($('ajustes')); else $('lista').parentElement.append($('ajustes')); }
    $('lista').hidden = $('lista').nextElementSibling.hidden = !two();
    picks.forEach((p, c) => { p.parentElement.hidden = c >= count(); });
    [...$('lista').children].forEach((b, c) => {
      b.hidden = c >= count();
      b.lastChild.textContent = profileName(vals[c]);
    });
    for (const b of document.querySelectorAll('[data-card]')) b.setAttribute('aria-expanded', Number(b.dataset.card) === opened);
    const v = valsOf(Math.max(opened, 0));
    for (const el of params) { el.value = v[el.id]; showOut(el); }
    if (opened < 0) return;
    const id = profileOf(v);
    $('card-cor').className = `sw ${SW[opened]}`;
    $('card-nome').textContent = title(opened);
    $('perfil').value = id ?? '';
    $('perfil-hint').textContent = tr(PROFILES[id]?.hint ?? 'Valores escolhidos por você.');
  }
  const applyParams = (c) => { for (const k of PARAMS) app.set_colony_param(c, k, valsOf(c)[k]); };
  $('perfil').onchange = (e) => {
    vals[opened] = { ...DEFAULTS, ...PROFILES[e.target.value].set, aggression: vals[opened].aggression };
    applyParams(opened);
    showParams();
  };

  function reset() {
    app?.free();
    const k = Number($('colonias').value), map = $('mapa').value, ants = antsOf(), Engine = gpu ? board : App;
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]; // cada simulação é diferente
    app = map ? startMap(Engine, map, seed, ants, kept) : Engine.with_colonies(seed, ants, k);
    for (let c = 0; c < k; c++) applyParams(c);
    first = [];
    history = createHistory(k);
    born = app.ants_of(0);
    marks = [];
    $('combates').hidden = k < 2;
    app.set_growth($('crescimento').checked);
    app.set_collision($('colisao').checked);
    app.set_regrow($('renasce').checked);
    app.set_rain($('chuva').checked);
    app.set_soldiers($('soldados').checked);
    app.set_dark(isDark());
    app.set_cvd(prefs.cores);
    app.set_view(view());
    if (!map) {
      // Comida inicial: no meio, à mesma distância dos dois ninhos; com 1 colônia, a meio caminho da borda.
      if (k > 1) draw(canvas.width / 2, canvas.height / 2, 8, 2);
      else draw(canvas.width * 3 / 4, canvas.height / 4, 6, 2);
      kept.forEach((p, c) => { if (p && c < k) { app.move_nest(c, p[0], p[1]); } });
    }
    const land = app.heights();
    drawing.replay(draw);
    app.set_heights(drawing.relief(land));
    for (let c = 1; c < 4; c++) $('team' + c).hidden = k <= c;
    for (let c = 0; c < 4; c++) $('cfg' + c).hidden = k < 2;
    if (opened >= 0 && (k < 2 || opened >= k)) openCard(-1); else showParams();
    n = 0;
  }

  // Modo GPU: a mesma simulação na placa de vídeo (gpu.js). `board` é a placa já carregada.
  let board = null, cost = 0; // cost: ms por tick na placa
  async function useGpu(on, ants = antsOf()) {
    $('erro').textContent = '';
    if (on && !board) {
      $('gpu').disabled = true;
      try { board = await loadGpu($('tela-gpu'), App); if (board) await findFits('gpu', board); } catch (e) { console.warn(e); board = null; }
      $('gpu').disabled = false;
      if (!board) { $('erro').textContent = tr('Este navegador não tem WebGPU, que o modo GPU usa. O simulador continua no modo normal.'); return; }
      board.lost.then(() => {
        board = null;
        if (!gpu) return;
        useGpu(false);
        $('erro').textContent = tr('A placa de vídeo parou de responder. O simulador voltou ao modo normal.');
      });
    }
    gpu = on;
    cost = 0;
    heavy = createGuard();
    $('gpu').setAttribute('aria-pressed', on);
    $('tela-gpu').hidden = !on;
    setAnts($('auto').checked ? autoAnts() : Math.min(ants, mostAnts()));
    reset();
  }
  $('gpu').onclick = async () => { await useGpu(!gpu); announce(tr(gpu ? 'Modo GPU ligado. Simulação reiniciada.' : 'Modo GPU desligado. Simulação reiniciada.')); };

  function setParam(el) {
    const c = Math.max(opened, 0);
    valsOf(c)[el.id] = Number(el.value);
    app.set_colony_param(c, el.id, Number(el.value));
    if (two()) showParams();
  }

  let lastX, lastY;
  function paint(e, from) {
    if (!from) app.begin_stroke();
    const box = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - box.left) * canvas.width / box.width);
    const y = Math.floor((e.clientY - box.top) * canvas.height / box.height);
    const [x0, y0] = from ? [lastX, lastY] : [x, y], land = (brush() === 0 || shapes(brush())) && app.heights();
    // Preenche a linha desde o último ponto, para um arraste rápido não deixar buracos.
    const steps = Math.max(Math.abs(x - x0), Math.abs(y - y0), 1);
    for (let i = 1; i <= steps; i++) {
      const at = [Math.round(x0 + (x - x0) * i / steps), Math.round(y0 + (y - y0) * i / steps), Number($('raio').value), brush()];
      draw(...at);
      if (!shapes(brush())) drawing.mark(...at);
    }
    if (land) drawing.raise(land, app.heights());
    $('limpar').disabled = false;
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
    if (app.move_nest(grab, x, y)) kept[grab] = [x, y];
    n = 0;
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (lensOn()) { pick(...cell(e), 8); return; }
    canvas.setPointerCapture(e.pointerId);
    grab = nestAt(e);
    if (grab >= 0) { canvas.style.cursor = 'grabbing'; moveNest(e); } else paint(e, false);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (lensOn()) { canvas.style.cursor = 'zoom-in'; return; }
    if (e.buttons & 1) { if (grab >= 0) moveNest(e); else paint(e, true); }
    else canvas.style.cursor = nestAt(e) >= 0 ? 'grab' : '';
  });
  canvas.addEventListener('pointerup', () => { grab = -1; canvas.style.cursor = ''; });
  // Teclado: com o mapa em foco, as setas movem uma mira e o Enter faz o que o clique faria ali.
  const aim = [W / 2, H / 2];
  let line = false; // Shift + setas seguidas são uma pincelada só
  const atAim = () => { const b = canvas.getBoundingClientRect(); return { clientX: b.left + (aim[0] + 0.5) * b.width / W, clientY: b.top + (aim[1] + 0.5) * b.height / H }; };
  const showAim = () => { $('mira').style.left = `${100 * (aim[0] + 0.5) / W}%`; $('mira').style.top = `${100 * (aim[1] + 0.5) / H}%`; };
  const summary = () => [...Array(count()).keys()].map((c) => tr('{nome}: {entregue} de comida entregue, {vivas} formigas.', { nome: two() ? title(c) : tr('Colônia'), entregue: fmt(app.collected_by(c)), vivas: fmt(app.ants_of(c)) })).join(' ');
  showAim();
  canvas.addEventListener('focus', () => { if (canvas.matches(':focus-visible')) announce(`${paused ? tr('Em pausa.') : tr('Rodando.')} ${summary()}`); });
  canvas.addEventListener('blur', () => { grab = -1; });
  canvas.addEventListener('keydown', async (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const [dx, dy] = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key] ?? [0, 0];
    if (dx || dy) {
      e.preventDefault();
      const paints = e.shiftKey && grab < 0 && !lensOn();
      if (paints && !line) paint(atAim(), false);
      line = paints;
      aim[0] = Math.min(W - 1, Math.max(0, aim[0] + dx)); aim[1] = Math.min(H - 1, Math.max(0, aim[1] + dy));
      showAim();
      if (grab >= 0) moveNest(atAim()); else if (paints) paint(atAim(), true);
    } else if (e.key === 'Enter' && !e.repeat) {
      line = false;
      if (lensOn()) { await pick(...aim, 300); const a = read(app.inspect(watched ?? 0)); if (a) announce(doing(a)); return; }
      if (grab >= 0) { grab = -1; announce(tr('Ninho solto.')); return; }
      grab = nestAt(atAim());
      if (grab >= 0) { announce(tr('Ninho na mão: mova com as setas e solte com Enter.')); return; }
      paint(atAim(), false);
      announce(`${tr('Pintou')}: ${document.querySelector('[name=pincel]:checked').parentElement.textContent.trim()}`);
    }
  });
  function showPause() {
    const label = paused ? tr('Continuar') : tr('Pausar'), mini = $('pausa-mini');
    $('pausa').querySelector('span').textContent = label;
    $('pausa').querySelector('svg').innerHTML = paused ? '<path d="M4 2.5v11l9-5.5z"/>' : '<rect x="3" y="2" width="3.5" height="12"/><rect x="9.5" y="2" width="3.5" height="12"/>';
    mini.replaceChildren($('pausa').querySelector('svg').cloneNode(true));
    mini.setAttribute('aria-label', label);
    $('pausa').title = mini.title = `${label} (${tr('espaço')})`;
  }
  $('pausa').onclick = $('pausa-mini').onclick = () => { paused = !paused; showPause(); announce(paused ? tr('Em pausa.') : tr('Rodando.')); };
  showPause();
  const clearDrawing = () => { drawing.clear(); $('limpar').disabled = true; };
  $('limpar').onclick = () => { clearDrawing(); reset(); };

  // Link com o mapa e os ajustes gerais. Com 2+ colônias os ajustes são de cada uma, e a URL só sabe valer para todas.
  function link() {
    const set = MAPS[$('mapa').value]?.set ?? {}, solo = two() ? [] : PARAMS;
    // Em Auto o link não leva a quantidade: quem abre recebe a do próprio aparelho.
    const now = { gpu, formigas: $('auto').checked ? null : antsOf(), vel: Number($('velocidade').value) }, base = { gpu: false, formigas: null, vel: 0.5 };
    for (const k of solo) { now[k] = Number($(k).value); base[k] = Number(set[k] ?? $(k).defaultValue); }
    for (const k of SWITCHES) { now[k] = $(k).checked; base[k] = set[k] ?? false; }
    if ($('mapa').value) now.mapa = $('mapa').value; else { now.colonias = count(); base.colonias = 1; }
    kept.forEach((p, c) => { if (p && c < count()) [now[`n${c}x`], now[`n${c}y`]] = p; });
    return new URL(presetUrl(diff(now, base)), location.href).href;
  }
  $('copiar').onclick = async () => {
    try { await navigator.clipboard.writeText(link()); } catch { prompt(tr('Copie o link:'), link()); return; }
    $('copiar').textContent = tr('Link copiado');
    clearTimeout(link.t);
    link.t = setTimeout(() => { $('copiar').textContent = tr('Copiar link'); }, 2000);
  };
  $('feromonio').onchange = () => app.set_view(view());
  $('reiniciar').onclick = () => { reset(); announce(tr('Simulação reiniciada.')); };
  $('mapa').onchange = (e) => {
    useMap(e.target.value);
    solo = readSolo();
    vals = profiles(pickParams(MAPS[e.target.value]?.set));
    kept.fill(null);
    clearDrawing();
    reset();
  };
  // Cada mapa pronto tem ninhos fixos: outro número de colônias volta ao mapa livre.
  $('colonias').onchange = () => {
    if ($('mapa').value) { pickMap(''); kept.fill(null); }
    setAnts($('auto').checked ? autoAnts() : Math.min(antsOf(), mostAnts()));
    reset();
  };
  $('crescimento').onchange = (e) => app.set_growth(e.target.checked);
  $('colisao').onchange = (e) => app.set_collision(e.target.checked);
  $('renasce').onchange = (e) => app.set_regrow(e.target.checked);
  $('chuva').onchange = (e) => app.set_rain(e.target.checked);
  $('soldados').onchange = (e) => app.set_soldiers(e.target.checked);
  $('formigas').addEventListener('input', () => { $('auto').checked = false; app.set_ants(antsOf()); });
  $('auto').onchange = (e) => { if (e.target.checked) { setAnts(autoAnts()); app.set_ants(antsOf()); } };

  // Ficou pesado (formigas amontoadas, bateria fraca): em Auto, segue com 20% menos, sem reiniciar. Só tira formigas:
  // com Crescimento ou depois de mortes a quantidade já é outra. Com a lupa aberta, espera.
  let heavy = createGuard();
  function lighten() {
    const total = Math.round(antsOf() * 0.8) * count();
    if (!$('auto').checked || $('crescimento').checked || lensOn() || total < LEAST) return;
    for (let c = 0; c < count(); c++) if (app.ants_of(c) * count() < total) return;
    saveFits(mode(), total);
    setAnts(autoAnts());
    app.set_ants(antsOf());
  }
  for (const el of params) el.addEventListener('input', () => setParam(el));
  addEventListener('theme', (e) => { app.set_dark(e.detail); n = 0; });
  addEventListener('camadas', () => { n = 0; });
  addEventListener('acesso', () => { app.set_cvd(prefs.cores); n = 0; });
  addEventListener('idioma', () => { showParams(); showPause(); n = 0; });

  // Barra de escala: 50 células na largura atual do mapa.
  new ResizeObserver(() => { document.querySelector('.scale i').style.width = `${50 * canvas.clientWidth / canvas.width}px`; }).observe(canvas);

  const team = (c) => {
    const ants = app.ants_of(c);
    $('v' + c).textContent = fmt(app.collected_by(c));
    // Com crescimento, duelo (onde há combate) ou mortes nos espinhos, mostra quantas formigas cada colônia tem agora.
    const counts = $('crescimento').checked || two() || ants < born;
    const name = two() ? tr(NAMES[c]) : tr('coletada');
    const guards = $('soldados').checked && two() ? ` · ${tr(app.soldiers_of(c) === 1 ? '{n} soldado' : '{n} soldados', { n: fmt(app.soldiers_of(c)) })}` : '';
    const race = !guards && two() && first[c] ? ` · ${tr('1ª entrega: tick {n}', { n: fmt(first[c]) })}` : '';
    $('s' + c).textContent = (counts ? `${name} · ${ants ? tr(ants > 1 ? '{n} formigas' : '{n} formiga', { n: fmt(ants) }) : tr('extinta')}` : name) + guards + race;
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
    $('st-legs').innerHTML = c.legs.length ? c.legs.map(([nest, f], i) => {
      const v = viaLength(routes ?? app.routes(), nest, f);
      return row(`${swatch(id[i])}${tr('reta')} <b>${fmt(dist(nest, f))}</b>`,
        v ? tr('via {n} · força {f}', { n: fmt(v.len), f: fmt(v.strength, 2) }) : tr('sem via ainda'));
    }).join('') : `<p><span>${tr('Sem percurso: pinte comida.')}</span></p>`;
  }

  // Combates: um anel se abre em volta de cada morte e some em FIGHT_MS.
  const FIGHT_MS = 700, lutas = $('lutas').getContext('2d');
  let clean = true;
  function drawFights(now) {
    marks = layers.fights ? marks.filter(([, t]) => now - t < FIGHT_MS) : [];
    if (clean && !marks.length) return;
    clean = !marks.length;
    lutas.clearRect(0, 0, 1024, 576);
    lutas.strokeStyle = lutas.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--fight');
    lutas.lineWidth = 3;
    for (const [i, t] of marks) {
      const age = (now - t) / FIGHT_MS, x = (i % 256 + 0.5) * 4, y = (Math.floor(i / 256) + 0.5) * 4;
      lutas.globalAlpha = 1 - age;
      lutas.beginPath(); lutas.arc(x, y, 3.5, 0, 7); lutas.fill();
      lutas.beginPath(); lutas.arc(x, y, still() ? 10 : 6 + 10 * age, 0, 7); lutas.stroke();
    }
    lutas.globalAlpha = 1;
  }

  // Chuva: entra e sai aos poucos. Para na pausa; com movimento reduzido fica numa imagem parada.
  const gotas = $('gotas').getContext('2d');
  let wetness = 0, clock = 0;
  function rain(dt) {
    const on = $('chuva').checked, wet = app.raining(), old = wetness;
    wetness = Math.min(1, Math.max(0, wetness + (wet ? dt : -dt) / 400));
    if (!paused && !still()) clock += dt / 1000;
    if (wetness || old) drawRain(gotas, clock, wetness, isDark() ? { ink: '#a9d8f5', shade: 'rgb(91 150 200 / 0.12)' } : { ink: '#1f6fa8', shade: 'rgb(40 80 120 / 0.2)' });
    $('aviso-chuva').hidden = !on;
    if (!on) return;
    $('aviso-chuva').classList.toggle('agora', wet);
    $('aviso-chuva').textContent = tr(wet ? 'Chovendo: para em {n} ticks' : 'Chuva em {n} ticks', { n: fmt(app.rain_change()) });
  }

  // Maquete 3D: a pintura do chão é a mesma do mapa, com as vias, os combates e a lupa por cima.
  let model = null, is3d = false, cam;
  const flat = new OffscreenCanvas(W, H), paper = new OffscreenCanvas(W * 4, H * 4);
  function drawModel() {
    flat.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(app.render_ground()), W, H), 0, 0);
    const c = paper.getContext('2d'), css = getComputedStyle(document.documentElement), color = (k) => rgb(css.getPropertyValue(k).trim()).map((v) => v / 255);
    c.imageSmoothingEnabled = false;
    for (const layer of [flat, $('vias'), $('lutas'), $('foco')]) c.drawImage(layer, 0, 0, paper.width, paper.height);
    model.draw({
      cam, paint: paper, map: app.map(), heights: app.heights(), nests: app.nests(), bodies: app.bodies(), rain: wetness, clock,
      colors: { sky: color('--row'), base: color('--dash'), food: color('--green'), rain: isDark() ? [0.66, 0.85, 0.96] : [0.12, 0.44, 0.66], ants: ['--blue', '--brown', '--teal', '--ochre'].map(color) },
    });
  }
  function show3d(on) {
    if (on && !model) {
      try { model = createModel($('maquete')); } catch (e) { $('erro').textContent = tr('Não foi possível abrir a maquete: {erro}.', { erro: e.message }); return; }
      cam = camera();
      controls($('maquete'), cam);
    }
    is3d = on;
    $('maquete').hidden = $('aviso-3d').hidden = !on;
    $('ver-3d').setAttribute('aria-pressed', on);
  }
  $('ver-3d').onclick = () => show3d(!is3d);
  document.querySelector('.brushes').addEventListener('click', () => show3d(false)); // pintar é só no 2D

  /** Avança `ticks` e lê o resultado. No modo normal é um por vez e na hora; com GPU, vários (ou nenhum, em pausa)
   *  e a leitura da placa demora: ela lê o que a tela vai usar. */
  async function advance(ticks, now) {
    // Com colisão, a formiga pode ter saído do passo que planejou para dar passagem.
    const plan = ticks === 1 && lensOn() && watched !== null && $('colisao').checked ? read(app.inspect(watched)) : null, was = app;
    app.step(ticks);
    if (app.sync) await app.sync({ fields: lensOn() || is3d || now >= n, ant: lensOn() ? watched : null, sample: is3d });
    if (app !== was) return; // reiniciada durante a leitura
    const after = plan && read(app.inspect(watched));
    if (ticks) yielded = !!after && (after.x !== plan.next[0] || after.y !== plan.next[1]);
    for (let c = 0; c < count(); c++) if (!first[c] && app.collected_by(c)) first[c] = app.tick();
    history.add(app.tick(), (c) => app.collected_by(c));
    if (layers.fights) for (const i of app.fights()) marks.push([i, now]);
  }

  async function frame(now) {
    const dt = now - (frame.t ?? now);
    // Velocidade em ticks por quadro a 60 quadros/s (pode ser fração), medida pelo relógio.
    owed = Math.min(owed + dt * 0.06 * Number($('velocidade').value), 20);
    frame.t = now;
    let ticks = Math.floor(owed);
    owed -= ticks;
    if (paused) owed = ticks = 0;
    const began = performance.now();
    if (gpu) {
      // Com muitas formigas a placa não acompanha a velocidade pedida: menos ticks por quadro, para a tela não travar.
      if (cost) ticks = Math.min(ticks, Math.max(1, Math.floor(40 / cost)));
      const start = performance.now();
      await advance(ticks, now);
      if (ticks) cost += ((performance.now() - start) / ticks - cost) * (cost ? 0.1 : 1);
    } else for (let t = 0; t < ticks; t++) advance(1, now);
    // Na maquete, o mapa plano só é preciso para a lupa, que o amplia.
    if (!is3d || lensOn()) {
      if (gpu) app.draw(); else ctx.putImageData(new ImageData(new Uint8ClampedArray(app.render()), canvas.width, canvas.height), 0, 0);
    }
    if (ticks && heavy((performance.now() - began) / ticks)) lighten();
    lens();
    drawFights(now);
    if (is3d) drawModel();
    frames++;
    if (now - last >= 1000) { fps = frames; frames = 0; last = now; }
    // Ninhos e percurso mudam devagar: recalcula a cada meio segundo (n = 0 força já).
    if (now >= n) { legend(); if ($('comparar').open) compare(); n = now + 500; }
    for (let c = 0; c < count(); c++) team(c);
    rain(dt);
    $('info').textContent = `tick ${fmt(app.tick())} · ${fps} FPS`;
    requestAnimationFrame(frame);
  }

  reset();
  if (preset.gpu) useGpu(true, preset.formigas);
  findFits('cpu', App).then(() => {
    if (gpu) return;
    if ($('auto').checked && autoAnts() < antsOf()) { setAnts(autoAnts()); app.set_ants(antsOf()); } else showOut($('formigas'));
  }, console.warn);
  requestAnimationFrame(frame);
}
