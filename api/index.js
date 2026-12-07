// Единственная функция Vercel: все пути /api/* сюда переписывает vercel.json.
import { handle } from '../server/router.js';
import { createDb } from '../server/supabase.js';

// После rewrite путь может прийти как /api?route=submit — восстанавливаем /api/submit.
export function restorePath(request) {
  const url = new URL(request.url);
  const route = url.searchParams.get('route');
  if (route === null || !/^\/api(\/index(\.js)?)?\/?$/.test(url.pathname)) return request;
  url.pathname = `/api/${route}`;
  url.searchParams.delete('route');
  return new Request(url, request);
}

export default {
  fetch(rawRequest) {
    const request = restorePath(rawRequest);
    return handle(request, {
      db: createDb({ url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SECRET_KEY }),
      env: { ADMIN_PASSWORD: process.env.ADMIN_PASSWORD ?? '', SECRET: process.env.SUPABASE_SECRET_KEY ?? '' },
      now: Date.now,
    });
  },
};
