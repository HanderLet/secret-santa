// Частицы: облачка снега, пыль, фейерверки и падающий снег. Всё в пикселях сцены.
import { W, H } from './stage.js';

const FIREWORK_COLORS = ['#ff5a5a', '#ffd84a', '#7cff6b', '#6bd8ff', '#ff8af0', '#ffffff'];

export function createParticles() {
  const list = [];

  function spawn(o) {
    list.push({ x: o.x, y: o.y, vx: o.vx, vy: o.vy, life: o.life, max: o.life, color: o.color, size: o.size ?? 1, gravity: o.gravity ?? 0 });
  }

  function burst(kind, x, y) {
    if (kind === 'snowPuff') {
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 10 + Math.random() * 30;
        spawn({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 15, life: 0.6 + Math.random() * 0.6, color: i % 3 ? '#ffffff' : '#cfe8ff', size: Math.random() < 0.3 ? 2 : 1, gravity: 30 });
      }
    } else if (kind === 'steam') {
      for (let i = 0; i < 14; i++) {
        spawn({ x: x + (Math.random() - 0.5) * 6, y: y + (Math.random() - 0.5) * 4, vx: -4 + Math.random() * 8, vy: -10 - Math.random() * 14, life: 0.6 + Math.random() * 0.5, color: Math.random() < 0.5 ? '#e6eef8' : '#c4cfe0', size: Math.random() < 0.4 ? 2 : 1, gravity: -6 });
      }
    } else if (kind === 'dust') {
      for (let i = 0; i < 18; i++) {
        spawn({ x: x + (Math.random() - 0.5) * 40, y, vx: (Math.random() - 0.5) * 20, vy: -5 - Math.random() * 15, life: 0.8 + Math.random() * 0.5, color: Math.random() < 0.5 ? '#8a7f74' : '#b3a99c', size: 1, gravity: -4 });
      }
    } else if (kind === 'firework') {
      const c = FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)];
      const c2 = FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)];
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const s = 30 + Math.random() * 25;
        spawn({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.9 + Math.random() * 0.6, color: i % 2 ? c : c2, size: Math.random() < 0.25 ? 2 : 1, gravity: 25 });
      }
    }
  }

  function update(dt) {
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.life -= dt;
      if (p.life <= 0) {
        list.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.vx *= 1 - 1.2 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  function draw(ctx) {
    for (const p of list) {
      ctx.globalAlpha = Math.min(1, (p.life / p.max) * 1.5);
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  return { spawn, burst, update, draw, get count() { return list.length; } };
}

export function createSnow(count, opts = {}) {
  const area = { x: opts.x ?? 0, y: opts.y ?? 0, w: opts.w ?? W, h: opts.h ?? H };
  const flakes = Array.from({ length: count }, () => ({
    x: area.x + Math.random() * area.w,
    y: area.y + Math.random() * area.h,
    s: 6 + Math.random() * 14,
    drift: Math.random() * Math.PI * 2,
    size: Math.random() < 0.18 ? 2 : 1,
  }));

  return {
    update(dt) {
      for (const f of flakes) {
        f.y += f.s * dt;
        f.drift += dt;
        f.x += Math.sin(f.drift) * 4 * dt;
        if (f.y > area.y + area.h) {
          f.y = area.y - 2;
          f.x = area.x + Math.random() * area.w;
        }
      }
    },
    draw(ctx) {
      ctx.fillStyle = '#ffffff';
      for (const f of flakes) {
        ctx.globalAlpha = f.size === 2 ? 0.95 : 0.7;
        ctx.fillRect(Math.round(f.x), Math.round(f.y), f.size, f.size);
      }
      ctx.globalAlpha = 1;
    },
  };
}
