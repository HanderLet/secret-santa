# Тайный Санта «Университет» — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Сайт Тайного Санты в стиле новогоднего Майнкрафта: сбор РП-имён с анимацией «Санта-машины», честное вытягивание после дедлайна по личному коду и скрытая админка.

**Architecture:** Статичный фронт (`public/`, чистые HTML/CSS/ES-модули, canvas 320×180 с пиксельным масштабированием) и одна Vercel-функция `api/index.js` (Web `fetch`-обработчик), которая роутит запросы в `server/router.js`. Вся логика данных живёт в Postgres-функциях `public.santa_*` (SECURITY DEFINER) над закрытой схемой `santa` в Supabase-проекте `university-casino`. Функции вызываются через REST `/rest/v1/rpc/*` только с секретным ключом.

**Tech Stack:** HTML/CSS/JS без зависимостей; Node 22 (`node:test`, `node:crypto`); Vercel Functions (Node runtime, `export default { fetch }`); Supabase Postgres 17; Python Playwright + ffmpeg для скриншотов и видео.

**Spec:** `docs/superpowers/specs/2026-12-07-secret-santa-design.md`

## Global Constraints

- Никаких npm-зависимостей: `package.json` только с `"type": "module"` и `"scripts": {"test": "node --test tests/"}`.
- Supabase: проект `nqlyuryqxmchljhofqwt`. Схема `casino` не трогается.
- Ключ Supabase передаётся только заголовком `apikey`. Если ключ начинается с `eyJ` (старый JWT `service_role`), дополнительно передаётся `Authorization: Bearer <key>`. Новые ключи `sb_secret_…` в `Authorization` не кладутся.
- Переменные Vercel: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `ADMIN_PASSWORD`. Секрет для HMAC (хеши кодов, IP и подпись сессии) = `SUPABASE_SECRET_KEY`.
- РП-имя: 3–32 символа после обрезки пробелов. Уникально без учёта регистра. Пожелание и «что не дарить» — до 300 символов каждое.
- Код: 6 символов из `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, показывается как `XXX-XXX`, в базе только HMAC.
- 5 неверных кодов подряд → блок имени на 10 минут. Не больше 5 записок с одного IP за 10 минут.
- Дедлайн меняется только пока ни одна записка не вытянута.
- Все тексты интерфейса на русском. Ключевые фразы дословно: «Оставить своё имя», «Спасибо, что оставили своё имя. Скоро подберём вашего Тайного Санту», «Все имена разобраны».
- Графика: только оригинальные спрайты из пиксельных массивов в коде. Никаких текстур, логотипа, шрифта или персонажей игры. Вид от первого лица / диорама без игрового персонажа.
- Шрифт: пиксельный с кириллицей. Если пользователь разрешит скачать шрифт на ПК, файл кладётся в `public/fonts/`, иначе подключается ссылка Google Fonts. Фолбэк — `monospace`.
- Сайт обязан работать на 360 px ширины и с `prefers-reduced-motion`.

## Review Focus

1. Игрок оставляет имя повторно из другого браузера или с другим регистром/пробелами (`ivan_petrov ` vs `Ivan_Petrov`) → понятная ошибка «Такое имя уже в мешке», а не вторая записка. — тест в Task 4 (`duplicate`) и Task 5 (`normalizeName`).
2. Игрок возвращается в том же браузере → видит «Ты уже в мешке» и свой код, а не форму. В фазе вытягивания код подставлен сам. — тест `decideScreen` в Task 7.
3. Игрок потерял код или зашёл с телефона → в ошибке подсказка «Напиши организатору — он выдаст новый код». — тест `messageFor('bad_credentials')` в Task 7.
4. Двойной клик или две вкладки одновременно тянут → обе получают ту же записку (`again: true`), вторая записка не тратится. — SQL-тест в Task 4.
5. Телефон 375×667 с открытой клавиатурой → поле ввода и кнопка видимы, сцена не перекрывает форму. — скриншот-проверка в Task 7.

---

## Файлы

```
secret-santa/
  package.json, vercel.json, .gitignore, README.md
  api/index.js                     — fetch-обработчик Vercel, собирает deps и зовёт handle()
  server/names.js                  — normalizeName, limitText
  server/codes.js                  — generateCode, normalizeCode, hmac
  server/session.js                — signSession, verifySession, cookie helpers
  server/supabase.js               — createDb({url,key,fetchImpl}).rpc()
  server/router.js                 — handle(request, deps): все маршруты /api/*
  db/migrations/001_santa.sql      — схема, таблицы, функции, права
  db/tests/santa_test.sql          — DO-блок с проверками, откатывается исключением
  public/index.html, public/admin.html, public/css/style.css
  public/js/api.js                 — клиент API
  public/js/flow.js                — decideScreen, messageFor (чистые функции)
  public/js/app.js                 — экраны, формы, localStorage, связка со сценой
  public/js/admin.js               — админка
  public/js/sound.js               — sfx через WebAudio, mute
  public/js/scene/timeline.js      — ease, Timeline (чистые)
  public/js/scene/sprites.js       — SPRITES, PALETTE, parseSprite, getSprite
  public/js/scene/particles.js     — снег, пыль, фейерверк
  public/js/scene/diorama.js       — createDiorama: раскладка, state, draw
  public/js/scene/sequences.js     — introSequence, submitSequence, drawSequence
  public/js/scene/stage.js         — createStage: canvas, цикл кадров
  tests/*.test.js                  — node:test
  tools/shoot.py                   — статический сервер + мок API + скриншоты/видео
```

---

### Task 1: Каркас, движок сцены и инструмент съёмки

**Files:**
- Create: `package.json`, `vercel.json`, `.gitignore`, `public/index.html` (заготовка с `<canvas id="scene" width="320" height="180">`), `public/css/style.css`, `public/js/scene/timeline.js`, `public/js/scene/stage.js`, `public/js/scene/particles.js`, `tools/shoot.py`
- Test: `tests/timeline.test.js`

**Interfaces:**
- Produces:
  - `timeline.js`: `export const ease: {linear, inQuad, outQuad, inOutQuad, outBack, outBounce}` (каждая `(p:number)=>number`, p∈[0,1]); `export function lerp(a,b,p)`; `export class Timeline { add(at:number, dur:number, fn:(p:number)=>void, easeFn?):Timeline; call(at:number, fn:()=>void):Timeline; get duration():number; update(t:number):void; done(t):boolean }`. `update(t)` вызывает каждый `add`-трек с `p=clamp((t-at)/dur)` (после конца трека — ровно один раз с `p=1`), а каждый `call` — ровно один раз, когда `t>=at`.
  - `stage.js`: `export const W=320, H=180; export function createStage(canvas):{ctx, onFrame(fn:(t:number,dt:number)=>void):()=>void, now():number}`. В `ctx` выключено сглаживание.
  - `particles.js`: `export function createParticles(): {spawn(o:{x,y,vx,vy,life,color,size?,gravity?}):void, burst(kind:'snowPuff'|'firework'|'dust', x, y):void, update(dt):void, draw(ctx):void}`; `export function createSnow(count:number): {update(dt), draw(ctx)}`.
  - `tools/shoot.py`: CLI `python tools/shoot.py --page index.html --size 1280x720 --script <name> --out out/<name>` поднимает `http.server` на `public/`, перехватывает `**/api/**` моком (состояние в памяти, фазы задаются флагом `--phase collecting|drawing|finished`) и снимает `--shots t1,t2,…` (секунды) или `--video` (webm → mp4 через ffmpeg). `--script` — имя JS-хука `window.__shoot[name]()`, который страница экспортирует для запуска нужной последовательности.

- [ ] **Step 1: Тест Timeline** — `tests/timeline.test.js`: `ease.linear(0.5)===0.5`; `ease.outBack(1)≈1`; трек `add(1,2,fn)`: при `update(0)` fn не вызвана, при `update(2)` вызвана с `p=0.5`, при `update(5)` последний вызов с `p=1`, при повторном `update(6)` больше не вызывается; `call(3,fn)` вызывается ровно один раз при `update(3)` и `update(4)`; `duration` = максимум `at+dur`.
- [ ] **Step 2:** `npm test` → FAIL (модуль не найден).
- [ ] **Step 3:** Реализовать `timeline.js`, затем `stage.js`. Шрифт по Global Constraints: если пользователь разрешил загрузку, скачать на его ПК (Desktop Commander, `Invoke-WebRequest`) woff2 «Press Start 2P» (OFL, проверить кириллицу через fontTools: есть `А`–`я`, `Ё`, `ё`), передать в рабочую среду и положить в `public/fonts/` с `@font-face`; иначе `<link>` на Google Fonts. Потом (CSS: canvas `width:100%; aspect-ratio:16/9; image-rendering:pixelated`), `particles.js`, `shoot.py`.
- [ ] **Step 4:** `npm test` → PASS. `python tools/shoot.py --page index.html --shots 0.5 --out out/t1` → `out/t1/0.5.png` существует (пустой тёмный канвас со снегом).
- [ ] **Step 5:** `git init` (если ещё нет), коммит `feat: scaffold, scene engine, shoot tool`.

### Task 2: Спрайты и статичная диорама

**Files:**
- Create: `public/js/scene/sprites.js`, `public/js/scene/diorama.js`
- Test: `tests/sprites.test.js`

**Interfaces:**
- Consumes: `W,H` из `stage.js`, `createSnow`, `createParticles`.
- Produces:
  - `sprites.js`: `export const PALETTE: Record<string,string>` (символ → цвет, `.` = прозрачный); `export const SPRITES: Record<string,{rows:string[], palette?:Record<string,string>}>`; `export function parseSprite(def):{w,h,pixels:(string|null)[]}` (бросает ошибку при разной длине строк или неизвестном символе); `export function getSprite(name):HTMLCanvasElement` (кеш).
  - Обязательные имена спрайтов: `planks, stoneBrick, glassWindow, door, tree, fireplace, fire0, fire1, fire2, desk, paper, paperFolded, quill, inkwell, hopper, wireOff, wireOn, lampOff, lampOn, pistonBase, pistonHead, conveyor0, conveyor1, conveyor2, sackOpen, sackTied, dispenser, leverUp, leverDown, villageHouse, moon, garland0, garland1`.
  - `diorama.js`: `export function createDiorama(stage, particles):{state, draw(t), path:{hopperIn:{x,y}, conveyor:[{x,y}], sackIn:{x,y}, dispenserOut:{x,y}, desk:{x,y}, lever:{x,y}}, lamps:{x,y}[]}`, где `state = {mode:'outside'|'inside', camera:{x,y,zoom}, wire:0..1, wireDir:1|-1, lamps:number[], piston:0..1, conveyorT:number, note:{x,y,visible,folded,scale}, sack:0..1, lever:0..1, shake:0..1, fade:0..1}`. Отрисовка полностью задаётся `state` и `t`.
  - Раскладка интерьера (320×180, разрез домика): слева стол с листком, пером и чернильницей у окна (за окном снег и деревня). По центру ёлка и камин с анимированным огнём и гирляндой. Справа во всю высоту Санта-машина: воронка сверху (≈x 196–212, y 30) → вертикальный спуск с поршнем → конвейер вправо с 4 лампами над ним → большой красный мешок справа внизу (≈x 270–310, y 120–170). Раздатчик и рычаг на корпусе машины над мешком. Редстоун-провод идёт от рычага по корпусу через лампы. Режим `outside`: ночная деревня с параллаксом, луна, домик по центру с тёплым окном.

- [ ] **Step 1: Тест спрайтов** — `tests/sprites.test.js`: для каждого имени из обязательного списка `SPRITES[name]` существует; `parseSprite` не бросает; ширина ≤ 64; `parseSprite({rows:['ab','a']})` бросает; символ вне палитры бросает.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Нарисовать спрайты и диораму. Добавить в `index.html` хук `window.__shoot.static = (mode) => …`.
- [ ] **Step 4:** `npm test` → PASS. Снять `--script static` для `outside` и `inside` на 1280×720 и посмотреть кадры глазами (Read png): все объекты из раскладки различимы, ничего не обрезано, читается «Майнкрафт-зима».
- [ ] **Step 5:** Коммит `feat: original pixel sprites and diorama`.

### Task 3: Анимация «записка → машина → мешок» + видео пользователю

**Files:**
- Create: `public/js/scene/sequences.js`, `public/js/sound.js`
- Modify: `public/index.html` (хуки `window.__shoot.submit`, `window.__shoot.intro`)
- Test: `tests/sequences.test.js`

**Interfaces:**
- Consumes: `Timeline, ease` (Task 1), `createDiorama().state/path/lamps` (Task 2).
- Produces:
  - `export function introSequence(d):Timeline` (~2.5 с: `outside` → наезд камеры на окно → `fade` → `inside`).
  - `export function submitSequence(d, hooks:{onCount?:()=>void, sfx?}):Timeline` с раскадровкой (секунды): 0–0.8 листок сворачивается у стола; 0.8–1.8 дуга в воронку (`outQuad` по x, парабола по y), `whoosh`; 1.8–3.0 провод заряжается слева направо, лампы загораются по очереди (`ding` на каждую); 3.0–3.6 поршень толкает (`clunk`); 3.6–5.4 записка едет по конвейеру (`conveyorT`), лёгкий гул; 5.4–6.0 падение в мешок (`outBounce`); 6.0–7.0 мешок завязывается (`sack` 0→1), `burst('snowPuff')`, `pop`; 7.0 `onCount()`; 7.0–7.6 провод и лампы гаснут.
  - `export function drawSequence(d, hooks:{onReveal:()=>void, sfx?}):Timeline` с раскадровкой: 0–0.6 рычаг вниз (`click`); 0.6–1.8 сигнал бежит от рычага назад по проводу (`wireDir=-1`), лампы загораются в обратном порядке; 1.8–2.8 тряска (`shake`), гул, `burst('dust')`; 2.8–3.8 раздатчик выстреливает записку в камеру (`note.scale` 1→12, `outBack`); 3.8 `onReveal()` (HTML-карточка с именем), `burst('firework')` ×3 с шагом 0.25 с.
  - `export function skipTo(tl:Timeline):void` — мгновенно прогнать до конца (для кнопки «Пропустить» и `prefers-reduced-motion`: при reduced motion длительности ×0.4, без тряски).
  - `sound.js`: `export const sfx: Record<'click'|'clunk'|'ding'|'pop'|'whoosh'|'hum'|'rustle'|'firework', ()=>void>`; `export function setMuted(b:boolean)`; `export function isMuted():boolean`. По умолчанию звук включён, но AudioContext создаётся только после первого клика. Состояние хранится в `localStorage['santa_muted']` в try/catch.

- [ ] **Step 1: Тест последовательностей** на фейковой диораме (простой объект `state` + `path`/`lamps` с числами): после `submitSequence(...).update(7.6)` → `state.sack===1`, `onCount` вызван ровно 1 раз, все `lamps` = 0, `note.visible===false`; в `t=2.5` хотя бы одна лампа > 0, но не все; `drawSequence(...).update(3.9)` → `onReveal` вызван 1 раз, `lever===1`; длительности 7.6 и ≥4.5.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Реализовать `sequences.js`, `sound.js`, хуки съёмки.
- [ ] **Step 4:** `npm test` → PASS. Снять видео `--script intro` + `--script submit` 1280×720 и кадры каждые 0.5 с. Просмотреть кадры, поправить то, что читается плохо (записку не видно, лампы сливаются, движение дёрганое). Склеить в один mp4 `out/santa-machine-v1.mp4` и отправить пользователю (SendUserFile) с вопросом, что усилить.
- [ ] **Step 5:** Коммит `feat: santa machine submit/draw sequences and sfx`.

### Task 4: База данных: схема, функции, права, SQL-тесты

**Files:**
- Create: `db/migrations/001_santa.sql`, `db/tests/santa_test.sql`

**Interfaces:**
- Produces (все функции в `public`, `SECURITY DEFINER`, `set search_path = ''`, `execute` отозван у `public, anon, authenticated`, выдан `service_role`; каждая возвращает `jsonb` вида `{ok:true,…}` или `{ok:false,error:'<код>'}`):
  - `santa_state() → {ok, phase:'collecting'|'too_few'|'drawing'|'finished', deadline:timestamptz|null, total:int, remaining:int, drawing_started:bool}`. Фаза: `collecting`, если дедлайн null или `now()<deadline`; иначе `too_few`, если total<2; иначе `drawing`, если есть невытянутые записки; иначе `finished`.
  - `santa_submit(p_name text, p_name_key text, p_wish text, p_no_gift text, p_code_hash text, p_ip_hash text)` → ошибки `closed` (не `collecting`), `rate_limited` (≥5 записей `submit_log` с этим ip_hash за 10 мин), `duplicate`, `invalid` (длины). При успехе пишет `submit_log` и удаляет его записи старше суток.
  - `santa_draw(p_name_key text, p_code_hash text)` → `{ok, again:bool, target:{name,wish,no_gift}}` или ошибки `bad_credentials`, `locked` (+`until`), `not_open`, `too_few`.
  - `santa_admin_list() → {ok, items:[{id,name,wish,no_gift,created_at,has_drawn,note_taken,locked_until}]}` по `created_at`.
  - `santa_admin_pairs() → {ok, pairs:[{santa,target}]}`.
  - `santa_admin_set_deadline(p_deadline timestamptz)` (null = без дедлайна) → ошибка `drawing_started`, если есть вытянутые.
  - `santa_admin_delete(p_id uuid)` → `drawing_started` | `not_found`.
  - `santa_admin_reset_code(p_id uuid, p_code_hash text)` → `not_found`; сбрасывает `failed_attempts` и `locked_until`.
- Схема `santa`: `usage` отозван у `anon, authenticated`, RLS включён на всех таблицах, политик нет.
  - `participants(id uuid pk default gen_random_uuid(), name text not null, name_key text not null unique, wish text, no_gift text, code_hash text not null, taken_by uuid null references santa.participants(id) unique, drawn_at timestamptz, failed_attempts int not null default 0, locked_until timestamptz, created_at timestamptz not null default now())`
  - `settings(id int pk check (id=1), deadline timestamptz)` + строка `(1, null)`.
  - `submit_log(id bigserial pk, ip_hash text not null, at timestamptz not null default now())` + индекс `(ip_hash, at)`.

Алгоритм `santa_draw` (тело не выводится из сигнатуры — следовать дословно):
```
perform pg_advisory_xact_lock(hashtext('santa_bag'));
me := participants where name_key = p_name_key  → нет: bad_credentials
если me.locked_until > now(): locked
если me.code_hash <> p_code_hash:
    failed_attempts+1; при >=5 → locked_until = now()+10 min, failed_attempts = 0; вернуть bad_credentials
failed_attempts = 0
фаза ≠ drawing/finished по дедлайну (deadline null или now()<deadline) → not_open; total<2 → too_few
t := participants where taken_by = me.id → есть: {ok, again:true, target:t}
others := участники ≠ me, которые ещё не тянули (нет строки с taken_by = их id)
если count(others) = 1 и записка этого e ещё не взята (e.taken_by is null): pick := e
иначе pick := случайная (order by random()) запись с taken_by is null и id <> me.id
update pick set taken_by = me.id, drawn_at = now(); вернуть {ok, again:false, target:pick}
```

- [ ] **Step 1: Написать `db/tests/santa_test.sql`** — один `DO $$ … $$`-блок. Сначала `if exists (select 1 from santa.participants) then raise exception 'NOT_EMPTY'`. Внутри проверки (каждая через `raise exception 'FAIL: <name>'` при нарушении):
  - `duplicate`: submit `Ivan_Petrov`/`ivan_petrov` дважды → второй `error='duplicate'`.
  - `closed`: дедлайн в прошлом → submit `closed`.
  - `rate_limited`: 6 submit с одним ip_hash → 6-й `rate_limited`.
  - `not_open`: draw до дедлайна → `not_open`.
  - `lockout`: 5 неверных кодов → 6-я попытка с верным кодом `locked`.
  - `again` (Review Focus 4): два draw подряд одного игрока → та же цель, второй `again=true`, `remaining` уменьшился на 1.
  - `no_deadlock`: 400 прогонов: n случайно 2..12, вставить n участников, дедлайн в прошлом, все тянут в случайном порядке → ни у кого target = сам, каждая записка взята ровно раз, ни одного не-ok; между прогонами `delete from santa.participants`.
  - `drawing_started`: после одного draw `santa_admin_set_deadline` и `santa_admin_delete` → `drawing_started`.
  - `privileges`: `has_function_privilege('anon','public.santa_state()','execute') = false`, `has_schema_privilege('anon','santa','usage') = false`.
  - В конце `raise exception 'ALL_TESTS_PASSED'` (откатывает всё).
- [ ] **Step 2:** Выполнить тест через `execute_sql` до миграции → ошибка «schema santa does not exist» (FAIL).
- [ ] **Step 3:** Написать `001_santa.sql` и применить через `apply_migration` (name `santa_init`).
- [ ] **Step 4:** Выполнить тест → ошибка с текстом `ALL_TESTS_PASSED`. Проверить `list_tables` для `santa`: RLS включён, строк 0. `get_advisors(security)` → по `santa` замечаний нет.
- [ ] **Step 5:** Коммит `feat: santa schema, rpc functions, sql tests`.

### Task 5: Серверная библиотека (имена, коды, сессия, клиент Supabase)

**Files:**
- Create: `server/names.js`, `server/codes.js`, `server/session.js`, `server/supabase.js`
- Test: `tests/server-lib.test.js`

**Interfaces:**
- Produces:
  - `normalizeName(raw:unknown): {name:string, key:string} | null` — строка, `trim`, схлопнуть пробелы, длина 3–32, разрешены буквы любого алфавита, цифры, пробел, `_ - ' .`; `key = name.toLowerCase()`.
  - `limitText(raw:unknown, max=300): string|null` — `trim`; пустое или не строка → null; длиннее max → бросает `RangeError` (роутер превращает в 400 `invalid`).
  - `generateCode(): string` → `XXX-XXX` (`crypto.randomInt`); `normalizeCode(raw): string|null` — верхний регистр, убрать всё кроме алфавита, ровно 6 символов → `XXX-XXX`, иначе null; `hmac(secret:string, value:string): string` (hex SHA-256).
  - `signSession(secret, nowMs): string` → `${expMs}.${hmac(secret,'admin:'+expMs)}`, exp = now + 12 ч; `verifySession(secret, token, nowMs): boolean` (timingSafeEqual, срок); `sessionCookie(token): string` → `santa_admin=<token>; HttpOnly; Secure; SameSite=Strict; Path=/api/admin; Max-Age=43200`; `clearCookie(): string`; `readCookie(request, name): string|null`.
  - `createDb({url, key, fetchImpl=fetch}): {rpc(name:string, args?:object): Promise<any>}` — `POST ${url}/rest/v1/rpc/${name}`, заголовки по Global Constraints, `Content-Type: application/json`; не-2xx → `Error('db_error')`.

- [ ] **Step 1: Тесты** — `normalizeName('  Ivan   Petrov ')` → `{name:'Ivan Petrov', key:'ivan petrov'}`; `normalizeName('Иван_Петров').key === 'иван_петров'`; `'ab'`, 33 символа, `'<script>'` → null. `generateCode()` 1000 раз соответствует `/^[A-HJ-NP-Z2-9]{3}-[A-HJ-NP-Z2-9]{3}$/`; `normalizeCode('k7m q3p') === 'K7M-Q3P'`; `normalizeCode('K7M-Q3')` → null. `verifySession` true для свежего токена, false через 12 ч + 1 мс, false при подменённой подписи. `createDb` с фейковым fetch: URL `…/rest/v1/rpc/santa_state`, `apikey` = ключ, для `sb_secret_x` нет `Authorization`, для `eyJx` есть `Bearer eyJx`; ответ 500 → reject `db_error`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Реализовать четыре модуля.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Коммит `feat: server lib`.

### Task 6: API-роутер и функция Vercel

**Files:**
- Create: `server/router.js`, `api/index.js`
- Modify: `vercel.json` → `{"outputDirectory":"public","cleanUrls":true,"rewrites":[{"source":"/api/:path*","destination":"/api"}],"headers":[{"source":"/(.*)","headers":[{"key":"X-Content-Type-Options","value":"nosniff"},{"key":"Referrer-Policy","value":"same-origin"},{"key":"X-Frame-Options","value":"DENY"}]}]}`
- Test: `tests/router.test.js`

**Interfaces:**
- Consumes: всё из Task 5; RPC-имена и форматы из Task 4.
- Produces: `handle(request:Request, deps:{db:{rpc}, env:{ADMIN_PASSWORD:string, SECRET:string}, now:()=>number}): Promise<Response>`. Все ответы — JSON с `Cache-Control: no-store`. Маршруты (по `new URL(request.url).pathname`):
  - `GET /api/state` → `santa_state()`.
  - `POST /api/submit` `{name, wish?, noGift?, website?}` → если `website` непустой (ловушка) → 400 `invalid`; `normalizeName`/`limitText` → 400 `invalid`; `code=generateCode()`; RPC с `p_code_hash=hmac(SECRET, code)`, `p_ip_hash=hmac(SECRET,'ip:'+ip)`, где ip = первый адрес `x-forwarded-for`, иначе `x-real-ip`, иначе `'unknown'` → `{ok:true, name, code}`.
  - `POST /api/draw` `{name, code}` → нормализация (плохой формат → `bad_credentials`) → RPC.
  - `POST /api/admin/login` `{password}` → timingSafeEqual с `ADMIN_PASSWORD` (пустой пароль в env → всегда 401) → `Set-Cookie: sessionCookie(...)`; иначе 401 `bad_password` после задержки 500 мс.
  - `POST /api/admin/logout` → `clearCookie()`.
  - Все прочие `/api/admin/*` требуют `verifySession` → иначе 401 `unauthorized`: `GET list`, `GET pairs`, `POST deadline {deadline: ISO|null}` (невалидная дата → 400 `invalid`), `POST close` (= deadline `now`), `POST delete {id}`, `POST reset-code {id}` → `{ok:true, code}`.
  - Тело больше 4 КБ → 413 `too_large`; невалидный JSON → 400 `invalid`; неизвестный путь → 404 `not_found`; исключение db → 503 `db_error`.
  - Коды HTTP для `{ok:false}` от RPC: `rate_limited`, `locked` → 429; остальные → 400.
- `api/index.js`: `export default { fetch(request) { return handle(request, { db: createDb({url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SECRET_KEY}), env: {ADMIN_PASSWORD: process.env.ADMIN_PASSWORD ?? '', SECRET: process.env.SUPABASE_SECRET_KEY}, now: Date.now }) } }`.

- [ ] **Step 1: Тесты** с фейковым `db` (записывает вызовы, отвечает заданным): submit с ловушкой → 400 и RPC не вызван; submit валидный → RPC `santa_submit` с `p_name_key` в нижнем регистре и `p_code_hash`, ≠ коду в ответе; draw `{code:'k7mq3p'}` → `p_code_hash === hmac(SECRET,'K7M-Q3P')`; `/api/admin/list` без куки → 401; login с неверным паролем → 401, с верным → `Set-Cookie` содержит `HttpOnly` и `SameSite=Strict`, и с этой кукой `list` → 200; `locked` от RPC → 429; тело 5 КБ → 413; db бросает → 503.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Реализовать `router.js`, `api/index.js`, обновить `vercel.json`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Коммит `feat: api router and vercel entry`.

### Task 7: Главная страница: экраны, формы, связка со сценой

**Files:**
- Create: `public/js/api.js`, `public/js/flow.js`, `public/js/app.js`
- Modify: `public/index.html`, `public/css/style.css`, `tools/shoot.py` (мок всех `/api/*` маршрутов главной)
- Test: `tests/flow.test.js`

**Interfaces:**
- Consumes: `introSequence/submitSequence/drawSequence/skipTo` (Task 3), `sfx/setMuted` (Task 3), API из Task 6.
- Produces:
  - `api.js`: `getState()`, `submit({name,wish,noGift})`, `draw({name,code})` → распарсенный JSON (сетевые сбои → `{ok:false,error:'network'}`).
  - `flow.js`: `decideScreen(state, me:{name,code}|null):'collect'|'in-bag'|'draw'|'too-few'|'finished-guest'`: `collecting` → `me ? 'in-bag' : 'collect'`; `too_few` → `'too-few'`; `drawing` → `'draw'`; `finished` → `me ? 'draw' : 'finished-guest'` (участник может пересмотреть результат). `messageFor(code:string):string` — русские тексты для всех кодов ошибок Task 4/6 + `network`. Для `bad_credentials` текст содержит «организатору». Для `duplicate` — «уже в мешке». `formatCountdown(ms):string` → `'2 д 03:04:05'` / `'03:04:05'`.
  - localStorage `santa_me = {name, code}` (try/catch, отсутствие хранилища не ломает поток).
- Экраны (HTML-слой поверх или под канвасом, на ≤700 px — формы под канвасом):
  - `collect`: заголовок «Тайный Санта · Университет», счётчик «В мешке записок: N», таймер до дедлайна (или «Дата вскрытия мешка скоро появится»), кнопка «Оставить своё имя» с подписью «Нужно РП-имя персонажа». По клику `introSequence` → лист-форма: «РП-имя», «Пожелание (необязательно)», «Что не дарить (необязательно)», скрытое поле `website`, кнопка «Бросить в воронку». Ошибка → текст под полем, сцена не запускается. Успех → `submitSequence` (счётчик +1 в `onCount`) → карточка «Спасибо, что оставили своё имя. Скоро подберём вашего Тайного Санту» + код крупно + «Скопировать» + «Сохрани код — без него не вытянуть записку».
  - `in-bag`: «Ты уже в мешке, {name}» + код + таймер.
  - `draw`: поля «РП-имя», «Код» (подставлены из `santa_me`), кнопка «Потянуть рычаг» → запрос → при ok `drawSequence` → `onReveal` → карточка: «Ты — Тайный Санта для:», имя, «Пожелание», «Что не дарить» (пустые блоки скрыты). При `again` анимация та же, подпись «Твоя записка уже у тебя».
  - `finished-guest`: «Все имена разобраны». `too-few`: «Записок слишком мало — ждём решения организатора».
  - Всегда: кнопка звука, кнопка «Пропустить» во время анимации, `prefers-reduced-motion`.
  - Состояние обновляется `getState()` каждые 20 с (не во время анимации).

- [ ] **Step 1: Тесты `flow.test.js`** — все ветки `decideScreen` из списка выше (Review Focus 2: `collecting`+me → `in-bag`); `messageFor('bad_credentials')` содержит «организатору» (Review Focus 3); `messageFor('duplicate')` содержит «уже в мешке»; `messageFor('weird')` → общий текст, не пустой; `formatCountdown(90061000) === '1 д 01:01:01'`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Реализовать `api.js`, `flow.js`, `app.js`, вёрстку.
- [ ] **Step 4:** `npm test` → PASS. Съёмка `shoot.py` в фазах `collecting`, `drawing`, `finished` на 1280×720 и 375×667: полный проход «оставить имя» и «вытянуть» с видео. На 375×667 с фокусом в поле (`page.focus`) поле и кнопка в видимой области (Review Focus 5, проверка `boundingBox` в пределах вьюпорта). Кадры просмотреть глазами.
- [ ] **Step 5:** Коммит `feat: main page flows`.

### Task 8: Админка

**Files:**
- Create: `public/admin.html`, `public/js/admin.js`
- Modify: `public/css/style.css`, `tools/shoot.py` (мок `/api/admin/*`)

**Interfaces:**
- Consumes: `/api/admin/*` из Task 6.
- Produces: страница `/admin` с `<meta name="robots" content="noindex">`, нигде не залинкована. Форма пароля → после входа: блок «Дедлайн» (`<input type="datetime-local">` в локальном времени → ISO UTC, кнопки «Сохранить», «Убрать дедлайн», «Закрыть сбор сейчас» с `confirm`-подобным подтверждением внутри страницы, без `window.confirm`); сводка (всего, вытянуто, фаза; предупреждение при <2 участниках); таблица записок (имя, пожелание, что не дарить, когда, вытянул/нет, блок) с кнопками «Удалить» (скрыта после начала вытягивания) и «Новый код» (показывает код один раз); кнопка «Показать пары» → список «Санта → подопечный»; «Выйти». Ошибки через `messageFor`.

- [ ] **Step 1:** Сверстать и подключить.
- [ ] **Step 2:** Съёмка `admin.html` с моком в двух состояниях (до и после начала вытягивания), 1280×720 и 375×667; просмотреть кадры: кнопка «Удалить» скрыта после начала, пары открываются по кнопке.
- [ ] **Step 3:** `npm test` → PASS (регрессия).
- [ ] **Step 4:** Коммит `feat: admin page`.

### Task 9: Полировка анимации по отзыву

**Files:** Modify: `public/js/scene/*`, `public/js/sound.js`, `public/css/style.css`

- [ ] **Step 1:** Внести правки пользователя по видео из Task 3 и по собственному просмотру кадров Task 7 (плавность, читаемость записки и имени, свет ламп и камина, сила тряски, громкость).
- [ ] **Step 2:** Проверить FPS: в `shoot.py` замерить `requestAnimationFrame` за 5 с последовательности с 4× CPU throttling (CDP `Emulation.setCPUThrottlingRate`); средний ≥ 50 кадров/с.
- [ ] **Step 3:** `npm test` → PASS; новое видео `out/santa-machine-v2.mp4` → пользователю.
- [ ] **Step 4:** Коммит `polish: animation pass`.

### Task 10: Деплой и проверка на проде

**Files:** Create: `README.md` (как поменять дедлайн, где админка, переменные, как очистить базу после ивента)

- [ ] **Step 1:** Попросить пользователя создать пустой приватный репозиторий `HanderLet/secret-santa` на GitHub; подключить его через `add_repo` (access `push`) и отправить код.
- [ ] **Step 2:** Дать пользователю пошагово: vercel.com → Add New → Project → импорт `secret-santa`, Framework Preset «Other», переменные `SUPABASE_URL` (`https://nqlyuryqxmchljhofqwt.supabase.co`), `SUPABASE_SECRET_KEY` (Supabase → Project Settings → API Keys → Secret key), `ADMIN_PASSWORD` (свой, ≥12 символов) → Deploy. Секреты вводит пользователь.
- [ ] **Step 3:** Смоук на проде во встроенном браузере: открыть сайт, оставить 3 тестовые записки (`Тест_Один`, `Тест_Два`, `Тест_Три`) → счётчик 3; через `execute_sql` поставить дедлайн в прошлое; вытянуть всеми тремя по кодам → у всех чужие имена, гостю после этого «Все имена разобраны». Пользователь сам проверяет вход в `/admin`.
- [ ] **Step 4:** Очистка: `delete from santa.participants; delete from santa.submit_log; update santa.settings set deadline = null;` → `santa_state()` = `collecting`, total 0.
- [ ] **Step 5:** Коммит README, пуш. Отправить пользователю ссылку на сайт и админку.
