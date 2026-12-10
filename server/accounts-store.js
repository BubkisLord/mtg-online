// Player accounts: data/accounts.json (or $MTG_DATA/accounts.json). Anyone who can reach the server
// may make one: a username (also the profile id), a display name and a password (scrypt-hashed).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const USERNAME_RE = /^[a-z0-9-]{2,24}$/;
const MIN_PASSWORD = 6;
const MAX_PASSWORD = 200;

export class AccountError extends Error {}

const hashOf = (password, salt) => crypto.scryptSync(String(password), salt, 32).toString('hex');
export const cleanUsername = (u) => String(u ?? '').trim().toLowerCase();

// hosts: usernames from config.json that may do host-only things. With none configured, the first
// account ever made is the host.
export function makeAccounts({ file, hosts = [] }) {
  let data = { schema: 1, accounts: {} };
  try { data = { ...data, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch (e) {
    if (e.code !== 'ENOENT') throw new Error(`${file} could not be read: ${e.message}`);
  }
  const save = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
  };
  const hostSet = new Set(hosts);
  const pub = (a) => a && { id: a.id, name: a.name, host: hostSet.has(a.id) || (!hostSet.size && !!a.host) };

  function create({ username, name, password }) {
    const id = cleanUsername(username);
    if (!USERNAME_RE.test(id)) throw new AccountError('Usernames are 2-24 lowercase letters, digits or dashes');
    if (data.accounts[id]) throw new AccountError('That username is taken');
    const pw = String(password ?? '');
    if (pw.length < MIN_PASSWORD) throw new AccountError(`Passwords need at least ${MIN_PASSWORD} characters`);
    if (pw.length > MAX_PASSWORD) throw new AccountError('That password is too long');
    const display = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 20) || id;
    const salt = crypto.randomBytes(16).toString('hex');
    const first = !Object.keys(data.accounts).length;
    data.accounts[id] = { id, name: display, salt, hash: hashOf(pw, salt), host: first, createdAt: new Date().toISOString() };
    save();
    return pub(data.accounts[id]);
  }

  // -> the account, or null when the username or password is wrong
  function check(username, password) {
    const a = data.accounts[cleanUsername(username)];
    const salt = a?.salt || 'no-such-account';
    const got = Buffer.from(hashOf(password ?? '', salt), 'hex'); // hash anyway: same time either way
    const want = Buffer.from(a?.hash || '0'.repeat(64), 'hex');
    return a && crypto.timingSafeEqual(got, want) ? pub(a) : null;
  }

  return {
    create,
    check,
    get: (id) => (Object.hasOwn(data.accounts, id) ? pub(data.accounts[id]) : null),
    list: () => Object.values(data.accounts).map(({ id, name }) => ({ id, name })),
  };
}
