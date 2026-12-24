// Mapas prontos do simulador (?mapa=ponte). Desenho puro: o mesmo id dá sempre o mesmo mapa.
export const W = 256, H = 144;
const MUD = 1, SAND = 2, GRASS = 3, THORNS = 4, DOWN = 6; // tipos de chão (5 a 8 é correnteza: direita, baixo, esquerda e cima), no formato de App.set_ground
const EMPTY = 0, WALL = 1, FOOD = 23; // formato de App.set_map: 3 + unidades por célula (20, como o pincel)

/** Retângulo com as duas pontas incluídas. */
const rect = (m, x0, y0, x1, y1, v = WALL) => {
  for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) m[y * W + x] = v;
};
const disc = (m, cx, cy, r, v = FOOD) => {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) m[(cy + y) * W + cx + x] = v;
};

/** Relevo a partir de `f(x, y)`, em células de altura, no formato de App.set_heights (1/8 de célula). */
const land = (m, f) => { for (let i = 0; i < W * H; i++) m[i] = Math.max(0, Math.min(200, Math.round(8 * f(i % W, Math.floor(i / W))))); };
/** Morro arredondado: 1 no centro, 0 a partir da distância `r`. */
const bump = (d, r) => (d < r ? (1 + Math.cos(Math.PI * d / r)) / 2 : 0);

/** Sorteio com seed fixa: inteiro de 0 a n - 1. */
const lcg = (seed) => (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor((seed >>> 8) / 2 ** 24 * n); };

/** Labirinto por busca em profundidade entre `n` salas; `near(c)` dá as vizinhas. Devolve os pares que
 *  ficam com parede; `loops` paredes a menos criam caminhos alternativos. */
function carve(n, near, seed, loops) {
  const rnd = lcg(seed), key = (a, b) => `${Math.min(a, b)},${Math.max(a, b)}`;
  const open = new Set(), seen = new Set([0]), path = [0];
  while (path.length) {
    const c = path.at(-1), next = near(c).filter((d) => !seen.has(d));
    if (!next.length) { path.pop(); continue; }
    const d = next[rnd(next.length)];
    open.add(key(c, d));
    seen.add(d);
    path.push(d);
  }
  const shut = [];
  for (let c = 0; c < n; c++) for (const d of near(c)) if (d > c && !open.has(key(c, d))) shut.push([c, d]);
  for (let i = 0; i < loops; i++) shut.splice(rnd(shut.length), 1);
  return shut;
}

/** Labirinto de corredores retos, no canto w × h. */
function maze(m, cols, rows, seed, loops, w = W, h = H) {
  const near = (c) => {
    const x = c % cols, y = (c - x) / cols;
    return [x > 0 && c - 1, x < cols - 1 && c + 1, y > 0 && c - cols, y < rows - 1 && c + cols].filter((v) => v !== false);
  };
  const px = (x) => Math.round(x * w / cols), py = (y) => Math.round(y * h / rows);
  for (const [c, d] of carve(cols * rows, near, seed, loops)) {
    const x = c % cols, y = (c - x) / cols;
    if (d === c + 1) rect(m, px(x + 1) - 2, py(y) - 2, px(x + 1) + 1, py(y + 1) + 1);
    else rect(m, px(x) - 2, py(y + 1) - 2, px(x + 1) + 1, py(y + 1) + 1);
  }
}

/** Labirinto de anéis no centro do mapa, com `counts[r]` salas no anel r e uma saída de cada lado. */
function rings(m, step, counts, seed, loops) {
  const first = counts.map((_, r) => counts.slice(0, r).reduce((a, b) => a + b, 0)), n = first.at(-1) + counts.at(-1);
  const room = (r, turn) => first[r] + Math.floor((turn + 1) % 1 * counts[r]); // turn: volta de 0 a 1
  const near = Array.from({ length: n }, () => new Set());
  const link = (a, b) => { if (a !== b) { near[a].add(b); near[b].add(a); } };
  counts.forEach((k, r) => { for (let s = 0; s < k; s++) { link(room(r, (s + 0.5) / k), room(r, (s + 1.5) / k)); if (r) link(room(r, (s + 0.5) / k), room(r - 1, (s + 0.5) / k)); } });
  const shut = new Set(carve(n, (c) => [...near[c]].sort((a, b) => a - b), seed, loops).flatMap(([a, b]) => [`${a},${b}`, `${b},${a}`]));
  const R = step * counts.length;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = x - W / 2, dy = y - H / 2, d = Math.hypot(dx, dy), turn = Math.atan2(dy, dx) / (2 * Math.PI) + 1;
    if (d > R + 2) continue;
    if (d > R - 2) { if (Math.abs(dy) > 9) m[y * W + x] = WALL; continue; }
    const r = Math.floor(d / step), here = room(r, turn), side = 2 / (2 * Math.PI * Math.max(d, 1));
    const touch = [[r, turn - side], [r, turn + side], [Math.max(0, Math.floor((d - 2) / step)), turn], [Math.floor((d + 2) / step), turn]];
    if (touch.some(([q, t]) => shut.has(`${here},${room(q, t)}`))) m[y * W + x] = WALL;
  }
}

/** Caverna: ruído alisado por vizinhança (autômato celular), com clareiras em `spots`. O que não se alcança vira rocha. */
function cave(m, seed, fill, spots) {
  const S = 4, w = W / S, h = H / S, rnd = lcg(seed);
  let g = Array.from({ length: w * h }, () => (rnd(100) < fill ? 1 : 0));
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 1 : g[y * w + x]);
  const around = (i) => { let n = 0; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) n += at(i % w + x, Math.floor(i / w) + y); return n; };
  for (let k = 0; k < 4; k++) g = g.map((_, i) => (around(i) > 4 ? 1 : 0));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const fx = (x + 0.5) / S - 0.5, fy = (y + 0.5) / S - 0.5, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    if ((at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v >= 0.5) m[y * W + x] = WALL;
  }
  for (const [x, y] of spots) disc(m, x, y, 11, EMPTY);
  const seen = new Set([spots[0][1] * W + spots[0][0]]);
  for (const i of seen) for (const j of [i % W && i - 1, (i + 1) % W && i + 1, i - W, i + W]) if (j > 0 && j < W * H && m[j] !== WALL) seen.add(j);
  for (let i = 0; i < W * H; i++) if (!seen.has(i)) m[i] = WALL;
}

/** Formigueiro: câmaras [x, y] ligadas por túneis curvos [de, para, curva em x, curva em y], cavados na terra. */
function nestbox(m, rooms, tunnels) {
  m.fill(WALL);
  for (const [a, b, bx, by] of tunnels) for (let i = 0; i <= 100; i++) {
    const t = i / 100, k = 4 * t * (1 - t);
    disc(m, Math.round(rooms[a][0] * (1 - t) + rooms[b][0] * t + bx * k), Math.round(rooms[a][1] * (1 - t) + rooms[b][1] * t + by * k), 4, EMPTY);
  }
  for (const [x, y] of rooms) for (const dx of [-5, 0, 5]) disc(m, x + dx, y, 9, EMPTY);
}

/** Copia o quarto de cima à esquerda para os outros três, espelhado. */
const mirror4 = (m) => {
  for (let y = 0; y < H / 2; y++) for (let x = 0; x < W / 2; x++) {
    const v = m[y * W + x];
    for (const i of [y * W + W - 1 - x, (H - 1 - y) * W + x, (H - 1 - y) * W + W - 1 - x]) m[i] = v;
  }
};

// Os valores padrão, para um mapa em que as colônias não devem ter perfis diferentes.
const EQUAL = { evaporation: 0.995, deposit: 0.005, sensor_angle: 0.6, sensor_dist: 5, turn: 0.35, noise: 0.15, drift: 0.06 };
// Trilha que dura e formiga que quase não vagueia: sem isto, a trilha dos caminhos longos evapora antes de firmar.
const LONG = { formigas: 1500, evaporation: 0.999, deposit: 0.002, turn: 0.5, noise: 0.05 };

/** Dois corredores iguais, em cima e embaixo de um bloco, levam à comida. */
const twoWays = (m) => {
  rect(m, 60, 0, 195, 143);
  for (const [x0, y0, x1, y1] of [[60, 30, 195, 47], [60, 96, 195, 113], [60, 30, 77, 113], [178, 30, 195, 113]]) rect(m, x0, y0, x1, y1, EMPTY);
  disc(m, 222, 72, 11);
};

// nests: um por colônia. set: controles que fogem do padrão. ground: desenho do chão (lama, areia...), numa camada à parte.
export const MAPS = {
  ponte: {
    name: 'Ponte dupla', nests: [[28, 72]], set: { formigas: 1500 },
    hint: 'Um caminho curto e um longo levam à mesma comida. No começo elas usam os dois; veja a trilha se concentrar no curto.',
    draw(m) {
      rect(m, 70, 0, 185, 143);
      rect(m, 70, 50, 185, 67, EMPTY);
      rect(m, 70, 50, 87, 136, EMPTY);
      rect(m, 168, 50, 185, 136, EMPTY);
      rect(m, 70, 119, 185, 136, EMPTY);
      disc(m, 212, 72, 8);
    },
  },
  labirinto: {
    name: 'Labirinto simples', nests: [[26, 24]], set: { formigas: 1500 },
    hint: 'As primeiras formigas acham a comida por acaso. Depois a trilha firma e as outras seguem direto pelos corredores.',
    draw(m) { maze(m, 5, 3, 7, 1); disc(m, 230, 120, 8); },
  },
  'labirinto-dificil': {
    name: 'Labirinto difícil', nests: [[16, 18]], set: { formigas: 1500 },
    hint: 'Mais corredores e becos: a primeira entrega demora, e a trilha leva mais tempo para firmar.',
    draw(m) { maze(m, 8, 4, 7, 3); disc(m, 240, 126, 8); },
  },
  'labirinto-gigante': {
    name: 'Labirinto gigante', nests: [[8, 8]], set: LONG,
    hint: 'Labirinto de 16 × 9, com becos e voltas. A primeira entrega demora mais de mil ticks: use 5× ou 10×.',
    draw(m) { maze(m, 16, 9, 5, 24); disc(m, 248, 136, 6); },
  },
  'labirinto-circular': {
    name: 'Labirinto circular', nests: [[128, 72]], set: LONG,
    hint: 'Comida dos dois lados. A trilha se firma em um só, e o outro fica intocado mesmo depois que o primeiro acaba.',
    draw(m) { rings(m, 14, [1, 6, 12, 12, 24], 3, 4); disc(m, 20, 72, 7); disc(m, 235, 72, 7); },
  },
  caverna: {
    name: 'Caverna', nests: [[22, 24]], set: LONG,
    hint: 'Galerias irregulares, sem corredor reto: a volta é bem maior que a distância até a comida.',
    draw(m) { cave(m, 26, 47, [[22, 24], [230, 118]]); disc(m, 230, 118, 7); },
  },
  formigueiro: {
    name: 'Formigueiro', nests: [[128, 16]], set: { ...LONG, evaporation: 0.997, deposit: 0.004, noise: 0.1 },
    hint: 'Câmaras ligadas por túneis, com quatro montes de comida. Quando um acaba, veja quanto a colônia demora a achar o próximo.',
    draw(m) {
      nestbox(m, [[128, 16], [42, 40], [92, 46], [164, 46], [214, 40], [20, 74], [66, 80], [128, 76], [190, 80], [235, 74], [44, 106], [100, 108], [156, 108], [212, 106], [72, 130], [128, 130], [184, 130], [236, 130]],
        [[0, 1, 0, -8], [0, 4, 0, -8], [0, 7, 8, 0], [1, 2, 0, 5], [3, 4, 0, 5], [1, 5, -4, 0], [4, 9, 4, 0], [2, 6, 4, 0], [3, 8, -4, 0], [5, 10, 0, 5], [6, 11, 0, -4], [7, 12, 5, 0], [9, 13, 0, 5], [10, 14, 0, 4], [11, 15, 0, 4], [12, 16, 0, -4], [13, 17, 4, 0], [8, 12, 0, 4], [10, 11, 0, 5], [12, 13, 0, 5]]);
      disc(m, 20, 74, 4);
      disc(m, 128, 130, 5);
      disc(m, 72, 130, 5);
      disc(m, 236, 130, 7);
    },
  },
  espiral: {
    name: 'Espiral', nests: [[138, 66]], set: { formigas: 1500 },
    hint: 'Ninho no centro. O rumo reto de volta dá na parede: quem traz comida depende da trilha. É o mapa mais lento; aumente a velocidade.',
    draw(m) {
      rect(m, 100, 44, 104, 100);
      rect(m, 100, 96, 180, 100);
      rect(m, 176, 14, 180, 100);
      rect(m, 70, 14, 180, 18);
      rect(m, 70, 14, 74, 130);
      rect(m, 70, 126, 196, 130);
      disc(m, 224, 66, 8);
    },
  },
  beco: {
    name: 'Beco sem saída', nests: [[60, 72]],
    hint: 'Um muro em U fecha o caminho reto até a comida. Veja a trilha contornar o muro.',
    draw(m) {
      rect(m, 150, 30, 156, 114);
      rect(m, 100, 30, 156, 36);
      rect(m, 100, 108, 156, 114);
      disc(m, 200, 72, 8);
    },
  },
  pilares: {
    name: 'Pilares', nests: [[24, 72]],
    hint: 'Muitos obstáculos pequenos e várias rotas possíveis. Veja quais viram trilha.',
    draw(m) {
      for (let y = 0; y < 6; y++) for (let x = 0; x < 8; x++) disc(m, 56 + x * 22, 12 + y * 22 + (x % 2) * 10, 5, WALL);
      disc(m, 238, 72, 8);
    },
  },
  salas: {
    name: 'Salas e portas', nests: [[30, 30]],
    hint: 'Seis salas ligadas por portas e dois montes de comida. O do meio acaba primeiro; veja a colônia chegar ao mais distante.',
    draw(m) {
      for (const x of [84, 170]) rect(m, x - 2, 0, x + 2, 143);
      rect(m, 0, 70, 255, 74);
      for (const x of [84, 170]) for (const y of [36, 108]) rect(m, x - 2, y - 8, x + 2, y + 8, EMPTY);
      for (const x of [42, 127, 213]) rect(m, x - 8, 70, x + 8, 74, EMPTY);
      disc(m, 226, 116, 8);
      disc(m, 128, 112, 5);
    },
  },
  'perto-longe': {
    name: 'Perto e longe', nests: [[128, 72]],
    hint: 'Um monte pequeno perto e um grande longe. O de perto acaba logo; veja a colônia passar para o outro.',
    draw(m) { disc(m, 170, 72, 5); disc(m, 20, 72, 10); },
  },
  atalho: {
    name: 'Atalho de lama', nests: [[28, 72]], set: { formigas: 1500 },
    hint: 'O caminho curto tem lama, que atrasa a formiga três vezes; o longo é seco. Veja por qual a trilha se firma.',
    draw(m) {
      rect(m, 70, 0, 185, 143);
      rect(m, 70, 50, 185, 67, EMPTY);
      rect(m, 70, 50, 87, 124, EMPTY);
      rect(m, 168, 50, 185, 124, EMPTY);
      rect(m, 70, 107, 185, 124, EMPTY);
      disc(m, 212, 72, 8);
    },
    ground(m) { rect(m, 88, 50, 167, 67, MUD); },
  },
  areia: {
    name: 'Corredor de areia', nests: [[34, 72]], set: { formigas: 1500 },
    hint: 'Dois caminhos iguais, o de cima com areia, onde o cheiro some mais depressa. Veja a trilha se firmar embaixo.',
    draw: twoWays,
    ground(m) { rect(m, 78, 30, 177, 47, SAND); },
  },
  mato: {
    name: 'Comida no mato', nests: [[128, 72]],
    hint: 'Dois montes iguais, à mesma distância. No mato o sensor alcança a metade; veja o monte do campo aberto acabar primeiro.',
    draw(m) { disc(m, 33, 72, 8); disc(m, 223, 72, 8); },
    ground(m) { rect(m, 0, 0, 115, 143, GRASS); },
  },
  espinhos: {
    name: 'Corredor de espinhos', nests: [[34, 72]], set: { formigas: 1500 },
    hint: 'Dois caminhos iguais, o de cima com espinhos. A colônia perde formigas ali e passa a trazer a comida por baixo.',
    draw: twoWays,
    ground(m) { rect(m, 78, 30, 177, 47, THORNS); },
  },
  correnteza: {
    name: 'Rio com correnteza', nests: [[40, 72]],
    hint: 'A água empurra quem atravessa para baixo. Veja a trilha descer com o rio em vez de seguir a linha reta.',
    draw(m) { disc(m, 216, 72, 11); },
    ground(m) { rect(m, 104, 0, 151, 143, DOWN); },
  },
  serra: {
    name: 'Serra com passagem', nests: [[34, 72]], set: { formigas: 1500 },
    hint: 'Subir é lento e descer é rápido. A serra só é baixa num ponto; veja a trilha se firmar por essa passagem.',
    draw(m) { disc(m, 222, 72, 9); },
    relief(m) { land(m, (x, y) => (18 + 3 * Math.sin(y / 9)) * bump(Math.abs(x - 128 - 6 * Math.sin(y / 17)), 34) * (1 - bump(Math.abs(y - 100), 30))); },
  },
  corrida: {
    name: 'Corrida', nests: [[24, 36], [24, 107]],
    hint: 'Duas pistas iguais e separadas: só o jeito de cada colônia decide. Clique numa delas, mude o perfil, reinicie e compare.',
    draw(m) {
      rect(m, 0, 69, 255, 74);
      for (const [x, a, b] of [[90, 0, 40], [165, 28, 68]]) {
        rect(m, x - 3, a, x + 2, b);
        rect(m, x - 3, 143 - b, x + 2, 143 - a);
      }
      disc(m, 226, 34, 7);
      disc(m, 226, 109, 7);
    },
  },
  'corrida-labirinto': {
    name: 'Corrida no labirinto', nests: [[13, 12], [242, 12], [13, 131], [242, 131]], set: { formigas: 800 },
    hint: 'Quatro labirintos iguais, espelhados e fechados, um para cada colônia. Veja qual perfil entrega primeiro e qual leva mais.',
    draw(m) {
      maze(m, 5, 3, 7, 1, 128, 72);
      disc(m, 112, 56, 5);
      mirror4(m);
      rect(m, 126, 0, 129, 143);
      rect(m, 0, 70, 255, 73);
    },
  },
  arena: {
    name: 'Arena no labirinto', nests: [[9, 9], [246, 9], [9, 134], [246, 134]], set: { formigas: 800, aggression: 0.3 },
    hint: 'Quatro cantos iguais de um labirinto só, com a comida no centro. Veja quem chega antes e quem domina o meio.',
    draw(m) {
      maze(m, 7, 4, 11, 4, 128, 72);
      mirror4(m);
      rect(m, 108, 52, 147, 91, EMPTY);
      disc(m, 128, 72, 10);
    },
  },
  'duelo-labirinto': {
    name: 'Duelo no labirinto', nests: [[9, 9], [246, 134]], set: { aggression: 0.3 },
    hint: 'Dois labirintos iguais, girados, separados por um muro com três portões. A comida está no portão do meio.',
    draw(m) {
      maze(m, 7, 8, 9, 8, 128, 144);
      rect(m, 126, 0, 127, 143);
      for (const y of [18, 125]) rect(m, 118, y - 8, 127, y + 8, EMPTY);
      rect(m, 108, 52, 127, 91, EMPTY);
      for (let y = 0; y < H; y++) for (let x = 0; x < W / 2; x++) m[(H - 1 - y) * W + W - 1 - x] = m[y * W + x];
      disc(m, 128, 72, 9);
    },
  },
  travessia: {
    name: 'Travessia do brejo', nests: [[9, 72]], set: LONG,
    hint: 'Labirinto de 12 × 7 com lama no meio. Veja a trilha passar quase toda pelas bordas secas, mesmo dando mais volta.',
    draw(m) { maze(m, 12, 7, 3, 14); disc(m, 245, 72, 7); },
    ground(m) { rect(m, 85, 36, 170, 107, MUD); },
  },
  rio: {
    name: 'Rio com ponte', nests: [[36, 72], [220, 72]], set: { aggression: 0.3 },
    hint: 'Um rio com uma só ponte, e a comida maior fica nela. As duas colônias se encontram ali e brigam.',
    draw(m) {
      rect(m, 118, 0, 137, 143);
      rect(m, 118, 62, 137, 81, EMPTY);
      disc(m, 128, 72, 7);
      disc(m, 80, 20, 5);
      disc(m, 175, 123, 5);
    },
  },
  fortaleza: {
    name: 'Fortaleza', nests: [[128, 72], [24, 24], [232, 120]], set: { aggression: 0.3 },
    hint: 'A Azul tem muralha, dois portões e comida dentro. As outras duas têm comida do lado de fora e podem invadir.',
    draw(m) {
      rect(m, 88, 32, 168, 112);
      rect(m, 94, 38, 162, 106, EMPTY);
      rect(m, 120, 32, 136, 37, EMPTY);
      rect(m, 120, 107, 136, 112, EMPTY);
      disc(m, 106, 50, 5);
      disc(m, 150, 94, 5);
      disc(m, 24, 120, 6);
      disc(m, 232, 24, 6);
    },
  },
  pantano: {
    name: 'Pântano na chuva', nests: [[30, 24], [225, 24], [30, 119], [225, 119]], set: { formigas: 300, renasce: true, chuva: true },
    hint: 'Comida no meio do brejo. A cada 1.500 ticks a chuva apaga as trilhas e a entrega cai; veja quem se refaz antes.',
    draw(m) {
      disc(m, 128, 72, 14);
    },
    ground(m) { disc(m, 128, 72, 34, MUD); },
  },
  morro: {
    name: 'Topo e planície', nests: [[60, 72], [196, 72]], set: { formigas: 800, ...EQUAL },
    hint: 'As duas têm os mesmos ajustes, mas a azul mora no alto e sobe devagar com a comida. Veja a da planície levar mais.',
    draw(m) { disc(m, 128, 72, 10); },
    relief(m) { land(m, (x, y) => 22 * bump(Math.hypot(x - 60, y - 72), 58)); },
  },
  quadrantes: {
    name: 'Quatro cantos', nests: [[30, 24], [225, 24], [30, 119], [225, 119]], set: { formigas: 800 },
    hint: 'Uma colônia em cada canto e a comida no centro, à mesma distância. Sem briga: suba a Agressividade de uma delas e compare.',
    draw(m) {
      rect(m, 125, 0, 130, 143);
      rect(m, 0, 69, 255, 74);
      rect(m, 100, 48, 155, 95, EMPTY);
      disc(m, 128, 72, 11);
    },
  },
};

export function buildMap(id) {
  const m = new Uint8Array(W * H);
  MAPS[id].draw(m);
  return m;
}

/** Chão do mapa (0 é o comum), no formato de App.set_ground. */
export function buildGround(id) {
  const m = new Uint8Array(W * H);
  MAPS[id].ground?.(m);
  return m;
}

export function buildRelief(id) {
  const m = new Uint8Array(W * H);
  MAPS[id].relief?.(m);
  return m;
}

/** Simulação nova no mapa pronto. As formigas nascem por último, já nos ninhos do mapa: antes disso,
 *  uma parede sobre o ninho antigo as prenderia. `nests` troca a posição de alguns ninhos. */
export function startMap(App, id, seed, ants, nests = []) {
  const { nests: own } = MAPS[id];
  const app = App.with_colonies(seed, 0, own.length);
  own.forEach((p, c) => app.move_nest(c, ...p));
  app.set_map(buildMap(id));
  app.set_ground(buildGround(id));
  app.set_heights(buildRelief(id));
  nests.forEach((p, c) => { if (p && c < own.length) app.move_nest(c, ...p); });
  own.forEach((_, c) => app.set_colony_ants(c, ants));
  return app;
}
