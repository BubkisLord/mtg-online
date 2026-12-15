// Player records: one JSON file per named player in data/profiles (or $MTG_DATA/profiles).
// Profiles belong to the players listed in config.json, so the id is the player id.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './config.js';
import { sleeveOk } from '../public/sleeves.js';

const dir = () => path.join(process.env.MTG_DATA || DATA_DIR, 'profiles');
const ID_RE = /^[a-z0-9-]{1,24}$/;
const RECENT = 12;
const file = (id) => path.join(dir(), `${id}.json`);

const blank = (id) => ({ schema: 1, id, name: null, createdAt: new Date().toISOString(), updatedAt: null, games: 0, wins: 0, byDeck: {}, byMode: {}, recent: [] });

export function readProfile(id) {
  if (!ID_RE.test(id || '')) return null;
  try { return { ...blank(id), ...JSON.parse(fs.readFileSync(file(id), 'utf8')), id }; } catch (e) {
    if (e.code !== 'ENOENT') console.warn(`profile ${id} could not be read: ${e.message}`);
    return null;
  }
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
  return game.players.filter((p) => p.account && !p.bot).map((p) => ({
    account: p.account, name: p.name, won: p.id === winner, deck: p.deck, deckName: p.deckName,
    mode: game.options.mode, players: game.players.length,
  }));
}

export function applyOutcome(prof, o, at = new Date().toISOString()) {
  prof.name = o.name; prof.updatedAt = at; prof.games++;
  if (o.won) prof.wins++;
  const d = (prof.byDeck[o.deck || 'unknown'] ||= { name: o.deckName, games: 0, wins: 0 });
  d.games++; if (o.won) d.wins++;
  const m = (prof.byMode[o.mode] ||= { games: 0, wins: 0 });
  m.games++; if (o.won) m.wins++;
  prof.recent = [{ at, won: o.won, deck: o.deckName, mode: o.mode, players: o.players }, ...prof.recent].slice(0, RECENT);
  return prof;
}

export function recordGame(game) {
  if (game.statsRecorded) return;
  game.statsRecorded = true;
  for (const o of outcomesOf(game)) {
    try { writeProfile(applyOutcome(readProfile(o.account) || blank(o.account), o)); } catch (e) { console.warn(`could not save stats for ${o.name}: ${e.message}`); }
  }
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

export const publicProfile = readProfile;
