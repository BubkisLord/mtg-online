// How two decks do against each other: whole games between bots (game/bot.js), the decks taking turns to go
// first. `npm run win-rate` prints it. The same seed gives the same result on any number of threads.
//   findDeck(query, db) -> a deck, by id, name, part of either, or a list's path under decks/
//   winRate({ db, decks: [a, b], ... }) -> a promise of the result (summarise(), below)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { MODES } from '../game/engine.js';
import { BOT_LEVELS } from '../game/bot.js';
import { byHandCards } from '../cards/status.js';
import { normName } from '../scryfall/cards.js';
import { listDeckObjects } from '../decks-store.js';
import { checkDeck, DeckError } from './format.js';
import { parseDeckText, resolveDeck } from './text.js';
import { LIST_DIRS } from './library-sync.js';

const LISTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'decks');
const WORKER = new URL('./win-rate-worker.js', import.meta.url);
const SILENT_MS = 120000; // a game that says nothing for this long hangs inside the engine

// ---------- finding a deck ----------
const label = (d) => `${d.name} (${d.id})`;
const few = (list, n = 8) => `${list.slice(0, n).join(', ')}${list.length > n ? ` and ${list.length - n} more` : ''}`;

// A list under decks/: its name and id, and the deck itself once asked for (that needs its cards).
function listed(file, id) {
  const parsed = parseDeckText(fs.readFileSync(file, 'utf8'));
  const name = parsed.name || id;
  return { id, name, load: (db) => {
    const format = parsed.commander.length ? 'commander' : 'constructed';
    const r = resolveDeck(parsed, db, { format });
    if (r.unknown.length) throw new DeckError(`${name} has cards that aren't in the card index: ${few(r.unknown)}. Run \`npm run scryfall\` for the newest cards.`);
    return { schema: 1, id, name, owner: 'library', format, version: 1, commander: r.commander, ...(r.partner && { partner: r.partner }), main: r.main, sideboard: r.sideboard, tags: [], source: 'built' };
  } };
}

// Every deck to choose from: the saved ones, and the lists in git that haven't been imported here.
export function allDecks() {
  const saved = listDeckObjects().map((d) => ({ id: d.id, name: d.name, load: () => d }));
  const have = new Set(saved.map((d) => d.id));
  const lists = [...LIST_DIRS, 'practice'].flatMap((sub) => {
    const dir = path.join(LISTS, sub);
    return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.txt')).sort().map((f) => [path.join(dir, f), `${sub}-${f.slice(0, -4)}`]) : [];
  });
  return [...saved, ...lists.filter(([, id]) => !have.has(id)).map(([file, id]) => listed(file, id))];
}

export function findDeck(query, db) {
  const q = String(query ?? '').trim();
  if (!q) throw new DeckError('Which deck?');
  if (/\.txt$/i.test(q)) {
    const file = [path.resolve(q), path.resolve(LISTS, '..', q), path.resolve(LISTS, q)].find((f) => f.startsWith(LISTS + path.sep) && fs.existsSync(f));
    if (!file) throw new DeckError(`There is no deck list ${q} in decks/`);
    return listed(file, path.relative(LISTS, file).slice(0, -4).split(path.sep).join('-')).load(db);
  }
  const all = allDecks(), want = normName(q);
  let found = all.filter((d) => d.id === want);
  if (!found.length) found = all.filter((d) => normName(d.name) === want);
  if (!found.length) found = all.filter((d) => normName(d.name).includes(want) || d.id.includes(want));
  if (found.length > 1) throw new DeckError(`"${q}" could be ${few(found.map(label))}. Use the id in brackets.`);
  if (found.length) return found[0].load(db);
  const words = want.split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  const near = all.filter((d) => words.some((w) => normName(d.name).includes(w) || d.id.includes(w)));
  throw new DeckError(`No deck is called "${q}".${near.length ? ` Did you mean ${few(near.map(label))}?` : ''}`);
}

// ---------- playing ----------
const isCommander = (d) => d.format === 'commander';
const whole = (n, min) => Number.isInteger(n) && n >= min;

// only: play just this game (1, 2, 3…) of the seed, and keep its log. onProgress(done, total) after each game.
export async function winRate({ db, decks, games = 200, seed = 1, mode = null, level = 'hard', only = null, workers = os.availableParallelism?.() ?? os.cpus().length, onProgress = null, silentMs = SILENT_MS }) {
  mode ||= decks.every(isCommander) ? 'commander' : '1v1';
  if (!['1v1', 'commander'].includes(mode)) throw new DeckError('The mode is 1v1 or commander: a win rate is between two decks');
  if (!Object.hasOwn(BOT_LEVELS, level)) throw new DeckError(`The bots' level is ${Object.keys(BOT_LEVELS).join(', ')}`);
  if (!whole(games, 1) || !whole(seed, 0) || (only !== null && !whole(only, 1))) throw new DeckError('Games, seed and game are whole numbers');
  const warnings = [];
  for (const d of decks) {
    const check = checkDeck(d, MODES[mode], db);
    if (!check.ok) throw new DeckError(`${d.name} isn't legal for ${MODES[mode].name}: ${few(check.errors, 4)}`);
    warnings.push(...check.warnings.map((w) => `${d.name}: ${w}`));
    if (isCommander(d) && mode !== 'commander') warnings.push(`${d.name} is a Commander deck: in ${MODES[mode].name} it plays without its commander`);
  }
  const byHand = decks.map((d) => byHandCards(d, db));
  const names = decks[0].name === decks[1].name ? ['A', 'B'].map((x, i) => `${decks[i].name} (${x})`) : decks.map((d) => d.name);
  const workerData = {
    cards: db.cards, mode, level, seed, keepLog: only !== null,
    decks: decks.map((d, i) => ({ ...d, name: names[i] })),
    sandbox: byHand.some((l) => l.length), // cards played by hand need it
  };
  const todo = only !== null ? [only] : Array.from({ length: games }, (_, i) => i + 1);
  const results = await playAll(todo, workerData, { workers, onProgress, silentMs });
  return {
    schema: 1, mode, level, seed, games: todo.length,
    decks: decks.map((d, i) => ({ id: d.id, name: names[i], version: d.version, byHand: byHand[i] })),
    warnings, ...summarise(results), results,
  };
}

// Hands the games out to threads, one at a time each. A thread that dies or hangs loses only its game: a new one carries on.
function playAll(todo, workerData, { workers, onProgress, silentMs }) {
  const queue = [...todo], results = [], live = new Set();
  return new Promise((resolve) => {
    const finish = (r) => {
      results.push(r);
      onProgress?.(results.length, todo.length);
      if (results.length === todo.length) { for (const w of live) w.terminate(); resolve(results.sort((a, b) => a.game - b.game)); }
    };
    const hire = () => {
      if (!queue.length) return;
      const w = new Worker(WORKER, { workerData });
      live.add(w);
      let game = null, timer = null;
      const watch = () => { clearTimeout(timer); timer = setTimeout(() => lose({ kind: 'stalled', message: `it hung: nothing for ${Math.round(silentMs / 1000)} seconds` }), silentMs); };
      const next = () => { clearTimeout(timer); game = queue.shift() ?? null; if (game === null) return; watch(); w.postMessage({ game }); };
      const lose = (problem) => {
        if (!live.delete(w)) return;
        clearTimeout(timer);
        w.terminate();
        if (game === null) return;
        finish({ game, first: (game - 1) % 2, winner: null, draw: false, turns: 0, reason: null, refused: [], problem });
        hire();
      };
      w.on('message', (m) => { if (!live.has(w)) return; if (m.alive) return watch(); next(); finish(m); });
      w.on('error', (e) => lose({ kind: 'crash', message: e.message, stack: e.stack }));
      w.on('exit', (code) => lose({ kind: 'crash', message: `its thread stopped (code ${code})` }));
      next();
    };
    for (let i = Math.max(1, Math.min(workers, todo.length)); i > 0; i--) hire();
  });
}

// ---------- the sums ----------
// Wilson's 95% interval for `wins` out of `n`, as fractions: sensible for few games and lopsided results too.
export function interval(wins, n) {
  if (!n) return null;
  const z = 1.96, p = wins / n, d = 1 + z * z / n;
  const mid = (p + z * z / (2 * n)) / d, half = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}

// Win rates are of the games somebody won; draws and unfinished games are counted beside them.
// wins, winRate, interval, byStart: [first deck, second deck]. byStart: each deck's games when it goes first and second.
export function summarise(results) {
  const won = results.filter((r) => r.winner !== null), finished = results.filter((r) => !r.problem);
  const count = (list, f) => list.filter(f).length;
  const wins = [0, 1].map((i) => count(won, (r) => r.winner === i));
  const side = (i, first) => { const l = won.filter((r) => (r.first === i) === first); return { wins: count(l, (r) => r.winner === i), games: l.length }; };
  const ends = {};
  for (const r of won) ends[r.reason || 'other'] = (ends[r.reason || 'other'] || 0) + 1;
  return {
    wins, winRate: wins.map((w) => (won.length ? w / won.length : null)), interval: wins.map((w) => interval(w, won.length)),
    draws: count(results, (r) => r.draw), unfinished: count(results, (r) => r.problem),
    turns: finished.length ? finished.reduce((s, r) => s + r.turns, 0) / finished.length : null,
    goingFirst: { wins: count(won, (r) => r.winner === r.first), games: won.length },
    byStart: [0, 1].map((i) => ({ first: side(i, true), second: side(i, false) })),
    ends,
  };
}
