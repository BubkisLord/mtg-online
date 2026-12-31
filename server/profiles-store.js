// Player records: one JSON file per named player in data/profiles (or $MTG_DATA/profiles).
// Profiles belong to the players listed in config.json, so the id is the player id.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './config.js';
import { sleeveOk } from '../public/sleeves.js';
import { playmatOk, matPicture } from '../public/playmats.js';
import { applyStats, cleanStats } from './stats.js';
import { outReason } from './game/feats.js';
import { earned } from '../public/achievements.js';

const dir = () => path.join(process.env.MTG_DATA || DATA_DIR, 'profiles');
const ID_RE = /^[a-z0-9-]{1,24}$/;
const RECENT = 60;
const MAX_MS = 12 * 3600000;
const file = (id) => path.join(dir(), `${id}.json`);

const blank = (id) => ({ schema: 1, id, name: null, createdAt: new Date().toISOString(), updatedAt: null, games: 0, wins: 0, byDeck: {}, byMode: {}, recent: [] });

export function readProfile(id) {
  if (!ID_RE.test(id || '')) return null;
  try { return cleanProfile(id, JSON.parse(fs.readFileSync(file(id), 'utf8'))); } catch (e) {
    if (e.code !== 'ENOENT') {
      console.warn(`profile ${id} could not be read: ${e.message}`);
      // the next save starts a new file: keep this one beside it, so the record can still be rescued
      if (e instanceof SyntaxError) try { fs.renameSync(file(id), `${file(id)}.bad`); } catch { /* it stays where it is */ }
    }
    return null;
  }
}

// A profile as saved, with anything missing or of the wrong kind put right.
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function cleanProfile(id, saved) {
  const b = blank(id), p = { ...b, ...(isObj(saved) ? saved : {}), id };
  for (const k of ['games', 'wins']) if (!Number.isFinite(p[k])) p[k] = 0;
  for (const k of ['byDeck', 'byMode']) p[k] = isObj(p[k]) ? Object.fromEntries(Object.entries(p[k]).filter(([, v]) => isObj(v))) : {};
  p.recent = Array.isArray(p.recent) ? p.recent.filter(isObj) : [];
  if (p.stats !== undefined) p.stats = cleanStats(p.stats);
  return p;
}

function writeProfile(prof) {
  fs.mkdirSync(dir(), { recursive: true });
  const tmp = `${file(prof.id)}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(prof, null, 2));
  fs.renameSync(tmp, file(prof.id));
}

// What a finished game means for each named player in it (bots and guests have no account). Pure.
export function outcomesOf(game) {
  if (game.phase !== 'ended') return [];
  const alive = game.players.filter((p) => !p.lost);
  const winner = alive.length === 1 ? alive[0].id : null;
  const r = game.results || {};
  // how long it took; not known (0) with a time missing, the clock put back, or a game left overnight
  const took = Date.parse(r.endedAt) - Date.parse(r.startedAt);
  const ms = took > 0 && took < MAX_MS ? took : 0;
  return game.players.filter((p) => p.account && !p.bot).map((p) => ({
    pid: p.id, account: p.account, name: p.name, won: p.id === winner, drawn: !winner, deck: p.deck, deckName: p.deckName,
    mode: game.options.mode, players: game.players.length,
    turns: game.turn?.number || 0, ms, life: p.life, lossReason: outReason(p),
    // how the last of the others went out, when I won
    beat: p.id === winner ? outReason(game.players.filter((x) => x.lost).at(-1) || {}) : null,
    first: game.players.length === 2 && game.firstPlayer && game.turn ? game.firstPlayer === p.id : null,
    mulligans: p.mulligans || 0,
    others: game.players.filter((x) => x !== p).map((x) => ({ id: x.bot ? null : x.account || null, name: x.name, bot: !!x.bot, won: x.id === winner })),
    tally: game.tally?.[p.id] || null, practice: !!game.practice, ...(game.playtest && { playtest: true }), replay: r.replay || null,
  }));
}

export function applyOutcome(prof, o, at = new Date().toISOString()) {
  prof.name = o.name; prof.updatedAt = at; prof.games++;
  if (o.won) prof.wins++;
  const d = (prof.byDeck[o.deck || 'unknown'] ||= { name: o.deckName, games: 0, wins: 0 });
  d.games++; if (o.won) d.wins++;
  const m = (prof.byMode[o.mode] ||= { games: 0, wins: 0 });
  m.games++; if (o.won) m.wins++;
  prof.recent = [{ at, won: o.won, deck: o.deckName, mode: o.mode, players: o.players, ...(o.drawn && { drawn: true }), ...(o.playtest && { playtest: true }), ...(o.turns && { turns: o.turns }), ...(o.others && { vs: o.others.map((x) => x.name) }), ...(o.others?.some((x) => x.id) && { with: o.others.filter((x) => x.id).map(({ id, name }) => ({ id, name })) }), ...(o.replay && { replay: o.replay }) }, ...prof.recent].slice(0, RECENT);
  if (!o.practice && o.others) applyStats(prof, o, at); // the fuller numbers (stats.js); a practice game isn't one of them
  return prof;
}

export function recordGame(game) {
  if (game.statsRecorded) return;
  game.statsRecorded = true;
  for (const o of outcomesOf(game)) {
    try {
      const prof = readProfile(o.account) || blank(o.account);
      const had = new Set(earned(prof).map((x) => x.id));
      writeProfile(applyOutcome(prof, o));
      // what this game earned them, for the results screen
      const fresh = earned(prof).filter((x) => !had.has(x.id));
      if (fresh.length && game.results) (game.results.earned ||= {})[o.pid] = fresh.map(({ id, title, text }) => ({ id, title, text }));
    } catch (e) { console.warn(`could not save stats for ${o.name}: ${e.message}`); }
  }
}

// The lobby starts from the host's last choices (index.js 'create' and 'option').
const LOBBY_KEYS = ['mode', 'bestOf', 'responseWindow', 'turnClock', 'triggerWindows', 'sandbox', 'seats', 'visibility'];
export function readLobby(id) {
  const s = readProfile(id)?.lobby;
  return s && typeof s === 'object' ? Object.fromEntries(LOBBY_KEYS.filter((k) => s[k] != null).map((k) => [k, s[k]])) : {};
}
export function saveLobby(id, options) {
  if (!ID_RE.test(id || '')) return;
  const prof = readProfile(id) || blank(id);
  prof.lobby = Object.fromEntries(LOBBY_KEYS.map((k) => [k, options[k] ?? null]));
  try { writeProfile(prof); } catch (e) { console.warn(`could not save the lobby settings of ${id}: ${e.message}`); }
}

// Phase stops (game/turns.js) follow the player from game to game: kept on their profile, and put on
// each new seat they take. Only the four settings; "Pass until…" is for the game in hand.
const STOP_KEYS = ['mine', 'theirs', 'full', 'skip'];
export function readStops(id) {
  const s = readProfile(id)?.stops;
  return s && typeof s === 'object' ? Object.fromEntries(STOP_KEYS.filter((k) => k in s).map((k) => [k, s[k]])) : null;
}
export function saveStops(id, stops) {
  if (!ID_RE.test(id || '') || !stops) return;
  const prof = readProfile(id) || blank(id);
  prof.stops = Object.fromEntries(STOP_KEYS.map((k) => [k, stops[k]]));
  try { writeProfile(prof); } catch (e) { console.warn(`could not save the stops of ${id}: ${e.message}`); }
}

// The default sleeve (public/sleeves.js) for a player's decks that don't choose their own.
export function readSleeve(id) { const s = readProfile(id)?.sleeve; return sleeveOk(s) ? s : null; }
export function saveSleeve(id, sleeve) {
  if (!ID_RE.test(id || '')) return null;
  const prof = readProfile(id) || blank(id);
  prof.sleeve = sleeveOk(sleeve) ? sleeve : null;
  writeProfile(prof);
  return prof.sleeve;
}

// The playmat (public/playmats.js) a player lays on their half of the table, with every deck.
export function readPlaymat(id) { const m = readProfile(id)?.playmat; return playmatOk(m) ? m : null; }
export function savePlaymat(id, playmat) {
  if (!ID_RE.test(id || '')) return null;
  const prof = readProfile(id) || blank(id);
  const own = matPicture(playmat)?.own; // a picture of their own, not someone else's
  prof.playmat = playmatOk(playmat) && (!own || own.slice(0, -13) === id) ? playmat : null;
  writeProfile(prof);
  return prof.playmat;
}

// Card art: the printing a player wants for each card, in every deck they play ({ oracleId: printId }).
const UUID = /^[0-9a-f-]{36}$/;
export function readArt(id) {
  const a = readProfile(id)?.art;
  return a && typeof a === 'object' ? Object.fromEntries(Object.entries(a).filter(([k, v]) => UUID.test(k) && UUID.test(v))) : {};
}
export function saveArt(id, card, print) {
  if (!ID_RE.test(id || '') || !UUID.test(card || '')) return null;
  const prof = readProfile(id) || blank(id);
  const art = { ...readArt(id) };
  if (UUID.test(print || '')) art[card] = print; else delete art[card];
  if (Object.keys(art).length > 5000) return readArt(id);
  prof.art = art;
  writeProfile(prof);
  return art;
}

// What anyone may see of a player: their record, not their settings.
export function publicProfile(id) {
  const p = readProfile(id);
  if (!p) return null;
  const { stops, lobby, art, sleeve, playmat, ...rest } = p;
  return rest;
}
