// Shared test helpers: a temp data folder and a card DB built from the Scryfall fixture.
import fs from 'node:fs';
import { toDiscard } from '../server/game/turns.js';
import { zoneList } from '../server/game/zones.js';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { parseDeckText } from '../server/decks/text.js';

export const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
export const oracleFixture = () => JSON.parse(fs.readFileSync(path.join(FIXTURES, 'scryfall-oracle.json'), 'utf8'));
export const fixtureDb = () => new CardDB(buildIndex(oracleFixture()));
export const tempDir = (tag = 'mtg') => fs.mkdtempSync(path.join(os.tmpdir(), `${tag}-`));

// A deck object (decks/format.js shape) from card names looked up in a CardDB: { 'Mountain': 20, … }.
export function deckOf(db, id, counts, { commander = null, format = commander ? 'commander' : 'constructed' } = {}) {
  const main = Object.entries(counts).map(([name, qty]) => ({ card: db.named(name).id, qty, name: db.named(name).name }));
  return { schema: 1, id, name: id, owner: 'test', format, version: 1, commander: commander && db.named(commander).id, main, sideboard: [], tags: [], source: 'built' };
}

// Make an account on a running test server (password `pw-<id>-1`) and return its auth cookie.
export async function signUp(base, id, { name = id[0].toUpperCase() + id.slice(1), password = `pw-${id}-1` } = {}) {
  const r = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ create: true, username: id, name, password }) });
  if (!r.ok) throw new Error(`sign-up for ${id} failed: ${r.status} ${await r.text()}`);
  return r.headers.get('set-cookie').split(';')[0];
}

// End the turn as a player would: with more than seven cards the turn stops in cleanup, and they
// discard down (here: the oldest cards, so cards a test fetched stay) before it passes.
export function discardDown(g) {
  const n = toDiscard(g);
  if (n) g.act(g.turn.active, { type: 'discardToHand', uids: zoneList(g, 'hand', g.turn.active).slice(0, n) });
}
export function endTurn(g, pid) { g.act(pid, { type: 'endTurn' }); discardDown(g); }

// The lists in decks/gate/*.txt (`npm run baselines` imports them for real games).
const GATE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'decks', 'gate');
export const GATE_DECKS = Object.fromEntries(fs.readdirSync(GATE_DIR).filter((f) => f.endsWith('.txt')).sort().map((f) => {
  const d = parseDeckText(fs.readFileSync(path.join(GATE_DIR, f), 'utf8'));
  return [d.name, Object.fromEntries(d.main.map((c) => [c.name, c.qty]))];
}));
