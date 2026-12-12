// Sobreimpressão do mapa: ninhos (triângulo de largada) e aglomerados de comida (círculos de controle).
// Lê o mapa de App.map(): 0 vazio, 1 parede, 2 ninho, 3+n comida.
export const W = 256, H = 144;

// Componentes conectados (4-vizinhos) das células que passam no teste; devolve centro e raio de cada um.
function blobs(map, test, min) {
  const seen = new Uint8Array(map.length), out = [];
  for (let s = 0; s < map.length; s++) {
    if (seen[s] || !test(map[s])) continue;
    const stack = [s];
    seen[s] = 1;
    let n = 0, sx = 0, sy = 0, x0 = W, x1 = 0, y0 = H, y1 = 0;
    while (stack.length) {
      const i = stack.pop(), x = i % W, y = (i - x) / W;
      n++; sx += x; sy += y;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const j of [x > 0 && i - 1, x < W - 1 && i + 1, y > 0 && i - W, y < H - 1 && i + W]) {
        if (j !== false && !seen[j] && test(map[j])) { seen[j] = 1; stack.push(j); }
      }
    }
    if (n >= min) out.push({ x: sx / n + 0.5, y: sy / n + 0.5, r: Math.max(x1 - x0, y1 - y0) / 2 + 3, n });
  }
  return out;
}

export function course(map) {
  const nests = blobs(map, (v) => v === 2, 1).sort((a, b) => a.x - b.x);
  // ponytail: comida só conta em aglomerados de 3+ células, para grãos soltos não virarem controles.
  const foods = blobs(map, (v) => v >= 3, 3).sort((a, b) => a.x - b.x || a.y - b.y);
  // Cada ninho liga ao controle mais próximo.
  const legs = foods.length ? nests.map((n) => [n, foods.reduce((a, b) => (Math.hypot(b.x - n.x, b.y - n.y) < Math.hypot(a.x - n.x, a.y - n.y) ? b : a))]) : [];
  return { nests, foods, legs };
}

// SVG da sobreimpressão no sistema de coordenadas do mapa (viewBox 0 0 256 144).
// `show` liga/desliga cada camada (ninhos, controles de comida, percurso).
export function overprint({ nests, foods, legs }, show = { nests: true, foods: true, legs: true }) {
  const f = (v) => v.toFixed(1);
  const tri = (n) => `<path d="M${f(n.x)} ${f(n.y - 6.5)}l6 10.4h-12z"/>`;
  const leg = ([n, c]) => {
    const dx = c.x - n.x, dy = c.y - n.y, d = Math.hypot(dx, dy);
    if (d <= c.r + 7) return '';
    const ux = dx / d, uy = dy / d;
    return `<path d="M${f(n.x + ux * 7)} ${f(n.y + uy * 7)}L${f(c.x - ux * c.r)} ${f(c.y - uy * c.r)}"/>`;
  };
  return (show.nests ? nests.map(tri).join('') : '') + (show.legs ? legs.map(leg).join('') : '')
    + (!show.foods ? '' : foods.map((c, i) => `<circle cx="${f(c.x)}" cy="${f(c.y)}" r="${f(c.r)}"/><text x="${f(c.x + c.r * 0.75 + 2)}" y="${f(c.y - c.r * 0.75)}">${i + 1}</text>`).join(''));
}
