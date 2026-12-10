// Accounts, signed per-tab login tokens and rate limits.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeAuth, parseCookies, rateLimiter, authCookie, tokenOf } from '../server/auth.js';
import { makeAccounts, AccountError } from '../server/accounts-store.js';
import { tempDir } from './helpers.js';
import { cleanConfig, ConfigError } from '../server/config.js';

const tmp = () => path.join(tempDir('accounts'), 'accounts.json');
const mk = (o = {}) => {
  const accounts = o.accounts || makeAccounts({ file: o.file || tmp(), hosts: o.hosts || [] });
  return { accounts, auth: makeAuth({ secret: 's3cret', accounts, ...o }) };
};

test('anyone can make an account; the first one is host unless config names hosts', () => {
  const { accounts, auth } = mk();
  const t = auth.register({ username: 'Mitchell', name: 'Mitch', password: 'secret1' });
  assert.deepEqual(auth.verify(t), { player: { id: 'mitchell', name: 'Mitch', host: true }, spectator: false, host: true });
  auth.register({ username: 'sam', password: 'secret2' });
  assert.equal(accounts.get('sam').host, false);
  assert.equal(accounts.get('sam').name, 'sam');
  assert.deepEqual(auth.players, [{ id: 'mitchell', name: 'Mitch' }, { id: 'sam', name: 'sam' }]);
  const named = mk({ hosts: ['sam'] });
  named.auth.register({ username: 'ann', password: 'secret1' });
  named.auth.register({ username: 'sam', password: 'secret2' });
  assert.equal(named.accounts.get('ann').host, false);
  assert.equal(named.accounts.get('sam').host, true);
});

test('bad usernames, short passwords and taken names are refused', () => {
  const { auth } = mk();
  assert.throws(() => auth.register({ username: 'a b', password: 'secret1' }), AccountError);
  assert.throws(() => auth.register({ username: 'x', password: 'secret1' }), AccountError);
  assert.throws(() => auth.register({ username: 'sam', password: '123' }), AccountError);
  auth.register({ username: 'sam', password: 'secret1' });
  assert.throws(() => auth.register({ username: 'SAM', password: 'secret1' }), /taken/);
});

test('accounts persist, passwords are hashed, and only the right password logs in', () => {
  const file = tmp();
  mk({ file }).auth.register({ username: 'sam', password: 'secret1' });
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /secret1/);
  const { auth } = mk({ file });
  assert.equal(auth.login('sam', 'wrong'), null);
  assert.equal(auth.login('nobody', 'secret1'), null);
  assert.equal(auth.verify(auth.login(' Sam ', 'secret1')).player.id, 'sam');
});

test('a tampered or expired token gets nothing; spectators need no account', () => {
  let now = Date.now();
  const { auth } = mk({ now: () => now });
  const t = auth.register({ username: 'sam', password: 'secret1' });
  const forged = Buffer.from(JSON.stringify({ p: 'sam', exp: now + 1e12 })).toString('base64url');
  assert.equal(auth.verify(`${forged}.${t.split('.')[1]}`), null);
  assert.equal(auth.verify(`${t.split('.')[0]}.AAAA`), null);
  assert.equal(auth.verify('garbage'), null);
  assert.equal(auth.verify(undefined), null);
  assert.deepEqual(auth.verify(auth.spectate()), { player: null, spectator: true, host: false });
  assert.equal(mk({ secret: 'other' }).auth.verify(t), null);
  now += 31 * 864e5;
  assert.equal(auth.verify(t), null);
});

test('a request names its tab by the Authorization header, then a WebSocket subprotocol, then the cookie', () => {
  assert.equal(tokenOf({ headers: { authorization: 'Bearer abc.def', cookie: 'mtg_auth=zzz' } }), 'abc.def');
  assert.equal(tokenOf({ headers: { 'sec-websocket-protocol': 'mtg, auth.abc.def', cookie: 'mtg_auth=zzz' } }), 'abc.def');
  assert.equal(tokenOf({ headers: { cookie: 'mtg_auth=zzz' } }), 'zzz');
  assert.equal(tokenOf({ headers: {} }), undefined);
});

test('cookies parse, and the auth cookie is HttpOnly and SameSite', () => {
  assert.deepEqual(parseCookies('a=1; mtg_auth=x%2Ey; b'), { a: '1', mtg_auth: 'x.y' });
  const c = authCookie('tok', { secure: true });
  assert.match(c, /HttpOnly/); assert.match(c, /SameSite=Strict/); assert.match(c, /Secure/);
});

test('the rate limiter allows 5 a minute, then refuses until the window passes', () => {
  let now = 0;
  const rl = rateLimiter(5, 60000, () => now);
  for (let i = 0; i < 5; i++) assert.equal(rl.allow('ip'), true);
  assert.equal(rl.allow('ip'), false);
  assert.equal(rl.allow('other'), true);
  now = 60001;
  assert.equal(rl.allow('ip'), true);
});

test('config is optional and only names hosts (old player lists still work)', () => {
  assert.deepEqual(cleanConfig({}).hosts, []);
  assert.deepEqual(cleanConfig({ password: 'ignored', players: [{ id: 'mitchell', host: true }, { id: 'sam' }] }).hosts, ['mitchell']);
  assert.deepEqual(cleanConfig({ hosts: ['Ann'] }).hosts, ['ann']);
  assert.throws(() => cleanConfig({ hosts: ['bad id'] }), ConfigError);
  const c = cleanConfig({});
  assert.equal(c.port, 3000); assert.equal(c.scryfall.autoRefresh, true);
});
