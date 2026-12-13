// Backend WebGPU opcional (protótipo, 1 colônia, sem combate nem crescimento). Porta `plan` e o passo
// de `Sim::step` (sim/src/lib.rs) para shaders: mesmo hash32, mesmas constantes. Não é bit a bit igual
// à CPU: a ordem das formigas que disputam comida e o `sin`/`cos`/`exp` da placa mudam o resultado.
// A CPU continua sendo o modo oficial (determinístico). Códigos de célula, como em `Sim::map`:
// 0 vazio, 1 parede, 2 ninho, 3 + n comida.
export const W = 256, H = 144, SCALE = 4;
const NEST = [128, 72], NEST_RADIUS = 4;

export function hash32(x) {
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15; x = Math.imul(x, 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

const COMMON = /* wgsl */ `
struct Ant { x: f32, y: f32, dir: f32, carrying: u32, age: u32, id: u32, drift: f32, pad: u32 };
struct Params { w: u32, h: u32, n: u32, tick: u32, seed: u32, evap: f32, sensor_angle: f32, sensor_dist: f32,
           turn: f32, noise: f32, drift: f32, nx: f32, ny: f32, p0: u32, p1: u32, p2: u32 };
@group(0) @binding(0) var<uniform> P: Params;
const PI = 3.14159265358979;
const TAU = 6.28318530717959;
`;

const ANTS_SHADER = COMMON + /* wgsl */ `
@group(0) @binding(1) var<storage, read_write> ants: array<Ant>;
@group(0) @binding(2) var<storage, read_write> cells: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read> home: array<f32>;
@group(0) @binding(4) var<storage, read> food: array<f32>;
@group(0) @binding(5) var<storage, read_write> home_dep: array<atomic<u32>>;
@group(0) @binding(6) var<storage, read_write> food_dep: array<atomic<u32>>;
@group(0) @binding(7) var<storage, read_write> counters: array<atomic<u32>>;

fn hash32(x0: u32) -> u32 {
  var x = x0;
  x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu;
  return x ^ (x >> 16u);
}
fn rnd(id: u32, k: u32) -> f32 {
  let h = hash32(P.seed ^ hash32(P.tick ^ hash32(id ^ hash32(k + 0x5bd1e995u))));
  return f32(h >> 8u) / 16777216.0;
}
fn idx(x: f32, y: f32) -> i32 {
  if (x < 0.0 || y < 0.0 || x >= f32(P.w) || y >= f32(P.h)) { return -1; }
  return i32(y) * i32(P.w) + i32(x);
}
fn cellv(i: i32) -> u32 { return atomicLoad(&cells[i]); }

fn sense(x: f32, y: f32, carrying: bool) -> f32 {
  let i = idx(x, y);
  if (i < 0 || cellv(i) == 1u) { return -1.0; }
  var best = 0.0;
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let j = idx(x + f32(dx), y + f32(dy));
      if (j < 0) { continue; }
      let v = cellv(j);
      if ((carrying && v == 2u) || (!carrying && v >= 4u)) { return 1e30; }
      best = max(best, select(food[j], home[j], carrying));
    }
  }
  return best;
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= P.n) { return; }
  var a = ants[gid.x];
  let carrying = a.carrying == 1u;
  // Fase 1 (plan): decide a direção e o passo.
  let left = sense(a.x + cos(a.dir - P.sensor_angle) * P.sensor_dist, a.y + sin(a.dir - P.sensor_angle) * P.sensor_dist, carrying);
  let front = sense(a.x + cos(a.dir) * P.sensor_dist, a.y + sin(a.dir) * P.sensor_dist, carrying);
  let right = sense(a.x + cos(a.dir + P.sensor_angle) * P.sensor_dist, a.y + sin(a.dir + P.sensor_angle) * P.sensor_dist, carrying);
  let best = max(left, max(front, right));
  let here = sense(a.x, a.y, carrying);
  var noise = P.noise;
  if (best < 0.02) {
    noise = max(noise, 0.35);
  } else if (here > 0.02 && best < here * 0.4) {
    a.dir += PI;
  } else if (front < left || front < right) {
    a.dir += select(P.turn, -P.turn, left > right);
  }
  a.dir += (rnd(a.id, 0u) * 2.0 - 1.0) * noise;
  if (carrying) {
    let want = atan2(P.ny - a.y, P.nx - a.x) + a.drift;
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
  let nx = a.x + cos(a.dir);
  let ny = a.y + sin(a.dir);
  let ni = idx(nx, ny);
  if (ni >= 0 && cellv(ni) != 1u) { a.x = nx; a.y = ny; } else { a.dir = rnd(a.id, 1u) * TAU; }

  // Fase 2 (apply): comida e ninho. A comida usa troca atômica, então só uma formiga leva cada unidade.
  let i = idx(a.x, a.y);
  if (a.carrying == 0u) {
    for (var t = 0; t < 4; t++) {
      let old = atomicLoad(&cells[i]);
      if (old < 4u) { break; }
      let r = atomicCompareExchangeWeak(&cells[i], old, select(old - 1u, 0u, old == 4u));
      if (r.exchanged) { a.carrying = 1u; a.age = 0u; a.dir += PI; break; }
    }
  } else if (cellv(i) == 2u) {
    atomicAdd(&counters[0], 1u);
    a.carrying = 0u; a.dir += PI;
  }
  if (cellv(i) == 2u) { a.age = 0u; a.drift = 0.0; }
  // Depósito: máximo de floats não negativos = máximo dos bits, então atomicMax em u32 serve.
  let strength = exp(-f32(a.age) * 0.005);
  if (a.carrying == 1u) { atomicMax(&food_dep[i], bitcast<u32>(strength)); }
  else { atomicMax(&home_dep[i], bitcast<u32>(strength)); }
  a.age += 1u;
  a.drift += (rnd(a.id, 2u) * 2.0 - 1.0) * P.drift;
  ants[gid.x] = a;
}
`;

const FIELD_SHADER = COMMON + /* wgsl */ `
@group(0) @binding(1) var<storage, read_write> home: array<f32>;
@group(0) @binding(2) var<storage, read_write> food: array<f32>;
@group(0) @binding(3) var<storage, read_write> home_dep: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> food_dep: array<atomic<u32>>;
// campo = max(campo, depósito do tick) * evaporação
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i >= P.w * P.h) { return; }
  home[i] = max(home[i], bitcast<f32>(atomicLoad(&home_dep[i]))) * P.evap;
  food[i] = max(food[i], bitcast<f32>(atomicLoad(&food_dep[i]))) * P.evap;
  atomicStore(&home_dep[i], 0u);
  atomicStore(&food_dep[i], 0u);
}
`;

const DRAW_SHADER = COMMON + /* wgsl */ `
@group(0) @binding(1) var<storage, read> ants: array<Ant>;
@group(0) @binding(2) var<storage, read> cells: array<u32>;
@group(0) @binding(3) var<storage, read> home: array<f32>;
@group(0) @binding(4) var<storage, read> food: array<f32>;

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
  if (v == 1u) { return vec4<f32>(26.0, 26.0, 26.0, 255.0) / 255.0; }
  if (v >= 4u) { return vec4<f32>(73.0, 164.0, 71.0, 255.0) / 255.0; }
  if (v == 2u) { return vec4<f32>(31.0, 143.0, 208.0, 255.0) / 255.0; }
  var rgb = mix(vec3<f32>(1.0), vec3<f32>(184.0, 218.0, 240.0) / 255.0, clamp(home[i] * 0.25, 0.0, 1.0));
  rgb = mix(rgb, vec3<f32>(176.0, 219.0, 168.0) / 255.0, clamp(food[i] * 1.2, 0.0, 1.0));
  return vec4<f32>(rgb, 1.0);
}

struct Out { @builtin(position) pos: vec4<f32>, @location(0) @interpolate(flat) carry: u32 };
@vertex
fn ant_vs(@builtin(vertex_index) v: u32, @builtin(instance_index) n: u32) -> Out {
  let a = ants[n];
  let q = vec2<f32>(f32(v == 1u || v == 4u || v == 5u), f32(v == 2u || v == 3u || v == 5u));
  let px = (vec2<f32>(a.x, a.y) + q * 0.7) * ${SCALE}.0;
  var o: Out;
  o.pos = vec4<f32>(px.x / (f32(P.w) * ${SCALE}.0) * 2.0 - 1.0, 1.0 - px.y / (f32(P.h) * ${SCALE}.0) * 2.0, 0.0, 1.0);
  o.carry = a.carrying;
  return o;
}
@fragment
fn ant_fs(o: Out) -> @location(0) vec4<f32> {
  if (o.carry == 1u) { return vec4<f32>(46.0, 122.0, 44.0, 255.0) / 255.0; }
  return vec4<f32>(14.0, 95.0, 145.0, 255.0) / 255.0;
}
`;

/** Cria a sim na GPU, ou devolve null se o navegador não tem WebGPU. `map` opcional: Uint8Array W*H. */
export async function createGpu(canvas, { ants = 100000, seed = 1, map = null } = {}) {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) return null;
  const device = await adapter.requestDevice();
  const ctx = canvas.getContext('webgpu');
  const format = navigator.gpu.getPreferredCanvasFormat();
  canvas.width = W * SCALE; canvas.height = H * SCALE;
  ctx.configure({ device, format, alphaMode: 'opaque' });

  const buf = (size, usage, init) => {
    const b = device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC | GPUBufferUsage.STORAGE, mappedAtCreation: !!init });
    if (init) { new init.constructor(b.getMappedRange()).set(init); b.unmap(); }
    return b;
  };
  const S = GPUBufferUsage.STORAGE;
  const cellsInit = new Uint32Array(W * H);
  if (map) map.forEach((v, i) => { cellsInit[i] = v; });
  else paintDisc(cellsInit, 188, 52, 6, 23); // comida a 60 células do ninho, como o teste da CPU
  for (let y = -NEST_RADIUS; y <= NEST_RADIUS; y++) for (let x = -NEST_RADIUS; x <= NEST_RADIUS; x++) {
    if (x * x + y * y <= NEST_RADIUS ** 2) cellsInit[(NEST[1] + y) * W + NEST[0] + x] = 2;
  }
  const seed32 = hash32((seed >>> 0) ^ 0);
  const state = { n: 0, tick: 0 };
  const antsBuf = device.createBuffer({ size: 32 * 1_000_000, usage: S | GPUBufferUsage.COPY_DST });
  const cells = buf(W * H * 4, S, cellsInit);
  const field = () => buf(W * H * 4, S, new Float32Array(W * H));
  const home = field(), food = field();
  const homeDep = buf(W * H * 4, S, new Uint32Array(W * H)), foodDep = buf(W * H * 4, S, new Uint32Array(W * H));
  const counters = buf(16, S, new Uint32Array(4));
  const stage = device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const uni = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const params = { evap: 0.995, sensor_angle: 0.6, sensor_dist: 5, turn: 0.35, noise: 0.15, drift: 0.06 };

  const writeUniform = () => {
    const u = new ArrayBuffer(64), d = new DataView(u);
    [W, H, state.n, state.tick, seed32].forEach((v, k) => d.setUint32(k * 4, v, true));
    [params.evap, params.sensor_angle, params.sensor_dist, params.turn, params.noise, params.drift, NEST[0], NEST[1]]
      .forEach((v, k) => d.setFloat32(20 + k * 4, v, true));
    device.queue.writeBuffer(uni, 0, u);
  };

  const compute = (code, entries) => {
    const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: 'main' } });
    const bind = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [uni, ...entries].map((buffer, binding) => ({ binding, resource: { buffer } })) });
    return { pipeline, bind };
  };
  const antsPass = compute(ANTS_SHADER, [antsBuf, cells, home, food, homeDep, foodDep, counters]);
  const fieldPass = compute(FIELD_SHADER, [home, food, homeDep, foodDep]);

  const drawModule = device.createShaderModule({ code: DRAW_SHADER });
  const bgPipe = device.createRenderPipeline({ layout: 'auto', vertex: { module: drawModule, entryPoint: 'bg_vs' }, fragment: { module: drawModule, entryPoint: 'bg_fs', targets: [{ format }] } });
  const antPipe = device.createRenderPipeline({ layout: 'auto', vertex: { module: drawModule, entryPoint: 'ant_vs' }, fragment: { module: drawModule, entryPoint: 'ant_fs', targets: [{ format }] } });
  // Layout 'auto' só tem os bindings que o shader usa: cada pipeline recebe só os seus.
  const drawBind = (pipe, used) => device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: used.map(([binding, buffer]) => ({ binding, resource: { buffer } })) });
  const bgBind = drawBind(bgPipe, [[0, uni], [2, cells], [3, home], [4, food]]);
  const antBind = drawBind(antPipe, [[0, uni], [1, antsBuf]]);

  function setAnts(n) {
    n = Math.min(n, 1_000_000);
    const data = new ArrayBuffer(n * 32), f = new Float32Array(data), u = new Uint32Array(data);
    for (let k = 0; k < n; k++) {
      f[k * 8] = NEST[0]; f[k * 8 + 1] = NEST[1];
      f[k * 8 + 2] = (hash32(seed32 ^ k) >>> 8) / 16777216 * Math.PI * 2;
      u[k * 8 + 5] = k;
    }
    if (n) device.queue.writeBuffer(antsBuf, 0, data);
    state.n = n;
  }
  setAnts(ants);

  return {
    params,
    get ants() { return state.n; },
    get tick() { return state.tick; },
    setAnts,
    /** Roda n ticks. Um envio por tick, porque o tick vai no uniforme. */
    step(n = 1) {
      for (let k = 0; k < n; k++) {
        writeUniform();
        const enc = device.createCommandEncoder();
        const pass = enc.beginComputePass();
        pass.setPipeline(antsPass.pipeline); pass.setBindGroup(0, antsPass.bind);
        pass.dispatchWorkgroups(Math.ceil(state.n / 64));
        pass.setPipeline(fieldPass.pipeline); pass.setBindGroup(0, fieldPass.bind);
        pass.dispatchWorkgroups(Math.ceil(W * H / 64));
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
      pass.setPipeline(antPipe); pass.setBindGroup(0, antBind); pass.draw(6, state.n);
      pass.end();
      device.queue.submit([enc.finish()]);
    },
    /** 0 apaga, 1 parede, 2 comida. Ninho não é sobrescrito. */
    paint(x, y, r, brush) {
      const v = [0, 1, 23][brush];
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const px = x + dx, py = y + dy;
        if (dx * dx + dy * dy > r * r || px < 0 || py < 0 || px >= W || py >= H) continue;
        if ((px - NEST[0]) ** 2 + (py - NEST[1]) ** 2 <= (NEST_RADIUS + 1) ** 2) continue;
        device.queue.writeBuffer(cells, (py * W + px) * 4, new Uint32Array([v]));
      }
    },
    /** Comida entregue ao ninho até agora. */
    async collected() {
      const enc = device.createCommandEncoder();
      enc.copyBufferToBuffer(counters, 0, stage, 0, 16);
      device.queue.submit([enc.finish()]);
      await stage.mapAsync(GPUMapMode.READ);
      const n = new Uint32Array(stage.getMappedRange().slice(0))[0];
      stage.unmap();
      return n;
    },
    free() { device.destroy(); },
  };
}

function paintDisc(cells, cx, cy, r, v) {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) cells[(cy + y) * W + cx + x] = v;
}
