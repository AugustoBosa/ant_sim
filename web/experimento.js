// Painel "Experimento": compara as configurações A e B no mapa da tela, com várias seeds.
const $ = (id) => document.getElementById(id);
const SWATCH = ['var(--blue)', 'var(--brown)']; // as cores dos ninhos azul e laranja (DESIGN.md)
let redraw = () => {}; // redesenha o último gráfico quando o tema muda
if (typeof addEventListener === 'function') addEventListener('theme', () => redraw());
const NAMES = ['A', 'B'];
export const EVERY = 50;
const fmt = (n, d = 0) => n.toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: d });

// Os campos de cada configuração reaproveitam os controles da tela (rótulo, faixa e passo).
function fields() {
  const ants = $('formigas');
  return [
    { key: 'ants', label: 'Formigas', el: ants },
    ...[...document.querySelectorAll('[data-param]')].map((el) => ({
      key: el.dataset.param,
      label: document.querySelector(`label[for="${el.id}"]`).textContent.trim(),
      el,
    })),
  ];
}

export function setup(sim) {
  const list = fields();
  const forms = NAMES.map((name, i) => {
    const box = document.createElement('fieldset');
    box.innerHTML = `<legend><i style="background:${SWATCH[i]}"></i>Configuração ${name}</legend>`;
    const inputs = {};
    for (const f of list) {
      const label = document.createElement('label');
      label.textContent = f.label;
      label.htmlFor = `cfg-${name}-${f.key}`;
      const input = document.createElement('input');
      Object.assign(input, { id: label.htmlFor, type: 'number', min: f.el.min, max: f.el.max, step: f.el.step || 1, value: f.el.value });
      box.append(label, input);
      inputs[f.key] = input;
    }
    const copy = document.createElement('button');
    copy.textContent = 'Copiar valores da simulação';
    copy.onclick = () => { for (const f of list) inputs[f.key].value = f.el.value; };
    box.append(copy);
    $('configs').append(box);
    return inputs;
  });
  forms[1].noise.value = '0.6'; // B começa diferente de A, para o primeiro clique já comparar algo

  const clamp = (input) => {
    const v = Math.min(Math.max(Number(input.value) || 0, Number(input.min)), Number(input.max));
    input.value = v;
    return v;
  };

  let worker;
  $('rodar').onclick = () => {
    const configs = forms.map((inputs) => {
      const params = {};
      for (const f of list) if (f.key !== 'ants') params[f.key] = clamp(inputs[f.key]);
      return { ants: clamp(inputs.ants), params };
    });
    const duel = $('modo').value === 'duelo';
    const growth = $('exp-crescimento').checked;
    const seeds = clamp($('seeds'));
    const ticks = clamp($('ticks'));
    $('rodar').disabled = true;
    $('exp-erro').textContent = '';
    $('progresso').textContent = 'iniciando…';
    const t0 = performance.now();

    worker ??= new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    const fail = (message) => {
      $('exp-erro').textContent = `O experimento falhou: ${message}`;
      $('progresso').textContent = '';
      $('rodar').disabled = false;
      worker.terminate();
      worker = undefined;
    };
    worker.onerror = (e) => fail(e.message || 'não foi possível iniciar o worker');
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') $('progresso').textContent = `run ${data.done} de ${data.total}`;
      if (data.type === 'error') fail(data.message);
      if (data.type === 'done') {
        const what = duel ? `${seeds} duelos` : `${seeds} seeds × 2 configurações`;
        $('progresso').textContent = `${what} em ${fmt((performance.now() - t0) / 1000, 1)} s`;
        $('rodar').disabled = false;
        show(data.curves.map((runs) => stats(runs, food)), ticks, food, duel && wins(data.curves), growth && data.ants);
      }
    };
    const map = sim.map();
    const food = map.reduce((sum, v) => sum + (v >= 3 ? v - 3 : 0), 0);
    worker.postMessage({ map, configs, seeds, ticks, every: EVERY, duel, growth });
  };
}

// Vitórias por seed no duelo, pela coleta final de cada colônia.
export function wins([a, b]) {
  const w = { a: 0, b: 0, tie: 0, n: a.length };
  a.forEach((run, s) => {
    const d = run.at(-1) - b[s].at(-1);
    if (d > 0) w.a++; else if (d < 0) w.b++; else w.tie++;
  });
  return w;
}

// Média, mínimo e máximo por amostra, entre as seeds; desvio padrão do valor final.
export function stats(runs, food) {
  const n = runs[0].length;
  const at = (i) => runs.map((r) => r[i]);
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const final = at(n - 1);
  const m = mean(final);
  // Tick em que cada run coletou metade da comida do mapa; mede velocidade mesmo quando a comida acaba.
  const half = runs.map((r) => r.findIndex((v) => food > 0 && v >= food / 2)).filter((i) => i >= 0).map((i) => (i + 1) * EVERY);
  return {
    half: { mean: half.length ? mean(half) : null, reached: half.length, runs: runs.length },
    exhausted: final.filter((v) => v >= food).length,
    mean: Array.from({ length: n }, (_, i) => mean(at(i))),
    min: Array.from({ length: n }, (_, i) => Math.min(...at(i))),
    max: Array.from({ length: n }, (_, i) => Math.max(...at(i))),
    final: { mean: m, sd: Math.sqrt(mean(final.map((x) => (x - m) ** 2))), min: Math.min(...final), max: Math.max(...final) },
  };
}

function show(series, ticks, food, duel, ants) {
  // Com crescimento, o tamanho final das colônias também conta a história.
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const size = ants ? ` Formigas no fim (média): A ${fmt(mean(ants[0]))}, B ${fmt(mean(ants[1]))}.` : '';
  $('resultado').hidden = false;
  $('vazio').hidden = true;
  const rows = series.map((s, i) =>
    `<tr><th scope="row"><i class="sw" style="background:${SWATCH[i]}"></i> ${NAMES[i]}</th>` +
    `<td>${fmt(s.final.mean, 1)}</td><td>${fmt(s.final.sd, 1)}</td><td>${fmt(s.final.min)}</td><td>${fmt(s.final.max)}</td>` +
    `<td>${s.half.mean == null ? '—' : fmt(s.half.mean)}${s.half.reached < s.half.runs ? ` <small>(${s.half.reached} de ${s.half.runs} runs)</small>` : ''}</td></tr>`).join('');
  $('tabela').innerHTML = `<thead><tr><th></th><th>Coletada (média)</th><th>Desvio padrão</th><th>Mínimo</th><th>Máximo</th><th>Tick até metade da comida</th></tr></thead><tbody>${rows}</tbody>`;
  const [a, b] = series.map((s) => s.final.mean);
  const [ha, hb] = series.map((s) => s.half.mean);
  const speed = ha && hb ? ` A metade da comida foi coletada no tick ${fmt(ha)} por A e ${fmt(hb)} por B.` : '';
  const out = series.reduce((sum, s) => sum + s.exhausted, 0);
  const warn = out ? ` Atenção: a comida do mapa (${fmt(food)}) acabou em ${out} dos ${series.length * series[0].half.runs} runs, então o total final pouco distingue A de B; compare a velocidade.` : '';
  if (duel && food) {
    const tie = duel.tie ? `, empate em ${duel.tie}` : '';
    $('resumo').textContent = `Duelo no mesmo mapa (A no ninho da esquerda, B no da direita): A venceu ${duel.a} e B venceu ${duel.b} de ${duel.n} seeds${tie}. ` +
      `Coleta média ao fim de ${fmt(ticks)} ticks: A ${fmt(a, 1)}, B ${fmt(b, 1)}.` + size;
    return draw(series);
  }
  $('resumo').textContent = (food === 0
    ? 'O mapa não tem comida: pinte comida na tela antes de rodar.'
    : a === 0
    ? 'A não coletou nada; não dá para calcular a diferença percentual.'
    : `B coletou ${fmt(Math.abs(b / a - 1) * 100, 1)}% ${b >= a ? 'mais' : 'menos'} que A, em média, ao fim de ${fmt(ticks)} ticks.`) + (food ? speed + warn + size : '');
  draw(series);
}

function draw(series) {
  redraw = () => draw(series);
  // Cores do tema atual, lidas dos tokens CSS.
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const COLORS = [css('--blue'), css('--brown')];
  const INK = { grid: css('--row'), text: css('--ink-2'), label: css('--ink'), paper: css('--paper'), font: '600 13px "Barlow Condensed", sans-serif' };
  const canvas = $('grafico');
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth, H = canvas.clientHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const pad = { l: 56, r: 28, t: 12, b: 36 };
  const n = series[0].mean.length;
  const top = niceMax(Math.max(1, ...series.flatMap((s) => s.max)));
  const x = (i) => pad.l + (i + 1) / n * (W - pad.l - pad.r); // amostra i = tick (i+1)·EVERY
  const x0 = pad.l;
  const y = (v) => H - pad.b - v / top * (H - pad.t - pad.b);

  function frame(hover) {
    ctx.clearRect(0, 0, W, H);
    ctx.font = INK.font;
    ctx.fillStyle = INK.text;
    ctx.strokeStyle = INK.grid;
    ctx.lineWidth = 1;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let k = 0; k <= 4; k++) {
      const v = top * k / 4;
      ctx.beginPath(); ctx.moveTo(pad.l, y(v)); ctx.lineTo(W - pad.r, y(v)); ctx.stroke();
      ctx.fillText(fmt(v), pad.l - 8, y(v));
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let k = 0; k <= 4; k++) {
      const px = x0 + k / 4 * (W - pad.l - pad.r);
      ctx.fillText(fmt(Math.round(k / 4 * n * EVERY)), px, H - pad.b + 8);
    }
    ctx.fillText('tick', (W + pad.l - pad.r) / 2, H - 16);

    series.forEach((s, i) => {
      ctx.fillStyle = COLORS[i] + '30'; // faixa mín–máx entre as seeds
      ctx.beginPath();
      ctx.moveTo(x0, y(0));
      s.max.forEach((v, j) => ctx.lineTo(x(j), y(v)));
      for (let j = n - 1; j >= 0; j--) ctx.lineTo(x(j), y(s.min[j]));
      ctx.lineTo(x0, y(0));
      ctx.fill();
    });
    series.forEach((s, i) => {
      ctx.strokeStyle = COLORS[i];
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, y(0));
      s.mean.forEach((v, j) => ctx.lineTo(x(j), y(v)));
      ctx.stroke();
    });

    // Rótulo direto no fim de cada linha, afastando os dois se ficarem colados.
    const ends = series.map((s) => y(s.mean[n - 1]));
    if (Math.abs(ends[0] - ends[1]) < 14) {
      const mid = (ends[0] + ends[1]) / 2, up = ends[0] <= ends[1] ? -7 : 7;
      ends[0] = mid + up;
      ends[1] = mid - up;
    }
    ctx.fillStyle = INK.label;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ends.forEach((py, i) => ctx.fillText(NAMES[i], x(n - 1) + 6, py));

    if (hover != null) {
      ctx.strokeStyle = INK.text;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x(hover), pad.t); ctx.lineTo(x(hover), H - pad.b); ctx.stroke();
      series.forEach((s, i) => {
        ctx.fillStyle = COLORS[i];
        ctx.strokeStyle = INK.paper;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x(hover), y(s.mean[hover]), 4, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
      });
    }
  }

  frame(null);
  const tip = $('dica');
  canvas.onpointermove = (e) => {
    const box = canvas.getBoundingClientRect();
    const px = e.clientX - box.left;
    const i = Math.round((px - pad.l) / (W - pad.l - pad.r) * n) - 1;
    if (i < 0 || i >= n) { canvas.onpointerleave(); return; }
    frame(i);
    tip.hidden = false;
    tip.innerHTML = `<strong>tick ${fmt((i + 1) * EVERY)}</strong>` + series.map((s, k) =>
      `<div><i class="sw" style="background:${SWATCH[k]}"></i> ${NAMES[k]}: ${fmt(s.mean[i], 1)} <small>(${fmt(s.min[i])}–${fmt(s.max[i])})</small></div>`).join('');
    const left = Math.min(x(i) + 12, W - tip.offsetWidth);
    tip.style.left = `${left}px`;
    tip.style.top = `${pad.t}px`;
  };
  canvas.onpointerleave = () => { frame(null); tip.hidden = true; };
}

export function niceMax(v) {
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 1.2, 1.6, 2, 2.4, 3.2, 4, 5, 6, 8, 10].map((m) => m * p).find((m) => m >= v); // todos divisíveis em 4 marcas redondas
}
