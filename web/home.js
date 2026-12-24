// Homepage: mapa ao vivo (duelo, seed 1) com a sobreimpressão, e os diagramas de "como funciona".
import { isDark } from './site.js';
import { course, overprint } from './percurso.js';
import { HELP, animate } from './ajuda.js';
import { prefs, still } from './acesso.js';

for (const cv of document.querySelectorAll('[data-diagram]')) {
  const h = HELP[cv.dataset.diagram];
  // Só anima o que está visível.
  let on = false;
  new IntersectionObserver(([e]) => {
    const was = on; on = e.isIntersecting;
    if (on && !was) animate(cv, h.diagram, () => on);
  }).observe(cv);
}

try {
  const { default: init, App } = await import('./pkg/ant_sim.js');
  await init();
  const canvas = document.getElementById('tela'), ctx = canvas.getContext('2d');
  const app = App.with_colonies(1, 900, 2);
  const food = () => { app.paint(128, 72, 8, 2); app.paint(128, 24, 5, 2); app.paint(128, 120, 5, 2); };
  food();
  app.set_dark(isDark());
  app.step(400); // já abre com rotas formadas
  app.set_cvd(prefs.cores);
  let dirty = true; // parada, só redesenha quando algo muda
  addEventListener('theme', (e) => { app.set_dark(e.detail); dirty = true; });
  addEventListener('acesso', () => { app.set_cvd(prefs.cores); dirty = true; });
  let n = 0, visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);
  (function frame() {
    if (visible && (dirty || !still())) {
      if (!still()) app.step(2);
      dirty = false;
      ctx.putImageData(new ImageData(new Uint8ClampedArray(app.render()), 256, 144), 0, 0);
      if (n-- <= 0) {
        // Um monte acabou: repõe a comida, senão o mapa ao vivo fica vazio em segundos.
        if (course(app.map()).foods.length < 3) food();
        document.getElementById('over').innerHTML = overprint(course(app.map()));
        n = 30;
      }
    }
    requestAnimationFrame(frame);
  })();
} catch {
  // Sem WebAssembly a homepage continua útil: o mapa só não aparece.
  document.querySelector('.sheet .map').hidden = true;
}
