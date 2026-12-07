// Клиент API. Сетевые сбои превращаются в {ok:false, error:'network'}.

async function call(path, body) {
  try {
    const res = await fetch(path, body === undefined
      ? { cache: 'no-store' }
      : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return await res.json();
  } catch {
    return { ok: false, error: 'network' };
  }
}

export const getState = () => call('/api/state');
export const submit = ({ name, wish, noGift, website }) => call('/api/submit', { name, wish, noGift, website });
export const draw = ({ name, code }) => call('/api/draw', { name, code });

export const admin = {
  login: (password) => call('/api/admin/login', { password }),
  logout: () => call('/api/admin/logout', {}),
  list: () => call('/api/admin/list'),
  pairs: () => call('/api/admin/pairs'),
  setDeadline: (deadline) => call('/api/admin/deadline', { deadline }),
  close: () => call('/api/admin/close', {}),
  remove: (id) => call('/api/admin/delete', { id }),
  resetCode: (id) => call('/api/admin/reset-code', { id }),
};
