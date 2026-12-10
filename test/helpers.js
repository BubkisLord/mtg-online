// Shared test helpers: a temp data folder and a card DB built from the Scryfall fixture.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';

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
