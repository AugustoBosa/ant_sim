// Gráfico da coleta: comida entregue ao longo do tempo, uma linha por colônia.
import { tr } from './idioma.js';

const EVERY = 50, MAX = 400; // um ponto a cada 50 ticks; cheio, joga fora um sim e um não e dobra o intervalo

/** Histórico de tamanho limitado: por mais que a simulação rode, são no máximo 400 pontos. */
export function createHistory(colonies) {
  const lines = Array.from({ length: colonies }, () => [0]);
  let every = EVERY;
  return {
    lines,
    get every() { return every; },
    /** Chamar a cada tick (com GPU, a cada poucos); `of(c)` é o total entregue pela colônia. */
    add(tick, of) {
      if (tick < lines[0].length * every) return;
      lines.forEach((l, c) => l.push(of(c)));
      if (lines[0].length <= MAX) return;
      every *= 2;
      lines.forEach((l) => l.splice(0, l.length, ...l.filter((_, i) => i % 2 === 0)));
    },
  };
}

/** Menor valor "redondo" (1, 2 ou 5 × 10ⁿ) que divide `max` em até 4 partes. */
export function step(max) {
  const p = 10 ** Math.floor(Math.log10(Math.max(max, 4) / 4));
  return [1, 2, 5, 10].map((k) => k * p).find((s) => max / s <= 4);
}

/** Afasta rótulos que ficariam um sobre o outro, sem mudar a ordem. */
export function spread(ys, gap, max) {
  const order = ys.map((y, i) => [y, i]).sort((a, b) => a[0] - b[0]);
  for (let k = 1; k < order.length; k++) order[k][0] = Math.max(order[k][0], order[k - 1][0] + gap);
  const over = Math.max(0, order.at(-1)[0] - max);
  for (let k = order.length - 1, top = max; over && k >= 0; k--, top -= gap) order[k][0] = Math.min(order[k][0], top);
  const out = [];
  for (const [y, i] of order) out[i] = y;
  return out;
}

const L = 44, R = 78, T = 10, B = 24, HEIGHT = 170;

/** SVG das colônias `on`. `at` é o ponto sob o mouse (índice) ou null. */
export function chart({ lines, every }, on, { width, names, color, fmt, at }) {
  const n = lines[0].length, last = Math.max(n - 1, 1), max = Math.max(4, ...on.map((c) => lines[c].at(-1)));
  const x = (i) => L + (width - L - R) * i / last, y = (v) => HEIGHT - B - (HEIGHT - T - B) * v / max;
  const s = step(max), t = step(last * every), ends = spread(on.map((c) => y(lines[c].at(-1))), 15, HEIGHT - B);
  let g = '';
  for (let v = 0; v <= max; v += s) g += `<line class="grade" x1="${L}" x2="${width - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
  for (let v = 0; v <= last * every; v += t) g += `<text x="${x(v / every)}" y="${HEIGHT - 6}" text-anchor="middle">${fmt(v)}</text>`;
  on.forEach((c, k) => {
    g += `<polyline points="${lines[c].map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}" style="stroke:${color(c)}"/>`
      + `<circle cx="${x(n - 1)}" cy="${y(lines[c].at(-1))}" r="4" style="fill:${color(c)}"/><text class="nome" x="${x(n - 1) + 9}" y="${ends[k] + 4}">${names[c]}</text>`;
  });
  if (at !== null) {
    g += `<line class="mira" x1="${x(at)}" x2="${x(at)}" y1="${T}" y2="${HEIGHT - B}"/>`;
    for (const c of on) g += `<circle cx="${x(at)}" cy="${y(lines[c][at])}" r="4" style="fill:${color(c)}"/>`;
  }
  return `<svg viewBox="0 0 ${width} ${HEIGHT}" width="${width}" height="${HEIGHT}" role="img" aria-label="${tr('Comida entregue ao longo dos ticks')}: ${on.map((c) => `${names[c]} ${fmt(lines[c].at(-1))}`).join(', ')}">${g}</svg>`;
}

/** Índice do ponto mais perto da posição `px` do mouse. */
export const pointAt = ({ lines }, px, width) => {
  const last = lines[0].length - 1;
  return Math.min(last, Math.max(0, Math.round((px - L) / (width - L - R) * last)));
};
