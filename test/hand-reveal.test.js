// Cards that reveal or look at another player's hand and let their caster choose from it (Thoughtseize,
// Duress, Inquisition of Kozilek, Kitesail Freebooter): the `handPick` effect, the drafter's reading of
// the text, and the by-hand button for cards the engine doesn't run.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { decide } from '../server/game/bot.js';
import { handActions } from '../server/cards/hand-actions.js';
import { scriptInfo, scriptStatus } from '../server/cards/status.js';
import { scriptByName } from '../server/cards/registry.js';

const EXTRA = [
  ['Seize Test', '{B}', 'Sorcery', 'Target player reveals their hand. You choose a nonland card from it. That player discards that card. You lose 2 life.'],
  ['Inquire Test', '{B}', 'Sorcery', 'Target player reveals their hand. You choose a nonland card from it with mana value 3 or less. That player discards that card.'],
  ['Peek Test', '{1}{B}', 'Sorcery', "Look at target opponent's hand. You may choose an artifact or creature card from it. That player discards that card."],
  ['Kite Test', '{1}{B}', 'Artifact Creature — Pirate', 'Flying\nWhen this creature enters, target opponent reveals their hand. You choose a noncreature, nonland card from it. Exile that card until this creature leaves the battlefield.', '1/2', ['Flying']],
  ['Odd Test', '{2}{B}', 'Sorcery', 'Target opponent reveals their hand. You choose a nonland card from it and exile that card. Then the moon sings for a while.'],
];
const db = dbWith(EXTRA);
const T = table({ 'Seize Test': 2, 'Inquire Test': 2, 'Peek Test': 2, 'Kite Test': 2, 'Odd Test': 2, Duress: 2, Shock: 4, 'Grizzly Bears': 4, 'Llanowar Elves': 4, Swamp: 20, Mountain: 16 }, db);
const { playing, obj, zone, toHand, put, lands, cast, choiceOf, resolveAll, throwsGame } = T;
const names = (g, pid, z) => zone(g, pid, z).map((u) => g.cardName(obj(g, u)));
// Clear a hand back into the library, then give it exactly these cards.
function handOf(g, pid, ...cards) {
  for (const u of [...zone(g, pid, 'hand')]) g.act(pid, { type: 'move', uid: u, to: 'library' });
  return cards.map((n) => toHand(g, pid, n));
}

test('the drafter reads reveal-and-choose cards', () => {
  for (const n of ['Seize Test', 'Inquire Test', 'Peek Test', 'Kite Test', 'Duress']) assert.equal(scriptStatus(db.named(n)), 'full', n);
  assert.deepEqual(scriptByName('Seize Test', db.named('Seize Test')).spell[0].do, [{ handPick: { cards: { non: ['land'] }, min: 1, max: 1 }, to: 'target' }, { loseLife: 2, to: 'you' }]);
  assert.deepEqual(scriptByName('Inquire Test', db.named('Inquire Test')).spell[0].do[0].handPick.cards, { non: ['land'], mvLe: 3 });
  assert.deepEqual(scriptByName('Duress', db.named('Duress')).spell[0].do[0].handPick.cards, { non: ['creature', 'land'] });
  const peek = scriptByName('Peek Test', db.named('Peek Test')).spell[0];
  assert.deepEqual([peek.target, peek.do[0].handPick], ['opponent', { cards: { types: ['artifact', 'creature'] }, min: 0, max: 1, look: true }]);
  assert.equal(scriptByName('Kite Test', db.named('Kite Test')).triggers[0].do[0].handPick.then, 'exileUntil');
});

test('Duress: the caster sees the whole hand, can pick only what fits, and the opponent discards it', () => {
  const { g, a, b } = playing(3);
  const c = g.players[2];
  lands(g, a.id, 'Swamp');
  const [shock, bears] = handOf(g, b.id, 'Shock', 'Grizzly Bears', 'Mountain');
  cast(g, a.id, 'Duress', { targets: [b.id] });
  resolveAll(g);
  const ch = choiceOf(g, a.id);
  assert.ok(ch, 'the caster chooses');
  assert.deepEqual(ch.options.map((o) => [o.label, !!o.disabled]), [['Shock', false], ['Grizzly Bears', true], ['Mountain', true]], 'the creature and the land show, greyed');
  assert.equal(g.stateFor(b.id).choice.options, undefined, 'the opponent sees only that a choice is being made');
  assert.deepEqual(g.stateFor(c.id).peek?.uids, zone(g, b.id, 'hand'), 'a revealed hand: the third player sees it too');
  assert.ok(g.stateFor(c.id).objects[bears].card, 'and its cards are visible to them');
  throwsGame(() => g.act(a.id, { type: 'choose', id: ch.id, values: [bears] }), /options/);
  g.act(a.id, { type: 'choose', id: ch.id, values: [shock] });
  assert.deepEqual(names(g, b.id, 'graveyard'), ['Shock']);
  assert.deepEqual(names(g, b.id, 'hand'), ['Grizzly Bears', 'Mountain']);
  assert.equal(g.zones.stack.length, 0);
  assert.ok(g.events.some((e) => e.type === 'revealHand' && /Shock, Grizzly Bears, Mountain/.test(e.text)), 'the reveal is logged with the cards');
});

test('Thoughtseize: nothing fits, nothing to choose, and the rest of the spell still happens', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Swamp');
  handOf(g, b.id, 'Mountain', 'Swamp');
  const life = g.playerById(a.id).life;
  cast(g, a.id, 'Seize Test', { targets: [b.id] });
  resolveAll(g);
  assert.equal(choiceOf(g, a.id), undefined);
  assert.equal(g.zones.stack.length, 0);
  assert.equal(g.playerById(a.id).life, life - 2);
  assert.deepEqual(names(g, b.id, 'hand'), ['Mountain', 'Swamp']);
});

test('Inquisition: mana value limits the pick; a bot caster picks a card that fits', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Swamp');
  const [elves, , bears] = handOf(g, b.id, 'Llanowar Elves', 'Kite Test', 'Grizzly Bears');
  cast(g, a.id, 'Inquire Test', { targets: [b.id] });
  resolveAll(g);
  const ch = choiceOf(g, a.id);
  assert.deepEqual(ch.options.filter((o) => !o.disabled).map((o) => o.value), [elves, zone(g, b.id, 'hand')[1], bears], 'all three cost 3 or less');
  g.playerById(a.id).bot = true;
  const d = decide(g, a.id, () => 0.5);
  assert.equal(d.type, 'choose');
  assert.equal(d.values.length, 1);
  assert.ok(!ch.options.find((o) => o.value === d.values[0]).disabled);
});

test('a look at a hand: only the caster sees it, and "you may" lets them choose nothing', () => {
  const { g, a, b } = playing(3);
  const c = g.players[2];
  lands(g, a.id, 'Swamp', 'Swamp');
  const [bears] = handOf(g, b.id, 'Grizzly Bears', 'Shock');
  cast(g, a.id, 'Peek Test', { targets: [b.id] });
  resolveAll(g);
  const ch = choiceOf(g, a.id);
  assert.equal(ch.min, 0);
  assert.equal(g.stateFor(c.id).peek, null, 'nobody else gets a look');
  assert.ok(!g.stateFor(c.id).objects[bears]?.card);
  assert.ok(!g.events.some((e) => e.type === 'revealHand'), 'no card names in the log');
  g.act(a.id, { type: 'choose', id: ch.id, values: [] });
  assert.deepEqual(names(g, b.id, 'hand'), ['Grizzly Bears', 'Shock']);
  assert.equal(g.zones.stack.length, 0);
});

test('Kitesail Freebooter: the card is exiled until the creature leaves, then goes back to its owner\'s hand', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Swamp', 'Swamp');
  const [shock] = handOf(g, b.id, 'Shock', 'Grizzly Bears');
  const kite = cast(g, a.id, 'Kite Test');
  resolveAll(g); // the creature resolves, its trigger asks for a target
  if (choiceOf(g, a.id)?.kind === 'trigger') T.choose(g, a.id, [b.id]);
  resolveAll(g);
  const ch = choiceOf(g, a.id);
  assert.ok(ch, 'the controller chooses');
  g.act(a.id, { type: 'choose', id: ch.id, values: [shock] });
  assert.deepEqual(g.zones.exile.map((u) => g.cardName(obj(g, u))), ['Shock']);
  const freebooter = g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === 'Kite Test');
  assert.ok(freebooter && kite);
  g.act(a.id, { type: 'move', uid: freebooter, to: 'graveyard' });
  assert.equal(g.zones.exile.length, 0);
  assert.deepEqual(names(g, b.id, 'hand').sort(), ['Grizzly Bears', 'Shock']);
});

test('by hand: a card the engine can\'t run gets a reveal-and-choose button that exiles what you pick', () => {
  const card = db.named('Odd Test');
  assert.equal(scriptInfo(card).status, 'manual');
  const acts = handActions(card, scriptInfo(card));
  const i = acts.findIndex((x) => x.kind === 'handPick');
  assert.equal(acts[i].label, "Reveal a player's hand and choose a nonland card to exile…");
  const { g, a, b } = playing(3);
  const c = g.players[2];
  const odd = put(g, a.id, 'Odd Test'); // on the table for the test; normally used from the stack
  const [bears] = handOf(g, b.id, 'Grizzly Bears', 'Swamp');
  g.act(a.id, { type: 'byHand', uid: odd, i, kind: 'handPick', pid: b.id });
  assert.deepEqual(g.stateFor(c.id).peek?.uids, zone(g, b.id, 'hand'), 'the others see the revealed hand');
  const ch = choiceOf(g, a.id);
  assert.deepEqual(ch.options.map((o) => !!o.disabled), [false, true]);
  g.act(a.id, { type: 'choose', id: ch.id, values: [bears] });
  assert.deepEqual(g.zones.exile.map((u) => g.cardName(obj(g, u))), ['Grizzly Bears']);
  assert.deepEqual(names(g, b.id, 'hand'), ['Swamp']);
});
