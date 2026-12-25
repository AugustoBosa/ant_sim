import { W, H } from './percurso.js';

// O que o usuário pintou, por célula, para refazer depois de "Reiniciar". Guarda o resultado das
// pinceladas, não cada uma: o tamanho é fixo por mais que se desenhe.
const ERASE = 0, WALL = 1, FOOD = 2, NONE = 255, KEEP = -32768; // KEEP: a altura é a do mapa
// de 3 em diante: lama e outros tipos de chão

export function createDrawing() {
  const top = new Uint8Array(W * H).fill(NONE), ground = new Uint8Array(W * H), height = new Int16Array(W * H).fill(KEEP);
  const each = (paint, test, brush) => { for (let i = 0; i < W * H; i++) if (test(i)) paint(i % W, Math.floor(i / W), 0, brush); };
  return {
    empty: true,
    /** Registra uma pincelada, com as regras de `Sim::paint`: comida fica sobre o chão; parede e borracha o tiram. */
    mark(x, y, r, brush) {
      this.empty = false;
      for (let py = Math.max(0, y - r); py <= Math.min(H - 1, y + r); py++) {
        for (let px = Math.max(0, x - r); px <= Math.min(W - 1, x + r); px++) {
          if ((px - x) ** 2 + (py - y) ** 2 > r * r) continue;
          const i = py * W + px;
          if (brush > FOOD) { ground[i] = brush; if (top[i] === WALL) top[i] = ERASE; continue; }
          top[i] = brush;
          if (brush !== FOOD) ground[i] = 0;
        }
      }
    },
    /** Refaz o desenho com `paint(x, y, raio, pincel)`. A ordem importa: a borracha e a parede tiram o chão. */
    replay(paint) {
      if (this.empty) return;
      each(paint, (i) => top[i] === ERASE, ERASE);
      each(paint, (i) => top[i] === WALL, WALL);
      for (const brush of new Set(ground)) if (brush) each(paint, (i) => ground[i] === brush, brush);
      each(paint, (i) => top[i] === FOOD, FOOD);
    },
    /** Registra o relevo que mudou entre `before` e `after` (App.heights). */
    raise(before, after) { this.empty = false; after.forEach((h, i) => { if (h !== before[i]) height[i] = h; }); },
    /** O relevo `h` do mapa com o que foi pintado por cima. */
    relief: (h) => h.map((v, i) => (height[i] === KEEP ? v : height[i])),
    clear() { height.fill(KEEP); top.fill(NONE); ground.fill(0); this.empty = true; },
  };
}
