// Games in progress, saved so a server restart (or everyone dropping) doesn't lose them:
// data/games/<code>.json = { schema, savedAt, game }. Written atomically (tmp file, flushed to disk,
// then renamed over the old one). A save that can't be read is set aside as <code>.json.corrupt.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './config.js';
import { Game, SAVE_SCHEMA } from './game/engine.js';
import { matchLive } from './game/match.js';
import { dropReplay } from './replays.js';

const dir = () => path.join(process.env.MTG_DATA || DATA_DIR, 'games');
const CODE_RE = /^[A-Z0-9]{1,8}$/;
const file = (code) => path.join(dir(), `${code}.json`);
const STALE_MS = 14 * 24 * 3600 * 1000; // an abandoned save is dropped after two weeks
// (between the games of a match counts: it is saved, and its seats are kept)
export const inProgress = (game) => game.phase === 'mulligan' || game.phase === 'playing' || matchLive(game);
// Saves from before this generation are dropped unread (14 Dec 2026: every game started before the
// empty-game clean-up went, once). Bump it to clear all saved games again.
export const GAMES_GEN = 2;

export function saveGame(game) {
  if (!CODE_RE.test(game.code)) return;
  fs.mkdirSync(dir(), { recursive: true });
  const tmp = `${file(game.code)}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, JSON.stringify({ schema: SAVE_SCHEMA, gen: GAMES_GEN, savedAt: new Date().toISOString(), game }));
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file(game.code));
}

function setAside(code, why) {
  console.warn(`saved game ${code} is unreadable (${why}): skipped, kept as ${code}.json.corrupt`);
  try { fs.renameSync(file(code), `${file(code)}.corrupt`); } catch { /* already gone */ }
}

export function loadGame(code, { db = null } = {}) {
  if (!CODE_RE.test(code || '')) return null;
  let text;
  try { text = fs.readFileSync(file(code), 'utf8'); } catch (e) {
    if (e.code !== 'ENOENT') console.warn(`saved game ${code} could not be read: ${e.message}`);
    return null;
  }
  try {
    const raw = JSON.parse(text);
    if (raw?.schema !== SAVE_SCHEMA || !raw.game) { console.warn(`saved game ${code}: unknown schema ${raw?.schema}`); return null; }
    if ((raw.gen || 1) < GAMES_GEN) { console.log(`Removed saved game ${code}: it was started before the last clear-out.`); deleteGame(code); return null; }
    if (Date.now() - Date.parse(raw.savedAt) > STALE_MS) { deleteGame(code); return null; }
    const game = Game.fromJSON(raw.game, { db });
    game.clock = null; // nobody's time ran while the server was off (clock.js)
    if (game.code !== code) throw new Error('code does not match the file name');
    if (!inProgress(game)) { deleteGame(code); return null; } // a finished game is never resumed: its save goes
    // It must be able to show itself to everyone, or every message to it would fail.
    for (const p of game.players) game.stateFor(p.id);
    game.stateFor(null, { spectator: true });
    return game;
  } catch (e) {
    setAside(code, e.message);
    return null;
  }
}

// Every unfinished saved game, for the server to offer again after a restart.
export function loadAllGames({ db = null } = {}) {
  let files = [];
  try { files = fs.readdirSync(dir()); } catch { /* none yet */ }
  const codes = files.filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
  // A tmp file is a save that never finished (the server stopped mid-write): the last good save stands.
  for (const f of files) {
    if (!f.endsWith('.tmp')) continue;
    const full = path.join(dir(), f);
    try { if (Date.now() - fs.statSync(full).mtimeMs > 60000) fs.unlinkSync(full); } catch { /* gone */ }
  }
  return codes.map((c) => loadGame(c, { db })).filter(Boolean);
}

export function deleteGame(code) {
  if (!CODE_RE.test(code || '')) return;
  try { dropReplay(code); } catch (e) { console.warn(`could not delete the replay of ${code}: ${e.message}`); }
  try { fs.unlinkSync(file(code)); } catch (e) { if (e.code !== 'ENOENT') console.warn(`could not delete saved game ${code}: ${e.message}`); }
}
