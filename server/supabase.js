// Минимальный клиент Supabase: только вызов Postgres-функций через REST.

export function createDb({ url, key, fetchImpl = fetch }) {
  const base = String(url || '').replace(/\/+$/, '');
  return {
    async rpc(name, args = {}) {
      const headers = { apikey: key, 'Content-Type': 'application/json' };
      // Старый JWT-ключ service_role нужен и в Authorization; новые sb_secret_ туда класть нельзя.
      if (typeof key === 'string' && key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
      const res = await fetchImpl(`${base}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(args),
      });
      if (!res.ok) {
        let detail = '';
        try {
          detail = await res.text();
        } catch {
          detail = '';
        }
        const err = new Error('db_error');
        err.status = res.status;
        err.detail = detail.slice(0, 300);
        throw err;
      }
      return res.json();
    },
  };
}
