// Card automation, twelfth round: adventure cards (cast the Adventure, then the creature from exile),
// Omens, and prepare cards (a prepared creature lets you cast a copy of its spell).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, scryCard, endTurn } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

// A two-faced card written like Scryfall's.
function faced(layout, [n1, c1, t1, x1, pt1], [n2, c2, t2, x2], i) {
  const base = scryCard([`${n1} // ${n2}`, `${c1} // ${c2}`, `${t1} // ${t2}`, ''], i);
  const face = (n, c, t, x, pt) => ({ object: 'card_face', name: n, mana_cost: c, type_line: t, oracle_text: x, ...(pt && { power: pt.split('/')[0], toughness: pt.split('/')[1] }) });
  delete base.oracle_text;
  return { ...base, layout, card_faces: [face(n1, c1, t1, x1, pt1), face(n2, c2, t2, x2)] };
}
const EXTRA = [
  faced('adventure', ['Giant Test', '{2}{G}', 'Creature — Giant', 'Trample', '4/3'], ['Stomp Test', '{G}', 'Instant — Adventure', 'Stomp Test deals 2 damage to any target. (Then exile this card. You may cast the creature later from exile.)'], 900),
  faced('adventure', ['Feral Test', '{1}{G}', 'Creature — Beast', '', '3/3'], ['Flush Test', '{G}', 'Sorcery — Omen', 'Draw a card. (Then shuffle this card into its owner\'s library.)'], 901),
  faced('prepare', ['Laureate Test', '{G}', 'Creature — Human Cleric', 'Double strike\nThis creature enters prepared. (While it\'s prepared, you may cast a copy of its spell. Doing so unprepares it.)', '1/1'], ['Intent Test', '{G}', 'Sorcery', 'Draw a card.'], 902),
  faced('prepare', ['Shot Test', '{G}', 'Creature — Elf', 'At the beginning of your upkeep, this creature becomes prepared. (While it\'s prepared, you may cast a copy of its spell. Doing so unprepares it.)', '2/2'], ['Play Test', '{G}', 'Sorcery', 'You gain 3 life.'], 903),
];
const db = new CardDB(buildIndex([...oracleFixture(), ...EXTRA]));
const T = table(Object.fromEntries([...EXTRA.map((c) => [c.name, 2]), ['Grizzly Bears', 6], ['Forest', 30]]), db);
const { playing, obj, put, cast, lands, zone, toHand } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const forests = (g, pid, n) => lands(g, pid, ...Array(n).fill('Forest'));
const castable = (g, pid, uid) => g.stateFor(pid).mana.castable[uid];

test('statuses: each face is drafted on its own', () => {
  assert.equal(scriptStatus(db.named('Giant Test // Stomp Test')), 'full');
  assert.equal(scriptStatus(db.named('Laureate Test // Intent Test')), 'full');
  assert.equal(scriptStatus(db.named('Shot Test // Play Test')), 'full');
});

test('adventure: the Adventure resolves into exile, then the creature is cast from there', () => {
  const { g, a, b } = playing();
  forests(g, a.id, 4);
  const giant = toHand(g, a.id, 'Giant Test // Stomp Test');
  const life = g.playerById(b.id).life;
  g.act(a.id, { type: 'cast', uid: giant, face: 1, targets: [b.id] });
  resolve(g);
  assert.equal(g.playerById(b.id).life, life - 2);
  const exiled = g.zones.exile.find((u) => obj(g, u).adventureBy === a.id);
  assert.ok(exiled, 'on an adventure');
  const faces = castable(g, a.id, exiled);
  assert.deepEqual(faces.map((f) => [f.face, f.via]), [[0, 'adventure']]);
  assert.ok(faces[0].ok);
  assert.ok(castable(g, b.id, exiled) == null, 'only its owner');
  g.act(a.id, { type: 'cast', uid: exiled, face: 0 });
  resolve(g);
  const onField = g.zones.battlefield.find((u) => ch(g, u).name === 'Giant Test');
  assert.ok(onField);
  assert.equal(ch(g, onField).power, 4);
});

test('adventure: cast as the creature from hand, it is just a creature; a countered Adventure goes to the graveyard', () => {
  const { g, a, b } = playing();
  forests(g, a.id, 3);
  const giant = toHand(g, a.id, 'Giant Test // Stomp Test');
  g.act(a.id, { type: 'cast', uid: giant, face: 0 });
  resolve(g);
  assert.ok(g.zones.battlefield.some((u) => ch(g, u).name === 'Giant Test'));
  const other = toHand(g, a.id, 'Giant Test // Stomp Test');
  endTurn(g, a.id); endTurn(g, b.id);
  forests(g, a.id, 1);
  g.act(a.id, { type: 'cast', uid: other, face: 1, targets: [b.id] });
  const st = g.zones.stack.at(-1);
  g.act(a.id, { type: 'move', uid: st, to: 'graveyard' });
  assert.ok(zone(g, a.id, 'graveyard').some((u) => /Giant Test/.test(g.cardName(obj(g, u)))), 'countered: graveyard, not an adventure');
  assert.ok(!g.zones.exile.some((u) => obj(g, u).adventureBy));
});

test('an Omen is shuffled into its owner\'s library', () => {
  const { g, a } = playing();
  forests(g, a.id, 1);
  const lib = zone(g, a.id, 'library').length;
  const feral = toHand(g, a.id, 'Feral Test // Flush Test');
  g.act(a.id, { type: 'cast', uid: feral, face: 1 });
  resolve(g);
  assert.equal(zone(g, a.id, 'library').length, lib - 1 - 1 + 1, 'pulled one to hand, drew one, shuffled the Omen in');
  assert.ok(zone(g, a.id, 'library').some((u) => obj(g, u).card === db.named('Feral Test // Flush Test').id));
});

test('prepare: enters prepared, casting a copy of its spell unprepares it; an upkeep trigger prepares again', () => {
  const { g, a, b } = playing();
  forests(g, a.id, 3);
  const laureate = put(g, a.id, 'Laureate Test // Intent Test');
  assert.equal(obj(g, laureate).prepared, true);
  const f = castable(g, a.id, laureate);
  assert.deepEqual(f.map((x) => [x.face, x.via, x.ok]), [[1, 'prepared', true]]);
  const hand = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'cast', uid: laureate, face: 1 });
  assert.equal(obj(g, laureate).prepared, false);
  assert.ok(g.zones.battlefield.includes(laureate), 'the creature stays');
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1, 'drew a card');
  assert.equal(castable(g, a.id, laureate), undefined);
  assert.throws(() => g.act(a.id, { type: 'cast', uid: laureate, face: 1 }));
  const shot = put(g, a.id, 'Shot Test // Play Test');
  assert.ok(!obj(g, shot).prepared);
  endTurn(g, a.id); endTurn(g, b.id);
  resolve(g);
  assert.equal(obj(g, shot).prepared, true, 'upkeep: prepared');
  g.act(a.id, { type: 'prepare', uid: laureate, on: true });
  assert.equal(obj(g, laureate).prepared, true, 'by hand');
});
