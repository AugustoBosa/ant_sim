// O desenho dos feromônios (precisa de web/pkg).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initSync, App } from '../web/pkg/ant_sim.js';

initSync({ module: readFileSync(new URL('../web/pkg/ant_sim_bg.wasm', import.meta.url)) });

/** Maior diferença de cor que o feromônio `view` causa em relação ao mapa sem nenhum. */
function contrast(app, view) {
  app.set_view(3);
  const base = app.render();
  app.set_view(view);
  return app.render().reduce((m, v, i) => Math.max(m, Math.abs(v - base[i])), 0);
}

test('feromônio de casa aparece tanto quanto o de comida quando visto sozinho', () => {
  for (const colonies of [1, 2]) for (const dark of [false, true]) {
    const app = App.with_colonies(1, 500, colonies);
    app.set_dark(dark);
    app.paint(128, 40, 6, 2);
    app.step(400);
    const [food, home] = [contrast(app, 1), contrast(app, 2)];
    assert.ok(home >= food * 0.7, `${colonies} colônia(s), escuro ${dark}: casa ${home}, comida ${food}`);
    app.free();
  }
});
