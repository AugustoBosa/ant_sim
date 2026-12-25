// Desenho da chuva sobre o mapa: gotas que caem e respingos onde tocam o chão. Só visual: não lê nem
// muda a simulação. As posições vêm de um hash, então o mesmo instante dá sempre a mesma imagem.
const DROPS = 150;
export const FALL = 0.55; // fração do ciclo de cada gota que é queda; o resto é o respingo

const hash = (n) => { n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); n = Math.imul(n ^ (n >>> 12), 0x297a2d39); return ((n ^ (n >>> 15)) >>> 0) / 2 ** 32; };

/** Gotas no instante `t` (segundos): ponto de queda (0 a 1) e fase do ciclo (0 a 1). */
export function drops(t) {
  return Array.from({ length: DROPS }, (_, i) => {
    const clock = t / (0.7 + 0.5 * hash(i + 1)) + hash(i + 1001), turn = Math.floor(clock);
    return { x: hash(i * 7919 + turn * 104729 + 1), y: hash(i * 7919 + turn * 104729 + 2), phase: clock - turn };
  });
}

/** Desenha no canvas inteiro com força `alpha` (0 a 1). `shade` escurece o chão; `ink` é a cor da água. */
export function drawRain(c, t, alpha, { ink, shade }) {
  const { width: w, height: h } = c.canvas;
  c.clearRect(0, 0, w, h);
  if (alpha <= 0) return;
  c.globalAlpha = alpha;
  c.fillStyle = shade;
  c.fillRect(0, 0, w, h);
  c.strokeStyle = ink;
  for (const { x, y, phase } of drops(t)) {
    const px = x * w, py = y * h;
    c.beginPath();
    if (phase < FALL) {
      // Risco inclinado que chega ao ponto de queda.
      const up = (1 - phase / FALL) * 130;
      c.globalAlpha = alpha * 0.8;
      c.lineWidth = 2.5;
      c.moveTo(px + up * 0.27, py - up);
      c.lineTo(px + (up + 26) * 0.27, py - up - 26);
    } else {
      const age = (phase - FALL) / (1 - FALL);
      c.globalAlpha = alpha * (1 - age);
      c.lineWidth = 2;
      c.ellipse(px, py, 3 + 13 * age, 2 + 7 * age, 0, 0, 7);
    }
    c.stroke();
  }
  c.globalAlpha = 1;
}
