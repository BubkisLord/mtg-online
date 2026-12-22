// Backups of data/ (DESIGN.md "Backups"): one zip a night, the last 14 kept, checked after writing.
// Everything the players made is in it: accounts, profiles, decks, sets, play counts, saved games. Left out:
// what can be downloaded again (card data, art, MTGJSON), replays (large, and only for looking back), and secret.key, which signs logins (a backup may
// live in a cloud folder; without it everyone just logs in again). Passwords are in accounts.json as hashes.
import fs from 'node:fs';
import path from 'node:path';
import { makeZip, readZip } from './zip.js';

export const KEEP = 14;
const NIGHT_HOUR = 4; // local time
const SKIP = new Set(['scryfall', 'art', 'mtgjson', 'replays', 'backups', 'secret.key']);
const NAME = /^mtg-\d{4}-\d{2}-\d{2}-\d{6}\.zip$/;
const two = (n) => String(n).padStart(2, '0');
const nameAt = (d) => `mtg-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.zip`;

function filesIn(root, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    if (!rel && SKIP.has(e.name)) continue;
    const name = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...filesIn(root, name));
    else if (e.isFile() && !e.name.endsWith('.tmp')) { const full = path.join(root, name); out.push({ name, data: fs.readFileSync(full), mtime: fs.statSync(full).mtime }); }
  }
  return out;
}

// Newest first.
export function listBackups(dir) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch { /* none yet */ }
  return names.filter((n) => NAME.test(n)).sort().reverse().map((n) => path.join(dir, n));
}

// Has none been made since the last 4 a.m.? (So a PC that was off overnight makes one when it starts.)
export function backupDue(dir, now = new Date()) {
  const [last] = listBackups(dir);
  if (!last) return true;
  const night = new Date(now);
  night.setHours(NIGHT_HOUR, 0, 0, 0);
  if (night > now) night.setDate(night.getDate() - 1);
  return path.basename(last) < nameAt(night);
}

// Returns the file written, or null when there is nothing worth keeping (no accounts: a new or wiped
// data folder must not push good backups out).
export function makeBackup({ dataDir, dir, now = new Date(), keep = KEEP }) {
  if (!fs.existsSync(path.join(dataDir, 'accounts.json'))) return null;
  const files = filesIn(dataDir);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, nameAt(now)), tmp = `${file}.tmp`;
  try {
    fs.writeFileSync(tmp, makeZip(files), { flush: true });
    if (readZip(fs.readFileSync(tmp)).length !== files.length) throw new Error('the backup did not read back whole');
    fs.renameSync(tmp, file);
  } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
  for (const old of listBackups(dir).slice(keep)) fs.rmSync(old, { force: true });
  return file;
}

// Put a backup's files back. What is there now is backed up first (outside the 14, so it is never pruned) and its path returned.
// Files made since the backup in the folders it covers go; card data, art and secret.key stay.
export function restoreBackup({ dataDir, dir, file, now = new Date() }) {
  const files = readZip(fs.readFileSync(file)); // read and checked whole before anything is touched
  for (const f of files) {
    const to = path.resolve(dataDir, f.name);
    if (!to.startsWith(path.resolve(dataDir) + path.sep) || SKIP.has(f.name.split('/')[0])) throw new Error(`"${f.name}" doesn't belong in a backup`);
  }
  if (!files.some((f) => f.name === 'accounts.json')) throw new Error('that is not a backup of this app: it has no accounts');
  let before = null;
  fs.mkdirSync(dataDir, { recursive: true });
  const current = filesIn(dataDir);
  if (current.length) {
    fs.mkdirSync(dir, { recursive: true });
    before = path.join(dir, `before-restore-${nameAt(now).slice(4)}`);
    fs.writeFileSync(before, makeZip(current), { flush: true });
    readZip(fs.readFileSync(before));
  }
  for (const f of current) fs.rmSync(path.join(dataDir, f.name), { force: true });
  for (const f of files) {
    const to = path.join(dataDir, f.name);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, f.data);
  }
  return { restored: files.length, before };
}

// For the server: one now if due, then looked at every ten minutes. A failure is logged and tried again.
export function startBackups({ dataDir, dir, log = console }) {
  const run = () => {
    try {
      if (!backupDue(dir)) return;
      const file = makeBackup({ dataDir, dir });
      if (file) log.log(`Backed up accounts, decks and games to ${file}`);
    } catch (e) { log.error(`BACKUP FAILED (${dir}): ${e.message}`); }
  };
  run();
  setInterval(run, 600000).unref();
}
