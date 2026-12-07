// Главная страница: экраны, формы и связка со сценой.
import { createScene } from './scene/scene.js';
import { introSequence, submitSequence, drawSequence } from './scene/sequences.js';
import { sfx, setMuted, isMuted, unlock } from './sound.js';
import { getState, submit, draw } from './api.js';
import { decideScreen, messageFor, formatCountdown, plural } from './flow.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const SPEED = reduced ? 2.5 : 1;

const scene = createScene($('#scene'), {
  intro: (d) => introSequence(d),
  submit: (d) => submitSequence(d, {}),
  draw: (d) => drawSequence(d, {}),
});
const { diorama, player } = scene;

let state = null;
let me = loadMe();
let screen = 'loading';
let busy = false; // идёт анимация или запрос — опрос сервера не трогает экран
const STICKY = new Set(['write', 'thanks', 'reveal']);

// ---------- хранилище ----------
function loadMe() {
  try {
    const v = JSON.parse(localStorage.getItem('santa_me') || 'null');
    return v && typeof v.name === 'string' && typeof v.code === 'string' ? v : null;
  } catch {
    return null;
  }
}
function saveMe(v) {
  me = v;
  try {
    if (v) localStorage.setItem('santa_me', JSON.stringify(v));
    else localStorage.removeItem('santa_me');
  } catch {
    /* без хранилища просто не запомним */
  }
}

// ---------- экраны ----------
function show(name) {
  screen = name;
  for (const el of $$('.screen')) el.hidden = el.dataset.screen !== name;
  $('#panel').hidden = name === 'none';
  $('#panel').dataset.current = name;
  for (const el of $$('[data-code]')) el.textContent = me ? me.code : '';
  for (const el of $$('[data-me-name]')) el.textContent = me ? me.name : '';
  if (name === 'draw') {
    const f = $('#form-draw');
    if (me) {
      if (!f.rpname.value) f.rpname.value = me.name;
      if (!f.code.value) f.code.value = me.code;
    }
  }
}

function setSceneIdle(name) {
  const s = diorama.state;
  if (player.playing) return;
  if (name === 'collect') {
    s.mode = 'outside';
    s.camera = { x: 160, y: 90, zoom: 1 };
  } else if (name !== 'write' && name !== 'thanks' && name !== 'reveal') {
    s.mode = 'inside';
    s.camera = { x: 160, y: 90, zoom: 1 };
    s.note.visible = false;
    s.note.scale = 1;
    s.lamps = s.lamps.map(() => 0);
    s.wire = 0;
    s.lever = 0;
    s.sack = state && state.total > 0 ? 1 : 0;
  }
}

function renderStatus() {
  if (!state || !state.ok) return;
  const n = state.phase === 'collecting' ? state.total : state.remaining;
  const word = plural(n, 'записка', 'записки', 'записок');
  $('#counter').textContent = state.phase === 'collecting' ? `В мешке: ${n} ${word}` : `Осталось в мешке: ${n} ${word}`;
  tickCountdown();
}

function tickCountdown() {
  const el = $('#countdown');
  if (!state || !state.ok) return;
  if (state.phase !== 'collecting') {
    el.textContent = state.phase === 'finished' ? 'Все записки разобраны' : 'Мешок открыт!';
    return;
  }
  if (!state.deadline) {
    el.textContent = 'Дата вскрытия мешка скоро появится';
    return;
  }
  const ms = new Date(state.deadline).getTime() - Date.now();
  if (ms <= 0) {
    el.textContent = 'Мешок открывается…';
    if (!busy) refresh();
    return;
  }
  const when = new Date(state.deadline).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  el.textContent = `До вскрытия: ${formatCountdown(ms)} · ${when}`;
}

async function refresh() {
  const s = await getState();
  if (!s || !s.ok) {
    if (!state) {
      show('loading');
      $('[data-screen="loading"] .lead').textContent = messageFor(s && s.error);
    }
    return;
  }
  state = s;
  renderStatus();
  if (busy || STICKY.has(screen)) return;
  const next = decideScreen(state, me);
  if (next !== screen) {
    show(next);
    setSceneIdle(next);
  }
}

// ---------- анимации ----------
async function play(tl) {
  $('#panel').hidden = true;
  $('#skip').hidden = false;
  if (window.matchMedia('(max-width: 760px)').matches) {
    $('.scene-frame').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
  }
  await player.play(tl, SPEED);
  $('#skip').hidden = true;
}

$('#skip').addEventListener('click', () => player.skip());

function setError(form, code) {
  const el = $('[data-error]', form);
  if (!code) {
    el.hidden = true;
    return;
  }
  el.textContent = messageFor(code);
  el.hidden = false;
}

// ---------- сбор ----------
$('#btn-start').addEventListener('click', async () => {
  unlock();
  sfx.click();
  busy = true;
  await play(introSequence(diorama));
  diorama.state.note = { x: 47, y: 124, visible: true, folded: false, open: 1, flip: 0, scale: 1, rot: 0 };
  diorama.state.sack = 0;
  show('write');
  busy = false;
  const input = $("#form-write").rpname;
  if (!window.matchMedia('(max-width: 700px)').matches) input.focus();
});

$('#form-write').addEventListener('submit', async (e) => {
  e.preventDefault();
  unlock();
  const f = e.currentTarget;
  const btn = $('button[type=submit]', f);
  setError(f, null);
  if (f.rpname.value.trim().length < 3) {
    setError(f, 'invalid');
    return;
  }
  btn.disabled = true;
  busy = true;
  const res = await submit({ name: f.rpname.value, wish: f.wish.value, noGift: f.noGift.value, website: f.website.value });
  btn.disabled = false;
  if (!res.ok) {
    busy = false;
    setError(f, res.error);
    return;
  }
  saveMe({ name: res.name, code: res.code });
  f.reset();
  await play(submitSequence(diorama, {
    sfx,
    noShake: reduced,
    onCount: () => {
      if (state) {
        state.total += 1;
        state.remaining += 1;
        renderStatus();
      }
    },
  }));
  sfx.chime();
  show('thanks');
  busy = false;
  refresh();
});

// ---------- вытягивание ----------
$('#form-draw').addEventListener('submit', async (e) => {
  e.preventDefault();
  unlock();
  const f = e.currentTarget;
  const btn = $('button[type=submit]', f);
  setError(f, null);
  btn.disabled = true;
  busy = true;
  const res = await draw({ name: f.rpname.value, code: f.code.value });
  btn.disabled = false;
  if (!res.ok) {
    busy = false;
    setError(f, res.error);
    return;
  }
  if (!me || me.name.toLowerCase() !== f.rpname.value.trim().toLowerCase()) {
    saveMe({ name: f.rpname.value.trim(), code: f.code.value.trim().toUpperCase() });
  }
  fillReveal(res);
  await play(drawSequence(diorama, {
    sfx,
    noShake: reduced,
    onReveal: () => {
      show('reveal');
      $('#panel').hidden = false;
      $('#panel').classList.add('pop');
    },
  }));
  busy = false;
  refresh();
});

function fillReveal(res) {
  const t = res.target || {};
  $('[data-target-name]').textContent = t.name || '';
  $('[data-target-wish]').textContent = t.wish || '';
  $('[data-target-nogift]').textContent = t.no_gift || '';
  $('[data-wish-block]').hidden = !t.wish;
  $('[data-nogift-block]').hidden = !t.no_gift;
  $('[data-again]').hidden = !res.again;
}

// ---------- прочее ----------
for (const btn of $$('[data-copy]')) {
  btn.addEventListener('click', async () => {
    const code = me ? me.code : '';
    try {
      await navigator.clipboard.writeText(code);
      btn.textContent = 'Скопировано!';
    } catch {
      const r = document.createRange();
      r.selectNodeContents(btn.parentElement.querySelector('[data-code]'));
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      btn.textContent = 'Выделено — Ctrl+C';
    }
    setTimeout(() => { btn.textContent = 'Скопировать'; }, 2000);
  });
}

$('[data-forget]').addEventListener('click', () => {
  saveMe(null);
  show(decideScreen(state, me));
  setSceneIdle(screen);
});

$('#form-draw').code.addEventListener('input', (e) => {
  const raw = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  e.target.value = raw.length > 3 ? `${raw.slice(0, 3)}-${raw.slice(3)}` : raw;
});

function renderMute() {
  const m = isMuted();
  $('#mute').textContent = m ? '🔇 Без звука' : '🔊 Звук';
  $('#mute').setAttribute('aria-pressed', String(m));
}
$('#mute').addEventListener('click', () => {
  setMuted(!isMuted());
  if (!isMuted()) {
    unlock();
    sfx.ding();
  }
  renderMute();
});
renderMute();

setInterval(tickCountdown, 1000);
setInterval(() => { if (!busy) refresh(); }, 20000);
refresh();
