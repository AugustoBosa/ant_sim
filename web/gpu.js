// Modo GPU: a simulação inteira em WebGPU, com os métodos de `App` (sim/src/wasm.rs), para até 1 milhão de formigas.
// Porta `plan`, `give_way`, `fight`, `prick`, `grow` e o passo de `Sim::step` (sim/src/lib.rs) para shaders, com
// o mesmo hash32 e as mesmas constantes. O resultado é parecido com o da CPU, não igual: a ordem das formigas que
// disputam comida e o `sin`/`cos`/`exp` da placa mudam os detalhes. Tudo que não é simular (pincéis, ninhos,
// lupa, vias, chuva) é do Rust: ver `createSim`.
// Códigos de célula, como em `App::cells`: 0 vazio, 1 parede, 3 + n comida, 0x10000 + c ninho da colônia c.
const W = 256, H = 144, SCALE = 4, MAX_COLONIES = 4;
/** Máximo de formigas somando as colônias. Cabe em 20 bits (ver NEAR_SHADER). */
export const SLOTS = 1_000_000;
/** Vagas lidas para a maquete 3D. As colônias se alternam nas vagas: é uma amostra justa. */
export const SAMPLE = 20_000;
const FOOD_CODE = 23, DEAD = 255, RESERVE_TICKS = 3000, MAX_FOOD_CODE = 255, COUNTERS = 2048;
// `Ant.carrying` são bits: 0 leva comida, 1 é soldado, 2 paridade do último tick em que andou (ver `main`).
// `counters` (u32, 4 por item): 0 coletada, 4 contagem do tick, 8 nascimentos pedidos, 12 mortes por fome
// pedidas, 16 entregas do tick, 20 reserva (f32), 24 formigas vivas, 28 alarme (f32), 32 mortes em combate do
// tick, 36 soldados do tick, 40 soldados, 44 conta de `trim` e `fill`; 48 quantos combates desde a última
// leitura, 49 chave de NEAR_SHADER, 64 em diante as células dos combates.

export function hash32(x) {
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15; x = Math.imul(x, 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

const COMMON = /* wgsl */ `
struct Ant { x: f32, y: f32, dir: f32, carrying: u32, age: u32, id: u32, drift: f32, colony: u32 };
struct Params { w: u32, h: u32, n: u32, tick: u32, seed: u32, k: u32, q0: u32, q1: u32, q2: u32, q3: u32, q4: u32, q5: u32, q6: u32, q7: u32, q8: u32, q9: u32 };
struct Col { evap: f32, sensor_angle: f32, sensor_dist: f32, turn: f32, noise: f32, drift: f32, nx: f32, ny: f32, aggr: f32, upkeep: f32, deposit: f32, want: f32 };
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(8) var<uniform> cols: array<Col, 4>;
// Perto de algum ninho (pelo centro da célula) a colisão não vale: raio 10, bem além do disco do ninho.
fn in_zone(x: f32, y: f32) -> bool {
  let cx = floor(x) + 0.5; let cy = floor(y) + 0.5;
  for (var c = 0u; c < P.k; c++) {
    if (distance(vec2<f32>(cx, cy), vec2<f32>(cols[c].nx, cols[c].ny)) <= 10.0) { return true; }
  }
  return false;
}
fn hash32(x0: u32) -> u32 {
  var x = x0;
  x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu;
  return x ^ (x >> 16u);
}
const PI = 3.14159265358979;
const TAU = 6.28318530717959;
`;

// Terreno: segunda metade de `occ` (o limite de 8 buffers por passo não deixa espaço para outro). Por célula:
// bits 0-2 tipo de chão, bit 3 onde a comida renasce, bits 16-31 altura (com sinal, em 1/8 de célula).
// Precisa de `cells` e `occ` declarados.
const LAND = /* wgsl */ `
fn land(i: i32) -> u32 { return atomicLoad(&occ[P.w * P.h + u32(i)]); }
fn footing(i: i32) -> u32 { return select(land(i) & 7u, 0u, atomicLoad(&cells[i]) >= 0x10000u); }
`;
// Corpo de uma formiga: uma porção no chão, mais a que levava; dentro de ninho o corpo some (`Sim::bury`).
// Precisa de `cells` e `counters` declarados.
const BURY = /* wgsl */ `
fn drop_food(i: u32) {
  for (var t = 0; t < 32; t++) {
    let v = atomicLoad(&cells[i]);
    if (v == 1u) { return; }
    if (v >= 0x10000u) { atomicAdd(&counters[v - 0x10000u], 1u); atomicAdd(&counters[16u + v - 0x10000u], 1u); return; }
    if (atomicCompareExchangeWeak(&cells[i], v, select(min(v + 1u, ${MAX_FOOD_CODE}u), 4u, v == 0u)).exchanged) { return; }
  }
}
fn bury(i: u32, carrying: bool) {
  if (atomicLoad(&cells[i]) < 0x10000u) { drop_food(i); }
  if (carrying) { drop_food(i); }
}
`;

const ANTS_SHADER = COMMON + LAND + BURY + /* wgsl */ `
// Rodada da colisão: 0 quem leva comida, 1 quem está sem, 2 quem ficou bloqueada nas outras. 3: sem colisão, todas.
override ROUND: u32 = 3u;
var<private> blocked: bool;
@group(0) @binding(1) var<storage, read_write> ants: array<Ant>;
@group(0) @binding(2) var<storage, read_write> cells: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read> home: array<f32>;
@group(0) @binding(4) var<storage, read> food: array<f32>;
@group(0) @binding(5) var<storage, read_write> home_dep: array<atomic<u32>>;
@group(0) @binding(6) var<storage, read_write> food_dep: array<atomic<u32>>;
@group(0) @binding(7) var<storage, read_write> counters: array<atomic<u32>>;
@group(0) @binding(9) var<storage, read_write> occ: array<atomic<u32>>;

fn rnd(id: u32, k: u32) -> f32 {
  let h = hash32(P.seed ^ hash32(P.tick ^ hash32(id ^ hash32(k + 0x5bd1e995u))));
  return f32(h >> 8u) / 16777216.0;
}
fn idx(x: f32, y: f32) -> i32 {
  if (x < 0.0 || y < 0.0 || x >= f32(P.w) || y >= f32(P.h)) { return -1; }
  return i32(y) * i32(P.w) + i32(x);
}
fn cellv(i: i32) -> u32 { return atomicLoad(&cells[i]); }
// Duas paredes que se tocam pelo canto: um passo na diagonal entre elas vazaria (como Sim::step_to).
fn corner(x0: f32, y0: f32, x1: f32, y1: f32) -> bool {
  return cellv(idx(x0, y1)) == 1u && cellv(idx(x1, y0)) == 1u;
}
// Troca atômica que não falha à toa (a "weak" pode).
fn swap(i: i32, old: u32, new_value: u32) -> bool {
  for (var t = 0; t < 8; t++) {
    let r = atomicCompareExchangeWeak(&occ[i], old, new_value);
    if (r.exchanged) { return true; }
    if (r.old_value != old) { return false; }
  }
  return false;
}
// Colisão: occ guarda por célula a vaga + 1 de quem está nela; com LOCK, ela já andou ou está andando agora.
const LOCK = 0x80000000u;
// Esbarrou em alguém da mesma colônia que ainda não andou e deve dar passagem: a vazia para a que leva comida, ou
// uma igual em sentido oposto (Sim::give_way). Fica com a célula dela e reserva a própria para ela (ver refuge).
fn take_place(ni: i32, oi: i32, a: Ant, dir: f32, owner: u32) -> bool {
  let o = atomicLoad(&occ[ni]);
  if (o == 0u || (o & LOCK) != 0u) { return false; }
  let m = ants[o - 1u];
  if (m.colony != a.colony || idx(m.x, m.y) != ni) { return false; }
  let load = a.carrying & 1u;
  if (select(load == 0u, cos(dir - m.dir) >= 0.0, load == (m.carrying & 1u))) { return false; }
  let free = in_zone(a.x, a.y);
  if (!free && atomicLoad(&occ[oi]) != owner) { return false; }
  atomicStore(&occ[oi], o | LOCK);
  if (swap(ni, o, owner)) { return true; }
  atomicStore(&occ[oi], select(owner, 0u, free));
  return false;
}
// Célula reservada para quem perdeu o lugar, ou -1.
fn refuge(a: Ant, owner: u32) -> i32 {
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let j = idx(a.x + f32(dx), a.y + f32(dy));
      if (j >= 0 && atomicLoad(&occ[j]) == owner) { return j; }
    }
  }
  return -1;
}
// Célula livre ao lado (45° e 90°, lado sorteado) para quem segue na direção dir: já reservada. -1 sem nenhuma.
fn side(a: Ant, dir: f32, owner: u32) -> vec2<f32> {
  let sign = select(-1.0, 1.0, rnd(a.id, 6u) < 0.5);
  var offs = array<f32, 4>(0.8, -0.8, 1.6, -1.6);
  for (var t = 0; t < 4; t++) {
    let d = dir + offs[t] * sign;
    let tx = a.x + cos(d); let ty = a.y + sin(d);
    let ti = idx(tx, ty);
    if (ti < 0 || cellv(ti) == 1u || corner(a.x, a.y, tx, ty)) { continue; }
    if (in_zone(tx, ty) || swap(ti, 0u, owner)) { return vec2<f32>(tx, ty); }
  }
  return vec2<f32>(-1.0);
}

fn sense(x: f32, y: f32, carrying: bool, soldier: bool, colony: u32) -> f32 {
  let base = colony * P.w * P.h;
  let i = idx(x, y);
  if (i < 0 || cellv(i) == 1u) { return -1.0; }
  if (soldier && !carrying) { return 0.0; } // o soldado ignora a comida e a trilha dela
  var best = 0.0;
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let j = idx(x + f32(dx), y + f32(dy));
      if (j < 0 || corner(x, y, x + f32(dx), y + f32(dy))) { continue; }
      let v = cellv(j);
      if ((carrying && v == 0x10000u + colony) || (!carrying && v >= 4u && v < 0x10000u)) { return 1e30; }
      let f = base + u32(j);
      best = max(best, select(food[f], home[f], carrying));
    }
  }
  return best;
}
// Sensor na direção d: o alcance para na primeira parede (como Sim::look).
fn look(a: Ant, d: f32, dist: f32) -> f32 {
  let x0 = a.x; let y0 = a.y;
  var x = x0; var y = y0; var r = 0.0;
  while (r < dist) {
    r = min(r + 1.0, dist);
    let nx = x0 + cos(d) * r; let ny = y0 + sin(d) * r;
    let i = idx(nx, ny);
    if (i < 0) { return -1.0; }
    if (cellv(i) == 1u || corner(x, y, nx, ny)) { return -1.0; }
    x = nx; y = ny;
  }
  return sense(x, y, (a.carrying & 1u) == 1u, (a.carrying & 2u) != 0u, a.colony);
}

// Inclinação à frente: positiva na subida (como Sim::slope).
fn high(i: i32) -> f32 { return f32(bitcast<i32>(land(i)) >> 16u) / 8.0; }
fn slope(a: Ant) -> f32 {
  let i = idx(a.x + cos(a.dir) * 2.0, a.y + sin(a.dir) * 2.0);
  if (i < 0) { return 0.0; }
  return (high(i) - high(idx(a.x, a.y))) / 2.0;
}
// Fase 1: decide a direção e dá o passo. owner é a marca dela em occ.
fn plan(ant: Ant, owner: u32) -> Ant {
  var a = ant;
  let cp = cols[a.colony];
  let carrying = (a.carrying & 1u) == 1u;
  let soldier = (a.carrying & 2u) != 0u;
  // Lama e subida: só anda em parte dos ticks. A idade segue contando (como Sim::plan).
  let foot = footing(idx(a.x, a.y));
  let up = slope(a);
  let every = 1u + u32(up > 0.2) + u32(up > 0.6);
  if ((foot == 1u && (P.tick + a.id) % 3u != 0u) || (P.tick + a.id) % every != 0u) { return a; }
  let dist = select(cp.sensor_dist, max(cp.sensor_dist * 0.5, 2.0), foot == 3u); // no mato, a metade
  let left = look(a, a.dir - cp.sensor_angle, dist);
  let front = look(a, a.dir, dist);
  let right = look(a, a.dir + cp.sensor_angle, dist);
  let best = max(left, max(front, right));
  let here = sense(a.x, a.y, carrying, soldier, a.colony);
  var noise = cp.noise;
  if (best < 0.02) {
    noise = max(noise, 0.35);
  } else if (here > 0.02 && best < here * 0.4) {
    a.dir += PI;
  } else if (front < left || front < right) {
    a.dir += select(cp.turn, -cp.turn, left > right);
  }
  a.dir += (rnd(a.id, 0u) * 2.0 - 1.0) * noise;
  // Quem carrega segue o feromônio de casa; o vetor do ninho só entra sem trilha ou se a viagem passou de 100 ticks.
  // O soldado o usa para não se afastar do ninho.
  let off_patrol = soldier && (a.age > 300u || distance(vec2<f32>(a.x, a.y), vec2<f32>(cp.nx, cp.ny)) > 40.0);
  if (off_patrol || (carrying && (best < 0.02 || a.age > 100u))) {
    let want = atan2(cp.ny - a.y, cp.nx - a.x) + a.drift;
    var blocked = false;
    for (var d = 1; d <= 40; d++) {
      let i = idx(a.x + cos(want) * f32(d), a.y + sin(want) * f32(d));
      if (i >= 0 && cellv(i) == 1u) { blocked = true; break; }
    }
    if (!blocked) {
      let diff = want - a.dir;
      a.dir += clamp(diff - TAU * round(diff / TAU), -0.3, 0.3);
    }
  }
  var nx = a.x + cos(a.dir);
  var ny = a.y + sin(a.dir);
  let oi = idx(a.x, a.y);
  var ni = idx(nx, ny);
  var moved = false;
  var bumped = false;
  if (ni >= 0 && cellv(ni) != 1u && !corner(a.x, a.y, nx, ny)) {
    if (ROUND < 3u && ni != oi && !in_zone(nx, ny)) {
      // Colisão: reserva a célula de destino por troca atômica (uma formiga por célula fora da zona livre).
      if (swap(ni, 0u, owner)) { moved = true; }
      else if (take_place(ni, oi, ant, a.dir, owner)) { moved = true; }
      else if (ROUND < 2u) { blocked = true; return ant; } // tenta de novo depois que a fila andou
      else {
        // Desvia sem mudar de rumo (girar junto a tiraria da trilha); sem espaço, espera.
        let to = side(a, a.dir, owner);
        if (to.x >= 0.0) { nx = to.x; ny = to.y; ni = idx(nx, ny); moved = true; }
        bumped = !moved;
      }
    } else { moved = true; }
  }
  if (moved) {
    a.x = nx; a.y = ny;
    if (ROUND < 3u && ni != oi) { let left = swap(oi, owner, 0u); }
    // Descida: um passo a mais em metade dos ticks.
    if (slope(a) < -0.2 && (P.tick + a.id) % 2u == 0u) {
      let tx = a.x + cos(a.dir); let ty = a.y + sin(a.dir);
      let ti = idx(tx, ty);
      if (ti >= 0 && cellv(ti) != 1u && !corner(a.x, a.y, tx, ty)) {
        if (ROUND == 3u || ti == ni || in_zone(tx, ty) || swap(ti, 0u, owner)) {
          a.x = tx; a.y = ty;
          if (ROUND < 3u && ti != ni) { let left = swap(ni, owner, 0u); }
        }
      }
    }
  }
  else if (bumped) { a.age -= min(a.age, 1u); } // espera: o tempo parado não envelhece a marca
  else if (ni < 0 && carrying) { a.dir = atan2(cp.ny - a.y, cp.nx - a.x) + rnd(a.id, 1u) - 0.5; a.drift = 0.0; } // borda: reorienta pelo vetor do ninho
  else {
    // Parede: gira para o lado livre mais próximo e segue rente a ela (como Sim::plan). Borda: sorteia.
    var dir = rnd(a.id, 1u) * TAU;
    for (var k = 2; ni >= 0 && k <= 21; k++) {
      let d = a.dir + f32(k / 2) * select(-0.3, 0.3, k % 2 == 0);
      let tx = a.x + cos(d); let ty = a.y + sin(d);
      let ti = idx(tx, ty);
      if (ti < 0) { continue; }
      if (cellv(ti) != 1u && !corner(a.x, a.y, tx, ty)) { dir = d; break; }
    }
    a.dir = dir;
  }
  return a;
}

// Atende um pedido (nascimento ou morte por fome), se houver.
fn take(i: u32) -> bool {
  for (var t = 0; t < 4; t++) {
    let v = atomicLoad(&counters[i]);
    if (v == 0u) { return false; }
    if (atomicCompareExchangeWeak(&counters[i], v, v - 1u).exchanged) { return true; }
  }
  return false;
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= P.n) { return; }
  var a = ants[gid.x];
  let now = ((P.tick + 1u) & 1u) << 2u; // marca de quem já andou neste tick
  if (a.colony == ${DEAD}u) {
    // Vaga livre: só nasce uma formiga se a colônia pediu (crescimento).
    if (P.q0 == 0u || (ROUND != 0u && ROUND != 3u)) { return; }
    for (var c = 0u; c < P.k; c++) {
      if (take(8u + c)) {
        let id = a.id + ${SLOTS}u;
        ants[gid.x] = Ant(cols[c].nx, cols[c].ny, rnd(id, 5u) * TAU, now, 0u, id, 0.0, c);
        return;
      }
    }
    return;
  }
  if (ROUND < 3u && (a.carrying & 4u) == now) { return; }
  if (ROUND < 2u && (a.carrying & 1u) == ROUND) { return; } // rodada 0: só com comida; 1: só sem
  let cp = cols[a.colony];
  if (P.q2 == 0u) { a.carrying &= 1u; } // soldados desligados
  // Uma parede pintada em cima dela a prenderia: volta para o ninho (como em Sim::move_nest).
  if (cellv(idx(a.x, a.y)) == 1u) { a.x = cp.nx; a.y = cp.ny; }
  if (P.q0 == 1u && take(12u + a.colony)) {
    bury(u32(idx(a.x, a.y)), (a.carrying & 1u) == 1u);
    ants[gid.x].colony = ${DEAD}u; // morreu de fome
    return;
  }
  let owner = (gid.x + 1u) | LOCK;
  let cell = idx(a.x, a.y);
  var kept = -1;
  if (ROUND < 3u && !in_zone(a.x, a.y) && !swap(cell, gid.x + 1u, owner)) { kept = refuge(a, owner); }
  if (kept >= 0) {
    // Perdeu o lugar: vai para o lado ou, sem espaço, fica com a célula de quem o tomou.
    let o = atomicLoad(&occ[cell]) & ~LOCK;
    var dir = a.dir;
    if (o > 0u) { dir = ants[o - 1u].dir; }
    let to = side(a, dir, owner);
    if (to.x >= 0.0) { a.x = to.x; a.y = to.y; let left = swap(kept, owner, 0u); }
    else { a.x = f32(kept % i32(P.w)) + 0.5; a.y = f32(kept / i32(P.w)) + 0.5; }
  } else {
    a = plan(a, owner);
    if (blocked) { let open = swap(cell, owner, gid.x + 1u); return; }
  }
  atomicAdd(&counters[4u + a.colony], 1u);

  // Fase 2 (apply): comida e ninho. A comida usa troca atômica, então só uma formiga leva cada unidade.
  let i = idx(a.x, a.y);
  if ((a.carrying & 3u) == 0u) {
    for (var t = 0; t < 4; t++) {
      let old = atomicLoad(&cells[i]);
      if (old < 4u || old >= 0x10000u) { break; }
      let r = atomicCompareExchangeWeak(&cells[i], old, select(old - 1u, 0u, old == 4u));
      if (r.exchanged) { a.carrying |= 1u; a.age = 0u; a.dir += PI; break; }
    }
  } else if ((a.carrying & 1u) == 1u && cellv(i) == 0x10000u + a.colony) {
    atomicAdd(&counters[a.colony], 1u);
    atomicAdd(&counters[16u + a.colony], 1u);
    a.carrying &= 6u; a.dir += PI;
  }
  if (cellv(i) == 0x10000u + a.colony) {
    a.age = 0u; a.drift = 0.0;
    if (P.q2 == 1u) {
      // Vira soldado se o alarme passa do limiar dela (Sim::enlists).
      let limit = f32(hash32(P.seed ^ hash32(a.id ^ hash32(1u))) >> 8u) / 16777216.0;
      a.carrying = (a.carrying & 5u) | select(0u, 2u, bitcast<f32>(atomicLoad(&counters[28u + a.colony])) * 0.3 > limit);
    }
  }
  if ((a.carrying & 2u) != 0u) { atomicAdd(&counters[36u + a.colony], 1u); }
  // Depósito: máximo de floats não negativos = máximo dos bits, então atomicMax em u32 serve.
  let strength = exp(-f32(a.age) * cp.deposit);
  let di = a.colony * P.w * P.h + u32(i);
  // Quem carrega há mais de 200 ticks está perdido: não marca trilha de comida (senão atrai as outras).
  if ((a.carrying & 1u) == 1u) { if (a.age <= 200u) { atomicMax(&food_dep[di], bitcast<u32>(strength)); } }
  else { atomicMax(&home_dep[di], bitcast<u32>(strength)); }
  a.age += 1u;
  a.drift += (rnd(a.id, 2u) * 2.0 - 1.0) * cp.drift;
  if (footing(i) == 4u && rnd(a.id, 7u) < 0.002) { bury(u32(i), (a.carrying & 1u) == 1u); a.colony = ${DEAD}u; } // espinhos
  a.carrying = (a.carrying & 3u) | now;
  ants[gid.x] = a;
}
`;

const FIELD_SHADER = COMMON + /* wgsl */ `
@group(0) @binding(1) var<storage, read_write> home: array<f32>;
@group(0) @binding(2) var<storage, read_write> food: array<f32>;
@group(0) @binding(3) var<storage, read_write> home_dep: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> food_dep: array<atomic<u32>>;
@group(0) @binding(9) var<storage, read_write> occ: array<atomic<u32>>;
// campo = max(campo, depósito do tick) * evaporação, com o que a chuva e a areia tiram a mais
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i >= P.k * P.w * P.h) { return; }
  let n = P.w * P.h;
  let sand = (atomicLoad(&occ[n + i % n]) & 7u) == 2u;
  let evap = cols[i / n].evap * select(1.0, 0.5, P.q3 == 1u) * select(1.0, 0.97, sand);
  home[i] = max(home[i], bitcast<f32>(atomicLoad(&home_dep[i]))) * evap;
  food[i] = max(food[i], bitcast<f32>(atomicLoad(&food_dep[i]))) * evap;
  atomicStore(&home_dep[i], 0u);
  atomicStore(&food_dep[i], 0u);
}
`;

// Comida que renasce onde foi posta: cada célula no seu tick (como o fim de Sim::step).
const REGROW_SHADER = COMMON + /* wgsl */ `
@group(0) @binding(2) var<storage, read_write> cells: array<atomic<u32>>;
@group(0) @binding(9) var<storage, read_write> occ: array<atomic<u32>>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i >= P.w * P.h || (atomicLoad(&occ[P.w * P.h + i]) & 8u) == 0u || (P.tick + hash32(i)) % 600u != 0u) { return; }
  let v = atomicLoad(&cells[i]);
  if (v == 0u) { atomicStore(&cells[i], 4u); } else if (v >= 4u && v < ${FOOD_CODE}u) { atomicStore(&cells[i], v + 1u); }
}
`;

// Combate (porta de `Sim::fight`): três passos. `occ` guarda uma formiga por célula (índice + 1).
// Diferença da CPU: um duelo é decidido pela formiga de maior índice, e uma vítima atingida por dois
// atacantes no mesmo tick morre uma vez só (troca atômica em `colony`), então deixa um corpo só.
const FIGHT_SHADER = COMMON + BURY + /* wgsl */ `
// O mesmo Ant, com a colônia atômica.
struct Fighter { x: f32, y: f32, dir: f32, carrying: u32, age: u32, id: u32, drift: f32, colony: atomic<u32> };
@group(0) @binding(1) var<storage, read_write> ants: array<Fighter>;
@group(0) @binding(2) var<storage, read_write> cells: array<atomic<u32>>;
@group(0) @binding(7) var<storage, read_write> counters: array<atomic<u32>>;
@group(0) @binding(9) var<storage, read_write> occ: array<atomic<u32>>;

fn rnd(id: u32, k: u32) -> f32 {
  let h = hash32(P.seed ^ hash32(P.tick ^ hash32(id ^ hash32(k + 0x5bd1e995u))));
  return f32(h >> 8u) / 16777216.0;
}
fn aggression(n: u32, colony: u32) -> f32 { return cols[colony].aggr * select(1.0, 2.0, (ants[n].carrying & 2u) != 0u); }
fn cell_of(n: u32) -> u32 { return u32(ants[n].y) * P.w + u32(ants[n].x); }
@compute @workgroup_size(64)
fn clear(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x < P.w * P.h) { atomicStore(&occ[gid.x], 0u); }
}
@compute @workgroup_size(64)
fn mark(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= P.n) { return; }
  if (atomicLoad(&ants[gid.x].colony) == ${DEAD}u) { return; }
  atomicStore(&occ[cell_of(gid.x)], gid.x + 1u);
}
@compute @workgroup_size(64)
fn mark_col(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= P.n) { return; }
  if (atomicLoad(&ants[gid.x].colony) == ${DEAD}u) { return; }
  if (!in_zone(ants[gid.x].x, ants[gid.x].y)) { atomicStore(&occ[cell_of(gid.x)], gid.x + 1u); }
}
@compute @workgroup_size(64)
fn resolve(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= P.n) { return; }
  let mine = atomicLoad(&ants[gid.x].colony);
  if (mine == ${DEAD}u) { return; }
  let id = ants[gid.x].id;
  let x = i32(ants[gid.x].x); let y = i32(ants[gid.x].y);
  var foe = 0u;
  var found = 0u;
  for (var dy = -1; dy <= 1 && found == 0u; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let px = x + dx; let py = y + dy;
      if (px < 0 || py < 0 || px >= i32(P.w) || py >= i32(P.h)) { continue; }
      let o = atomicLoad(&occ[u32(py) * P.w + u32(px)]);
      if (o == 0u || o - 1u >= gid.x) { continue; } // o de maior índice decide o duelo
      let oc = atomicLoad(&ants[o - 1u].colony);
      if (oc != mine && oc != ${DEAD}u) { found = o; foe = oc; break; }
    }
  }
  if (found == 0u) { return; }
  var victim = found - 1u;
  var side = foe;
  if (rnd(id, 3u) >= aggression(gid.x, mine)) {
    if (rnd(id, 4u) >= aggression(found - 1u, foe)) { return; }
    victim = gid.x; side = mine;
  }
  for (var t = 0; t < 32; t++) {
    let r = atomicCompareExchangeWeak(&ants[victim].colony, side, ${DEAD}u);
    if (r.exchanged) {
      atomicAdd(&counters[32u + side], 1u);
      let n = atomicAdd(&counters[48], 1u);
      if (n < ${COUNTERS / 4 - 64}u) { atomicStore(&counters[64u + n], cell_of(victim)); }
      bury(cell_of(victim), (ants[victim].carrying & 1u) == 1u);
      return;
    }
    if (r.old_value != side) { return; } // outra a matou primeiro
  }
}
`;

// Fim do tick, uma thread só: alarme, contagens e crescimento (porta de `Sim::grow`). O crescimento paga o custo e
// pede nascimentos ou mortes, que as formigas atendem no tick seguinte. Na CPU é no máximo um por tick; aqui, um
// para cada 1000 formigas, senão uma colônia de 100 mil não morreria nem cresceria a tempo.
const GROW_SHADER = COMMON + /* wgsl */ `
@group(0) @binding(7) var<storage, read_write> counters: array<atomic<u32>>;
@compute @workgroup_size(1)
fn main() {
  for (var c = 0u; c < P.k; c++) {
    let alarm = bitcast<f32>(atomicLoad(&counters[28u + c])) * 0.998 + 0.1 * f32(atomicExchange(&counters[32u + c], 0u));
    atomicStore(&counters[28u + c], bitcast<u32>(min(alarm, 1.0)));
    atomicStore(&counters[40u + c], atomicExchange(&counters[36u + c], 0u));
    let n = atomicExchange(&counters[4u + c], 0u);
    atomicStore(&counters[24u + c], n);
    var store = bitcast<f32>(atomicLoad(&counters[20u + c])) + f32(atomicExchange(&counters[16u + c], 0u));
    if (P.q0 == 1u) {
      // Pedido não atendido (sem vaga ou sem formiga): devolve o custo.
      store += f32(atomicExchange(&counters[8u + c], 0u)) - f32(atomicExchange(&counters[12u + c], 0u));
      let cost = f32(n) * cols[c].upkeep * (1.0 + cols[c].aggr);
      store -= cost;
      let most = f32(max(1u, n / 1000u));
      let spare = store - cost * ${RESERVE_TICKS}.0;
      if (spare >= 1.0) {
        let born = min(floor(spare), most);
        store -= born; atomicStore(&counters[8u + c], u32(born));
      } else if (store < 0.0 && n > 0u) {
        let lost = min(ceil(-store), most);
        store += lost; atomicStore(&counters[12u + c], u32(lost));
      }
    }
    atomicStore(&counters[20u + c], bitcast<u32>(store));
  }
}
`;

const DRAW_SHADER = COMMON + /* wgsl */ `
@group(0) @binding(1) var<storage, read> ants: array<Ant>;
@group(0) @binding(2) var<storage, read> cells: array<u32>;
@group(0) @binding(3) var<storage, read> home: array<f32>;
@group(0) @binding(4) var<storage, read> food: array<f32>;
@group(0) @binding(5) var<storage, read> occ: array<u32>;
@group(0) @binding(6) var<uniform> pal: array<vec4<f32>, 28>; // App.palette

fn high(i: u32) -> i32 { return bitcast<i32>(occ[P.w * P.h + i]) >> 16u; }
fn level(h: i32) -> i32 { return i32(floor(f32(h) / 24.0)); }
// Traço do chão, como hatch em sim/src/wasm.rs.
fn hatch(g: u32, x: u32, y: u32) -> bool {
  switch g {
    case 1u: { return y % 3u == 0u; }
    case 2u: { return y % 3u == 0u && (x + y) % 4u == 0u; }
    case 3u: { return x % 3u == 0u && (y + x / 3u * 2u) % 5u < 3u; }
    case 4u: { let u = x % 5u; let v = y % 5u; return u < 3u && v < 3u && (u == v || u + v == 2u); }
    default: { return false; }
  }
}
// Chão com sombra e curva de nível, como App::relief.
fn relief(base: vec3<f32>, i: u32, x: u32, y: u32) -> vec3<f32> {
  let h = high(i); let left = high(i - select(0u, 1u, x > 0u)); let above = high(i - select(0u, P.w, y > 0u));
  if (h == 0 && left == 0 && above == 0) { return base; }
  if (level(h) != level(left) || level(h) != level(above)) { return pal[9].rgb; }
  let deep = mix(base, pal[10].rgb, clamp(f32(-h) / 800.0, 0.0, 1.0));
  return mix(deep, pal[10].rgb, clamp(f32(left + above - 2 * h) / 40.0, 0.0, 1.0));
}

@vertex
fn bg_vs(@builtin(vertex_index) v: u32) -> @builtin(position) vec4<f32> {
  let p = vec2<f32>(f32((v << 1u) & 2u), f32(v & 2u));
  return vec4<f32>(p * 2.0 - 1.0, 0.0, 1.0);
}
@fragment
fn bg_fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
  let c = vec2<u32>(pos.xy / ${SCALE}.0);
  let i = c.y * P.w + c.x;
  let v = cells[i];
  if (v == 1u) { return vec4<f32>(pal[11].rgb / 255.0, 1.0); }
  if (v >= 0x10000u) { return vec4<f32>(pal[14u + v - 0x10000u].rgb / 255.0, 1.0); }
  if (v >= 4u) { return vec4<f32>(pal[12].rgb / 255.0, 1.0); }
  let g = occ[P.w * P.h + i] & 7u;
  var rgb = pal[0].rgb;
  if (g > 0u) { rgb = pal[g * 2u - 1u + u32(hatch(g, c.x, c.y))].rgb; }
  rgb = relief(rgb, i, c.x, c.y);
  // Feromônios escolhidos (q4): 0 todos, 1 comida, 2 casa, 3 nenhum. Pesos como em App::image.
  let food_w = select(0.0, 1.0, P.q4 < 2u);
  let home_w = select(select(0.0, 2.0, P.q4 == 2u), pal[0].w, P.q4 == 0u);
  if (P.k == 1u) {
    rgb = mix(rgb, pal[27].rgb, clamp(home[i] * home_w, 0.0, 1.0));
    rgb = mix(rgb, pal[26].rgb, clamp(food[i] * 1.2 * food_w, 0.0, 1.0));
  } else {
    for (var c = 0u; c < P.k; c++) {
      let j = c * P.w * P.h + i;
      rgb = mix(rgb, pal[18u + c].rgb, clamp(max(food[j] * 1.1 * food_w, home[j] * home_w), 0.0, 1.0));
    }
  }
  return vec4<f32>(rgb / 255.0, 1.0);
}

struct Out { @builtin(position) pos: vec4<f32>, @location(0) @interpolate(flat) carry: u32, @location(1) @interpolate(flat) colony: u32 };
@vertex
fn ant_vs(@builtin(vertex_index) v: u32, @builtin(instance_index) n: u32) -> Out {
  let a = ants[n];
  if (a.colony == ${DEAD}u) {
    var d: Out;
    d.pos = vec4<f32>(2.0, 2.0, 0.0, 1.0); d.carry = 0u; d.colony = 0u;
    return d;
  }
  let q = vec2<f32>(f32(v == 1u || v == 4u || v == 5u), f32(v == 2u || v == 3u || v == 5u));
  let px = (vec2<f32>(a.x, a.y) + q * bitcast<f32>(P.q5)) * ${SCALE}.0;
  var o: Out;
  o.pos = vec4<f32>(px.x / (f32(P.w) * ${SCALE}.0) * 2.0 - 1.0, 1.0 - px.y / (f32(P.h) * ${SCALE}.0) * 2.0, 0.0, 1.0);
  o.carry = a.carrying & 1u;
  o.colony = a.colony;
  return o;
}
@fragment
fn ant_fs(o: Out) -> @location(0) vec4<f32> {
  return vec4<f32>(pal[select(22u + o.colony, 13u, o.carry == 1u)].rgb / 255.0, 1.0);
}
`;

// Quantas formigas por colônia (porta de `Sim::set_ants`): `settle` prepara, `trim` tira as que sobram (a
// comida delas conta como entregue) e `fill` põe as que faltam nas vagas, saindo do ninho.
const SPAWN_SHADER = COMMON + /* wgsl */ `
@group(0) @binding(1) var<storage, read_write> ants: array<Ant>;
@group(0) @binding(7) var<storage, read_write> counters: array<atomic<u32>>;
@compute @workgroup_size(1)
fn settle() {
  for (var c = 0u; c < P.k; c++) {
    atomicStore(&counters[44u + c], 0u);
    atomicStore(&counters[24u + c], u32(cols[c].want));
    let goal = cols[c].want * cols[c].upkeep * ${RESERVE_TICKS}.0;
    let store = bitcast<f32>(atomicLoad(&counters[20u + c]));
    atomicStore(&counters[20u + c], bitcast<u32>(select(min(store, goal), goal, P.tick == 0u)));
  }
}
@compute @workgroup_size(64)
fn trim(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= P.n) { return; }
  let c = ants[gid.x].colony;
  if (c == ${DEAD}u || atomicAdd(&counters[44u + c], 1u) < u32(cols[c].want)) { return; }
  if ((ants[gid.x].carrying & 1u) == 1u) { atomicAdd(&counters[c], 1u); }
  ants[gid.x].colony = ${DEAD}u;
}
@compute @workgroup_size(64)
fn fill(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= P.n || ants[gid.x].colony != ${DEAD}u) { return; }
  for (var t = 0u; t < P.k; t++) {
    let c = (gid.x + t) % P.k; // alterna as colônias
    let want = u32(cols[c].want);
    if (atomicLoad(&counters[44u + c]) >= want || atomicAdd(&counters[44u + c], 1u) >= want) { continue; }
    let id = ants[gid.x].id + ${SLOTS}u;
    let dir = f32(hash32(P.seed ^ hash32(id)) >> 8u) / 16777216.0 * TAU;
    ants[gid.x] = Ant(cols[c].nx, cols[c].ny, dir, (P.tick & 1u) << 2u, 0u, id, 0.0, c);
    return;
  }
}
`;

// A formiga mais perto de um ponto: a menor chave (distância << 20 | vaga), por mínimo atômico.
const NEAR_SHADER = COMMON + /* wgsl */ `
@group(0) @binding(1) var<storage, read> ants: array<Ant>;
@group(0) @binding(7) var<storage, read_write> counters: array<atomic<u32>>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= P.n || ants[gid.x].colony == ${DEAD}u) { return; }
  let d = distance(vec2<f32>(ants[gid.x].x, ants[gid.x].y), vec2<f32>(bitcast<f32>(P.q6), bitcast<f32>(P.q7)));
  if (d <= bitcast<f32>(P.q8)) { atomicMin(&counters[49], (u32(min(d, 300.0) * 13.0) << 20u) | gid.x); }
}
`;

/**
 * Liga a placa ao canvas e compila os shaders. Devolve null se o navegador não tem WebGPU. O resultado se usa
 * como a classe `App` do WASM: `with_colonies(seed, ants, colonies)` cria uma simulação com os mesmos métodos.
 */
export async function loadGpu(canvas, App) {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) return null;
  const device = await adapter.requestDevice();
  const ctx = canvas.getContext('webgpu'), format = navigator.gpu.getPreferredCanvasFormat();
  canvas.width = W * SCALE; canvas.height = H * SCALE;
  ctx.configure({ device, format, alphaMode: 'opaque' });

  // Layout 'auto' só tem os bindings que o ponto de entrada usa: cada passo lista só os seus.
  const compute = (code, used, entryPoint = 'main', constants = {}) => ({
    pipeline: device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint, constants } }), used,
  });
  const ANT_BINDINGS = { 0: 'uni', 1: 'ants', 2: 'cells', 3: 'home', 4: 'food', 5: 'homeDep', 6: 'foodDep', 7: 'counters', 8: 'cols', 9: 'occ' };
  const drawModule = device.createShaderModule({ code: DRAW_SHADER });
  const render = (name, used) => ({
    pipeline: device.createRenderPipeline({ layout: 'auto', vertex: { module: drawModule, entryPoint: `${name}_vs` }, fragment: { module: drawModule, entryPoint: `${name}_fs`, targets: [{ format }] } }), used,
  });
  const passes = {
    // Com colisão são três rodadas (ver `main`); sem colisão, uma só.
    rounds: [0, 1, 2].map((ROUND) => compute(ANTS_SHADER, ANT_BINDINGS, 'main', { ROUND })),
    walk: compute(ANTS_SHADER, ANT_BINDINGS, 'main', { ROUND: 3 }),
    field: compute(FIELD_SHADER, { 0: 'uni', 1: 'home', 2: 'food', 3: 'homeDep', 4: 'foodDep', 8: 'cols', 9: 'occ' }),
    regrow: compute(REGROW_SHADER, { 0: 'uni', 2: 'cells', 9: 'occ' }),
    clear: compute(FIGHT_SHADER, { 0: 'uni', 9: 'occ' }, 'clear'),
    mark: compute(FIGHT_SHADER, { 0: 'uni', 1: 'ants', 9: 'occ' }, 'mark'),
    markFree: compute(FIGHT_SHADER, { 0: 'uni', 1: 'ants', 8: 'cols', 9: 'occ' }, 'mark_col'),
    resolve: compute(FIGHT_SHADER, { 0: 'uni', 1: 'ants', 2: 'cells', 7: 'counters', 8: 'cols', 9: 'occ' }, 'resolve'),
    grow: compute(GROW_SHADER, { 0: 'uni', 7: 'counters', 8: 'cols' }),
    settle: compute(SPAWN_SHADER, { 0: 'uni', 7: 'counters', 8: 'cols' }, 'settle'),
    trim: compute(SPAWN_SHADER, { 0: 'uni', 1: 'ants', 7: 'counters', 8: 'cols' }, 'trim'),
    fill: compute(SPAWN_SHADER, { 0: 'uni', 1: 'ants', 7: 'counters', 8: 'cols' }, 'fill'),
    near: compute(NEAR_SHADER, { 0: 'uni', 1: 'ants', 7: 'counters' }),
    bg: render('bg', { 0: 'uni', 2: 'cells', 3: 'home', 4: 'food', 5: 'occ', 6: 'pal' }),
    ant: render('ant', { 0: 'uni', 1: 'ants', 6: 'pal' }),
  };
  return {
    lost: device.lost,
    with_colonies: (seed, ants, colonies) => createSim({ device, ctx, passes, App }, seed, ants, colonies),
    free: () => device.destroy(),
  };
}

/** Uma simulação na placa, com os métodos de `App`. `shadow` é um App sem formigas: guarda o mapa, os
 *  parâmetros e a última leitura da placa, e responde por tudo que não é simular. */
function createSim({ device, ctx, passes, App }, seed, ants, colonies) {
  const shadow = App.with_colonies(seed, 0, colonies), k = shadow.nests().length / 2;
  const CELLS = W * H * 4, FIELD = MAX_COLONIES * CELLS, U = GPUBufferUsage;
  const buffer = (size, usage = U.STORAGE) => device.createBuffer({ size, usage: usage | U.COPY_DST | U.COPY_SRC });
  const b = {
    ants: buffer(32 * SLOTS), cells: buffer(CELLS), home: buffer(FIELD), food: buffer(FIELD), homeDep: buffer(FIELD), foodDep: buffer(FIELD),
    counters: buffer(COUNTERS), occ: buffer(2 * CELLS), uni: buffer(64, U.UNIFORM), pal: buffer(28 * 16, U.UNIFORM), cols: buffer(192, U.UNIFORM),
  };
  const stage = device.createBuffer({ size: COUNTERS + CELLS + 2 * FIELD + 32 + 32 * SAMPLE, usage: U.MAP_READ | U.COPY_DST });
  const binds = new Map();
  const bind = (p) => binds.get(p) ?? binds.set(p, device.createBindGroup({ layout: p.pipeline.getBindGroupLayout(0), entries: Object.entries(p.used).map(([binding, name]) => ({ binding: Number(binding), resource: { buffer: b[name] } })) })).get(p);
  const run = (pass, p, items) => { pass.setPipeline(p.pipeline); pass.setBindGroup(0, bind(p)); pass.dispatchWorkgroups(Math.ceil(items / 64)); };
  const submit = (work) => { const enc = device.createCommandEncoder(); work(enc); device.queue.submit([enc.finish()]); };
  const compute = (work) => submit((enc) => { const pass = enc.beginComputePass(); work(pass); pass.end(); });

  const seed32 = hash32(seed), want = Array(k).fill(0), look = { dark: false, cvd: false };
  const on = { growth: false, collision: false, regrow: false, soldiers: false };
  // O que mudou no mapa ou nas formigas só vai para a placa no próximo `flush`. `edits` invalida as leituras em voo.
  const stale = { cells: true, land: true, ants: true, params: true, colors: true };
  let tick = 0, slots = 0, view = 0, edits = 0, dead = false, near = [0, 0, 0], bodies = new Float32Array();
  let collected = Array(k).fill(0), alive = Array(k).fill(0), soldiers = Array(k).fill(0), fights = [];

  const floats = new DataView(new ArrayBuffer(4)), bits = (x) => { floats.setFloat32(0, x); return floats.getUint32(0); };
  const writeUniform = () => {
    // Muitas formigas: pontos menores, para as trilhas continuarem à vista.
    const size = Math.max(0.25, 0.7 * Math.min(1, Math.sqrt(20000 / Math.max(1, alive.reduce((x, y) => x + y)))));
    device.queue.writeBuffer(b.uni, 0, new Uint32Array([W, H, slots, tick, seed32, k, on.growth, on.collision, on.soldiers, shadow.raining(), view, bits(size), ...near.map(bits), 0]));
  };
  /** Vagas novas começam vazias. A primeira formiga da vaga n tem id n; as seguintes somam SLOTS. */
  const addSlots = (n) => {
    if (n <= slots) return;
    const data = new Uint32Array((n - slots) * 8);
    for (let j = slots; j < n; j++) { data[(j - slots) * 8 + 5] = j - SLOTS; data[(j - slots) * 8 + 7] = DEAD; }
    device.queue.writeBuffer(b.ants, slots * 32, data);
    slots = n;
  };
  const flush = () => {
    if (stale.cells) device.queue.writeBuffer(b.cells, 0, shadow.cells());
    if (stale.land) device.queue.writeBuffer(b.occ, CELLS, shadow.land());
    if (stale.params || stale.ants) {
      const cols = shadow.columns();
      want.forEach((n, c) => { cols[c * 12 + 11] = n; });
      device.queue.writeBuffer(b.cols, 0, cols);
    }
    if (stale.colors) device.queue.writeBuffer(b.pal, 0, App.palette(look.dark, look.cvd));
    if (stale.ants) {
      const total = want.reduce((x, y) => x + y);
      // Com crescimento sobram vagas para nascer.
      addSlots(on.growth ? Math.min(SLOTS, Math.max(2 * total, 20000)) : total);
      writeUniform();
      compute((pass) => { run(pass, passes.settle, 1); run(pass, passes.trim, slots); run(pass, passes.fill, slots); });
    }
    for (const key in stale) stale[key] = false;
  };
  /** Muda o mapa no espelho e leva à placa só as células que mudaram: o resto dela pode ser mais novo que o
   *  espelho. `force(i)` leva também as iguais; `wipe` zera o feromônio nelas. */
  const edit = (change, force = () => false, wipe = false) => {
    edits++;
    stale.land = true;
    if (stale.cells) return change(); // nada foi para a placa ainda: vai tudo junto
    const before = shadow.cells(), result = change(), after = shadow.cells(), differs = (i) => i < after.length && (before[i] !== after[i] || force(i));
    for (let i = 0; i < after.length; i++) {
      if (!differs(i)) continue;
      const from = i;
      while (differs(i)) i++;
      device.queue.writeBuffer(b.cells, from * 4, after.subarray(from, i));
      if (wipe) for (let c = 0; c < k; c++) for (const f of [b.home, b.food]) device.queue.writeBuffer(f, c * CELLS + from * 4, new Float32Array(i - from));
    }
    return result;
  };
  // Leituras uma de cada vez: todas usam o mesmo buffer. `parts` é [buffer, início, bytes]; null se a simulação acabou.
  let queue = Promise.resolve();
  const read = (parts, before) => (queue = queue.then(async () => {
    if (dead) return null;
    const size = parts.reduce((s, p) => s + p[2], 0);
    submit((enc) => {
      before?.(enc);
      let at = 0;
      for (const [from, start, bytes] of parts) { if (bytes) enc.copyBufferToBuffer(from, start, stage, at, bytes); at += bytes; }
      if (parts[0][2] === COUNTERS) enc.clearBuffer(b.counters, 48 * 4, 4); // combates já lidos
    });
    await stage.mapAsync(GPUMapMode.READ, 0, size);
    const raw = stage.getMappedRange(0, size);
    let at = 0;
    const out = parts.map(([, , bytes]) => new Uint32Array(raw.slice(at, at += bytes)));
    stage.unmap();
    return out;
  }).catch((e) => { if (!dead) console.warn(e); return null; }));

  const sim = {
    /** Roda n ticks. Um envio por tick, porque o tick vai no uniforme. */
    step(n = 1) {
      flush();
      for (let t = 0; t < n; t++) {
        writeUniform();
        const cols = shadow.columns(), fighting = want.some((_, c) => cols[c * 12 + 8] > 0);
        compute((pass) => {
          if (on.collision) {
            run(pass, passes.clear, W * H);
            run(pass, passes.markFree, slots);
            for (const p of passes.rounds) run(pass, p, slots);
          } else run(pass, passes.walk, slots);
          if (fighting) { run(pass, passes.clear, W * H); run(pass, passes.mark, slots); run(pass, passes.resolve, slots); }
          run(pass, passes.grow, 1);
          if (on.regrow) run(pass, passes.regrow, W * H);
          run(pass, passes.field, k * W * H);
        });
        shadow.seek(++tick);
      }
    },
    /** Lê da placa o placar e, se pedido, o mapa com os feromônios (`fields`), a formiga `ant` (id) e uma
     *  amostra dos corpos. Os outros métodos respondem com a última leitura. */
    async sync({ fields = false, ant = null, sample = false } = {}) {
      flush();
      const at = edits, n = fields ? k * CELLS : 0;
      const got = await read([
        [b.counters, 0, COUNTERS], [b.cells, 0, fields ? CELLS : 0], [b.home, 0, n], [b.food, 0, n],
        [b.ants, ant === null ? 0 : ant % SLOTS * 32, ant === null ? 0 : 32], [b.ants, 0, sample ? 32 * Math.min(slots, SAMPLE) : 0],
      ]);
      if (!got || dead) return;
      const [count, cells, home, food, one, some] = got, pick = (from) => [...count.subarray(from, from + k)];
      [collected, soldiers] = [pick(0), pick(40)];
      if (!stale.ants) alive = pick(24);
      fights = [...count.subarray(64, 64 + Math.min(count[48], COUNTERS / 4 - 64))];
      if (fields && at === edits) shadow.load(cells, new Float32Array(home.buffer), new Float32Array(food.buffer));
      if (ant !== null) shadow.load_ant(one[5] === ant && one[7] < k ? one : new Uint32Array());
      if (sample) {
        const f = new Float32Array(some.buffer), out = [];
        for (let i = 0; i < some.length; i += 8) if (some[i + 7] !== DEAD) out.push(f[i], f[i + 1], f[i + 2], some[i + 7] + 4 * (some[i + 3] & 3));
        bodies = Float32Array.from(out);
      }
    },
    draw() {
      flush();
      writeUniform();
      submit((enc) => {
        const pass = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 1, g: 1, b: 1, a: 1 } }] });
        pass.setPipeline(passes.bg.pipeline); pass.setBindGroup(0, bind(passes.bg)); pass.draw(3);
        pass.setPipeline(passes.ant.pipeline); pass.setBindGroup(0, bind(passes.ant)); pass.draw(6, slots);
        pass.end();
      });
    },
    /** Id da formiga mais perto do ponto, até `r` células. Ela já fica pronta para `inspect`. */
    async ant_near(x, y, r) {
      flush();
      near = [x, y, r];
      const key = await read([[b.counters, 49 * 4, 4]], (enc) => {
        device.queue.writeBuffer(b.counters, 49 * 4, new Uint32Array([0xffffffff]));
        writeUniform();
        const pass = enc.beginComputePass(); run(pass, passes.near, slots); pass.end();
      });
      if (!key || key[0][0] === 0xffffffff) return undefined;
      const ant = await read([[b.ants, (key[0][0] & 0xfffff) * 32, 32]]);
      if (!ant || dead || ant[0][7] >= k) return undefined;
      shadow.load_ant(ant[0]);
      return ant[0][5];
    },
    set_colony_ants(c, n) {
      if (c >= k) return;
      want[c] = alive[c] = Math.min(n, Math.floor(SLOTS / k));
      stale.ants = true;
    },
    set_ants(n) { for (let c = 0; c < k; c++) sim.set_colony_ants(c, n); },
    set_colony_param(c, name, value) { shadow.set_colony_param(c, name, value); stale.params = true; },
    set_growth(v) {
      on.growth = v;
      if (v && !stale.ants) addSlots(Math.min(SLOTS, Math.max(2 * slots, 20000)));
    },
    set_collision(v) { on.collision = v; },
    set_regrow(v) { on.regrow = v; },
    set_soldiers(v) { on.soldiers = v; },
    set_dark(v) { look.dark = v; stale.colors = true; shadow.set_dark(v); },
    set_cvd(v) { look.cvd = v; stale.colors = true; shadow.set_cvd(v); },
    set_view(v) { view = v; shadow.set_view(v); },
    set_map(map) { edit(() => shadow.set_map(map)); },
    set_ground(ground) { edit(() => shadow.set_ground(ground)); },
    set_heights(heights) { edit(() => shadow.set_heights(heights)); },
    /** Os pincéis de `App.paint`. Comida, parede e borracha valem para o círculo todo, mesmo onde o espelho já estava igual. */
    paint(x, y, r, brush) {
      const inside = (i) => (i % W - x) ** 2 + (Math.floor(i / W) - y) ** 2 <= r * r;
      edit(() => shadow.paint(x, y, r, brush), brush <= 2 ? inside : undefined, brush === 1);
    },
    move_nest(c, x, y) {
      const moved = edit(() => shadow.move_nest(c, x, y));
      if (moved) { stale.params = true; for (const f of [b.home, b.homeDep]) device.queue.writeBuffer(f, c * CELLS, new Float32Array(W * H)); }
      return moved;
    },
    tick: () => tick,
    ants_of: (c) => alive[c] ?? 0,
    soldiers_of: (c) => soldiers[c] ?? 0,
    collected_by: (c) => collected[c] ?? 0,
    /** Combates desde a leitura anterior. */
    fights: () => fights,
    /** Amostra das formigas (até SAMPLE vagas), no formato de `App.bodies`. */
    bodies: () => bodies,
    free() { dead = true; stage.destroy(); for (const name in b) b[name].destroy(); shadow.free(); },
  };
  for (const name of ['set_rain', 'raining', 'rain_change', 'begin_stroke', 'heights', 'map', 'nests', 'routes', 'inspect', 'render_ground']) sim[name] = (...args) => shadow[name](...args);
  sim.set_ants(ants);
  return sim;
}
