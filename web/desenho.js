import { W, H } from './mapas.js';

// O que o usuário pintou, por célula, para refazer depois de "Reiniciar". Guarda o resultado das
// pinceladas, não cada uma: o tamanho é fixo por mais que se desenhe.
const ERASE = 0, WALL = 1, FOOD = 2, MUD = 3, NONE = 255;

export function createDrawing() {
  const top = new Uint8Array(W * H).fill(NONE), mud = new Uint8Array(W * H);
  const each = (paint, test, brush) => { for (let i = 0; i < W * H; i++) if (test(i)) paint(i % W, Math.floor(i / W), 0, brush); };
  return {
    empty: true,
    /** Registra uma pincelada, com as regras de `Sim::paint`: comida fica sobre a lama; parede e borracha a tiram. */
    mark(x, y, r, brush) {
      this.empty = false;
      for (let py = Math.max(0, y - r); py <= Math.min(H - 1, y + r); py++) {
        for (let px = Math.max(0, x - r); px <= Math.min(W - 1, x + r); px++) {
          if ((px - x) ** 2 + (py - y) ** 2 > r * r) continue;
          const i = py * W + px;
          if (brush === MUD) { mud[i] = 1; if (top[i] === WALL) top[i] = ERASE; continue; }
          top[i] = brush;
          if (brush !== FOOD) mud[i] = 0;
        }
      }
    },
    /** Refaz o desenho com `paint(x, y, raio, pincel)`. A ordem importa: a borracha e a parede tiram a lama. */
    replay(paint) {
      if (this.empty) return;
      each(paint, (i) => top[i] === ERASE, ERASE);
      each(paint, (i) => top[i] === WALL, WALL);
      each(paint, (i) => mud[i], MUD);
      each(paint, (i) => top[i] === FOOD, FOOD);
    },
    clear() { top.fill(NONE); mud.fill(0); this.empty = true; },
  };
}
