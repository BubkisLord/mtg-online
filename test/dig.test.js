// Looking at the top cards and taking some: Sea Gate Oracle ("Put one of them into your hand and the
// other on the bottom"), Mulch ("Put all land cards revealed this way into your hand"), You Meet in a
// Tavern ("any number of creature cards"), Narset ("a noncreature, nonland card"), and by hand where
// the engine can't ("look at the top X cards, where X is …", "up to two instant and/or sorcery cards").
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { handActions } from '../server/cards/hand-actions.js';
import { scriptInfo, scriptStatus } from '../server/cards/status.js';
import { scriptByName } from '../server/cards/registry.js';
import { runEffect, EFFECTS } from '../server/game/effects.js';
const waitOf = (g, eff, ctx) => EFFECTS.dig(g, { targets: [], part: {}, ...ctx }, eff.dig, eff).wait;

const EXTRA = [
  ['Oracle Test', '{2}{U}', 'Creature — Merfolk Wizard', 'When this creature enters, look at the top two cards of your library. Put one of them into your hand and the other on the bottom of your library.', '1/3'],
  ['Mulch Test', '{1}{G}', 'Sorcery', 'Reveal the top four cards of your library. Put all land cards revealed this way into your hand and the rest into your graveyard.'],
  ['Tavern Test', '{1}{G}', 'Sorcery', 'Look at the top five cards of your library. You may reveal any number of creature cards from among them and put them into your hand. Put the rest on the bottom of your library in a random order.'],
  ['Narset Test', '{2}{U}', 'Sorcery', 'Look at the top four cards of your library. You may reveal a noncreature, nonland card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.'],
  ['Sense Test', '{G}', 'Sorcery', 'Look at the top X cards of your library, where X is the number of games you have won today. You may reveal a creature or land card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.'],
  ['Puzzle Test', '{2}{R}', 'Sorcery', 'Reveal the top five cards of your library. Put up to two instant and/or sorcery cards from among them into your hand and the rest into your graveyard.'],
  ['Bolt Test', '{R}', 'Instant', 'Then the moon sings.'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
];
const db = dbWith(EXTRA);
const T = table({ 'Oracle Test': 1, 'Mulch Test': 1, 'Tavern Test': 1, 'Narset Test': 1, 'Sense Test': 1, 'Puzzle Test': 1, 'Bolt Test': 8, 'Bear Test': 8, Forest: 20 }, db);
const { playing, obj, zone, put, choiceOf, toHand } = T;
const draft = (n) => scriptByName(n, db.named(n));
const acts = (n) => handActions(db.named(n), scriptInfo(db.named(n)));
const names = (g, us) => us.map((u) => g.cardName(obj(g, u)));
// stack the top of a's library with these cards, in order (a copy that was drawn, by the seeded opening
// hand or an earlier step, goes back to the library first)
function stack(g, pid, ...want) {
  const lib = zone(g, pid, 'library');
  const used = [];
  const find = (n) => lib.find((x) => !used.includes(x) && g.cardName(obj(g, x)) === n);
  for (const n of want) {
    if (!find(n)) {
      const drawn = zone(g, pid, 'hand').find((x) => g.cardName(obj(g, x)) === n);
      assert.ok(drawn, `${n} is in the library or the hand`);
      g.act(pid, { type: 'move', uid: drawn, to: 'library', index: -1 });
    }
    used.push(find(n));
  }
  for (const u of used) lib.splice(lib.indexOf(u), 1);
  lib.unshift(...used);
  return used;
}

test('the drafter reads the new digs', () => {
  for (const n of ['Oracle Test', 'Mulch Test', 'Tavern Test', 'Narset Test']) assert.equal(scriptStatus(db.named(n)), 'full', n);
  assert.deepEqual(draft('Oracle Test').triggers[0].do, [{ dig: { n: 2, kinds: [], to: 'hand', rest: 'bottom', must: 1 } }]);
  assert.deepEqual(draft('Mulch Test').spell[0].do, [{ dig: { n: 4, kinds: [['Land']], to: 'hand', rest: 'graveyard', all: true } }]);
  assert.equal(draft('Tavern Test').spell[0].do[0].dig.max, 99);
  assert.deepEqual(draft('Narset Test').spell[0].do[0].dig.kinds, [['!Creature', '!Land']]);
});

test('one of them, all that fit, any number, and none of a kind', () => {
  const { g, a } = playing();
  const ctx = { controller: a.id, name: 'test' };
  // Sea Gate Oracle: one is taken (an empty answer still takes one), the other goes to the bottom
  let top = stack(g, a.id, 'Bolt Test', 'Bear Test');
  const w = waitOf(g, draft('Oracle Test').triggers[0].do[0], ctx);
  assert.equal(w.min, 1, 'one has to be taken');
  runEffect(g, draft('Oracle Test').triggers[0].do[0], { ...ctx, answer: [top[1]] });
  assert.equal(g.cardName(obj(g, zone(g, a.id, 'hand').at(-1))), 'Bear Test');
  assert.equal(g.cardName(obj(g, zone(g, a.id, 'library').at(-1))), 'Bolt Test');
  // Mulch: every land to the hand, the rest to the graveyard
  stack(g, a.id, 'Forest', 'Bolt Test', 'Forest', 'Bear Test');
  const hand = zone(g, a.id, 'hand').length;
  runEffect(g, draft('Mulch Test').spell[0].do[0], { ...ctx, answer: [] });
  assert.equal(zone(g, a.id, 'hand').length, hand + 2);
  assert.deepEqual(names(g, zone(g, a.id, 'graveyard').slice(-2)).sort(), ['Bear Test', 'Bolt Test']);
  // You Meet in a Tavern: both creatures
  top = stack(g, a.id, 'Bear Test', 'Bolt Test', 'Bear Test', 'Forest', 'Forest');
  runEffect(g, draft('Tavern Test').spell[0].do[0], { ...ctx, answer: [top[0], top[2], top[1]] });
  assert.deepEqual(names(g, zone(g, a.id, 'hand').slice(-2)), ['Bear Test', 'Bear Test'], 'creatures only');
  // Narset: not a creature or a land
  top = stack(g, a.id, 'Bear Test', 'Forest', 'Bolt Test', 'Forest');
  const w2 = waitOf(g, draft('Narset Test').spell[0].do[0], ctx);
  assert.deepEqual(names(g, w2.options.map((o) => o.value)), ['Bolt Test'], 'only the card that is neither');
  const before = zone(g, a.id, 'hand').length;
  runEffect(g, draft('Narset Test').spell[0].do[0], { ...ctx, answer: [top[0]] });
  assert.equal(zone(g, a.id, 'hand').length, before, 'a creature is not taken');
});

test('by hand: X cards, and up to two of a kind', () => {
  const { g, a, b } = playing();
  const sense = acts('Sense Test').find((x) => x.kind === 'dig');
  assert.deepEqual(sense, { kind: 'dig', n: null, spec: { to: 'hand', rest: 'bottom', kinds: [['Creature'], ['Land']], max: 1 }, label: 'Look at the top X cards: a creature or land card into your hand, the rest on the bottom…' });
  const top = stack(g, a.id, 'Bolt Test', 'Bear Test', 'Forest');
  const uid = toHand(g, a.id, 'Sense Test');
  g.act(a.id, { type: 'move', uid, to: 'battlefield', free: true }); // anything on the table to hold the button
  const on = g.zones.battlefield.at(-1);
  g.act(a.id, { type: 'byHand', uid: on, i: acts('Sense Test').findIndex((x) => x.kind === 'dig'), kind: 'dig', n: 3 });
  const ch = choiceOf(g, a.id);
  assert.deepEqual(ch.options.map((o) => [o.label, !!o.disabled]), [['Bolt Test', true], ['Bear Test', false], ['Forest', false]]);
  assert.equal(g.stateFor(b.id).choice?.options, undefined, 'only you see them');
  g.act(a.id, { type: 'choose', id: ch.id, values: [top[1]] });
  assert.equal(g.cardName(obj(g, zone(g, a.id, 'hand').at(-1))), 'Bear Test');
  assert.deepEqual(names(g, zone(g, a.id, 'library').slice(-2)).sort(), ['Bolt Test', 'Forest'], 'the rest on the bottom');

  // Pieces of the Puzzle now runs by itself (drafter.js "Put up to two … cards from among them")
  const pc = T.db.named('Puzzle Test');
  const puzzle = scriptByName(pc.name, pc).spell[0].do[0].dig;
  assert.deepEqual([puzzle.n, puzzle.max, puzzle.rest, puzzle.kinds], [5, 2, 'graveyard', [['Instant'], ['Sorcery']]]);
});
