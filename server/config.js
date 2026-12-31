// Host settings: config.json at the repo root (or $MTG_CONFIG). Never checked in; copy config.example.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = process.env.MTG_DATA || path.join(ROOT, 'data');
const ID_RE = /^[a-z0-9-]{2,24}$/;

export class ConfigError extends Error {}

// Validate a parsed config. Pure, for tests.
// Accounts are made by the players themselves (accounts-store.js); config only names the hosts,
// either as "hosts": ["mitchell"] or, as before, players with "host": true. A leftover "password"
// is ignored.
export function cleanConfig(raw = {}) {
  if (!raw || typeof raw !== 'object') throw new ConfigError('config.json must be a JSON object');
  const listed = [...(Array.isArray(raw.hosts) ? raw.hosts : []), ...(Array.isArray(raw.players) ? raw.players.filter((p) => p?.host).map((p) => p.id) : [])];
  const hosts = [...new Set(listed.map((id) => String(id ?? '').toLowerCase()))];
  for (const id of hosts) if (!ID_RE.test(id)) throw new ConfigError(`config.json: host "${id}" must be a username (lowercase letters, digits or dashes)`);
  if (raw.signup != null && !['open', 'invite'].includes(raw.signup)) throw new ConfigError('config.json: "signup" is "open" or "invite"');
  return {
    port: Number(raw.port) || 3000,
    host: String(raw.host || '0.0.0.0'),
    hosts,
    // 'open': anyone may make an account. 'invite': they need a code (invites-store.js); each player may make `invitesEach`.
    signup: raw.signup === 'invite' ? 'invite' : 'open',
    invitesEach: Number.isInteger(raw.invitesEach) && raw.invitesEach >= 0 ? raw.invitesEach : 3,
    // where the nightly backups go: another disk or a synced folder is safest. Beside data/ unless set.
    backupDir: raw.backupDir ? path.resolve(ROOT, String(raw.backupDir)) : process.env.MTG_DATA ? path.join(DATA_DIR, 'backups') : path.join(ROOT, 'backups'),
    // a language model on this PC for the deck generator (docs/ai.md); null: off
    ai: raw.ai?.model ? { model: String(raw.ai.model), url: String(raw.ai.url || 'http://127.0.0.1:11434') } : null,
    scryfall: { autoRefresh: raw.scryfall?.autoRefresh !== false },
  };
}

// No config.json is fine: every setting has a default.
export function loadConfig(file = process.env.MTG_CONFIG || path.join(ROOT, 'config.json')) {
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
    if (e.code === 'ENOENT') return cleanConfig({});
    throw new ConfigError(`${file} could not be read: ${e.message}`);
  }
  return cleanConfig(raw);
}
