// How often each library deck is played: data/deck-plays.json (or $MTG_DATA/deck-plays.json), kept
// apart from the deck files so that counting a game never bumps a deck's version or updatedAt, and a
// library sync that rewrites a deck file keeps its count.
//   { schema: 1, decks: { <deckId>: { name, plays, finished, wins, botPlays, botFinished, botWins, byMode: { <mode>: plays }, lastPlayedAt } } }
//     and, from people's games only: won: { turns, games, quick } (the turns its wins took, added up; how many wins; the fewest), damage: { <card>: { card, n } }
// `finished` counts the plays whose game reached its end (a win rate is wins / finished).
// A play is one seat starting a game with the deck (a rematch is a new play); people's seats and bots'
// seats are counted apart, so "most played" can mean by the friends at the table. Practice and lesson
// games use fixed decks outside the library and aren't counted.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './config.js';

const SCHEMA = 1;
const file = () => path.join(process.env.MTG_DATA || DATA_DIR, 'deck-plays.json');
const blank = () => ({ schema: SCHEMA, decks: {} });
const ID_RE = /^[a-z0-9-]{1,64}$/;
const MAX_CARDS = 150; // the cards kept for each deck's best one

export function readPlays() {
  try {
    const raw = JSON.parse(fs.readFileSync(file(), 'utf8'));
    if (raw?.schema !== SCHEMA || !raw.decks || typeof raw.decks !== 'object') { console.warn(`deck plays: unknown schema ${raw?.schema}, starting again`); return blank(); }
    return raw;
  } catch (e) {
    if (e.code !== 'ENOENT') console.warn(`deck plays could not be read: ${e.message}`);
    return blank();
  }
}

function writePlays(data) {
  const f = file();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, f);
}

const entry = (data, id, name, { rename = true } = {}) => {
  const e = (data.decks[id] ||= { name: name || id, plays: 0, finished: 0, wins: 0, botPlays: 0, botFinished: 0, botWins: 0, byMode: {}, lastPlayedAt: null });
  if (name && rename) e.name = name; // the deck may have been renamed since its last game
  return e;
};

// The seats a game counts: every seat with a library deck, unless it's a practice game. Pure.
export function seatsOf(game) {
  if (game.practice) return [];
  return game.players.filter((p) => ID_RE.test(p.deck || ''));
}

// A game has just started: one play for each seat's deck. Pure on `data`.
export function applyStart(data, game, at = new Date().toISOString()) {
  for (const p of seatsOf(game)) {
    const e = entry(data, p.deck, p.deckName);
    const mode = game.options?.mode || 'unknown';
    if (p.bot) e.botPlays++; else { e.plays++; e.byMode[mode] = (e.byMode[mode] || 0) + 1; }
    e.lastPlayedAt = at;
  }
  return data;
}

// A game has ended: each seat's deck finished a game, and the winner's deck won it (none in a draw). Pure on `data`.
export function applyEnd(data, game) {
  const alive = game.players.filter((p) => !p.lost);
  const winner = alive.length === 1 ? alive[0] : null;
  for (const p of seatsOf(game)) {
    const e = entry(data, p.deck, p.deckName, { rename: false }); // the name it started the game with
    if (p.bot) { e.botFinished = (e.botFinished || 0) + 1; if (p === winner) e.botWins++; } else {
      e.finished = (e.finished || 0) + 1;
      if (p === winner) { e.wins++; noteWin(e, game.turn?.number || 0); }
      noteDamage(e, game.tally?.[p.id]?.cards);
    }
  }
  return data;
}

// A game over on its first turn was conceded: it says nothing about how fast the deck is.
function noteWin(e, turn) {
  if (turn < 2) return;
  const w = (e.won ||= { turns: 0, games: 0, quick: turn });
  w.turns += turn; w.games++; w.quick = Math.min(w.quick, turn);
}
function noteDamage(e, cards = {}) {
  for (const [name, c] of Object.entries(cards)) {
    if (!c.damage || name === '__proto__') continue;
    const all = (e.damage ||= {}), x = Object.hasOwn(all, name) ? all[name] : (all[name] = { card: c.card, n: 0 });
    x.n += c.damage;
  }
  const names = Object.keys(e.damage || {});
  if (names.length > MAX_CARDS) for (const n of names.sort((a, b) => e.damage[a].n - e.damage[b].n).slice(0, names.length - MAX_CARDS)) delete e.damage[n];
}
// How one deck does (its page): the turn it wins on, on average and at best, and the card that has done the most damage. Null where nothing is known.
export function recordOf(id, data = readPlays()) {
  const e = data.decks[id], best = Object.entries(e?.damage || {}).sort((a, b) => b[1].n - a[1].n)[0];
  return { winTurn: e?.won ? Math.round(e.won.turns / e.won.games) : null, quickWin: e?.won?.quick ?? null, best: best ? { name: best[0], card: best[1].card, damage: best[1].n } : null };
}

export function recordStart(game) {
  try { const data = readPlays(); if (seatsOf(game).length) writePlays(applyStart(data, game)); } catch (e) { console.warn(`could not count deck plays: ${e.message}`); }
}

// Called once per ended game: index.js calls it while the game's statsRecorded flag (profiles-store.js)
// is still false, just before recordGame sets it.
export function recordEnd(game) {
  if (game.phase !== 'ended') return;
  try { const data = readPlays(); if (seatsOf(game).length) writePlays(applyEnd(data, game)); } catch (e) { console.warn(`could not count a deck win: ${e.message}`); }
}

// One deck's counts, with zeros for a deck never played.
export function playsOf(id, data = readPlays()) {
  const e = data.decks[id];
  return { plays: e?.plays || 0, finished: e?.finished || 0, wins: e?.wins || 0, botPlays: e?.botPlays || 0, botFinished: e?.botFinished || 0, botWins: e?.botWins || 0, byMode: { ...(e?.byMode || {}) }, lastPlayedAt: e?.lastPlayedAt || null };
}

// Decks ranked by people's plays, then wins, then the most recent play. `bots: true` ranks by every
// seat instead. Decks no longer in the library still show, by the name they last had.
export function mostPlayed({ limit = 20, bots = false, mode = null, data = readPlays() } = {}) {
  const n = (e) => (mode ? e.byMode?.[mode] || 0 : e.plays + (bots ? e.botPlays : 0));
  return Object.entries(data.decks)
    .map(([id, e]) => ({ id, name: e.name, ...playsOf(id, data), count: n(e) }))
    .filter((d) => d.count > 0)
    .sort((a, b) => b.count - a.count || b.wins - a.wins || String(b.lastPlayedAt).localeCompare(String(a.lastPlayedAt)) || a.name.localeCompare(b.name))
    .slice(0, Math.max(1, Math.min(500, limit | 0 || 20)));
}
