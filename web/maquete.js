// Maquete 3D do mapa, em WebGL2 puro. Só desenha: lê o mapa, o relevo e as formigas, não muda a simulação.
// Uma célula vale 1 nos três eixos; x vai para a direita, z para baixo no mapa e y para cima.
import { drops, FALL } from './chuva.js';
import { tr } from './idioma.js';
import { W, H } from './percurso.js';

const WALL = 4, BASE = 5, STEPS = 8; // altura da parede, base abaixo do ponto mais baixo e unidades de altura por célula
const FOV = 0.6, TAU = 2 * Math.PI;

/** Altura do chão nos cantos das células ((W + 1) x (H + 1)): média das células em volta, mais a cúpula dos ninhos. */
export function corners(heights, nests) {
  const v = new Float32Array((W + 1) * (H + 1));
  for (let y = 0; y <= H; y++) for (let x = 0; x <= W; x++) {
    const x0 = Math.max(0, x - 1), x1 = Math.min(W - 1, x), y0 = Math.max(0, y - 1) * W, y1 = Math.min(H - 1, y) * W;
    let h = (heights[y0 + x0] + heights[y0 + x1] + heights[y1 + x0] + heights[y1 + x1]) / 4 / STEPS;
    for (let c = 0; c < nests.length; c += 2) h += 2.5 * Math.max(0, 1 - ((x - nests[c]) ** 2 + (y - nests[c + 1]) ** 2) / 36);
    v[y * (W + 1) + x] = h;
  }
  return v;
}

/** Altura do chão num ponto qualquer do mapa. */
export function heightAt(v, x, y) {
  const i = Math.min(W - 1, Math.max(0, Math.floor(x))), j = Math.min(H - 1, Math.max(0, Math.floor(y))), a = x - i, b = y - j, k = j * (W + 1) + i;
  return (v[k] * (1 - a) + v[k + 1] * a) * (1 - b) + (v[k + W + 1] * (1 - a) + v[k + W + 2] * a) * b;
}

/** Malha do terreno: por vértice, posição (3), normal (3) e ponto na pintura do mapa (2; negativo é a base). */
export function terrain(map, v) {
  const out = [], bottom = v.reduce((a, b) => Math.min(a, b), 0) - BASE, at = (x, y) => v[y * (W + 1) + x], wall = (x, y) => map[y * W + x] === 1;
  const quad = (p, n, uv) => { for (const k of [0, 1, 2, 0, 2, 3]) out.push(...p[k], ...(n[k] ?? n[0]), ...(uv[k] ?? uv[0])); };
  const up = (x, y) => [at(Math.max(0, x - 1), y) - at(Math.min(W, x + 1), y), 2, at(x, Math.max(0, y - 1)) - at(x, Math.min(H, y + 1))];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const lift = wall(x, y) ? WALL : 0, ends = [[x, y], [x, y + 1], [x + 1, y + 1], [x + 1, y]];
    quad(ends.map(([a, b]) => [a, at(a, b) + lift, b]), ends.map(([a, b]) => up(a, b)), ends.map(([a, b]) => [a / W, b / H]));
    // Lados: da parede até o chão vizinho e, na borda do mapa, até o fundo da maquete.
    const mid = [(x + 0.5) / W, (y + 0.5) / H];
    ends.forEach(([ax, ay], k) => {
      const [bx, by] = ends[(k + 1) % 4], [dx, dy] = [[-1, 0], [0, 1], [1, 0], [0, -1]][k], nx = x + dx, ny = y + dy;
      const edge = nx < 0 || ny < 0 || nx >= W || ny >= H, side = (top, low, uv) => quad([[ax, at(ax, ay) + top, ay], [ax, low ?? at(ax, ay), ay], [bx, low ?? at(bx, by), by], [bx, at(bx, by) + top, by]], [[dx, 0, dy]], [uv]);
      if (lift && (edge || !wall(nx, ny))) side(lift, null, mid);
      if (edge) side(0, bottom, [-1, -1]);
    });
  }
  return new Float32Array(out);
}

/** Matriz da câmera (colunas em sequência): gira em volta do alvo, com perspectiva. */
export function view({ yaw, pitch, dist, x, z }, aspect) {
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)], f = 1 / Math.tan(FOV / 2), near = 2, far = 1500;
  // Eixos da câmera: direita, cima e para trás.
  const r = [cy, 0, -sy], u = [-sy * sp, cp, -cy * sp], b = [sy * cp, sp, cy * cp], dot = (a) => a[0] * x + a[2] * z;
  const p = (far + near) / (near - far), q = 2 * far * near / (near - far), out = [];
  for (let k = 0; k < 3; k++) out.push(f / aspect * r[k], f * u[k], p * b[k], -b[k]);
  out.push(-f / aspect * dot(r), -f * dot(u), p * (-dot(b) - dist) + q, dot(b) + dist);
  return out;
}

/** Câmera inicial: o mapa inteiro, visto de frente e do alto. */
export const camera = (aspect = 16 / 9) => ({ yaw: 0, pitch: 0.9, dist: 75 + W / 2 / Math.tan(FOV / 2) / Math.min(aspect, 16 / 9), x: W / 2, z: H / 2 });

// Esfera e cubo de lado 1, em triângulos: posição (3) e normal (3).
function ball(ox, sx, sy, sz, n = 6, m = 4) {
  const out = [], at = (i, j) => { const a = i / n * TAU, b = j / m * Math.PI, p = [Math.cos(b), Math.sin(b) * Math.cos(a), Math.sin(b) * Math.sin(a)]; return [ox + p[0] * sx, p[1] * sy, p[2] * sz, p[0], p[1], p[2]]; };
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) out.push(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1));
  return out.flat();
}
function cube() {
  const out = [];
  for (const k of [0, 1, 2]) for (const s of [-0.5, 0.5]) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
    const p = [0, 0, 0], n = [0, 0, 0];
    p[k] = s; p[(k + 1) % 3] = a / 2; p[(k + 2) % 3] = b / 2; n[k] = 2 * s;
    out.push(p[0], p[1] + 0.5, p[2], ...n);
  }
  return out;
}
/** Formiga virada para +x: três partes do corpo e seis pernas. */
function antMesh() {
  const out = [...ball(-0.85, 0.65, 0.42, 0.45), ...ball(0.05, 0.4, 0.26, 0.26), ...ball(0.75, 0.38, 0.32, 0.36)];
  for (const s of [-1, 1]) for (const x of [-0.3, 0.1, 0.45]) for (const p of [[x - 0.07, 0, 0], [x + 0.07, 0, 0], [x + (x - 0.1) * 1.4, -0.5, s * 0.95]]) out.push(...p, 0, 1, 0);
  return out;
}

const LIGHT = 'float light(vec3 n) { return 0.44 + 0.7 * max(dot(normalize(n), normalize(vec3(-0.45, 0.8, -0.4))), 0.0); }';
const GROUND = [`#version 300 es
uniform mat4 cam; layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec2 t; out vec3 vn; out vec2 vt;
void main() { vn = n; vt = t; gl_Position = cam * vec4(p, 1); }`, `#version 300 es
precision highp float; uniform sampler2D skin; uniform vec3 base; uniform float wet; in vec3 vn; in vec2 vt; out vec4 o; ${LIGHT}
void main() {
  vec3 c = vt.x < 0.0 ? base : texture(skin, vt).rgb;
  if (vt.x >= 0.0 && vn.y == 0.0) c = mix(c, vec3(0.5), 0.3); // lado da parede: não some no preto
  o = vec4(c * light(vn) * (1.0 - 0.18 * wet), 1);
}`];
// Objetos repetidos (formigas, comida, chuva): lugar e giro, tamanho, cor.
const THING = [`#version 300 es
uniform mat4 cam; layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec4 at; layout(location=3) in vec3 size; layout(location=4) in vec3 color; out vec3 vn, vc;
vec3 spin(vec3 v) { float c = cos(at.w), s = sin(at.w); return vec3(v.x * c - v.z * s, v.y, v.x * s + v.z * c); }
void main() { vn = spin(n); vc = color; gl_Position = cam * vec4(at.xyz + spin(p * size), 1); }`, `#version 300 es
precision highp float; in vec3 vn, vc; out vec4 o; ${LIGHT}
void main() { o = vec4(vc * light(vn), 1); }`];
const EACH = 10; // números por objeto

/** Liga a maquete a um canvas. Lança erro se o navegador não tem WebGL2. */
export function createModel(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true });
  if (!gl) throw new Error(tr('este navegador não tem WebGL2'));
  const program = (src) => {
    const p = gl.createProgram();
    src.forEach((code, k) => { const s = gl.createShader(k ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER); gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(p, s); });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return { p, u: (name) => gl.getUniformLocation(p, name) };
  };
  const ground = program(GROUND), thing = program(THING);
  /** Vértices de uma malha: `sizes` são os números de cada atributo; `each` é o começo dos que valem por objeto. */
  const attribs = (buffer, sizes, first = 0) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    let off = 0;
    const stride = 4 * sizes.reduce((a, b) => a + b);
    sizes.forEach((n, k) => { gl.enableVertexAttribArray(first + k); gl.vertexAttribPointer(first + k, n, gl.FLOAT, false, stride, off); if (first) gl.vertexAttribDivisor(first + k, 1); off += 4 * n; });
  };
  const land = { vao: gl.createVertexArray(), buf: gl.createBuffer(), n: 0 };
  gl.bindVertexArray(land.vao);
  attribs(land.buf, [3, 3, 2]);
  const kind = (mesh) => {
    const vao = gl.createVertexArray(), shape = gl.createBuffer(), list = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, shape);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh), gl.STATIC_DRAW);
    attribs(shape, [3, 3]);
    attribs(list, [4, 3, 3], 2);
    return (data) => {
      if (!data.length) return;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, list);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STREAM_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.length / 6, data.length / EACH);
    };
  };
  const ants = kind(antMesh()), loads = kind(ball(0, 0.5, 0.5, 0.5)), blocks = kind(cube());
  const skin = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, skin);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.enable(gl.DEPTH_TEST);

  // A malha só é refeita quando parede, relevo ou ninho muda.
  let v, old = {};
  const same = (a, b) => a?.length === b.length && a.every((x, i) => x === b[i]);
  function shape(map, heights, nests) {
    const walls = map.map((c) => (c === 1 ? 1 : 0));
    if (same(old.walls, walls) && same(old.heights, heights) && same(old.nests, nests)) return;
    old = { walls, heights, nests };
    v = corners(heights, nests);
    const mesh = terrain(walls, v);
    land.n = mesh.length / 8;
    gl.bindBuffer(gl.ARRAY_BUFFER, land.buf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
  }

  return {
    /** Um quadro. `paint` é a pintura do chão (canvas); as cores vêm como [r, g, b] de 0 a 1. */
    draw({ cam, map, heights, nests, bodies, paint, rain, clock, colors }) {
      const w = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2)), h = Math.round(canvas.clientHeight * Math.min(devicePixelRatio, 2));
      if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
      shape(map, heights, nests);
      const m = view(cam, w / h), food = [], body = [], load = [];
      for (let i = 0; i < map.length; i++) if (map[i] > 2) { const x = i % W + 0.5, y = Math.floor(i / W) + 0.5; food.push(x, heightAt(v, x, y) - 0.3, y, 0, 1, 0.6 + (map[i] - 3) * 0.09, 1, ...colors.food); }
      for (let i = 0; i < bodies.length; i += 4) {
        const [x, y, dir, k] = bodies.subarray(i, i + 4), s = k & 8 ? 1.5 : 1, z = heightAt(v, x, y) + 0.5 * s;
        body.push(x, z, y, dir, s, s, s, ...colors.ants[k & 3]);
        if (k & 4) load.push(x + Math.cos(dir) * 1.4, z + 0.25, y + Math.sin(dir) * 1.4, 0, 1, 1, 1, ...colors.food);
      }
      if (rain) for (const d of drops(clock)) if (d.phase < FALL) food.push(d.x * W, (1 - d.phase / FALL) * 70, d.y * H, 0, 0.35, 5 * rain, 0.35, ...colors.rain);
      gl.viewport(0, 0, w, h);
      gl.clearColor(...colors.sky, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(ground.p);
      gl.uniformMatrix4fv(ground.u('cam'), false, m);
      gl.uniform3fv(ground.u('base'), colors.base);
      gl.uniform1f(ground.u('wet'), rain);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paint);
      gl.bindVertexArray(land.vao);
      gl.drawArrays(gl.TRIANGLES, 0, land.n);
      gl.useProgram(thing.p);
      gl.uniformMatrix4fv(thing.u('cam'), false, m);
      blocks(food); ants(body); loads(load);
    },
  };
}

/** Arrastar gira; dois dedos, Shift ou botão direito deslocam; roda ou pinça aproxima; setas, + e - no teclado. */
export function controls(canvas, cam) {
  const held = new Map(), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const turn = (dx, dy) => { cam.yaw -= dx * 0.006; cam.pitch = clamp(cam.pitch + dy * 0.006, 0.12, 1.55); };
  const zoom = (k) => { cam.dist = clamp(cam.dist * k, 25, 900); };
  const slide = (dx, dy) => {
    const k = cam.dist * 2 * Math.tan(FOV / 2) / canvas.clientHeight, c = Math.cos(cam.yaw), s = Math.sin(cam.yaw);
    dy /= Math.max(0.4, Math.sin(cam.pitch));
    cam.x = clamp(cam.x - (dx * c + dy * s) * k, 0, W);
    cam.z = clamp(cam.z - (dy * c - dx * s) * k, 0, H);
  };
  const span = () => { const [a, b] = [...held.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); held.set(e.pointerId, [e.clientX, e.clientY]); });
  canvas.addEventListener('pointermove', (e) => {
    const from = held.get(e.pointerId);
    if (!from) return;
    const [dx, dy] = [e.clientX - from[0], e.clientY - from[1]], two = held.size === 2, before = two && span();
    held.set(e.pointerId, [e.clientX, e.clientY]);
    if (two) { zoom(before / Math.max(1, span())); slide(dx / 2, dy / 2); } else if (e.shiftKey || e.buttons & 6) slide(dx, dy); else turn(dx, dy);
  });
  for (const k of ['pointerup', 'pointercancel']) canvas.addEventListener(k, (e) => held.delete(e.pointerId));
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(clamp(e.deltaY, -200, 200) * 0.0015)); }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    const go = { ArrowLeft: () => turn(-15, 0), ArrowRight: () => turn(15, 0), ArrowUp: () => turn(0, 12), ArrowDown: () => turn(0, -12), '+': () => zoom(0.9), '=': () => zoom(0.9), '-': () => zoom(1.1) }[e.key];
    if (go && !e.ctrlKey && !e.metaKey) { e.preventDefault(); go(); }
  });
}
