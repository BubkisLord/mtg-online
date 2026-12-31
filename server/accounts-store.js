// Player accounts: data/accounts.json (or $MTG_DATA/accounts.json). Anyone who can reach the server
// may make one: a username (also the profile id), a display name and a password (scrypt-hashed).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const USERNAME_RE = /^[a-z0-9-]{2,24}$/;
const RESERVED = new Set(['library', 'deleted', 'admin', 'host', 'moderator', 'system']); // `library` owns the shared decks
const MIN_PASSWORD = 6;
const MAX_PASSWORD = 200;

export class AccountError extends Error {}

const hashOf = (password, salt) => crypto.scryptSync(String(password), salt, 32).toString('hex');
// A deleted username isn't given out again (old games and lists still name it); only its hash is kept.
const goneHash = (id) => crypto.createHash('sha256').update(`gone:${id}`).digest('hex');
export const cleanUsername = (u) => String(u ?? '').trim().toLowerCase();

// hosts: usernames from config.json that may do host-only things. With none configured, the first
// account ever made is the host.
export function makeAccounts({ file, hosts = [] }) {
  let data = { schema: 1, accounts: {} }, readAt = null;
  const stamp = () => { try { const s = fs.statSync(file); return `${s.mtimeMs}:${s.size}`; } catch { return null; } };
  // Read again when something else wrote the file (`npm run password` while the server runs).
  function refresh() {
    const at = stamp();
    if (at === readAt) return;
    try { data = { schema: 1, accounts: {}, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; readAt = at; } catch (e) {
      if (e.code !== 'ENOENT') throw new Error(`${file} could not be read: ${e.message}`);
    }
  }
  refresh();
  const save = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
    readAt = stamp();
  };
  const hostSet = new Set(hosts);
  const banOf = (a) => (a?.ban && (!a.ban.until || Date.parse(a.ban.until) > Date.now()) ? a.ban : null);
  const pub = (a) => a && { id: a.id, name: a.name, host: hostSet.has(a.id) || (!hostSet.size && !!a.host) };

  function checkNew(password) {
    const pw = String(password ?? '');
    if (pw.length < MIN_PASSWORD) throw new AccountError(`Passwords need at least ${MIN_PASSWORD} characters`);
    if (pw.length > MAX_PASSWORD) throw new AccountError('That password is too long');
    return pw;
  }
  // A new password for an account. `rev` counts them: a login token names the one it was made under (auth.js), so every
  // earlier login stops working. `temp`: made by a reset, so the player is asked to choose their own.
  function store(a, password, temp = false) {
    a.salt = crypto.randomBytes(16).toString('hex');
    a.hash = hashOf(password, a.salt);
    a.rev = (a.rev || 0) + 1;
    if (temp) a.temp = true; else delete a.temp;
    save();
  }
  const own = (id) => (Object.hasOwn(data.accounts, id) ? data.accounts[id] : null);

  // The player's own change: needs the current password.
  function changePassword(id, current, next) {
    if (!check(id, current)) throw new AccountError('That isn’t your current password');
    if (String(next) === String(current)) throw new AccountError('That is the password you have now');
    store(own(id), checkNew(next));
  }
  // The host's reset: a random password to pass on. Returned once and never stored as text.
  function resetPassword(username) {
    refresh();
    const a = own(cleanUsername(username));
    if (!a) throw new AccountError('No such player');
    const letters = 'abcdefghjkmnpqrstuvwxyz23456789'; // none that look alike
    const temp = Array.from({ length: 12 }, () => letters[crypto.randomInt(letters.length)]).join('').replace(/(.{4})(?=.)/g, '$1-');
    store(a, temp, true);
    return temp;
  }

  // A recovery code: lets the player set a new password without the old one or the host. Shown once, kept as a hash.
  const code = () => { const letters = 'abcdefghjkmnpqrstuvwxyz23456789'; return Array.from({ length: 16 }, () => letters[crypto.randomInt(letters.length)]).join('').replace(/(.{4})(?=.)/g, '$1-'); };
  const plain = (c) => String(c ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  function makeRecovery(id, password) {
    if (!check(id, password)) throw new AccountError('That isn’t your current password');
    const a = own(id), text = code(), salt = crypto.randomBytes(16).toString('hex');
    a.recovery = { salt, hash: hashOf(plain(text), salt) };
    save();
    return text;
  }
  // It works once. Says the same whether the name or the code is wrong.
  function recover(username, text, next) {
    refresh();
    const a = own(cleanUsername(username)), r = a?.recovery;
    const got = Buffer.from(hashOf(plain(text), r?.salt || 'no-such-code'), 'hex'), want = Buffer.from(r?.hash || '0'.repeat(64), 'hex');
    if (!r || !crypto.timingSafeEqual(got, want)) throw new AccountError('That username and recovery code don’t go together');
    const pw = checkNew(next);
    delete a.recovery;
    store(a, pw);
    return a.id;
  }
  function ban(id, { reason = '', days = 0, by = null } = {}) {
    refresh();
    const a = own(id);
    if (!a) throw new AccountError('No such player');
    if (pub(a).host) throw new AccountError('A host can’t be banned');
    a.ban = { at: new Date().toISOString(), by, reason: String(reason ?? '').replace(/\s+/g, ' ').trim().slice(0, 200), until: days > 0 ? new Date(Date.now() + days * 864e5).toISOString() : null };
    save();
  }
  function unban(id) { refresh(); const a = own(id); if (!a) throw new AccountError('No such player'); delete a.ban; save(); }
  function remove(id, password) {
    if (!check(id, password)) throw new AccountError('That isn’t your current password');
    if (pub(own(id)).host) throw new AccountError('The host’s account runs this server, so it can’t be deleted here');
    delete data.accounts[id];
    (data.gone ||= []).push(goneHash(id));
    save();
  }

  function create({ username, name, password }) {
    refresh();
    const id = cleanUsername(username);
    if (!USERNAME_RE.test(id)) throw new AccountError('Usernames are 2-24 lowercase letters, digits or dashes');
    if (own(id) || RESERVED.has(id) || data.gone?.includes(goneHash(id))) throw new AccountError('That username is taken');
    const pw = checkNew(password);
    const display = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 20) || id;
    const salt = crypto.randomBytes(16).toString('hex');
    const first = !Object.keys(data.accounts).length && !data.gone?.length;
    data.accounts[id] = { id, name: display, salt, hash: hashOf(pw, salt), host: first, createdAt: new Date().toISOString() };
    save();
    return pub(data.accounts[id]);
  }

  // -> the account, or null when the username or password is wrong
  function check(username, password) {
    refresh();
    const a = own(cleanUsername(username));
    const salt = a?.salt || 'no-such-account';
    const got = Buffer.from(hashOf(password ?? '', salt), 'hex'); // hash anyway: same time either way
    const want = Buffer.from(a?.hash || '0'.repeat(64), 'hex');
    return a && crypto.timingSafeEqual(got, want) ? pub(a) : null;
  }

  return {
    create,
    check,
    changePassword,
    resetPassword,
    makeRecovery, recover, ban, unban, remove,
    hasRecovery: (id) => !!own(id)?.recovery,
    banOf: (id) => banOf(own(cleanUsername(id))),
    // for the host: by username or display name
    search: (q, limit = 50) => { const s = String(q ?? '').trim().toLowerCase(); return Object.values(data.accounts).filter((a) => (s === ':banned' ? banOf(a) : !s || a.id.includes(s) || a.name.toLowerCase().includes(s))).slice(0, limit).map((a) => ({ ...pub(a), createdAt: a.createdAt, ban: banOf(a) })); },
    get size() { return Object.keys(data.accounts).length; },
    rev: (id) => own(id)?.rev || 0,
    isTemp: (id) => !!own(id)?.temp,
    get: (id) => (Object.hasOwn(data.accounts, id) ? pub(data.accounts[id]) : null),
    list: () => Object.values(data.accounts).map(({ id, name }) => ({ id, name })),
  };
}
