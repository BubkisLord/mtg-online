// Player logins. A login (or a new account) gives a signed token that names the account, or a
// spectator. The token travels per tab (sessionStorage -> Authorization header / WebSocket
// subprotocol), so each tab can be a different player; the cookie only seeds new tabs.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const COOKIE = 'mtg_auth';
const TOKEN_DAYS = 30;

// A random secret kept on the host (data/secret.key), made on first start.
export function loadSecret(dataDir) {
  const file = path.join(dataDir, 'secret.key');
  try { return fs.readFileSync(file, 'utf8').trim(); } catch { /* first start */ }
  const s = crypto.randomBytes(32).toString('hex');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(file, s, { mode: 0o600 });
  return s;
}

const b64 = (s) => Buffer.from(s).toString('base64url');
const sameText = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};

export function makeAuth({ secret, accounts, now = () => Date.now() }) {
  const key = crypto.createHmac('sha256', secret).update('tokens').digest();
  const sign = (body) => crypto.createHmac('sha256', key).update(body).digest('base64url');

  function issue(playerId) {
    const body = b64(JSON.stringify({ p: playerId || null, exp: now() + TOKEN_DAYS * 864e5, ...(playerId && { v: accounts.rev(playerId) }) }));
    return `${body}.${sign(body)}`;
  }

  // -> { player, spectator, host } or null
  function verify(token) {
    if (typeof token !== 'string') return null;
    const [body, sig] = token.split('.');
    if (!body || !sig || !sameText(sig, sign(body))) return null;
    let data;
    try { data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
    if (!(data.exp > now())) return null;
    if (data.p == null) return { player: null, spectator: true, host: false };
    const a = accounts.get(data.p);
    if (a && ((data.v || 0) !== accounts.rev(a.id) || accounts.banOf?.(a.id))) return null; // the password has changed since
    return a ? { player: { id: a.id, name: a.name, host: a.host }, spectator: false, host: a.host } : null;
  }

  // -> token, or null when the username or password is wrong
  function login(username, password) {
    const a = accounts.check(username, password);
    return a ? issue(a.id) : null;
  }
  // -> token for a new account (throws AccountError)
  const register = (fields) => issue(accounts.create(fields).id);
  const spectate = () => issue(null);

  // -> a token under the new password; every earlier one is dead (throws AccountError)
  function changePassword(id, current, next) { accounts.changePassword(id, current, next); return issue(id); }

  return { issue, verify, changePassword, resetPassword: accounts.resetPassword, isTemp: accounts.isTemp, login, register, spectate, get players() { return accounts.list(); } };
}

// The token a request carries: its Authorization header (this tab), else the cookie (a new tab).
export function tokenOf(req) {
  const h = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '');
  if (h) return h[1];
  const proto = String(req.headers['sec-websocket-protocol'] || '').split(',').map((x) => x.trim()).find((x) => x.startsWith('auth.'));
  if (proto) return proto.slice(5);
  return parseCookies(req.headers.cookie)[COOKIE];
}

export function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function authCookie(token, { secure = false } = {}) {
  return `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${TOKEN_DAYS * 86400}${secure ? '; Secure' : ''}`;
}
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`;

// Sliding-window counter: allow(key) is true while key has had fewer than `max` hits in `ms`.
export function rateLimiter(max, ms, now = () => Date.now()) {
  const hits = new Map();
  const allow = (k) => {
    const t = now();
    const list = (hits.get(k) || []).filter((x) => t - x < ms);
    if (list.length >= max) { hits.set(k, list); return false; }
    list.push(t); hits.set(k, list);
    return true;
  };
  setInterval(() => { const t = now(); for (const [k, l] of hits) if (!l.some((x) => t - x < ms)) hits.delete(k); }, 60000).unref?.();
  return { allow };
}

// Whose address a request came from, for the login limit. Behind a proxy on this machine (Caddy) every request comes
// from this machine, and the proxy names the real one last in X-Forwarded-For. From anywhere else the header is only
// a claim, so it is ignored.
export function addressOf(remote, forwarded) {
  const local = /^(::ffff:)?127\.|^::1$/.test(remote || '');
  const named = local && String(forwarded || '').split(',').at(-1).trim();
  return named || remote || 'unknown';
}
