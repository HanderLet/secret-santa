# Тайный Санта · фракция «Университет»

Сайт новогоднего Тайного Санты в стиле зимнего Майнкрафта: игроки оставляют РП-имя, после дедлайна каждый вытягивает одну чужую записку по личному коду.

- Главная: `/`
- Админка: `/admin` (нигде не залинкована, вход по паролю)

## Как устроено

- `public/` — статичный сайт: HTML/CSS/JS, пиксельная сцена на canvas (`public/js/scene/`), звуки через WebAudio.
- `api/index.js` — единственная функция Vercel; все запросы `/api/*` попадают в `server/router.js`.
- База — Supabase-проект `university-casino`, закрытая схема `santa` (не трогает схему `casino`). Логика — функции `public.santa_*`, которые может вызвать только секретный ключ. Миграция: `db/migrations/001_santa.sql`.

## Переменные Vercel

| Имя | Что вставить |
|---|---|
| `SUPABASE_URL` | `https://nqlyuryqxmchljhofqwt.supabase.co` |
| `SUPABASE_SECRET_KEY` | Supabase → Project Settings → API Keys → **Secret key** (`sb_secret_…`) или старый `service_role` |
| `ADMIN_PASSWORD` | свой пароль для `/admin`, от 12 символов |

После смены переменных нажмите Redeploy в Vercel.

## Как вести ивент

1. В `/admin` поставьте дату и время окончания сбора (по времени вашего компьютера). Пока никто не вытянул записку, дату можно менять и убирать.
2. Удаляйте тролльские записки до конца сбора.
3. После дедлайна игроки тянут записки сами. Кто потерял код — нажмите «Новый код» у его записки и передайте код лично.
4. «Показать пары» — список «Санта → подопечный» на крайний случай.

## Очистить после ивента

В Supabase → SQL Editor:

```sql
delete from santa.participants;
delete from santa.submit_log;
update santa.settings set deadline = null;
```

## Разработка

- Тесты: `npm test` (Node 22, без зависимостей).
- SQL-тесты: выполнить `db/tests/santa_test.sql` на пустой базе — ожидается ошибка `ALL_TESTS_PASSED` (всё откатывается).
- Съёмка сцены: `python3 tools/shoot.py --script submit --selector '#scene' --video --out out/submit`.
- Проход по экранам с моком API: `python3 tools/flow_check.py`.
