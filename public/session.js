// Who this tab is. Each tab keeps its own login token in sessionStorage, so two tabs can be two
// different players. A new tab starts as whoever last logged in on this browser (the cookie) and
// then keeps that login even if another tab logs in as someone else.
// Load it before any script that calls the API: it adds the token to same-origin /api/ requests.
(() => {
  const KEY = 'mtg.auth';
  const nativeFetch = window.fetch.bind(window);
  let token = sessionStorage.getItem(KEY);
  // No token yet: ask the server which login the cookie holds, and keep it for this tab.
  const ready = token ? Promise.resolve() : nativeFetch('/api/me', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .then((me) => { if (me?.token) { token = me.token; sessionStorage.setItem(KEY, token); } })
    .catch(() => {});

  const isApi = (url) => { try { const u = new URL(url, location.href); return u.origin === location.origin && u.pathname.startsWith('/api/'); } catch { return false; } };
  window.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input?.url;
    if (!isApi(url) || url.endsWith('/api/login')) return nativeFetch(input, init);
    await ready;
    if (!token) return nativeFetch(input, init);
    const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
    if (!headers.has('authorization')) headers.set('authorization', `Bearer ${token}`);
    return nativeFetch(input, { ...init, headers });
  };

  window.Session = {
    ready,
    changing: null, // while this tab's password is being changed (settings.js): its new login
    get token() { return token; },
    set(t) { token = t || null; if (t) sessionStorage.setItem(KEY, t); else sessionStorage.removeItem(KEY); },
    // WebSocket subprotocols that carry this tab's login.
    protocols: () => (token ? ['mtg', `auth.${token}`] : undefined),
  };
})();
