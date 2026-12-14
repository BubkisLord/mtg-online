// A library search by hand, for cards the engine doesn't run in full: "search your library for a Goblin
// card, reveal it, put it into your hand, then shuffle", "… a basic land card, put it onto the
// battlefield tapped", "… an Elf card, reveal it, then shuffle and put that card on top".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { handActions } from '../server/cards/hand-actions.js';
import { scriptInfo } from '../server/cards/status.js';

const EXTRA = [
  ['Matron Test', '{2}{R}', 'Creature — Goblin', 'When this creature enters, you may search your library for a Goblin card, reveal it, put it into your hand, then shuffle. Then the moon sings.', '1/1'],
  ['Harbinger Test', '{2}{G}', 'Creature — Elf Cleric', 'When this creature enters, you may search your library for an Elf card, reveal it, then shuffle and put that card on top. Then the moon sings.', '1/2'],
  ['Hound Test', '{1}{W}', 'Creature — Dog', 'When this creature enters, if an opponent controls more lands than you, search your library for a basic Plains card, put it onto the battlefield tapped, then shuffle. Then the moon sings.', '2/2'],
  ['Spoils Test', '{4}{G}', 'Sorcery', 'Search your library for a Plains, Island, Swamp, Mountain, or Forest card and put that card onto the battlefield. Then shuffle. Then the moon sings.'],
  ['Elf Test', '{G}', 'Creature — Elf', '', '1/1'],
];
const db = dbWith(EXTRA);
const T = table({ 'Matron Test': 1, 'Harbinger Test': 1, 'Hound Test': 1, 'Spoils Test': 1, 'Elf Test': 2, 'Goblin Guide': 2, Plains: 10, Forest: 10, Mountain: 10 }, db);
const { playing, obj, zone, put, choiceOf } = T;
const acts = (n) => handActions(db.named(n), scriptInfo(db.named(n)));
const search = (n) => acts(n).find((x) => x.kind === 'search');
const names = (g, pid, z) => zone(g, pid, z).map((u) => g.cardName(obj(g, u)));
// the seeded opening hand may hold the cards a search looks for: put them back in the library first
const backToLibrary = (g, pid, name) => {
  const hand = zone(g, pid, 'hand');
  for (const u of hand.filter((x) => g.cardName(obj(g, x)) === name)) { hand.splice(hand.indexOf(u), 1); zone(g, pid, 'library').push(u); obj(g, u).zone = 'library'; }
};

test('the button reads what to look for and where it goes', () => {
  assert.deepEqual(search('Matron Test'), { kind: 'search', spec: { type: 'Goblin', to: 'hand' }, label: 'Search your library for a Goblin card, put it into your hand…' });
  assert.deepEqual(search('Harbinger Test').spec, { type: 'Elf', to: 'top' });
  assert.deepEqual(search('Hound Test').spec, { type: 'Basic Plains', to: 'battlefield', tapped: true });
  assert.deepEqual(search('Spoils Test').spec, { type: '', anyOf: ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'], to: 'battlefield' });
});

test('by hand: only the cards that fit are offered, and the one picked goes where the card says', () => {
  const { g, a, b } = playing();
  const matron = put(g, a.id, 'Matron Test');
  backToLibrary(g, a.id, 'Goblin Guide');
  g.act(a.id, { type: 'byHand', uid: matron, i: acts('Matron Test').findIndex((x) => x.kind === 'search'), kind: 'search' });
  const ch = choiceOf(g, a.id);
  assert.ok(ch && ch.options.length, 'a choice of library cards');
  assert.ok(ch.options.every((o) => o.label === 'Goblin Guide'), 'Goblins only');
  assert.equal(g.stateFor(b.id).choice?.options, undefined, 'the other player does not see the library');
  g.act(a.id, { type: 'choose', id: ch.id, values: [ch.options[0].value] });
  assert.equal(names(g, a.id, 'hand').filter((n) => n === 'Goblin Guide').length >= 1, true);
  assert.ok(g.events.some((e) => /searched their library: Goblin Guide into their hand \(Matron Test\)/.test(e.text || '')));
});

test('by hand: onto the battlefield tapped, and on top of the library after the shuffle', () => {
  const { g, a } = playing();
  const hound = put(g, a.id, 'Hound Test');
  g.act(a.id, { type: 'byHand', uid: hound, i: acts('Hound Test').findIndex((x) => x.kind === 'search'), kind: 'search' });
  let ch = choiceOf(g, a.id);
  assert.ok(ch.options.every((o) => o.label === 'Plains'));
  g.act(a.id, { type: 'choose', id: ch.id, values: [ch.options[0].value] });
  const plains = g.zones.battlefield.map((u) => obj(g, u)).filter((o) => g.cardName(o) === 'Plains');
  assert.equal(plains.length, 1);
  assert.equal(plains[0].tapped, true);

  const harb = put(g, a.id, 'Harbinger Test');
  backToLibrary(g, a.id, 'Elf Test');
  g.act(a.id, { type: 'byHand', uid: harb, i: acts('Harbinger Test').findIndex((x) => x.kind === 'search'), kind: 'search' });
  ch = choiceOf(g, a.id);
  assert.ok(ch.options.every((o) => o.label === 'Elf Test'));
  g.act(a.id, { type: 'choose', id: ch.id, values: [ch.options[0].value] });
  assert.equal(g.cardName(obj(g, zone(g, a.id, 'library')[0])), 'Elf Test', 'the Elf is on top after the shuffle');
  assert.equal(names(g, a.id, 'library').filter((n) => n === 'Elf Test').length, 2, 'still in the library');
});
