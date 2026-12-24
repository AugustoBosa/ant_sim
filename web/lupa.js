// Lupa: acompanha uma formiga. Só lê a simulação: tudo aqui vem de App.inspect(id), a decisão que o
// motor vai tomar no próximo tick, com o mundo como está agora.
import { ant } from './ajuda.js';
import { locale, tr } from './idioma.js';

const COURSE = ['stuck', 'explore', 'back', 'left', 'right', 'straight'], HOMING = ['unused', 'used', 'blocked'], STEP = ['walked', 'wall', 'border'];
const GROUND = ['', 'na lama', 'na areia', 'no mato', 'nos espinhos'];

/** Dá nome aos números de App.inspect. null se a formiga morreu. */
export function read(v) {
  if (!v.length) return null;
  const [x, y, dir, carrying, age, colony, drift, angle] = v;
  return {
    x, y, dir, carrying: carrying === 1, age, colony, drift,
    sensors: [-angle, 0, angle].map((off, i) => ({ dir: dir + off, value: v[8 + i], reach: v[11 + i] })),
    here: v[14], course: COURSE[v[15]], homing: HOMING[v[16]], step: STEP[v[17]], next: [v[18], v[19]], ground: GROUND[v[20]], soldier: v[21] === 1, ran: v[22] === 1,
  };
}

/** O que ela está fazendo, em uma frase. */
export function doing(a) {
  if (a.course === 'stuck') return a.ground === 'na lama' ? tr('Na lama: espera este tick.') : tr('Sobe o morro: espera este tick.');
  if (a.soldier) return a.homing === 'used' ? tr('Soldado: volta para perto do ninho.') : tr('Soldado: patrulha perto do ninho.');
  const seen = a.sensors.some((s) => s.value === Infinity);
  if (a.carrying) {
    if (seen) return tr('Leva comida e já vê o ninho.');
    if (a.homing === 'used') return tr('Leva comida no rumo do ninho.');
    return a.course === 'explore' ? tr('Leva comida, sem trilha.') : tr('Leva comida pela trilha de casa.');
  }
  if (seen) return tr('Viu comida.');
  return a.course === 'explore' ? tr('Explora, sem trilha.') : tr('Segue a trilha de comida.');
}

/** Texto de uma leitura: parede, alvo à vista ou a força do cheiro. */
export const reading = (v, carrying) => (v === -1 ? tr('parede') : v === Infinity ? (carrying ? tr('ninho') : tr('comida')) : v.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

// Sensores: linha até onde cada um chegou; na ponta, a área 3 × 3 que ele cheira ou um X na parede.
function sensors(c, a, px, py, k, color, wall) {
  for (const s of a.sensors) {
    const x = px + Math.cos(s.dir) * s.reach * k, y = py + Math.sin(s.dir) * s.reach * k;
    c.strokeStyle = s.value === -1 ? wall : color;
    c.beginPath(); c.moveTo(px, py); c.lineTo(x, y); c.stroke();
    if (s.value === -1) {
      const r = k * 0.6;
      c.beginPath(); c.moveTo(x - r, y - r); c.lineTo(x + r, y + r); c.moveTo(x + r, y - r); c.lineTo(x - r, y + r); c.stroke();
    } else c.strokeRect(x - 1.5 * k, y - 1.5 * k, 3 * k, 3 * k);
  }
}

/** Quadro ampliado, com a formiga no centro. `map` é o canvas do mapa (256 × 144). */
export function drawLens(c, map, a, { focus, wall, paper, body }) {
  const { width: w, height: h } = c.canvas;
  c.fillStyle = paper;
  c.fillRect(0, 0, w, h);
  // Afasta o bastante para o sensor mais longo caber.
  const k = h / 2 / Math.max(7, ...a.sensors.map((s) => s.reach + 2.5));
  c.imageSmoothingEnabled = false;
  c.drawImage(map, w / 2 - a.x * k, h / 2 - a.y * k, map.width * k, map.height * k);
  c.lineWidth = 3;
  sensors(c, a, w / 2, h / 2, k, focus, wall);
  c.save();
  c.translate(w / 2, h / 2);
  c.scale(2.2, 2.2);
  ant(c, 0, 0, a.dir, body);
  c.restore();
}

/** No mapa: anel em volta da formiga e os sensores dela, no tamanho real. */
export function drawFocus(c, a, { focus, wall }) {
  const k = c.canvas.width / 256;
  c.clearRect(0, 0, c.canvas.width, c.canvas.height);
  if (!a) return;
  c.lineWidth = 2;
  sensors(c, a, a.x * k, a.y * k, k, focus, wall);
  c.strokeStyle = focus;
  c.lineWidth = 4;
  c.beginPath(); c.arc(a.x * k, a.y * k, 13, 0, 7); c.stroke();
}
