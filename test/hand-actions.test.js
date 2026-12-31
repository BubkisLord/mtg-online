// By-hand buttons for unscripted cards (server/cards/hand-actions.js, sandbox byHand): Azog's amass
// with a chosen amount, tokens, counters, life and damage read from the card's own text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { decide } from '../server/game/bot.js';
import { handActions } from '../server/cards/hand-actions.js';
import { scriptInfo } from '../server/cards/status.js';

const EXTRA = [
  // "your fourth spell each turn" is a trigger the drafter does not read, so these stay by hand
  ['Azog, Test Ruin', '{3}{B}{R}', 'Legendary Creature — Orc Warrior', 'When Azog enters, destroy up to one other target creature. Its controller amasses Goblins X, where X is that creature\'s power. If you controlled that creature, draw a card. (To amass Goblins X, that player puts X +1/+1 counters on an Army they control. It\'s also a Goblin. If they don\'t control an Army, they create a 0/0 black Goblin Army creature token first.)', '5/5'],
  ['Test Rogue Maker', '{2}{U}', 'Creature — Human Rogue', 'Whenever you cast your fourth spell each turn, create two 1/1 colorless Thopter artifact creature tokens with flying, then shuffle a card from your graveyard into your library.', '2/2'],
  ['Test Siege Cannon', '{3}{R}', 'Artifact', 'Whenever you cast your fourth spell each turn, Test Siege Cannon deals 2 damage to any target and you gain life equal to that creature\'s toughness.'],
  ['Test Remover', '{2}{B}', 'Creature — Human Assassin', 'Whenever you cast your fourth spell each turn, destroy target creature an opponent controls.', '2/2'],
  ['Test Trickster', '{2}{U}', 'Creature — Human Wizard', 'Whenever you cast your fourth spell each turn, return target nonland permanent to its owner\'s hand. Then goad each creature your opponents control.', '1/3'],
  ['Test Rallier', '{2}{G}', 'Creature — Elf Warrior', 'Whenever you cast your fourth spell each turn, creatures you control get +1/+1 and gain trample until end of turn. Proliferate.', '2/2'],
  ['Test Pumper', '{R}', 'Land', '{X}: Target creature gets +X/+0 until end of turn. Activate only if you control exactly three Mountains.'],
  // an extra cost keeps this one by hand (the plain "{1}{B}: Return this card …" is automated now)
  ['Test Raiser', '{B}', 'Creature — Skeleton', '{1}{B}, Exile a card from a graveyard: Return this card from your graveyard to the battlefield tapped.', '1/1'],
  ['Test Necro', '{3}{B}', 'Creature — Human Cleric', 'Whenever you cast your fourth spell each turn, return target creature card from your graveyard to your hand and each opponent sacrifices a creature.', '2/3'],
  ['Test Looter', '{1}{U}', 'Creature — Merfolk Rogue', 'Whenever you cast your fourth spell each turn, draw X cards, where X is the number of Elves you control, then discard two cards.', '1/2'],
  ['Test Bomber', '{4}{R}', 'Creature — Dragon', 'Whenever you cast your fourth spell each turn, Test Bomber deals 4 damage divided as you choose among any number of targets. Then sacrifice a creature.', '4/4'],
  ['Test Taxer', '{1}{B}', 'Creature — Human Rogue', 'Whenever you cast your fourth spell each turn, target opponent discards two cards.', '2/1'],
  ['Test Grower', '{1}{G}', 'Creature — Elf', 'Whenever you cast your fourth spell each turn, put a +1/+1 counter on target creature you control and each opponent loses 1 life.', '1/1'],
];
const db = dbWith(EXTRA);
const T = table({ 'Azog, Test Ruin': 4, 'Test Rogue Maker': 4, 'Test Siege Cannon': 4, 'Test Grower': 4, 'Test Remover': 2, 'Test Trickster': 2, 'Test Rallier': 2, 'Test Pumper': 2, 'Test Raiser': 2, 'Test Necro': 2, 'Test Looter': 2, 'Test Bomber': 2, 'Test Taxer': 2, 'Grizzly Bears': 4, Swamp: 20, Mountain: 20 }, db);
const { playing, put, obj, tokens, throwsGame, zone, choiceOf } = T;
const acts = (name) => handActions(db.named(name), scriptInfo(db.named(name)));
const index = (name, kind) => acts(name).findIndex((a) => a.kind === kind);

test('the buttons read from an unscripted card\'s text', () => {
  assert.deepEqual(acts('Azog, Test Ruin').map((a) => a.label), ['Destroy another creature…', 'Amass Goblins…'], 'destroy, then amass with the amount left to the player');
  assert.equal(acts('Azog, Test Ruin')[1].who, 'choose', '"its controller amasses": the player says whose Army');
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
  const azog = put(g, a.id, 'Azog, Test Ruin');
  const i = index('Azog, Test Ruin', 'amass');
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
  assert.match(g.events.at(-1).text, /by hand for Azog, Test Ruin: .*amassed Goblins 4/);
  assert.equal(g.events.at(-1).manual, true);
});

test('only the card\'s controller, only what the text says', () => {
  const { g, a, b } = playing();
  const azog = put(g, a.id, 'Azog, Test Ruin');
  const i = index('Azog, Test Ruin', 'amass');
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
  const azog = put(g, a.id, 'Azog, Test Ruin');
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
  const azog = put(g, a.id, 'Azog, Test Ruin');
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
  assert.match(g.events.at(-1).text, /by hand for Azog, Test Ruin: destroyed Grizzly Bears/);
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
  assert.deepEqual(obj(g, theirs2).goadedBy, [a.id], 'goad: each of their creatures');
  assert.equal(obj(g, mine).goadedBy, undefined, 'not your own');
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

test('third round: draw X, discard, sacrifice, back from a graveyard and divided damage', () => {
  const { g, a, b } = playing();
  assert.deepEqual(acts('Test Looter').map((x) => x.label), ['Draw X cards…', 'Discard two cards']);
  assert.deepEqual(acts('Test Necro').map((x) => x.label), ['Return a creature card from your graveyard to your hand…', 'Each opponent sacrifices a creature (they choose)']);
  assert.deepEqual(acts('Test Bomber').map((x) => x.label), ['4 damage divided among any targets…', 'Sacrifice a creature…']);
  assert.deepEqual(acts('Test Raiser').map((x) => [x.kind, x.self, x.tapped]), [['fromGraveyard', true, true]]);

  const looter = put(g, a.id, 'Test Looter');
  const hand = () => zone(g, a.id, 'hand');
  const before = hand().length;
  g.act(a.id, { type: 'byHand', uid: looter, i: 0, kind: 'draw', n: 3 });
  assert.equal(hand().length, before + 3);
  const two = hand().filter((u) => !['Test Bomber', 'Test Necro', 'Grizzly Bears'].some((n) => obj(g, u).card === db.named(n).id)).slice(0, 2); // not the cards played below
  throwsGame(() => g.act(a.id, { type: 'byHand', uid: looter, i: 1, kind: 'discard', cards: two.slice(0, 1) }), /2 cards/);
  g.act(a.id, { type: 'byHand', uid: looter, i: 1, kind: 'discard', cards: two });
  assert.ok(two.every((u) => !hand().includes(u)));
  assert.match(g.events.at(-1).text, new RegExp(`by hand for Test Looter: ${a.name} discarded`));

  const bomber = put(g, a.id, 'Test Bomber');
  const theirs = put(g, b.id, 'Grizzly Bears');
  const life = b.life;
  throwsGame(() => g.act(a.id, { type: 'byHand', uid: bomber, i: 0, kind: 'divided', split: [{ t: theirs, n: 2 }, { t: b.id, n: 1 }] }), /exactly 4/);
  throwsGame(() => g.act(a.id, { type: 'byHand', uid: bomber, i: 0, kind: 'divided', split: [{ t: theirs, n: 2 }, { t: theirs, n: 2 }] }), /once/);
  g.act(a.id, { type: 'byHand', uid: bomber, i: 0, kind: 'divided', split: [{ t: theirs, n: 2 }, { t: b.id, n: 2 }] });
  assert.equal(obj(g, theirs), undefined, '2 damage kills the Bears');
  assert.equal(b.life, life - 2);

  const bears = put(g, a.id, 'Grizzly Bears');
  const theirs2 = put(g, b.id, 'Grizzly Bears');
  throwsGame(() => g.act(a.id, { type: 'byHand', uid: bomber, i: 1, kind: 'sacrifice', targets: [theirs2] }), /you control/);
  g.act(a.id, { type: 'byHand', uid: bomber, i: 1, kind: 'sacrifice', targets: [bears] });
  assert.equal(obj(g, bears), undefined);
  const dead = zone(g, a.id, 'graveyard').find((u) => obj(g, u).card === db.named('Grizzly Bears').id);
  assert.ok(dead, 'the sacrificed Bears are in the graveyard');

  const necro = put(g, a.id, 'Test Necro');
  throwsGame(() => g.act(a.id, { type: 'byHand', uid: necro, i: 0, kind: 'fromGraveyard', targets: [zone(g, b.id, 'graveyard')[0]] }), /your graveyard/);
  g.act(a.id, { type: 'byHand', uid: necro, i: 0, kind: 'fromGraveyard', targets: [dead] });
  assert.ok(hand().some((u) => obj(g, u).card === db.named('Grizzly Bears').id), 'the Bears are back in hand');
  const theirs3 = put(g, b.id, 'Grizzly Bears');
  g.act(a.id, { type: 'byHand', uid: necro, i: 1, kind: 'sacrifice' });
  assert.ok(obj(g, theirs2) && obj(g, theirs3), 'their creatures stay until they choose');
  const c = choiceOf(g, b.id);
  assert.deepEqual([c.kind, c.min, c.max, c.options.map((x) => x.value).sort()], ['byHand', 1, 1, [theirs2, theirs3].sort()]);
  assert.equal(g.stateFor(a.id).choice.options, undefined, 'the other player sees only who is choosing');
  throwsGame(() => g.act(a.id, { type: 'choose', id: c.id, values: [theirs2] }), /not yours/);
  g.act(b.id, { type: 'choose', id: c.id, values: [theirs3] });
  assert.equal(obj(g, theirs3), undefined);
  assert.ok(obj(g, theirs2));
  assert.match(g.events.at(-1).text, new RegExp(`${b.name} sacrificed Grizzly Bears for Test Necro`));
  g.act(a.id, { type: 'byHand', uid: necro, i: 1, kind: 'sacrifice' });
  assert.equal(obj(g, theirs2), undefined, 'only one left: it goes without a prompt');
  assert.equal(choiceOf(g, b.id), undefined);

  // Reassembling-Skeleton style: the button is on the card in the graveyard
  const raiser = put(g, a.id, 'Test Raiser');
  throwsGame(() => g.act(a.id, { type: 'byHand', uid: raiser, i: 0, kind: 'fromGraveyard' }), /not in your graveyard/);
  g.act(a.id, { type: 'move', uid: raiser, to: 'graveyard' });
  const inYard = zone(g, a.id, 'graveyard').find((u) => obj(g, u).card === db.named('Test Raiser').id);
  throwsGame(() => g.act(b.id, { type: 'byHand', uid: inYard, i: 0, kind: 'fromGraveyard' }), /not your card/);
  g.act(a.id, { type: 'byHand', uid: inYard, i: 0, kind: 'fromGraveyard' });
  const back = g.zones.battlefield.map((u) => obj(g, u)).find((o) => o.card === db.named('Test Raiser').id);
  assert.ok(back?.tapped, 'back on the battlefield tapped');
});

test('third round on the table: the discard asks which cards, the graveyard card has its button', async () => {
  const { byHandActions, objectActions } = await import('../public/table/actions.js');
  const { g, a } = playing();
  const looter = put(g, a.id, 'Test Looter');
  let state = g.stateFor(a.id);
  const sent = [];
  let asked;
  const ui = { pickList: async (_t, opts, o) => { asked = o; return opts.slice(0, 2).map((x) => x.value); } };
  const items = byHandActions({ state, me: a.id, ui, send: (x) => sent.push(x) }, looter, state.cards[state.objects[looter].card]);
  await items[1].run();
  assert.deepEqual([asked.min, asked.max], [2, 2]);
  assert.equal(sent[0].cards.length, 2);
  g.act(a.id, sent[0]);

  const raiser = put(g, a.id, 'Test Raiser');
  g.act(a.id, { type: 'move', uid: raiser, to: 'graveyard' });
  state = g.stateFor(a.id);
  const inYard = zone(g, a.id, 'graveyard').find((u) => obj(g, u).card === db.named('Test Raiser').id);
  const card = state.cards[state.objects[inYard].card];
  assert.deepEqual(byHandActions({ state, me: a.id, ui, send: () => {} }, inYard, card).length, 0, 'not offered as if it were in play');
  assert.deepEqual(byHandActions({ state, me: a.id, ui, send: () => {} }, inYard, card, { graveyard: true }).map((x) => x.label), ['Return ~ from your graveyard to the battlefield tapped (by hand)']);
  if (objectActions) {
    const all = objectActions({ state, me: a.id, ui, send: () => {} }, inYard);
    assert.ok(all.some((x) => /Return ~ from your graveyard/.test(x.label)), 'in the graveyard card\'s menu');
  }
});

test('another player discards: they get a prompt with their own hand, the caster sees no cards', () => {
  const { g, a, b } = playing();
  const taxer = put(g, a.id, 'Test Taxer');
  assert.deepEqual(acts('Test Taxer').map((x) => x.label), ['A player discards two cards (they choose)…']);
  throwsGame(() => g.act(a.id, { type: 'byHand', uid: taxer, i: 0, kind: 'discard' }));
  const hand = [...zone(g, b.id, 'hand')];
  g.act(a.id, { type: 'byHand', uid: taxer, i: 0, kind: 'discard', pid: b.id });
  const c = choiceOf(g, b.id);
  assert.deepEqual([c.min, c.max, c.options.length], [2, 2, hand.length]);
  assert.equal(g.stateFor(a.id).choice.options, undefined);
  throwsGame(() => g.act(b.id, { type: 'choose', id: c.id, values: hand.slice(0, 1) }), /Choose 2/);
  g.act(b.id, { type: 'choose', id: c.id, values: hand.slice(0, 2) });
  assert.deepEqual(zone(g, b.id, 'hand'), hand.slice(2));
  assert.ok(hand.slice(0, 2).every((u) => !zone(g, b.id, 'hand').includes(u)));
  assert.match(g.events.at(-1).text, new RegExp(`${b.name} discarded .* for Test Taxer`));
});

test('goad: the goaded creature attacks each combat, at someone other than the goader, until the goader\'s next turn', () => {
  const { g, a, b, c } = playing(3);
  const trickster = put(g, a.id, 'Test Trickster');
  const bears = put(g, b.id, 'Grizzly Bears');
  g.act(a.id, { type: 'byHand', uid: trickster, i: index('Test Trickster', 'goad'), kind: 'goad' });
  assert.deepEqual(obj(g, bears).goadedBy, [a.id]);
  assert.ok(g.stateFor(c.id).objects[bears].goadedBy, 'everyone sees it is goaded');
  endTurn(g, a.id);
  assert.equal(g.turn.active, b.id);
  g.act(b.id, { type: 'nextStep', to: 'attackers' });
  throwsGame(() => g.act(b.id, { type: 'declareAttackers' }), /goaded: it must attack/);
  assert.deepEqual(decide(g, b.id, () => 0.5), { type: 'attack', uid: bears, target: c.id }, 'a bot attacks with it, not at the goader');
  g.act(b.id, { type: 'attack', uid: bears, target: a.id });
  throwsGame(() => g.act(b.id, { type: 'declareAttackers' }), new RegExp(`must attack ${c.name} instead`));
  g.act(b.id, { type: 'attack', uid: bears, target: c.id });
  g.act(b.id, { type: 'declareAttackers' });
  assert.equal(g.turn.step, 'blockers');
  endTurn(g, b.id);
  endTurn(g, c.id);
  assert.equal(g.turn.active, a.id);
  assert.equal(obj(g, bears).goadedBy, undefined, 'it ends as the goader\'s next turn begins');
});

test('goad with only the goader to attack: it attacks the goader; a tapped goaded creature need not', () => {
  const { g, a, b } = playing();
  const trickster = put(g, a.id, 'Test Trickster');
  const bears = put(g, b.id, 'Grizzly Bears');
  const bears2 = put(g, b.id, 'Grizzly Bears');
  g.act(a.id, { type: 'byHand', uid: trickster, i: index('Test Trickster', 'goad'), kind: 'goad' });
  endTurn(g, a.id);
  g.act(b.id, { type: 'nextStep', to: 'attackers' });
  obj(g, bears2).tapped = true;
  throwsGame(() => g.act(b.id, { type: 'declareAttackers' }), /Grizzly Bears is goaded/);
  g.act(b.id, { type: 'attack', uid: bears, target: a.id });
  g.act(b.id, { type: 'declareAttackers' });
  assert.equal(g.turn.step, 'blockers');
});
