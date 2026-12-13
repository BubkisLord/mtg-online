// By-hand buttons for unscripted cards (server/cards/hand-actions.js, sandbox byHand): Azog's amass
// with a chosen amount, tokens, counters, life and damage read from the card's own text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { handActions } from '../server/cards/hand-actions.js';
import { scriptInfo } from '../server/cards/status.js';

const EXTRA = [
  ['Azog, Moria\'s Ruin', '{3}{B}{R}', 'Legendary Creature — Orc Warrior', 'When Azog enters, destroy up to one other target creature. Its controller amasses Goblins X, where X is that creature\'s power. If you controlled that creature, draw a card. (To amass Goblins X, that player puts X +1/+1 counters on an Army they control. It\'s also a Goblin. If they don\'t control an Army, they create a 0/0 black Goblin Army creature token first.)', '5/5'],
  ['Test Rogue Maker', '{2}{U}', 'Creature — Human Rogue', 'Whenever you cast your second spell each turn, create two 1/1 colorless Thopter artifact creature tokens with flying, then shuffle a card from your graveyard into your library.', '2/2'],
  ['Test Siege Cannon', '{3}{R}', 'Artifact', 'Whenever a creature you control leaves the battlefield, if it had counters on it, Test Siege Cannon deals 2 damage to any target and you gain life equal to that creature\'s toughness.'],
  ['Test Remover', '{2}{B}', 'Creature — Human Assassin', 'Whenever you cast your second spell each turn, destroy target creature an opponent controls.', '2/2'],
  ['Test Trickster', '{2}{U}', 'Creature — Human Wizard', 'Whenever you cast your second spell each turn, return target nonland permanent to its owner\'s hand. Then goad each creature your opponents control.', '1/3'],
  ['Test Rallier', '{2}{G}', 'Creature — Elf Warrior', 'Whenever you cast your second spell each turn, creatures you control get +1/+1 and gain trample until end of turn. Proliferate.', '2/2'],
  ['Test Pumper', '{R}', 'Land', '{X}: Target creature gets +X/+0 until end of turn. Activate only if you control exactly three Mountains.'],
  ['Test Grower', '{1}{G}', 'Creature — Elf', 'Whenever another Elf you control dies during your turn, put a +1/+1 counter on target creature you control and each opponent loses 1 life.', '1/1'],
];
const db = dbWith(EXTRA);
const T = table({ 'Azog, Moria\'s Ruin': 4, 'Test Rogue Maker': 4, 'Test Siege Cannon': 4, 'Test Grower': 4, 'Test Remover': 2, 'Test Trickster': 2, 'Test Rallier': 2, 'Test Pumper': 2, 'Grizzly Bears': 4, Swamp: 20, Mountain: 20 }, db);
const { playing, put, obj, tokens, throwsGame } = T;
const acts = (name) => handActions(db.named(name), scriptInfo(db.named(name)));
const index = (name, kind) => acts(name).findIndex((a) => a.kind === kind);

test('the buttons read from an unscripted card\'s text', () => {
  assert.deepEqual(acts('Azog, Moria\'s Ruin').map((a) => a.label), ['Destroy another creature…', 'Amass Goblins…'], 'destroy, then amass with the amount left to the player');
  assert.equal(acts('Azog, Moria\'s Ruin')[1].who, 'choose', '"its controller amasses": the player says whose Army');
  const thopters = acts('Test Rogue Maker').find((a) => a.kind === 'token');
  assert.equal(thopters.label, 'Create two 1/1 Thopter tokens with flying');
  assert.deepEqual([thopters.n, thopters.spec.keywords, thopters.spec.types], [2, ['flying'], 'Token Artifact Creature — Thopter']);
  assert.deepEqual(acts('Test Siege Cannon').map((a) => [a.kind, a.n, a.to || a.who]), [['damage', 2, 'pick'], ['life', null, 'you']]);
  assert.deepEqual(acts('Test Grower').map((a) => a.label), ['A +1/+1 counter on a creature you control…', 'Each opponent loses 1 life']);
  assert.deepEqual(handActions(db.named('Grizzly Bears'), scriptInfo(db.named('Grizzly Bears'))), [], 'nothing for a card the engine runs');
  assert.ok(scriptInfo(db.named('Test Grower')).byHand.every((a) => !a.spec), 'the client gets labels, not token specs');
});

test('Azog: amass Goblins by hand, a chosen amount, for its controller or another player', () => {
  const { g, a, b } = playing();
  const azog = put(g, a.id, 'Azog, Moria\'s Ruin');
  const i = index('Azog, Moria\'s Ruin', 'amass');
  throwsGame(() => g.act(a.id, { type: 'byHand', uid: azog, i, kind: 'amass' }), /amount/);
  g.act(a.id, { type: 'byHand', uid: azog, i, kind: 'amass', n: 3 });
  const [army] = tokens(g, 'Goblin Army');
  assert.equal(army.controller, a.id);
  assert.equal(army.counters['+1/+1'], 3);
  g.act(a.id, { type: 'byHand', uid: azog, i, kind: 'amass', n: 2 });
  assert.equal(tokens(g, 'Goblin Army').length, 1, 'the same Army grows');
  assert.equal(army.counters['+1/+1'], 5);
  g.act(a.id, { type: 'byHand', uid: azog, i, kind: 'amass', n: 4, pid: b.id });
  assert.equal(tokens(g, 'Goblin Army').find((o) => o.controller === b.id).counters['+1/+1'], 4, 'the destroyed creature\'s controller amasses');
  assert.match(g.events.at(-1).text, /by hand for Azog, Moria's Ruin: .*amassed Goblins 4/);
  assert.equal(g.events.at(-1).manual, true);
});

test('only the card\'s controller, only what the text says', () => {
  const { g, a, b } = playing();
  const azog = put(g, a.id, 'Azog, Moria\'s Ruin');
  const i = index('Azog, Moria\'s Ruin', 'amass');
  throwsGame(() => g.act(b.id, { type: 'byHand', uid: azog, i, kind: 'amass', n: 2 }), /not your card/);
  throwsGame(() => g.act(a.id, { type: 'byHand', uid: azog, i, kind: 'token', n: 2 }), /does not say/);
  throwsGame(() => g.act(a.id, { type: 'byHand', uid: azog, i: 7, kind: 'amass', n: 2 }), /does not say/);
  throwsGame(() => g.act(a.id, { type: 'byHand', uid: azog, i, kind: 'amass', n: 500 }), /amount/);
});

test('tokens, counters, life and damage by hand', () => {
  const { g, a, b } = playing();
  const rogue = put(g, a.id, 'Test Rogue Maker');
  g.act(a.id, { type: 'byHand', uid: rogue, i: index('Test Rogue Maker', 'token'), kind: 'token' });
  const thopters = tokens(g, 'Thopter');
  assert.equal(thopters.length, 2);
  assert.ok(thopters.every((o) => o.controller === a.id && o.token.keywords.includes('flying')));

  const grower = put(g, a.id, 'Test Grower');
  const bears = put(g, a.id, 'Grizzly Bears');
  throwsGame(() => g.act(a.id, { type: 'byHand', uid: grower, i: 0, kind: 'counters' }), /one target/);
  g.act(a.id, { type: 'byHand', uid: grower, i: 0, kind: 'counters', targets: [bears] });
  assert.equal(obj(g, bears).counters['+1/+1'], 1);
  const before = b.life;
  g.act(a.id, { type: 'byHand', uid: grower, i: 1, kind: 'life' });
  assert.equal(b.life, before - 1);

  const cannon = put(g, a.id, 'Test Siege Cannon');
  const theirs = put(g, b.id, 'Grizzly Bears');
  g.act(a.id, { type: 'byHand', uid: cannon, i: 0, kind: 'damage', targets: [theirs] });
  assert.equal(obj(g, theirs), undefined, 'lethal damage: the Bears die once the action is done');
  g.act(a.id, { type: 'byHand', uid: cannon, i: 0, kind: 'damage', targets: [b.id] });
  assert.equal(b.life, before - 3);
  const mine = a.life;
  g.act(a.id, { type: 'byHand', uid: cannon, i: 1, kind: 'life', n: 4 });
  assert.equal(a.life, mine + 4);
});

test('the table\'s buttons: Azog asks how many and whose Army, then sends one byHand action', async () => {
  const { byHandActions } = await import('../public/table/actions.js');
  const { g, a, b } = playing();
  const azog = put(g, a.id, 'Azog, Moria\'s Ruin');
  const state = g.stateFor(a.id);
  const card = state.cards[state.objects[azog].card];
  const sent = [];
  const ui = { form: async () => ({ n: '3' }), choose: async (_t, opts) => opts.find((o) => o.value === b.id).value, pickTarget: () => {} };
  const items = byHandActions({ state, me: a.id, ui, send: (x) => sent.push(x) }, azog, card);
  assert.deepEqual(items.map((x) => x.label), ['Destroy another creature… (by hand)', 'Amass Goblins… (by hand)']);
  await items[1].run();
  assert.deepEqual(sent, [{ type: 'byHand', uid: azog, i: 1, kind: 'amass', n: 3, pid: b.id }]);
  g.act(a.id, sent[0]);
  assert.equal(tokens(g, 'Goblin Army')[0].controller, b.id);
});

test('Azog\'s destroy and amass, both by hand: a click picks the creature, Azog itself can\'t be picked', async () => {
  const { byHandActions } = await import('../public/table/actions.js');
  const { g, a, b } = playing();
  const azog = put(g, a.id, 'Azog, Moria\'s Ruin');
  const bears = put(g, b.id, 'Grizzly Bears');
  const state = g.stateFor(a.id);
  const sent = [];
  let clicked = [];
  const ui = { pickTarget: (_p, filter, cb) => { clicked = [azog, bears].map((u) => filter(u)); cb(bears); } };
  const [destroy] = byHandActions({ state, me: a.id, ui, send: (x) => sent.push(x) }, azog, state.cards[state.objects[azog].card]);
  await destroy.run();
  assert.deepEqual(clicked, [false, true], '"another creature": not Azog');
  assert.deepEqual(sent, [{ type: 'byHand', uid: azog, i: 0, kind: 'destroy', targets: [bears] }]);
  throwsGame(() => g.act(a.id, { ...sent[0], targets: [azog] }), /another creature/);
  g.act(a.id, sent[0]);
  assert.equal(obj(g, bears), undefined);
  assert.match(g.events.at(-1).text, /by hand for Azog, Moria's Ruin: destroyed Grizzly Bears/);
});

test('destroy, bounce, goad, pumps and proliferate by hand', () => {
  const { g, a, b } = playing();
  const remover = put(g, a.id, 'Test Remover');
  const mine = put(g, a.id, 'Grizzly Bears');
  const theirs = put(g, b.id, 'Grizzly Bears');
  assert.deepEqual(acts('Test Remover').map((x) => x.label), ['Destroy a creature an opponent controls…']);
  throwsGame(() => g.act(a.id, { type: 'byHand', uid: remover, i: 0, kind: 'destroy', targets: [mine] }), /creature an opponent controls/);
  g.act(a.id, { type: 'byHand', uid: remover, i: 0, kind: 'destroy', targets: [theirs] });
  assert.equal(obj(g, theirs), undefined);

  const trickster = put(g, a.id, 'Test Trickster');
  assert.deepEqual(acts('Test Trickster').map((x) => x.kind), ['bounce', 'goad']);
  const theirs2 = put(g, b.id, 'Grizzly Bears');
  const theirs3 = put(g, b.id, 'Grizzly Bears');
  g.act(a.id, { type: 'byHand', uid: trickster, i: 1, kind: 'goad' });
  assert.equal(obj(g, theirs2).note, `Goaded by ${a.name}`, 'goad: a note on each of their creatures');
  assert.ok(!obj(g, mine).note, 'not on your own');
  g.act(a.id, { type: 'byHand', uid: trickster, i: 0, kind: 'bounce', targets: [theirs3] });
  assert.ok(!g.zones.battlefield.includes(theirs3));
  assert.match(g.events.at(-1).text, /Grizzly Bears returned to .*'s hand/);

  const rallier = put(g, a.id, 'Test Rallier');
  assert.deepEqual(acts('Test Rallier').map((x) => x.label), ['Creatures you control get +1/+1 and trample this turn', 'Proliferate…']);
  g.act(a.id, { type: 'byHand', uid: rallier, i: 0, kind: 'pump' });
  assert.deepEqual(obj(g, mine).temp.pump, [[1, 1]]);
  assert.ok(obj(g, mine).temp.keywords.includes('trample'));
  assert.equal(obj(g, theirs2).temp.pump, undefined, 'only yours');

  g.act(a.id, { type: 'byHand', uid: remover, i: 0, kind: 'destroy', targets: [theirs2] });
  g.act(a.id, { type: 'counter', uid: mine, kind: '+1/+1', delta: 1 });
  b.poison = 2;
  g.act(a.id, { type: 'byHand', uid: rallier, i: 1, kind: 'proliferate', targets: [mine, b.id] });
  assert.equal(obj(g, mine).counters['+1/+1'], 2);
  assert.equal(b.poison, 3);

  const pumper = put(g, a.id, 'Test Pumper');
  const pump = acts('Test Pumper')[0];
  assert.deepEqual([pump.kind, pump.pt, pump.n], ['pump', ['X', 0], null]);
  throwsGame(() => g.act(a.id, { type: 'byHand', uid: pumper, i: 0, kind: 'pump', targets: [mine] }), /amount/);
  g.act(a.id, { type: 'byHand', uid: pumper, i: 0, kind: 'pump', n: 4, targets: [mine] });
  assert.deepEqual(obj(g, mine).temp.pump.at(-1), [4, 0]);
});
