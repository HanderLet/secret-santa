// Диорама: ночная деревня снаружи и разрез домика с Санта-машиной внутри.
// Всё, что двигается, задаётся объектом state; draw(t) только рисует.
import { W, H } from './stage.js';
import { getSprite, getSilhouette } from './sprites.js';
import { createSnow } from './particles.js';

const WIRE_X0 = 212;
const WIRE_X1 = 302;
const WIRE_Y = 40;

export const LAYOUT = {
  window: { x: 20, y: 30 },
  desk: { x: 12, y: 128 },
  tree: { x: 92, y: 96 },
  fireplace: { x: 136, y: 112 },
  hopper: { x: 196, y: 22 },
  shaft: { x: 196, y: 38, w: 16, h: 74 },
  piston: { x: 180, y: 104 },
  conveyor: { x: 212, y: 112, tiles: 4 },
  sack: { x: 266, y: 112 },
  dispenser: { x: 244, y: 24 },
  lever: { x: 304, y: 42 },
  lamps: [216, 238, 260, 282].map((x) => ({ x, y: 50 })),
  houseWindow: { x: 160, y: 112 },
};

function drawSprite(ctx, name, x, y) {
  ctx.drawImage(getSprite(name), Math.round(x), Math.round(y));
}

function drawScaled(ctx, name, cx, cy, scale = 1, rot = 0) {
  const img = getSprite(name);
  ctx.save();
  ctx.translate(cx, cy);
  if (rot) ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  ctx.restore();
}

function glow(ctx, x, y, r, color, alpha) {
  if (alpha <= 0) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

function tile(ctx, name, x0, y0, x1, y1, alt) {
  for (let y = y0; y < y1; y += 16) {
    for (let x = x0; x < x1; x += 16) {
      const useAlt = alt && ((x / 16 + y / 16) % 3 === 0);
      drawSprite(ctx, useAlt ? alt : name, x, y);
    }
  }
}

// детерминированный шум для звёзд
function hash(n) {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
}

export function createDiorama(stage, particles) {
  const state = {
    mode: 'outside',
    camera: { x: W / 2, y: H / 2, zoom: 1 },
    wire: 0,
    wireDir: 1,
    lamps: LAYOUT.lamps.map(() => 0),
    piston: 0,
    conveyorT: 0,
    conveyorRun: false,
    note: { x: 47, y: 124, visible: true, folded: false, open: 1, flip: 0, scale: 1, rot: 0 },
    plusOne: 0,
    sack: 0,
    sackSquash: 0,
    lever: 0,
    shake: 0,
    dispenserFlash: 0,
    fade: 0,
    hum: 0,
  };

  const outsideSnow = createSnow(160);
  const windowSnow = createSnow(14, { x: 22, y: 32, w: 28, h: 28 });
  const smoke = [];
  const lastNote = { x: 0, y: 0 };
  let zzz = 1;

  const path = {
    desk: { x: 47, y: 124 },
    hopperIn: { x: 204, y: 24 },
    shaftBottom: { x: 204, y: 108 },
    conveyor: [{ x: 216, y: 108 }, { x: 276, y: 108 }],
    sackIn: { x: 290, y: 126 },
    dispenserOut: { x: 252, y: 32 },
    lever: { x: 310, y: 46 },
  };

  // ---------- снаружи ----------
  function drawOutside(ctx, t) {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#060b20');
    sky.addColorStop(0.7, '#1b2a5c');
    sky.addColorStop(1, '#2b3d78');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    for (let i = 0; i < 70; i++) {
      const x = Math.floor(hash(i) * W);
      const y = Math.floor(hash(i + 99) * 90);
      const tw = 0.5 + 0.5 * Math.sin(t * (1 + hash(i + 7) * 2) + i);
      ctx.globalAlpha = 0.3 + tw * 0.7;
      ctx.fillStyle = hash(i + 3) > 0.85 ? '#ffe9a8' : '#ffffff';
      ctx.fillRect(x, y, 1, 1);
    }
    ctx.globalAlpha = 1;

    glow(ctx, 266, 22, 40, 'rgba(200,220,255,0.9)', 0.35);
    drawSprite(ctx, 'moon', 258, 14);

    // дальние холмы
    ctx.fillStyle = '#24346a';
    ctx.beginPath();
    ctx.moveTo(0, 120);
    for (let x = 0; x <= W; x += 8) ctx.lineTo(x, 104 + Math.round(Math.sin(x * 0.03) * 8 + Math.sin(x * 0.011) * 10));
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.fill();
    ctx.fillStyle = '#c9d6f2';
    for (let x = 0; x <= W; x += 2) {
      const y = 104 + Math.round(Math.sin(x * 0.03) * 8 + Math.sin(x * 0.011) * 10);
      ctx.fillRect(x, y, 2, 2);
    }

    // ели-силуэты
    const pines = [8, 34, 92, 214, 248, 300, 314];
    for (const [i, px] of pines.entries()) {
      const h = 22 + (i % 3) * 6;
      const base = 142;
      for (let r = 0; r < h; r++) {
        const half = Math.floor((r / h) * 8) + 1;
        ctx.fillStyle = r % 6 === 0 ? '#d8e4ff' : '#0f1a38';
        ctx.fillRect(px - half, base - h + r, half * 2, 1);
      }
      ctx.fillStyle = '#0a1228';
      ctx.fillRect(px - 1, base, 2, 4);
    }

    // соседние дома
    ctx.globalAlpha = 0.9;
    drawSprite(ctx, 'villageHouse', 22, 114);
    drawSprite(ctx, 'villageHouse', 58, 118);
    drawSprite(ctx, 'villageHouse', 232, 118);
    drawSprite(ctx, 'villageHouse', 270, 114);
    ctx.globalAlpha = 1;

    // наш домик
    const hx = 112, hy = 84, hw = 96, hh = 66;
    tile(ctx, 'planks', hx, hy, hx + hw, hy + hh, 'planks2');
    ctx.fillStyle = '#3f2714';
    ctx.fillRect(hx, hy, 2, hh);
    ctx.fillRect(hx + hw - 2, hy, 2, hh);
    ctx.fillRect(hx, hy, hw, 2);
    // крыша ступеньками
    for (let i = 0; i < 9; i++) {
      const y = hy - (i + 1) * 4;
      const inset = i * 6 - 8;
      ctx.fillStyle = i % 2 ? '#5a3a1f' : '#4a2f18';
      ctx.fillRect(hx + inset, y, hw - inset * 2, 4);
      ctx.fillStyle = '#eef4ff';
      ctx.fillRect(hx + inset, y, 4, 2);
      ctx.fillRect(hx + hw - inset - 4, y, 4, 2);
      ctx.fillRect(hx + inset + 4, y, hw - inset * 2 - 8, 1);
    }
    // труба и дым
    ctx.fillStyle = '#5b5b63';
    ctx.fillRect(184, 46, 10, 22);
    ctx.fillStyle = '#eef4ff';
    ctx.fillRect(183, 44, 12, 3);
    // окно
    const wx = 146, wy = 100;
    glow(ctx, wx + 14, wy + 12, 46, 'rgba(255,190,90,0.9)', 0.55 + 0.05 * Math.sin(t * 7));
    ctx.fillStyle = '#ffcf6a';
    ctx.fillRect(wx, wy, 28, 24);
    ctx.fillStyle = '#ffe9b0';
    ctx.fillRect(wx + 2, wy + 2, 10, 9);
    ctx.fillStyle = '#3f2714';
    ctx.fillRect(wx - 2, wy - 2, 32, 2);
    ctx.fillRect(wx - 2, wy + 24, 32, 3);
    ctx.fillRect(wx - 2, wy, 2, 24);
    ctx.fillRect(wx + 28, wy, 2, 24);
    ctx.fillRect(wx + 13, wy, 2, 24);
    ctx.fillRect(wx, wy + 11, 28, 2);
    ctx.fillStyle = '#eef4ff';
    ctx.fillRect(wx - 3, wy + 24, 34, 2);
    // венок на двери
    drawSprite(ctx, 'door', 120, 118);
    ctx.fillStyle = '#2f7d3a';
    ctx.fillRect(124, 124, 8, 2);
    ctx.fillRect(124, 130, 8, 2);
    ctx.fillRect(123, 126, 2, 4);
    ctx.fillRect(131, 126, 2, 4);
    ctx.fillStyle = '#ff3b2f';
    ctx.fillRect(127, 131, 2, 2);
    // гирлянда по краю крыши
    for (let i = 0; i < 12; i++) {
      const x = hx + 4 + i * 8;
      const on = (Math.floor(t * 2) + i) % 2 === 0;
      ctx.fillStyle = ['#ff5ea8', '#ffd23f', '#4c86ff', '#7cff6b'][i % 4];
      ctx.globalAlpha = on ? 1 : 0.35;
      ctx.fillRect(x, hy + 3, 2, 2);
    }
    ctx.globalAlpha = 1;

    // снег на земле
    ctx.fillStyle = '#dfe8fb';
    ctx.fillRect(0, 148, W, H - 148);
    ctx.fillStyle = '#bccbea';
    for (let x = 0; x < W; x += 1) {
      if (hash(x * 3.1) > 0.7) ctx.fillRect(x, 148 + Math.floor(hash(x) * 30), 1, 1);
    }
    ctx.fillStyle = '#f7faff';
    ctx.fillRect(0, 148, W, 2);
    // тропинка к двери
    ctx.fillStyle = '#cbd6ef';
    for (let y = 150; y < H; y++) {
      const half = 6 + (y - 150) * 0.6;
      ctx.fillRect(Math.round(128 - half), y, Math.round(half * 2), 1);
    }

    // дым
    for (const s of smoke) {
      ctx.globalAlpha = Math.max(0, s.life) * 0.5;
      ctx.fillStyle = '#9aa7c7';
      ctx.fillRect(Math.round(s.x), Math.round(s.y), s.size, s.size);
    }
    ctx.globalAlpha = 1;

    outsideSnow.draw(ctx);
  }

  // ---------- внутри ----------
  function drawInside(ctx, t) {
    // стена и пол
    tile(ctx, 'planks', 0, 0, W, 160, 'planks2');
    ctx.fillStyle = '#3f2714';
    ctx.fillRect(0, 0, W, 6);
    ctx.fillRect(0, 156, W, 4);
    for (const px of [88, 186]) ctx.fillRect(px, 0, 4, 156);
    tile(ctx, 'stoneBrick', 0, 160, W, H + 16, 'stoneBrick2');

    // окно с улицей
    const { x: wx, y: wy } = LAYOUT.window;
    const sky = ctx.createLinearGradient(0, wy, 0, wy + 32);
    sky.addColorStop(0, '#0a1230');
    sky.addColorStop(1, '#22346b');
    ctx.fillStyle = sky;
    ctx.fillRect(wx + 2, wy + 2, 28, 28);
    ctx.fillStyle = '#dfe8fb';
    ctx.fillRect(wx + 2, wy + 24, 28, 6);
    ctx.fillStyle = '#ffcf6a';
    ctx.fillRect(wx + 6, wy + 19, 3, 3);
    ctx.fillRect(wx + 22, wy + 20, 2, 2);
    ctx.save();
    ctx.beginPath();
    ctx.rect(wx + 2, wy + 2, 28, 28);
    ctx.clip();
    windowSnow.draw(ctx);
    ctx.restore();
    drawSprite(ctx, 'glassWindow', wx, wy);
    ctx.fillStyle = '#eef4ff';
    ctx.fillRect(wx + 2, wy + 28, 28, 2);

    // стол, перо, чернильница
    drawSprite(ctx, 'desk', LAYOUT.desk.x, LAYOUT.desk.y);
    drawSprite(ctx, 'inkwell', 62, 122);
    drawSprite(ctx, 'quill', 63, 113);
    // свеча
    ctx.fillStyle = '#f3e6c4';
    ctx.fillRect(18, 120, 3, 8);
    ctx.fillStyle = Math.sin(t * 13) > 0 ? '#ffe27a' : '#ffad33';
    ctx.fillRect(19, 117, 1, 3);

    // ёлка, подарки
    drawSprite(ctx, 'tree', LAYOUT.tree.x, LAYOUT.tree.y);
    const gifts = [[96, 150, 10, 10, '#c0392b', '#ffd23f'], [108, 152, 8, 8, '#4c86ff', '#f4f8ff'], [118, 149, 12, 11, '#2f7d3a', '#ff3b2f']];
    for (const [x, y, w, h, c, r] of gifts) {
      ctx.fillStyle = c;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = r;
      ctx.fillRect(x + Math.floor(w / 2) - 1, y, 2, h);
      ctx.fillRect(x, y + Math.floor(h / 2) - 1, w, 2);
    }

    drawCat(ctx, t);

    // камин
    drawSprite(ctx, 'fireplace', LAYOUT.fireplace.x, LAYOUT.fireplace.y);
    // носки на полке
    for (const [x, c] of [[142, '#c0392b'], [158, '#f4f8ff'], [172, '#2f7d3a']]) {
      ctx.fillStyle = c;
      ctx.fillRect(x, 116, 4, 8);
      ctx.fillRect(x, 122, 6, 3);
      ctx.fillStyle = '#f4f8ff';
      ctx.fillRect(x, 115, 4, 2);
    }

    drawMachine(ctx, t);

    // ночная тень поверх комнаты
    ctx.fillStyle = 'rgba(10,10,32,0.42)';
    ctx.fillRect(0, 0, W, H);

    // светящиеся вещи поверх тени
    const fireFrame = Math.floor(t * 9) % 3;
    drawSprite(ctx, `fire${fireFrame}`, 148, 145);
    const flick = 0.75 + 0.15 * Math.sin(t * 11) + 0.1 * Math.sin(t * 23);
    glow(ctx, 158, 150, 70, 'rgba(255,150,60,0.9)', 0.55 * flick);
    glow(ctx, 19, 118, 22, 'rgba(255,200,120,0.9)', 0.4);
    drawSprite(ctx, `garland${Math.floor(t * 1.5) % 2}`, LAYOUT.tree.x, LAYOUT.tree.y);
    glow(ctx, 112, 22 + LAYOUT.tree.y - 22, 12, 'rgba(255,220,120,0.9)', 0.5);
    glow(ctx, 36, 46, 30, 'rgba(140,170,255,0.8)', 0.18);

    drawEmissiveMachine(ctx, t);
  }

  function wireLit(x) {
    if (state.wire <= 0) return false;
    const span = WIRE_X1 - WIRE_X0;
    return state.wireDir === 1 ? x <= WIRE_X0 + state.wire * span : x >= WIRE_X1 - state.wire * span;
  }

  function drawMachine(ctx, t) {
    // балка из каменного кирпича
    for (let x = 212; x < W; x += 16) {
      drawSprite(ctx, x === LAYOUT.dispenser.x ? 'dispenser' : (x / 16) % 2 ? 'stoneBrick' : 'stoneBrick2', x, 24);
    }
    // опоры
    for (const x of [212, 244]) tile(ctx, 'stoneBrick', x, 120, x + 16, 160);
    tile(ctx, 'stoneBrick2', 196, 120, 212, 160);
    // цепи ламп
    ctx.fillStyle = '#2c2c33';
    for (const l of LAYOUT.lamps) {
      for (let y = 43; y < l.y; y += 2) ctx.fillRect(l.x + 7, y, 2, 1);
    }
    // лампы (выключенный вид), провод
    for (const l of LAYOUT.lamps) drawSprite(ctx, 'lampOff', l.x, l.y);
    for (let x = WIRE_X0; x < WIRE_X1; x += 16) drawSprite(ctx, 'wireOff', x, WIRE_Y);
    // рычаг
    drawSprite(ctx, state.lever > 0.5 ? 'leverDown' : 'leverUp', LAYOUT.lever.x, LAYOUT.lever.y);
    // воронка и шахта
    drawSprite(ctx, 'hopper', LAYOUT.hopper.x, LAYOUT.hopper.y);
    ctx.fillStyle = 'rgba(150,210,255,0.22)';
    ctx.fillRect(198, 38, 12, 74);
    ctx.fillStyle = 'rgba(220,245,255,0.35)';
    ctx.fillRect(200, 40, 1, 66);
    ctx.fillStyle = '#2c2c33';
    ctx.fillRect(196, 38, 2, 74);
    ctx.fillRect(210, 38, 2, 74);
    for (let y = 46; y < 112; y += 16) ctx.fillRect(196, y, 16, 1);
    // поршень
    const ext = Math.round(state.piston * 12);
    if (ext > 0) {
      ctx.fillStyle = '#74747e';
      ctx.fillRect(LAYOUT.piston.x + 4, LAYOUT.piston.y + 7, ext + 8, 2);
    }
    drawSprite(ctx, 'pistonBase', LAYOUT.piston.x, LAYOUT.piston.y);
    drawSprite(ctx, 'pistonHead', LAYOUT.piston.x + ext + 4, LAYOUT.piston.y);
    // конвейер
    const cf = state.conveyorRun ? Math.floor(state.conveyorT * 14) % 3 : 0;
    for (let i = 0; i < LAYOUT.conveyor.tiles; i++) drawSprite(ctx, `conveyor${cf}`, LAYOUT.conveyor.x + i * 16, LAYOUT.conveyor.y);
    const ga = state.conveyorT * 5;
    drawGear(ctx, 220, 127, 6, ga);
    drawGear(ctx, 236, 132, 4, -ga * 1.5);
    drawGear(ctx, 252, 127, 6, ga);
  }

  function drawEmissiveMachine(ctx, t) {
    // горящий провод
    ctx.save();
    for (let x = WIRE_X0; x < WIRE_X1; x += 1) {
      if (!wireLit(x)) continue;
      ctx.fillStyle = '#ff3b2f';
      ctx.fillRect(x, WIRE_Y + 1, 1, 1);
      if ((x - WIRE_X0) % 16 % 5 === 2) {
        ctx.fillRect(x, WIRE_Y, 1, 1);
        ctx.fillRect(x, WIRE_Y + 2, 1, 1);
      }
    }
    ctx.restore();
    if (state.wire > 0) {
      const span = WIRE_X1 - WIRE_X0;
      const head = state.wireDir === 1 ? WIRE_X0 + state.wire * span : WIRE_X1 - state.wire * span;
      if (state.wire < 1) glow(ctx, head, WIRE_Y + 1, 10, 'rgba(255,60,40,1)', 0.8);
      // искры по проводу
      for (let i = 0; i < 3; i++) {
        const sx = WIRE_X0 + ((t * 40 + i * 31) % span);
        if (wireLit(sx)) glow(ctx, sx, WIRE_Y + 1, 4, 'rgba(255,80,60,1)', 0.6);
      }
    }
    // лампы
    LAYOUT.lamps.forEach((l, i) => {
      const v = state.lamps[i];
      if (v <= 0) return;
      ctx.globalAlpha = v;
      drawSprite(ctx, 'lampOn', l.x, l.y);
      ctx.globalAlpha = 1;
      const pulse = 0.88 + 0.12 * Math.sin(t * 9 + i * 1.7);
      glow(ctx, l.x + 8, l.y + 8, 30, 'rgba(255,210,110,1)', 0.55 * v * pulse);
    });
    // вспышка раздатчика
    if (state.dispenserFlash > 0) glow(ctx, LAYOUT.dispenser.x + 8, LAYOUT.dispenser.y + 8, 40, 'rgba(255,240,200,1)', state.dispenserFlash);
    // гул машины: красноватое свечение
    if (state.hum > 0) glow(ctx, 260, 70, 90, 'rgba(255,90,60,1)', 0.18 * state.hum);
  }

  function drawSack(ctx) {
    const { x, y } = LAYOUT.sack;
    if (state.sack < 0.5) {
      drawSprite(ctx, 'sackOpen', x, y);
      return;
    }
    const sq = state.sackSquash;
    const img = getSprite('sackTied');
    const hgt = img.height * (1 - 0.12 * sq);
    const wid = img.width * (1 + 0.08 * sq);
    ctx.drawImage(img, Math.round(x + (img.width - wid) / 2), Math.round(y + img.height - hgt), Math.round(wid), Math.round(hgt));
  }

  // Записка с объёмом: переворот по оси Y (видна оборотная сторона), раскрытие, тень и блик.
  function drawNote(ctx) {
    const n = state.note;
    if (!n.visible) return;
    const open = n.open ?? (n.folded ? 0 : 1);
    let name;
    let sx;
    if (open <= 0) { name = 'paperFolded'; sx = 1; }
    else if (open >= 1) { name = 'paper'; sx = 1; }
    else if (open < 0.5) { name = 'paperFolded'; sx = 1 - open * 2; }
    else { name = 'paper'; sx = (open - 0.5) * 2; }
    const c = Math.cos(n.flip || 0);
    if (c < 0) name += 'Back';
    sx *= Math.abs(c);
    sx = Math.max(0.12, sx);
    const img = getSprite(name);
    const sc = n.scale;
    if (sc < 3) glow(ctx, n.x, n.y, 12 * sc, 'rgba(255,240,170,1)', 0.5);

    // тень: смещена вниз-вправо, сильнее, когда записка «выше» (крупнее)
    const lift = Math.min(6, 1 + sc * 0.6);
    ctx.save();
    ctx.translate(n.x + lift * 0.6, n.y + lift);
    if (n.rot) ctx.rotate(n.rot);
    ctx.scale(sx * sc, sc);
    ctx.globalAlpha = 0.35;
    ctx.drawImage(getSilhouette(name), -img.width / 2, -img.height / 2);
    ctx.restore();

    ctx.save();
    ctx.translate(n.x, n.y);
    if (n.rot) ctx.rotate(n.rot);
    ctx.scale(sx * sc, sc);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    // затемнение на ребре при повороте — даёт ощущение объёма
    const edge = 1 - Math.abs(c);
    if (edge > 0.05) {
      ctx.globalAlpha = edge * 0.45;
      ctx.drawImage(getSilhouette(name), -img.width / 2, -img.height / 2);
    }
    ctx.restore();
  }

  function drawGear(ctx, cx, cy, r, angle) {
    const teeth = 8;
    for (let y = -r - 2; y <= r + 2; y++) {
      for (let x = -r - 2; x <= r + 2; x++) {
        const d = Math.hypot(x, y);
        let a = Math.atan2(y, x) - angle;
        a = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const tooth = (a % (Math.PI * 2 / teeth)) < Math.PI / teeth;
        let col = null;
        if (d <= 1.6) col = '#2c2c33';
        else if (d <= r - 2) col = d > r - 3 ? '#4a4a52' : ((x + y) % 3 === 0 ? '#74747e' : '#5e5e68');
        else if (d <= r + 1.5 && tooth) col = '#4a4a52';
        if (col) {
          ctx.fillStyle = col;
          ctx.fillRect(Math.round(cx + x), Math.round(cy + y), 1, 1);
        }
      }
    }
  }

  function drawCat(ctx, t) {
    const breath = Math.floor(t / 1.3) % 2 === 0;
    drawSprite(ctx, breath ? 'cat' : 'catBreath', 76, 153);
  }

  function drawPlusOne(ctx) {
    const v = state.plusOne || 0;
    if (v <= 0) return;
    const a = v < 0.2 ? v / 0.2 : 1 - (v - 0.2) / 0.8;
    ctx.save();
    ctx.globalAlpha = Math.max(0, a);
    drawSprite(ctx, 'plusOne', 285, Math.round(104 - v * 14));
    ctx.restore();
    glow(ctx, 289, 106 - v * 14, 10, 'rgba(255,220,90,1)', 0.5 * a);
  }

  function update(dt, t) {
    outsideSnow.update(dt);
    windowSnow.update(dt);
    if (state.conveyorRun) state.conveyorT += dt;
    if (state.mode === 'outside' && Math.random() < dt * 6) {
      smoke.push({ x: 188 + Math.random() * 4, y: 42, vx: 2 + Math.random() * 3, vy: -6 - Math.random() * 4, life: 1, size: Math.random() < 0.4 ? 2 : 1 });
    }
    for (let i = smoke.length - 1; i >= 0; i--) {
      const s = smoke[i];
      s.life -= dt * 0.35;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.life <= 0) smoke.splice(i, 1);
    }
    // искры за летящей запиской
    const n = state.note;
    if (state.mode === 'inside' && n.visible && n.scale < 3) {
      const moved = Math.hypot(n.x - lastNote.x, n.y - lastNote.y);
      if (moved > 0.3 && Math.random() < dt * 40) {
        particles.spawn({ x: n.x + (Math.random() - 0.5) * 4, y: n.y + (Math.random() - 0.5) * 4, vx: (Math.random() - 0.5) * 6, vy: -4 + Math.random() * 3, life: 0.5 + Math.random() * 0.4, color: Math.random() < 0.5 ? '#ffe27a' : '#ffffff', gravity: 10 });
      }
    }
    if (state.mode === 'inside') {
      zzz -= dt;
      if (zzz <= 0) {
        zzz = 2.2;
        particles.spawn({ x: 80, y: 151, vx: 3, vy: -6, life: 1.6, color: '#cfe8ff', size: 1, gravity: -1 });
        particles.spawn({ x: 82, y: 149, vx: 4, vy: -7, life: 1.4, color: '#ffffff', size: 1, gravity: -1 });
      }
    }
    lastNote.x = n.x;
    lastNote.y = n.y;
    particles.update(dt);
  }

  function draw(ctx, t) {
    ctx.save();
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    const cam = state.camera;
    // камера не выходит за край мира
    const hw = W / 2 / cam.zoom, hh = H / 2 / cam.zoom;
    const cx = Math.min(W - hw, Math.max(hw, cam.x));
    const cy = Math.min(H - hh, Math.max(hh, cam.y));
    let sx = 0, sy = 0;
    if (state.shake > 0) {
      sx = Math.round((Math.random() - 0.5) * 4 * state.shake);
      sy = Math.round((Math.random() - 0.5) * 3 * state.shake);
    }
    ctx.translate(W / 2 + sx, H / 2 + sy);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cx, -cy);
    if (state.mode === 'outside') {
      drawOutside(ctx, t);
    } else {
      drawInside(ctx, t);
      const front = state.note.scale > 1.5;
      if (!front) drawNote(ctx);
      drawSack(ctx);
      drawPlusOne(ctx);
      if (front) drawNote(ctx);
    }
    particles.draw(ctx);
    ctx.restore();
    if (state.fade > 0) {
      ctx.fillStyle = `rgba(0,0,0,${Math.min(1, state.fade)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  return { state, path, lamps: LAYOUT.lamps, layout: LAYOUT, particles, update, draw };
}
