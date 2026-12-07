// Сборка сцены: холст + диорама + частицы + часы. Здесь же хуки для покадровой съёмки (?shoot=1).
import { createStage } from './stage.js';
import { createParticles } from './particles.js';
import { createDiorama } from './diorama.js';
import { createPlayer } from './player.js';
import { Timeline } from './timeline.js';

export function createScene(canvas, sequences = {}) {
  const stage = createStage(canvas);
  const particles = createParticles();
  const diorama = createDiorama(stage, particles);
  const player = createPlayer(stage, { update: diorama.update, draw: diorama.draw });

  const shootMode = new URLSearchParams(location.search).has('shoot');
  if (shootMode) {
    player.setManual();
    player.step(0);
    window.__shoot = {
      run(name, arg) {
        if (name === 'static') {
          diorama.state.mode = arg || 'inside';
          player.play(new Timeline());
          return 0;
        }
        const make = sequences[name];
        if (!make) throw new Error(`no sequence ${name}`);
        const tl = make(diorama, arg);
        player.play(tl);
        return tl.duration;
      },
      step: (dt) => {
        // крупный шаг дробим, чтобы частицы считались так же, как в живом режиме
        let left = dt;
        while (left > 1e-6) {
          const s = Math.min(1 / 60, left);
          player.step(s);
          left -= s;
        }
      },
    };
  } else {
    player.start();
  }

  return { stage, particles, diorama, player, shootMode };
}
