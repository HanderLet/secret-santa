// Часы сцены: живой режим (requestAnimationFrame) и ручной режим для съёмки кадров.
// Мир (снег, частицы, огонь) тикает всегда; поверх него проигрывается один Timeline.

export function createPlayer(stage, world) {
  let manual = false;
  let worldT = 0;
  let current = null; // { tl, t, resolve }
  let unsub = null;

  function tick(dt) {
    worldT += dt;
    world.update(dt, worldT);
    if (current) {
      current.t += dt * current.speed;
      current.tl.update(current.t);
      if (current.tl.done(current.t)) {
        const r = current.resolve;
        current = null;
        r();
      }
    }
    world.draw(stage.ctx, worldT);
  }

  function startLive() {
    if (unsub || manual) return;
    unsub = stage.onFrame((_t, dt) => tick(dt));
  }

  return {
    start: startLive,
    setManual() {
      manual = true;
      if (unsub) unsub();
      unsub = null;
    },
    step(dt) {
      tick(dt);
    },
    play(tl, speed = 1) {
      if (current) current.resolve();
      return new Promise((resolve) => {
        current = { tl, t: 0, resolve, speed };
        tl.update(0);
      });
    },
    skip() {
      if (!current) return;
      current.t = current.tl.duration;
      current.tl.update(current.t);
    },
    get playing() {
      return current !== null;
    },
  };
}
