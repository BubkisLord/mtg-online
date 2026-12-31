// Shared test helpers: a temp data folder and a card DB built from the Scryfall fixture.
import fs from 'node:fs';
import { toDiscard } from '../server/game/turns.js';
import { zoneList } from '../server/game/zones.js';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { parseDeckText } from '../server/decks/text.js';

export const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
export const oracleFixture = () => JSON.parse(fs.readFileSync(path.join(FIXTURES, 'scryfall-oracle.json'), 'utf8'));
export const fixtureDb = () => new CardDB(buildIndex(oracleFixture()));
export const tempDir = (tag = 'mtg') => fs.mkdtempSync(path.join(os.tmpdir(), `${tag}-`));
// A port nothing is listening on, from the OS (test files run side by side, so a random pick could clash).
export function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); });
  });
}

// A deck object (decks/format.js shape) from card names looked up in a CardDB: { 'Mountain': 20, … }.
export function deckOf(db, id, counts, { commander = null, format = commander ? 'commander' : 'constructed' } = {}) {
  const main = Object.entries(counts).map(([name, qty]) => ({ card: db.named(name).id, qty, name: db.named(name).name }));
  return { schema: 1, id, name: id, owner: 'library', format, version: 1, commander: commander && db.named(commander).id, main, sideboard: [], tags: [], source: 'built' };
}

// Make an account on a running test server (password `pw-<id>-1`) and return its auth cookie.
export async function signUp(base, id, { name = id[0].toUpperCase() + id.slice(1), password = `pw-${id}-1` } = {}) {
  const r = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ create: true, username: id, name, password }) });
  if (!r.ok) throw new Error(`sign-up for ${id} failed: ${r.status} ${await r.text()}`);
  return r.headers.get('set-cookie').split(';')[0];
}

// Friends with each other: { id: cookie }. Friends see each other's decks, sets and records.
export async function befriend(base, cookies) {
  const ids = Object.keys(cookies), post = async (who, body) => { const r = await fetch(`${base}/api/friends`, { method: 'POST', headers: { cookie: cookies[who], 'content-type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(await r.text()); };
  for (const [i, a] of ids.entries()) for (const b of ids.slice(i + 1)) { await post(a, { ask: b }); await post(b, { accept: a }); }
}

// End the turn as a player would: with more than seven cards the turn stops in cleanup, and they
// discard down (here: the oldest cards, so cards a test fetched stay) before it passes.
export function discardDown(g) {
  const n = toDiscard(g);
  if (n) g.act(g.turn.active, { type: 'discardToHand', uids: zoneList(g, 'hand', g.turn.active).slice(0, n) });
}
// End the turn, letting the end step's windows and triggers run out (a choice is left for the test to answer).
export function endTurn(g, pid) {
  const n = g.turn.number;
  g.act(pid, { type: 'endTurn' });
  for (let i = 0; i < 30 && g.turn.number === n && g.priority && !g.choices.length; i++) g.tick(g.priority.endsAt);
  discardDown(g);
}

// The lists in decks/gate/*.txt (`npm run baselines` imports them for real games).
const GATE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'decks', 'gate');
export const GATE_DECKS = Object.fromEntries(fs.readdirSync(GATE_DIR).filter((f) => f.endsWith('.txt')).sort().map((f) => {
  const d = parseDeckText(fs.readFileSync(path.join(GATE_DIR, f), 'utf8'));
  return [d.name, Object.fromEntries(d.main.map((c) => [c.name, c.qty]))];
}));

// Cards beyond the fixture, written like Scryfall's: [name, cost, type line, oracle text, 'P/T' (a planeswalker: its loyalty; a battle: its defence)?, keywords?].
// dbWith(extra) -> a CardDB with the fixture and these (for card tests that need more real cards).
export function scryCard([name, cost, type, text, pt = null, keywords = []], i = 0) {
  const colors = [...new Set((cost.match(/[WUBRG]/g) || []))];
  return {
    object: 'card', oracle_id: `00000000-0000-4000-9000-${String(i + 1).padStart(12, '0')}`, layout: 'normal', cmc: [...cost.matchAll(/\{([^}]+)\}/g)].reduce((n, [, x]) => n + (/^\d+$/.test(x) ? Number(x) : x === 'X' ? 0 : /^2\//.test(x) ? 2 : 1), 0), colors, color_identity: colors, keywords,
    legalities: { commander: 'legal' }, set: 'tst', set_name: 'Test Set', rarity: 'common', name, mana_cost: cost, type_line: type, oracle_text: text,
    ...(pt && (/\bPlaneswalker\b/.test(type) ? { loyalty: pt } : /\bBattle\b/.test(type) ? { defense: pt } : { power: pt.split('/')[0], toughness: pt.split('/')[1] })),
  };
}
export const dbWith = (extra) => new CardDB(buildIndex([...oracleFixture(), ...extra.map((x, i) => (Array.isArray(x) ? scryCard(x, i) : x))])); // or a whole Scryfall object (twoFaced)
// A two-faced card, each face a row like those above.
export function twoFaced(layout, a, b, i = 900) {
  const { oracle_text, mana_cost, colors, power, toughness, ...c } = scryCard([`${a[0]} // ${b[0]}`, a[1], `${a[2]} // ${b[2]}`, '', null, a[5] || []], i);
  const face = ([name, cost, type, text, pt]) => ({ object: 'card_face', name, mana_cost: cost, type_line: type, oracle_text: text, colors: [...new Set(cost.match(/[WUBRG]/g) || [])], ...(pt && { power: pt.split('/')[0], toughness: pt.split('/')[1] }) });
  return { ...c, layout, card_faces: [face(a), face(b)] };
}
