// Админка: вход, дедлайн, записки, пары.
import { admin } from './api.js';
import { messageFor } from './flow.js';

const $ = (s) => document.querySelector(s);
const PHASES = { collecting: 'Сбор записок', drawing: 'Вытягивание', finished: 'Все разобраны', too_few: 'Мало участников' };

let state = null;
let pendingConfirm = null;

function err(el, code) {
  if (!code) {
    el.hidden = true;
    return;
  }
  el.textContent = messageFor(code);
  el.hidden = false;
}

function cell(text, cls) {
  const td = document.createElement('td');
  if (cls) td.className = cls;
  td.textContent = text ?? '';
  return td;
}

function toLocalInput(iso) {
  const d = new Date(iso);
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
}

function fmt(iso) {
  return new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}

async function load() {
  const res = await admin.list();
  if (!res.ok) {
    if (res.error === 'unauthorized') return showLogin();
    err($('#deadline-error'), res.error);
    return;
  }
  $('#login').hidden = true;
  $('#dash').hidden = false;
  state = res.state;
  render(res.items);
}

function render(items) {
  const started = state.drawing_started;
  $('#s-phase').textContent = PHASES[state.phase] || state.phase;
  $('#s-total').textContent = state.total;
  $('#s-remaining').textContent = state.remaining;
  $('#few').hidden = state.total >= 2;
  $('#deadline-now').textContent = state.deadline ? `Сбор закрывается: ${fmt(state.deadline)}` : 'Дедлайн не задан — сбор открыт без срока.';
  if (state.deadline) $('#deadline-input').value = toLocalInput(state.deadline);
  $('#deadline-controls').hidden = started;
  $('#deadline-locked').hidden = !started;

  const tbody = $('#rows');
  tbody.replaceChildren();
  for (const it of items) {
    const tr = document.createElement('tr');
    tr.append(cell(it.name), cell(it.wish, 'small'), cell(it.no_gift, 'small'), cell(fmt(it.created_at), 'small'));
    const drew = document.createElement('td');
    drew.innerHTML = it.has_drawn ? '<span class="yes">да</span>' : '<span class="no">нет</span>';
    if (it.locked_until) {
      const l = document.createElement('div');
      l.className = 'lock';
      l.textContent = `блок до ${new Date(it.locked_until).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
      drew.append(l);
    }
    tr.append(drew);
    const act = document.createElement('td');
    act.className = 'actions';
    const reset = document.createElement('button');
    reset.className = 'ghost-btn dark';
    reset.type = 'button';
    reset.textContent = 'Новый код';
    reset.addEventListener('click', () => ask(`Выдать новый код игроку ${it.name}? Старый перестанет работать.`, async () => {
      const r = await admin.resetCode(it.id);
      if (!r.ok) return err($('#deadline-error'), r.error);
      const box = $('#new-code');
      box.innerHTML = '';
      box.append(`Новый код для ${it.name}: `);
      const b = document.createElement('span');
      b.className = 'code-inline';
      b.textContent = r.code;
      box.append(b, ' — передай его игроку лично. Больше он нигде не покажется.');
      box.hidden = false;
      load();
    }));
    act.append(reset);
    if (!started) {
      const del = document.createElement('button');
      del.className = 'ghost-btn dark';
      del.type = 'button';
      del.textContent = 'Удалить';
      del.addEventListener('click', () => ask(`Удалить записку «${it.name}»?`, async () => {
        const r = await admin.remove(it.id);
        if (!r.ok) err($('#deadline-error'), r.error);
        load();
      }));
      act.append(del);
    }
    tr.append(act);
    tbody.append(tr);
  }
  $('#empty').hidden = items.length > 0;
}

function ask(text, action) {
  pendingConfirm = action;
  $('#confirm-text').textContent = text;
  $('#confirm').hidden = false;
  $('#confirm').scrollIntoView({ block: 'center', behavior: 'smooth' });
}

$('#confirm-yes').addEventListener('click', async () => {
  $('#confirm').hidden = true;
  const a = pendingConfirm;
  pendingConfirm = null;
  if (a) await a();
});
$('#confirm-no').addEventListener('click', () => {
  $('#confirm').hidden = true;
  pendingConfirm = null;
});

function showLogin() {
  $('#dash').hidden = true;
  $('#login').hidden = false;
  $('#login').password.focus();
}

$('#login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const btn = f.querySelector('button');
  btn.disabled = true;
  const r = await admin.login(f.password.value);
  btn.disabled = false;
  if (!r.ok) return err(f.querySelector('[data-error]'), r.error);
  f.reset();
  err(f.querySelector('[data-error]'), null);
  load();
});

$('#logout').addEventListener('click', async () => {
  await admin.logout();
  showLogin();
});

$('#deadline-save').addEventListener('click', async () => {
  const v = $('#deadline-input').value;
  if (!v) return err($('#deadline-error'), 'invalid');
  const iso = new Date(v).toISOString();
  ask(`Сбор закроется ${fmt(iso)}. Сохранить?`, async () => {
    const r = await admin.setDeadline(iso);
    err($('#deadline-error'), r.ok ? null : r.error);
    load();
  });
});

$('#deadline-clear').addEventListener('click', () => ask('Убрать дедлайн? Сбор будет открыт без срока.', async () => {
  const r = await admin.setDeadline(null);
  err($('#deadline-error'), r.ok ? null : r.error);
  load();
}));

$('#close-now').addEventListener('click', () => ask('Закрыть сбор прямо сейчас? Игроки сразу смогут тянуть записки.', async () => {
  const r = await admin.close();
  err($('#deadline-error'), r.ok ? null : r.error);
  load();
}));

$('#reload').addEventListener('click', load);

$('#pairs-toggle').addEventListener('click', async () => {
  const ul = $('#pairs');
  if (!ul.hidden) {
    ul.hidden = true;
    $('#pairs-toggle').textContent = 'Показать пары';
    return;
  }
  const r = await admin.pairs();
  if (!r.ok) return err($('#deadline-error'), r.error);
  ul.replaceChildren();
  if (!r.pairs.length) {
    const li = document.createElement('li');
    li.textContent = 'Пока никто не тянул.';
    ul.append(li);
  }
  for (const p of r.pairs) {
    const li = document.createElement('li');
    const s = document.createElement('b');
    s.textContent = p.santa;
    li.append(s, ` → ${p.target}`);
    ul.append(li);
  }
  ul.hidden = false;
  $('#pairs-toggle').textContent = 'Скрыть пары';
});

load();
