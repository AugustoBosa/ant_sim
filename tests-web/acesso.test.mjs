// Modo daltônico: as cores se distinguem nas quatro visões e são as mesmas no CSS e no motor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initSync, App } from '../web/pkg/ant_sim.js';

initSync({ module: readFileSync(new URL('../web/pkg/ant_sim_bg.wasm', import.meta.url)) });
const css = readFileSync(new URL('../web/style.css', import.meta.url), 'utf8');
const rule = (sel) => { const at = css.indexOf(`${sel} {`); return css.slice(at, css.indexOf('}', at)); };
const colors = (sel) => ['blue', 'brown', 'teal', 'ochre', 'green'].map((k) => rule(sel).match(new RegExp(`--${k}: (#\\w{6})`))[1]);
const THEMES = [[false, ':root[data-cores]', '#1a1a1a'], [true, ':root[data-cores][data-theme=dark]', '#d6cfbc']];

// Matrizes de Machado et al. (2009), severidade 1: comum, protanopia, deuteranopia e tritanopia.
const VISIONS = [
  [1, 0, 0, 0, 1, 0, 0, 0, 1],
  [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
];
const linear = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
function oklab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const seen = (hex, m) => { const c = linear(hex); return oklab([0, 3, 6].map((i) => Math.min(1, Math.max(0, m[i] * c[0] + m[i + 1] * c[1] + m[i + 2] * c[2])))); };

test('colônias, comida e parede se distinguem nas quatro visões', () => {
  for (const [, sel, wall] of THEMES) {
    const list = [...colors(sel), wall];
    for (const m of VISIONS) for (let i = 0; i < list.length; i++) for (let j = 0; j < i; j++) {
      const [a, b] = [seen(list[i], m), seen(list[j], m)], d = 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      assert.ok(d >= 10, `${sel}: ${list[j]} e ${list[i]} a ${d.toFixed(1)}`);
    }
  }
});

test('o mapa usa as mesmas cores do CSS', () => {
  for (const [dark, sel] of THEMES) {
    const app = App.with_colonies(1, 0, 4), want = colors(sel);
    app.set_dark(dark); app.set_cvd(true); app.paint(128, 72, 3, 2);
    const px = app.render(), nests = app.nests();
    const at = (x, y) => '#' + [0, 1, 2].map((k) => px[(Math.floor(y) * 256 + Math.floor(x)) * 4 + k].toString(16).padStart(2, '0')).join('');
    assert.deepEqual([0, 1, 2, 3].map((c) => at(nests[2 * c], nests[2 * c + 1])).concat(at(128, 72)), want);
  }
});
