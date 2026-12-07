// Холст сцены: фиксированное внутреннее разрешение, пиксельное масштабирование через CSS.

export const W = 320;
export const H = 180;

export function createStage(canvas) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  const listeners = new Set();
  const start = performance.now();
  let last = start;
  let running = false;

  function frame(nowMs) {
    const t = (nowMs - start) / 1000;
    const dt = Math.min(0.05, (nowMs - last) / 1000);
    last = nowMs;
    for (const fn of listeners) fn(t, dt);
    if (listeners.size) requestAnimationFrame(frame);
    else running = false;
  }

  return {
    ctx,
    canvas,
    now: () => (performance.now() - start) / 1000,
    onFrame(fn) {
      listeners.add(fn);
      if (!running) {
        running = true;
        last = performance.now();
        requestAnimationFrame(frame);
      }
      return () => listeners.delete(fn);
    },
  };
}
