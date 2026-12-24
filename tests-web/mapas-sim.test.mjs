// Os mapas prontos na simulação real (precisa de web/pkg): toda colônia tem de entregar comida.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initSync, App } from '../web/pkg/ant_sim.js';
import { MAPS, startMap } from '../web/mapas.js';
import { PROFILES, startProfile } from '../web/perfis.js';

initSync({ module: readFileSync(new URL('../web/pkg/ant_sim_bg.wasm', import.meta.url)) });

for (const [id, m] of Object.entries(MAPS)) {
  test(`mapa ${id}: toda colônia entrega comida`, () => {
    for (const seed of [1, 2]) {
      const ants = m.set?.formigas ?? 1000;
      const app = startMap(App, id, seed, ants);
      m.nests.forEach((_, c) => {
        const { formigas, renasce, chuva, ...set } = { ...(m.nests.length > 1 && PROFILES[startProfile(c)].set), ...m.set };
        for (const k in set) app.set_colony_param(c, k, set[k]);
      });
      app.set_regrow(!!m.set?.renasce);
      app.set_rain(!!m.set?.chuva);
      m.nests.forEach((_, c) => assert.equal(app.ants_of(c), ants));
      // Até 3000 ticks; para assim que todas entregaram.
      const missing = () => m.nests.map((_, c) => c).filter((c) => !app.collected_by(c));
      while (missing().length && app.tick() < 3000) app.step(100);
      assert.deepEqual(missing(), [], `seed ${seed}: colônias sem entrega`);
      app.free();
    }
  });
}

// O que a frase de cada mapa de terreno promete, em 2 seeds.
/** Comida que passa por cima (y < 72) e por baixo na faixa do meio do mapa, somada de 1500 a 3500 ticks. */
function flow(app, ants) {
  const n = [0, 0];
  app.step(1500);
  for (let t = 0; t < 2000; t += 50) {
    app.step(50);
    for (let id = 0; id < ants; id += 2) { const [x, y, , carrying] = app.inspect(id); if (carrying && x > 90 && x < 165) n[y < 72 ? 0 : 1]++; }
  }
  return n;
}
for (const [id, ants] of [['areia', 1500], ['espinhos', 1500], ['correnteza', 1000]]) {
  test(`mapa ${id}: a comida vai por baixo`, () => {
    for (const seed of [1, 2]) {
      const app = startMap(App, id, seed, ants), [up, down] = flow(app, ants);
      assert.ok(down > 2 * up, `seed ${seed}: ${up} em cima, ${down} embaixo`);
      if (id === 'espinhos') assert.ok(app.ants_of(0) < ants);
    }
  });
}
test('mapa mato: o monte do campo aberto acaba primeiro', () => {
  for (const seed of [1, 2]) {
    const app = startMap(App, 'mato', seed, 1000), left = [0, 0];
    app.step(1500);
    app.map().forEach((v, i) => { if (v > 2) left[i % 256 < 128 ? 0 : 1] += v - 3; });
    assert.ok(left[0] > 10 * left[1], `seed ${seed}: mato ${left[0]}, campo ${left[1]}`);
  }
});
test('mapa serra: a comida vem pela passagem baixa', () => {
  for (const seed of [1, 2]) {
    const app = startMap(App, 'serra', seed, 1500);
    let pass = 0, over = 0;
    app.step(1500);
    for (let t = 0; t < 1000; t += 50) {
      app.step(50);
      const b = app.bodies();
      for (let i = 0; i < b.length; i += 4) if (b[i + 3] >= 4 && Math.abs(b[i] - 128) < 15) { if (Math.abs(b[i + 1] - 100) <= 15) pass++; else over++; }
    }
    assert.ok(pass > 5 * over, `seed ${seed}: ${pass} na passagem, ${over} fora`);
  }
});
test('mapa morro: a colônia da planície leva mais', () => {
  for (const seed of [1, 2]) {
    const app = startMap(App, 'morro', seed, 800);
    app.step(1500);
    assert.ok(app.collected_by(1) > 1.1 * app.collected_by(0), `seed ${seed}: ${app.collected_by(0)} e ${app.collected_by(1)}`);
  }
});
