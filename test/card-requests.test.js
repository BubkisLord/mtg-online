// "Request automation" on a deck (server/card-requests.js): what goes on the list, in what order, and how it leaves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { dbWith, tempDir } from './helpers.js';
import { makeCardRequests, requestsMarkdown } from '../server/card-requests.js';

const RIDDLE = ['Test Riddle', '{R}', 'Sorcery', 'Each player asks a riddle.'], POEM = ['Test Poem', '{U}', 'Sorcery', 'Recite a poem.'];
const db = dbWith([RIDDLE, POEM, ['Test Bear', '{G}', 'Creature — Bear', '', '2/2']]);
const id = (n) => db.named(n).id;
const deck = (key, ...names) => ({ id: key, main: names.map((n) => ({ card: id(n), qty: 2 })), sideboard: [] });
const make = () => { const file = path.join(tempDir('asks'), 'card-requests.json'); return { file, r: makeCardRequests({ file }) }; };

test('only the cards that play by hand go on the list, the sideboard’s too, and it is kept', () => {
  const { file, r } = make(), d = { ...deck('one', 'Test Bear', 'Test Riddle'), sideboard: [{ card: id('Test Poem'), qty: 1 }] };
  assert.deepEqual(r.stateOf(d, db, 'ann'), { byHand: 2, requested: false });
  assert.deepEqual(r.add(d, db, 'ann'), { cards: ['Test Riddle', 'Test Poem'], added: 2 });
  assert.deepEqual(r.stateOf(d, db, 'ann'), { byHand: 2, requested: true });
  assert.equal(r.stateOf(d, db, 'bo').requested, false, 'somebody else may ask too');
  assert.deepEqual(r.inDeck(d, db).sort(), [id('Test Riddle'), id('Test Poem')].sort());
  assert.equal(makeCardRequests({ file }).open(db).length, 2, 'read back after a restart');
});

test('the most wanted come first, and asking twice counts once', () => {
  const { r } = make();
  r.add(deck('one', 'Test Poem', 'Test Riddle'), db, 'ann');
  r.add(deck('one', 'Test Poem', 'Test Riddle'), db, 'ann');
  assert.equal(r.add(deck('two', 'Test Riddle'), db, 'bo').added, 0);
  assert.deepEqual(r.open(db).map((x) => [x.card.name, x.people, x.decks]), [['Test Riddle', 2, 2], ['Test Poem', 1, 1]]);
});

test('a card that runs by itself now has left the list, and a deck then asks for nothing', () => {
  const { r } = make(), d = deck('one', 'Test Riddle');
  r.add(d, db, 'ann');
  const card = { ...db.get(id('Test Riddle')), text: 'Flying' }, later = { get: (x) => (x === card.id ? card : db.get(x)) };
  assert.deepEqual(r.open(later), []);
  assert.deepEqual(r.stateOf(d, later, 'ann'), { byHand: 0, requested: false });
});

test('the file for the repository has the cards’ words and nobody’s name; a deleted account is taken off', () => {
  const { file, r } = make();
  r.add(deck('secret-deck', 'Test Riddle'), db, 'ann');
  const md = requestsMarkdown(r.open(db), '2026-12-31');
  assert.match(md, /## Test Riddle\n\nAsked for by 1 person, in 1 deck\.\n\nTest Riddle · \{R\} · Sorcery\n\n> Each player asks a riddle\./);
  assert.ok(!/ann|secret-deck/.test(md));
  r.forget('ann');
  assert.ok(!fs.readFileSync(file, 'utf8').includes('"ann"'));
  assert.equal(r.open(db).length, 1);
});
