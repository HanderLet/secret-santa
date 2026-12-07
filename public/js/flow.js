// Чистая логика страницы: какой экран показать, тексты ошибок, обратный отсчёт.

export function decideScreen(state, me) {
  switch (state && state.phase) {
    case 'collecting':
      return me ? 'in-bag' : 'collect';
    case 'too_few':
      return 'too-few';
    case 'drawing':
      return 'draw';
    case 'finished':
      return me ? 'draw' : 'finished-guest';
    default:
      return 'collect';
  }
}

const MESSAGES = {
  invalid: 'Проверь РП-имя: от 3 до 32 символов, буквы, цифры, пробел, _ - \' . Пожелания — до 300 символов.',
  duplicate: 'Такое имя уже в мешке. Если это ты — твой код на экране «Спасибо» или у организатора.',
  closed: 'Сбор записок уже закрыт.',
  rate_limited: 'Слишком много записок с одного места. Подожди 10 минут.',
  bad_credentials: 'Имя или код не подходят. Потерял код — напиши организатору, он выдаст новый.',
  locked: 'Слишком много неверных кодов. Подожди 10 минут или напиши организатору.',
  not_open: 'Мешок ещё не открыт — дождись окончания сбора.',
  too_few: 'Записок слишком мало — ждём решения организатора.',
  empty: 'Мешок пуст — все имена разобраны.',
  network: 'Нет связи с сервером. Проверь интернет и попробуй ещё раз.',
  db_error: 'Сервер задумался. Попробуй через минуту.',
  too_large: 'Слишком длинный текст.',
  drawing_started: 'Вытягивание уже началось — это действие недоступно.',
  not_found: 'Запись не найдена.',
  bad_password: 'Неверный пароль.',
  unauthorized: 'Сессия истекла — войди снова.',
};

export function messageFor(code) {
  return MESSAGES[code] || 'Что-то пошло не так. Попробуй ещё раз.';
}

const pad = (n) => String(n).padStart(2, '0');

export function formatCountdown(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const hms = `${pad(h)}:${pad(m)}:${pad(s)}`;
  return d > 0 ? `${d} д ${hms}` : hms;
}

// Склонение «записка/записки/записок».
export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}
