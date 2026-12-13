// Keep the shared deck library in step with the lists in git. The built lists (decks/baseline, library, gate)
// and the precon pick list are in the repo, but the decks made from them live under data/ (not in git), so
// after a pull the new decks only appear once they're imported. On server start we compare a signature of
// those files with the one recorded at the last import and, if anything changed, run the two import
// scripts in child processes (so the server keeps answering meanwhile). The decks list reads from disk,
// so new decks show up as soon as each script finishes; a browser refresh shows them.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const LIST_DIRS = ['baseline', 'library', 'gate'];

// The files whose contents decide the library, in a fixed order.
export function libraryFiles(root = ROOT) {
  const out = [];
  for (const sub of LIST_DIRS) {
    const dir = path.join(root, 'decks', sub);
    if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.txt')).sort()) out.push(path.join(dir, f));
  }
  const picks = path.join(root, 'decks', 'precon-picks.txt');
  if (fs.existsSync(picks)) out.push(picks);
  return out;
}

export function librarySignature(root = ROOT) {
  const h = crypto.createHash('sha256');
  for (const f of libraryFiles(root)) h.update(path.relative(root, f)).update('\0').update(fs.readFileSync(f)).update('\0');
  return h.digest('hex');
}

const stampFile = (dataDir) => path.join(dataDir, 'library-sync.json');
export const readStamp = (dataDir) => { try { return JSON.parse(fs.readFileSync(stampFile(dataDir), 'utf8')).signature || null; } catch { return null; } };
const writeStamp = (dataDir, signature) => fs.writeFileSync(stampFile(dataDir), JSON.stringify({ schema: 1, signature, at: new Date().toISOString() }, null, 2));

const run = (args, { spawnFn, log }) => new Promise((resolve) => {
  const child = spawnFn(process.execPath, args, { cwd: ROOT, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout?.on('data', (b) => { out += b; });
  child.stderr?.on('data', (b) => { out += b; });
  child.on('error', (e) => { log(`library sync: ${e.message}`); resolve(false); });
  child.on('close', (code) => {
    if (code !== 0) log(`library sync: ${args[0]} failed:\n${out.trim().split('\n').slice(-8).join('\n')}`);
    resolve(code === 0);
  });
});

// Returns a promise of { ran, ok }. ran is false when nothing changed since the last import.
export async function syncLibrary({ dataDir, root = ROOT, log = console.log, spawnFn = spawn, force = false } = {}) {
  const signature = librarySignature(root);
  if (!force && readStamp(dataDir) === signature) return { ran: false, ok: true };
  log('Deck lists changed since the last import: importing the library decks in the background…');
  let ok = await run(['scripts/import-baselines.mjs'], { spawnFn, log });
  const tarball = path.join(dataDir, 'mtgjson', 'AllDeckFiles.tar.gz');
  if (fs.existsSync(tarball)) ok = (await run(['scripts/import-precons.mjs', '--picks', 'decks/precon-picks.txt'], { spawnFn, log })) && ok;
  else { log('library sync: no MTGJSON deck download yet, so the precons were skipped: run `npm run precons -- --picks decks/precon-picks.txt` once.'); ok = false; }
  if (ok) { writeStamp(dataDir, signature); log('Library decks are up to date.'); }
  return { ran: true, ok };
}
