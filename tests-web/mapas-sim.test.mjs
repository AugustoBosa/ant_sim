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
