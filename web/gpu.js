// Backend WebGPU opcional (1 a 4 colônias, com combate, crescimento, colisão, terrenos, relevo e clima; sem soldados).
// Porta `plan`, `prick`, `fight`, `grow`
// e o passo de `Sim::step` (sim/src/lib.rs) para shaders: mesmo hash32, mesmas constantes. Não é bit a bit igual
// à CPU: a ordem das formigas que disputam comida e o `sin`/`cos`/`exp` da placa mudam o resultado.
// A CPU continua sendo o modo oficial (determinístico). Códigos de célula, como em `Sim::map`:
// 0 vazio, 1 parede, 3 + n comida, NEST_BASE + c ninho da colônia c (na CPU o mapa só diz "ninho").
export const W = 256, H = 144, SCALE = 4, MAX_COLONIES = 4;
const HEIGHT_MAX = 200, FOOD_CODE = 23, RAIN_EVERY = 1500, RAIN_TICKS = 300; // como em sim/src/lib.rs
const NEST_BASE = 0x10000, NEST_RADIUS = 4, DEAD = 255, RESERVE_TICKS = 3000, MAX_FOOD_CODE = 255;
// `counters` (u32): 0-3 coletada, 4-7 contagem do tick, 8-11 pedido de nascimento, 12-15 pedido de morte por
// fome, 16-19 entregas do tick, 20-23 reserva (f32), 24-27 formigas vivas (publicado pelo passo de crescimento).
// Mesmos ninhos de `NESTS` em sim/src/lib.rs.
const NESTS = [[[128, 72]], [[64, 72], [192, 72]], [[128, 22], [171, 97], [85, 97]], [[91, 35], [165, 35], [91, 109], [165, 109]]];

/** Morro (`up`) ou vale em `heights`, a partir do relevo `start` do começo da pincelada. Como `Sim::sculpt`. */
export function sculpt(heights, start, x, y, r, up) {
  const radius = 4 + 2 * r;
  for (let py = Math.max(0, y - radius); py < Math.min(H, y + radius); py++) for (let px = Math.max(0, x - radius); px < Math.min(W, x + radius); px++) {
    const d = Math.hypot(px - x, py - y) / radius, i = py * W + px;
    if (d >= 1) continue;
    const h = Math.trunc(Math.min(HEIGHT_MAX, radius * 0.375 * (1 + Math.cos(d * Math.PI)) * 8));
    heights[i] = up ? Math.max(heights[i], Math.min(start[i], 0) + h) : Math.min(heights[i], Math.max(start[i] - h, -HEIGHT_MAX));
  }
}

/** Ticks até a chuva começar ou parar, e se está chovendo no tick `t`. Como `Sim::raining` e `Sim::rain_change`. */
export function rainAt(t) {
  const phase = t % RAIN_EVERY, wet = t >= RAIN_EVERY && phase < RAIN_TICKS;
  return { wet, change: (wet ? RAIN_TICKS : RAIN_EVERY) - phase };
}

/** Onde o ninho `c` fica ao pedir (x, y): clampa à borda; null se encostar em outro. Mesma regra de `Sim::move_nest`. */
export function nestSpot(nests, c, x, y) {
  const m = NEST_RADIUS + 1;
  x = Math.min(Math.max(x, m), W - 1 - m); y = Math.min(Math.max(y, m), H - 1 - m);
  if (c < 0 || c >= nests.length || !nests.every(([nx, ny], i) => i === c || Math.hypot(nx - x, ny - y) > 2 * m)) return null;
  return [x, y];
}

export function hash32(x) {
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15; x = Math.imul(x, 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

const COMMON = /* wgsl */ `
struct Ant { x: f32, y: f32, dir: f32, carrying: u32, age: u32, id: u32, drift: f32, colony: u32 };
struct Params { w: u32, h: u32, n: u32, tick: u32, seed: u32, k: u32, q0: u32, q1: u32, q2: u32, q3: u32, q4: u32, q5: u32, q6: u32, q7: u32, q8: u32, q9: u32 };
struct Col { evap: f32, sensor_angle: f32, sensor_dist: f32, turn: f32, noise: f32, drift: f32, nx: f32, ny: f32, aggr: f32, upkeep: f32, deposit: f32, p1: f32 };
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
fn claim(i: i32, id: u32) -> bool {
  for (var t = 0; t < 4; t++) {
    let r = atomicCompareExchangeWeak(&occ[i], 0u, id);
    if (r.exchanged) { return true; }
    if (r.old_value != 0u) { return false; }
  }
  return false;
}

fn sense(x: f32, y: f32, carrying: bool, colony: u32) -> f32 {
  let base = colony * P.w * P.h;
  let i = idx(x, y);
  if (i < 0 || cellv(i) == 1u) { return -1.0; }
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
fn look(x0: f32, y0: f32, d: f32, dist: f32, carrying: bool, colony: u32) -> f32 {
  var x = x0; var y = y0; var r = 0.0;
  while (r < dist) {
    r = min(r + 1.0, dist);
    let nx = x0 + cos(d) * r; let ny = y0 + sin(d) * r;
    let i = idx(nx, ny);
    if (i < 0) { return -1.0; }
    if (cellv(i) == 1u || corner(x, y, nx, ny)) { return -1.0; }
    x = nx; y = ny;
  }
  return sense(x, y, carrying, colony);
}

// Inclinação à frente: positiva na subida (como Sim::slope).
fn high(i: i32) -> f32 { return f32(bitcast<i32>(land(i)) >> 16u) / 8.0; }
fn slope(a: Ant) -> f32 {
  let i = idx(a.x + cos(a.dir) * 2.0, a.y + sin(a.dir) * 2.0);
  if (i < 0) { return 0.0; }
  return (high(i) - high(idx(a.x, a.y))) / 2.0;
}
// Fase 1: decide a direção e dá o passo. slot é a posição dela em ants.
fn plan(ant: Ant, slot: u32) -> Ant {
  var a = ant;
  let cp = cols[a.colony];
  let carrying = a.carrying == 1u;
  // Lama e subida: só anda em parte dos ticks. A idade segue contando (como Sim::plan).
  let foot = footing(idx(a.x, a.y));
  let up = slope(a);
  let every = 1u + u32(up > 0.2) + u32(up > 0.6);
  if ((foot == 1u && (P.tick + a.id) % 3u != 0u) || (P.tick + a.id) % every != 0u) { return a; }
  let dist = select(cp.sensor_dist, max(cp.sensor_dist * 0.5, 2.0), foot == 3u); // no mato, a metade
  let left = look(a.x, a.y, a.dir - cp.sensor_angle, dist, carrying, a.colony);
  let front = look(a.x, a.y, a.dir, dist, carrying, a.colony);
  let right = look(a.x, a.y, a.dir + cp.sensor_angle, dist, carrying, a.colony);
  let best = max(left, max(front, right));
  let here = sense(a.x, a.y, carrying, a.colony);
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
  if (carrying && (best < 0.02 || a.age > 100u)) {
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
    if (P.q1 == 1u && ni != oi && !in_zone(nx, ny)) {
      // Colisão: reserva a célula de destino por troca atômica (uma formiga por célula fora da zona livre).
      if (claim(ni, slot + 1u)) { moved = true; }
      else {
        // Ocupada: desvia para uma célula livre ao lado (45° e 90°, lado sorteado); sem nenhuma, espera.
        // O rumo não muda: girar junto tiraria a formiga da trilha. A prioridade de quem carrega só existe na CPU.
        let sign = select(-1.0, 1.0, rnd(a.id, 6u) < 0.5);
        var offs = array<f32, 4>(0.8, -0.8, 1.6, -1.6);
        for (var t = 0; t < 4; t++) {
          let d = a.dir + offs[t] * sign;
          let tx = a.x + cos(d); let ty = a.y + sin(d);
          let ti = idx(tx, ty);
          if (ti < 0 || cellv(ti) == 1u || corner(a.x, a.y, tx, ty)) { continue; }
          if (in_zone(tx, ty) || claim(ti, slot + 1u)) { nx = tx; ny = ty; ni = ti; moved = true; break; }
        }
        bumped = !moved;
      }
    } else { moved = true; }
  }
  if (moved) {
    a.x = nx; a.y = ny;
    if (P.q1 == 1u && ni != oi && oi >= 0) { let r = atomicCompareExchangeWeak(&occ[oi], slot + 1u, 0u); }
    // Descida: um passo a mais em metade dos ticks.
    if (slope(a) < -0.2 && (P.tick + a.id) % 2u == 0u) {
      let tx = a.x + cos(a.dir); let ty = a.y + sin(a.dir);
      let ti = idx(tx, ty);
      if (ti >= 0 && cellv(ti) != 1u && !corner(a.x, a.y, tx, ty)) {
        if (P.q1 == 0u || ti == ni || in_zone(tx, ty) || claim(ti, slot + 1u)) {
          a.x = tx; a.y = ty;
          if (P.q1 == 1u && ti != ni) { let r = atomicCompareExchangeWeak(&occ[ni], slot + 1u, 0u); }
        }
      }
    }
  }
  else if (bumped) { /* esbarrou numa formiga: espera */ }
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

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= P.n) { return; }
  var a = ants[gid.x];
  if (a.colony == ${DEAD}u) {
    // Vaga livre: só nasce uma formiga se a colônia pediu (crescimento).
    for (var c = 0u; c < P.k; c++) {
      if (P.q0 == 1u && atomicLoad(&counters[8u + c]) == 1u && atomicCompareExchangeWeak(&counters[8u + c], 1u, 0u).exchanged) {
        a.x = cols[c].nx; a.y = cols[c].ny; a.dir = rnd(gid.x, 5u) * TAU;
        a.carrying = 0u; a.age = 0u; a.id = gid.x; a.drift = 0.0; a.colony = c;
        ants[gid.x] = a;
        break;
      }
    }
    return;
  }
  if (P.q2 == 1u) { atomicAdd(&counters[4u + a.colony], 1u); }
  if (P.q0 == 1u && atomicLoad(&counters[12u + a.colony]) == 1u && atomicCompareExchangeWeak(&counters[12u + a.colony], 1u, 0u).exchanged) {
    bury(u32(idx(a.x, a.y)), a.carrying == 1u);
    a.colony = ${DEAD}u; // morreu de fome
    ants[gid.x] = a;
    return;
  }
  let cp = cols[a.colony];
  a = plan(a, gid.x);

  // Fase 2 (apply): comida e ninho. A comida usa troca atômica, então só uma formiga leva cada unidade.
  let i = idx(a.x, a.y);
  if (a.carrying == 0u) {
    for (var t = 0; t < 4; t++) {
      let old = atomicLoad(&cells[i]);
      if (old < 4u || old >= 0x10000u) { break; }
      let r = atomicCompareExchangeWeak(&cells[i], old, select(old - 1u, 0u, old == 4u));
      if (r.exchanged) { a.carrying = 1u; a.age = 0u; a.dir += PI; break; }
    }
  } else if (cellv(i) == 0x10000u + a.colony) {
    atomicAdd(&counters[a.colony], 1u);
    atomicAdd(&counters[16u + a.colony], 1u);
    a.carrying = 0u; a.dir += PI;
  }
  if (cellv(i) == 0x10000u + a.colony) { a.age = 0u; a.drift = 0.0; }
  // Depósito: máximo de floats não negativos = máximo dos bits, então atomicMax em u32 serve.
  let strength = exp(-f32(a.age) * cp.deposit);
  let di = a.colony * P.w * P.h + u32(i);
  // Quem carrega há mais de 200 ticks está perdido: não marca trilha de comida (senão atrai as outras).
  if (a.carrying == 1u) { if (a.age <= 200u) { atomicMax(&food_dep[di], bitcast<u32>(strength)); } }
  else { atomicMax(&home_dep[di], bitcast<u32>(strength)); }
  a.age += 1u;
  a.drift += (rnd(a.id, 2u) * 2.0 - 1.0) * cp.drift;
  if (footing(i) == 4u && rnd(a.id, 7u) < 0.002) { bury(u32(i), a.carrying == 1u); a.colony = ${DEAD}u; } // espinhos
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
  if (rnd(id, 3u) >= cols[mine].aggr) {
    if (rnd(id, 4u) >= cols[foe].aggr) { return; }
    victim = gid.x; side = mine;
  }
  for (var t = 0; t < 32; t++) {
    let r = atomicCompareExchangeWeak(&ants[victim].colony, side, ${DEAD}u);
    if (r.exchanged) { bury(cell_of(victim), ants[victim].carrying == 1u); return; }
    if (r.old_value != side) { return; } // outra a matou primeiro
  }
}
`;

// Crescimento (porta de `Sim::grow`): uma thread por tick. Paga o custo, pede um nascimento ou uma morte por
// colônia (as formigas atendem no tick seguinte), publica a contagem e zera a do tick.
const GROW_SHADER = COMMON + /* wgsl */ `
@group(0) @binding(7) var<storage, read_write> counters: array<atomic<u32>>;
@compute @workgroup_size(1)
fn main() {
  for (var c = 0u; c < P.k; c++) {
    let n = f32(atomicLoad(&counters[4u + c]));
    atomicStore(&counters[24u + c], atomicLoad(&counters[4u + c]));
    atomicStore(&counters[4u + c], 0u);
    var store = bitcast<f32>(atomicLoad(&counters[20u + c])) + f32(atomicLoad(&counters[16u + c]));
    atomicStore(&counters[16u + c], 0u);
    if (P.q0 == 1u) {
      // Pedido não atendido (sem vaga ou sem formiga): devolve o custo.
      if (atomicExchange(&counters[8u + c], 0u) == 1u) { store += 1.0; }
      if (atomicExchange(&counters[12u + c], 0u) == 1u) { store -= 1.0; }
      let cost = n * cols[c].upkeep * (1.0 + cols[c].aggr);
      store -= cost;
      if (store >= cost * ${RESERVE_TICKS}.0 + 1.0) {
        store -= 1.0; atomicStore(&counters[8u + c], 1u);
      } else if (store < 0.0 && n > 0.0) {
        store += 1.0; atomicStore(&counters[12u + c], 1u);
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
  let home_w = pal[0].w;
  if (P.k == 1u) {
    rgb = mix(rgb, pal[27].rgb, clamp(home[i] * home_w, 0.0, 1.0));
    rgb = mix(rgb, pal[26].rgb, clamp(food[i] * 1.2, 0.0, 1.0));
  } else {
    for (var c = 0u; c < P.k; c++) {
      let j = c * P.w * P.h + i;
      rgb = mix(rgb, pal[18u + c].rgb, clamp(max(food[j] * 1.1, home[j] * home_w), 0.0, 1.0));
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
  let px = (vec2<f32>(a.x, a.y) + q * 0.7) * ${SCALE}.0;
  var o: Out;
  o.pos = vec4<f32>(px.x / (f32(P.w) * ${SCALE}.0) * 2.0 - 1.0, 1.0 - px.y / (f32(P.h) * ${SCALE}.0) * 2.0, 0.0, 1.0);
  o.carry = a.carrying;
  o.colony = a.colony;
  return o;
}
@fragment
fn ant_fs(o: Out) -> @location(0) vec4<f32> {
  return vec4<f32>(pal[select(22u + o.colony, 13u, o.carry == 1u)].rgb / 255.0, 1.0);
}
`;

/**
 * Cria a sim na GPU, ou devolve null se o navegador não tem WebGPU.
 * `ants` é por colônia; `colonies` de 1 a 4; `map` opcional: Uint8Array W*H (2 = ninho, ignorado:
 * os ninhos vêm de NESTS); `ground` (tipos de chão) e `heights` (relevo) opcionais, como em App.set_ground e
 * App.set_heights.
 */
export async function createGpu(canvas, { ants = 100000, colonies = 1, seed = 1, map = null, ground = null, heights = null } = {}) {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) return null;
  const device = await adapter.requestDevice();
  const ctx = canvas.getContext('webgpu');
  const format = navigator.gpu.getPreferredCanvasFormat();
  canvas.width = W * SCALE; canvas.height = H * SCALE;
  ctx.configure({ device, format, alphaMode: 'opaque' });

  const k = Math.min(Math.max(colonies | 0, 1), MAX_COLONIES);
  const nests = NESTS[k - 1].map((n) => [...n]); // cópia: o ninho pode ser movido
  const buf = (size, usage, init) => {
    const b = device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC | GPUBufferUsage.STORAGE, mappedAtCreation: !!init });
    if (init) { new init.constructor(b.getMappedRange()).set(init); b.unmap(); }
    return b;
  };
  const S = GPUBufferUsage.STORAGE;
  const cellsInit = new Uint32Array(W * H);
  if (map) map.forEach((v, i) => { cellsInit[i] = v === 2 ? 0 : v; });
  // Sem mapa: com 1 colônia, comida a 60 células do ninho (como o teste da CPU); com mais, no centro.
  else if (k === 1) paintDisc(cellsInit, 188, 52, 6, 23);
  else paintDisc(cellsInit, W / 2, H / 2, 8, 23);
  // Terreno: fica também em JS, para pintar sem ler a GPU. Sobe inteiro quando muda.
  const floor = Uint8Array.from(ground ?? new Uint8Array(W * H)), relief = Int16Array.from(heights ?? new Int16Array(W * H)), start = relief.slice();
  const source = Uint8Array.from(cellsInit, (v) => (v >= 4 ? 8 : 0)), wall = Uint8Array.from(cellsInit, (v) => (v === 1 ? 1 : 0));
  let landDirty = true, thorns = false;
  nests.forEach(([nx, ny], c) => {
    for (let y = -NEST_RADIUS; y <= NEST_RADIUS; y++) for (let x = -NEST_RADIUS; x <= NEST_RADIUS; x++) {
      if (x * x + y * y <= NEST_RADIUS ** 2) cellsInit[(ny + y) * W + nx + x] = NEST_BASE + c;
    }
  });
  const seed32 = hash32((seed >>> 0) ^ 0);
  const state = { n: 0, per: 0, tick: 0, slots: 0, growth: false, collision: false, regrow: false, rain: false };
  const FIELD = MAX_COLONIES * W * H * 4;
  const antsBuf = device.createBuffer({ size: 32 * 1_000_000, usage: S | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
  const cells = buf(W * H * 4, S, cellsInit);
  const home = buf(FIELD, S, new Float32Array(MAX_COLONIES * W * H)), food = buf(FIELD, S, new Float32Array(MAX_COLONIES * W * H));
  const homeDep = buf(FIELD, S, new Uint32Array(MAX_COLONIES * W * H)), foodDep = buf(FIELD, S, new Uint32Array(MAX_COLONIES * W * H));
  const counters = buf(128, S, new Uint32Array(32));
  const occ = buf(2 * W * H * 4, S);
  const stage = device.createBuffer({ size: 128, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const uni = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const palUni = device.createBuffer({ size: 28 * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const colUni = device.createBuffer({ size: 192, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  // Parâmetros por colônia, como `Params` da CPU (mesmos nomes e padrões).
  const params = Array.from({ length: MAX_COLONIES }, () => ({ evap: 0.995, deposit: 0.005, sensor_angle: 0.6, sensor_dist: 5, turn: 0.35, noise: 0.15, drift: 0.06, aggression: 0, upkeep: 0.0005 }));

  /** Combate, crescimento e espinhos mudam o número de formigas: só então vale contar. */
  const fights = () => params.some((p, c) => c < k && p.aggression > 0), counts = () => state.growth || thorns || fights();
  const writeLand = () => {
    if (!landDirty) return;
    device.queue.writeBuffer(occ, W * H * 4, Uint32Array.from(floor, (g, i) => (relief[i] << 16) | source[i] | g));
    thorns = floor.includes(4);
    landDirty = false;
  };
  const writeUniform = () => {
    writeLand();
    const u = new ArrayBuffer(64), d = new DataView(u);
    [W, H, state.slots, state.tick, seed32, k, state.growth ? 1 : 0, state.collision ? 1 : 0, counts() ? 1 : 0, state.rain && rainAt(state.tick).wet ? 1 : 0].forEach((v, i) => d.setUint32(i * 4, v, true));
    device.queue.writeBuffer(uni, 0, u);
    const f = new Float32Array(48);
    params.forEach((p, c) => {
      const [nx, ny] = nests[c] ?? [0, 0];
      f.set([p.evap, p.sensor_angle, p.sensor_dist, p.turn, p.noise, p.drift, nx, ny, p.aggression, p.upkeep, p.deposit], c * 12);
    });
    device.queue.writeBuffer(colUni, 0, f);
  };

  // 'auto' só tem os bindings que o ponto de entrada usa: cada passo recebe só os seus (o uniforme P entra sempre).
  const compute = (code, entries, entryPoint = 'main') => {
    const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint } });
    const bind = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [[0, uni], ...entries].map(([binding, buffer]) => ({ binding, resource: { buffer } })) });
    return { pipeline, bind };
  };
  const antsPass = compute(ANTS_SHADER, [[1, antsBuf], [2, cells], [3, home], [4, food], [5, homeDep], [6, foodDep], [7, counters], [8, colUni], [9, occ]]);
  const fieldPass = compute(FIELD_SHADER, [[1, home], [2, food], [3, homeDep], [4, foodDep], [8, colUni], [9, occ]]);
  const regrowPass = compute(REGROW_SHADER, [[2, cells], [9, occ]]);
  const fightPasses = [
    [compute(FIGHT_SHADER, [[9, occ]], 'clear'), W * H],
    [compute(FIGHT_SHADER, [[1, antsBuf], [9, occ]], 'mark'), 0],
    [compute(FIGHT_SHADER, [[1, antsBuf], [2, cells], [7, counters], [8, colUni], [9, occ]], 'resolve'), 0],
  ];
  const markCol = compute(FIGHT_SHADER, [[1, antsBuf], [8, colUni], [9, occ]], 'mark_col');
  const growPass = compute(GROW_SHADER, [[7, counters], [8, colUni]]);

  const drawModule = device.createShaderModule({ code: DRAW_SHADER });
  const bgPipe = device.createRenderPipeline({ layout: 'auto', vertex: { module: drawModule, entryPoint: 'bg_vs' }, fragment: { module: drawModule, entryPoint: 'bg_fs', targets: [{ format }] } });
  const antPipe = device.createRenderPipeline({ layout: 'auto', vertex: { module: drawModule, entryPoint: 'ant_vs' }, fragment: { module: drawModule, entryPoint: 'ant_fs', targets: [{ format }] } });
  // Layout 'auto' só tem os bindings que o shader usa: cada pipeline recebe só os seus.
  const drawBind = (pipe, used) => device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: used.map(([binding, buffer]) => ({ binding, resource: { buffer } })) });
  const bgBind = drawBind(bgPipe, [[0, uni], [2, cells], [3, home], [4, food], [5, occ], [6, palUni]]);
  const antBind = drawBind(antPipe, [[0, uni], [1, antsBuf], [6, palUni]]);

  /** Vagas = formigas + folga para nascer (só com crescimento); a folga começa vazia (colônia DEAD). */
  const slotsFor = (n) => (state.growth ? Math.min(1_000_000, n * 2) : n);
  function fillSlots(from, to) {
    const data = new ArrayBuffer((to - from) * 32), u = new Uint32Array(data);
    for (let j = 0; j < to - from; j++) u[j * 8 + 7] = DEAD;
    if (to > from) device.queue.writeBuffer(antsBuf, from * 32, data);
  }
  function resetCounters() {
    const c = new Uint32Array(28);
    // Reserva inicial como na CPU: formigas × custo × RESERVE_TICKS.
    for (let i = 0; i < k; i++) c[20 + i] = new Uint32Array(new Float32Array([state.n / k * params[i].upkeep * RESERVE_TICKS]).buffer)[0];
    device.queue.writeBuffer(counters, 16, c.subarray(4)); // a coleta (0-3) é mantida
  }
  /** `per` formigas por colônia (no máximo 1 milhão no total). As formigas se alternam entre colônias. */
  function setAnts(per) {
    per = Math.min(per, Math.floor(1_000_000 / k));
    const n = per * k;
    const data = new ArrayBuffer(n * 32), f = new Float32Array(data), u = new Uint32Array(data);
    for (let j = 0; j < n; j++) {
      const c = j % k;
      f[j * 8] = nests[c][0]; f[j * 8 + 1] = nests[c][1];
      f[j * 8 + 2] = (hash32(seed32 ^ j) >>> 8) / 16777216 * Math.PI * 2;
      u[j * 8 + 5] = j;
      u[j * 8 + 7] = c;
    }
    if (n) device.queue.writeBuffer(antsBuf, 0, data);
    state.n = n; state.per = per; state.slots = slotsFor(n);
    fillSlots(n, state.slots);
    resetCounters();
  }
  setAnts(ants);

  return {
    params,
    colonies: k,
    get ants() { return state.n; },
    get growth() { return state.growth; },
    get tick() { return state.tick; },
    setAnts,
    /** Liga ou desliga a colisão: uma formiga por célula fora do ninho; quem esbarra fica parada e muda de rumo. */
    setCollision(on) { state.collision = !!on; },
    get collision() { return state.collision; },
    setRegrow(on) { state.regrow = !!on; },
    setRain(on) { state.rain = !!on; },
    /** Cores do mapa: o que App.palette devolve. */
    setPalette(colors) { device.queue.writeBuffer(palUni, 0, colors); },
    /** Posições [x0, y0, x1, y1, ...] das formigas vivas (para testes; lê a GPU, é lento). */
    async positions() {
      const size = state.slots * 32;
      const read = device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      const enc = device.createCommandEncoder();
      enc.copyBufferToBuffer(antsBuf, 0, read, 0, size);
      device.queue.submit([enc.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const f = new Float32Array(read.getMappedRange().slice(0)), u = new Uint32Array(f.buffer);
      read.destroy();
      const out = [];
      for (let j = 0; j < state.slots; j++) if (u[j * 8 + 7] !== DEAD) out.push(f[j * 8], f[j * 8 + 1]);
      return out;
    },
    /** Liga ou desliga o crescimento: comida entregue vira formigas, e a fome mata. Ligar abre vagas para nascer. */
    setGrowth(on) {
      state.growth = !!on;
      const slots = slotsFor(state.n);
      if (slots > state.slots) { fillSlots(state.slots, slots); state.slots = slots; }
    },
    /** Muda um parâmetro de uma colônia (c) ou de todas (c < 0). */
    setParam(c, name, value) {
      for (const [i, p] of params.entries()) if (c < 0 || c === i) p[name] = value;
    },
    /** Roda n ticks. Um envio por tick, porque o tick vai no uniforme. */
    step(n = 1) {
      for (let t = 0; t < n; t++) {
        writeUniform();
        const enc = device.createCommandEncoder();
        const pass = enc.beginComputePass();
        if (state.collision) { // ocupação no início do tick: limpa e marca cada formiga fora do ninho
          const [{ pipeline, bind }] = fightPasses[0];
          pass.setPipeline(pipeline); pass.setBindGroup(0, bind); pass.dispatchWorkgroups(Math.ceil(W * H / 64));
          pass.setPipeline(markCol.pipeline); pass.setBindGroup(0, markCol.bind); pass.dispatchWorkgroups(Math.ceil(state.slots / 64));
        }
        pass.setPipeline(antsPass.pipeline); pass.setBindGroup(0, antsPass.bind);
        pass.dispatchWorkgroups(Math.ceil(state.slots / 64));
        if (fights()) {
          for (const [{ pipeline, bind }, cells] of fightPasses) {
            pass.setPipeline(pipeline); pass.setBindGroup(0, bind);
            pass.dispatchWorkgroups(Math.ceil((cells || state.slots) / 64));
          }
        }
        if (counts()) {
          pass.setPipeline(growPass.pipeline); pass.setBindGroup(0, growPass.bind); pass.dispatchWorkgroups(1);
        }
        if (state.regrow) { pass.setPipeline(regrowPass.pipeline); pass.setBindGroup(0, regrowPass.bind); pass.dispatchWorkgroups(Math.ceil(W * H / 64)); }
        pass.setPipeline(fieldPass.pipeline); pass.setBindGroup(0, fieldPass.bind);
        pass.dispatchWorkgroups(Math.ceil(k * W * H / 64));
        pass.end();
        device.queue.submit([enc.finish()]);
        state.tick++;
      }
    },
    draw() {
      writeUniform();
      const enc = device.createCommandEncoder();
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 1, g: 1, b: 1, a: 1 } }] });
      pass.setPipeline(bgPipe); pass.setBindGroup(0, bgBind); pass.draw(3);
      pass.setPipeline(antPipe); pass.setBindGroup(0, antBind); pass.draw(6, state.slots);
      pass.end();
      device.queue.submit([enc.finish()]);
    },
    /** Posições atuais dos ninhos: [[x, y], ...]. */
    nests: () => nests.map((n) => [...n]),
    /** Move o ninho c; false se não couber (borda ou outro ninho). Zera o feromônio de casa dele. */
    moveNest(c, x, y) {
      const spot = nestSpot(nests, c, x, y);
      if (!spot) return false;
      const [ox, oy] = nests[c], disc = (cx, cy, v) => {
        for (let dy = -NEST_RADIUS; dy <= NEST_RADIUS; dy++) for (let dx = -NEST_RADIUS; dx <= NEST_RADIUS; dx++) {
          if (dx * dx + dy * dy <= NEST_RADIUS ** 2) { wall[(cy + dy) * W + cx + dx] = 0; device.queue.writeBuffer(cells, ((cy + dy) * W + cx + dx) * 4, new Uint32Array([v])); }
        }
      };
      disc(ox, oy, 0); disc(spot[0], spot[1], NEST_BASE + c); // o que o ninho cobre se perde
      nests[c] = spot;
      device.queue.writeBuffer(home, c * W * H * 4, new Float32Array(W * H));
      return true;
    },
    /** Começa uma pincelada: morro e vale contam a altura a partir do relevo de agora. */
    beginStroke() { start.set(relief); },
    /** Os pincéis e as regras de `Sim::paint`: 0 borracha, 1 parede, 2 comida, 3 a 6 tipos de chão, 7 morro, 8 vale. */
    paint(x, y, r, brush) {
      landDirty = true;
      if (brush >= 7) { sculpt(relief, start, x, y, r, brush === 7); return; }
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const px = x + dx, py = y + dy, i = py * W + px;
        if (dx * dx + dy * dy > r * r || px < 0 || py < 0 || px >= W || py >= H) continue;
        if (brush === 0) relief[i] = start[i] = 0;
        if (nests.some(([nx, ny]) => (px - nx) ** 2 + (py - ny) ** 2 <= (NEST_RADIUS + 1) ** 2)) continue;
        // Parede e borracha tiram o chão especial; comida fica por cima dele; chão especial tira a parede.
        const old = wall[i];
        if (brush > 2) floor[i] = brush - 2;
        else if (brush === 2) source[i] = 8;
        else floor[i] = source[i] = 0;
        wall[i] = brush === 1 ? 1 : 0;
        if (brush <= 2 || old) device.queue.writeBuffer(cells, i * 4, new Uint32Array([[0, 1, FOOD_CODE][brush] ?? 0]));
      }
    },
    /** Comida entregue por colônia até agora: array com `colonies` números. */
    async collected() { return (await this.stats()).collected; },
    /** { collected, alive, store } por colônia. `alive` só vale com crescimento, combate ou espinhos (vem do passo de contagem). */
    async stats() {
      const enc = device.createCommandEncoder();
      enc.copyBufferToBuffer(counters, 0, stage, 0, 112);
      device.queue.submit([enc.finish()]);
      await stage.mapAsync(GPUMapMode.READ);
      const raw = stage.getMappedRange().slice(0);
      stage.unmap();
      const u = new Uint32Array(raw), f = new Float32Array(raw);
      const pick = (arr, from) => [...arr.slice(from, from + k)];
      return { collected: pick(u, 0), alive: pick(u, 24), store: pick(f, 20) };
    },
    free() { device.destroy(); },
  };
}

function paintDisc(cells, cx, cy, r, v) {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) cells[(cy + y) * W + cx + x] = v;
}
