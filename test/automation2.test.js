// Card automation, fourth round: edicts, "its controller" riders, reanimation, dies-return,
// event players ("defending player", "that player"), conditional statics ("as long as"), "can't
// block", anthems for creatures with a keyword, and discarding several chosen cards.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { draftScript } from '../server/cards/drafter.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { cantAttack } from '../server/game/combat.js';

const EXTRA = [
  ['Edict Test', '{1}{B}', 'Sorcery', 'Each opponent sacrifices a creature of their choice.'],
  ['Beast Within', '{2}{G}', 'Instant', 'Destroy target permanent. Its controller creates a 3/3 green Beast creature token.'],
  ['Rend Test', '{1}{B}', 'Instant', 'Destroy target creature. Its controller loses 2 life.'],
  ['Zombify', '{3}{B}', 'Sorcery', 'Return target creature card from your graveyard to the battlefield.'],
  ['Return Test', '{1}{B}', 'Creature — Spirit', "When this creature dies, return it to its owner's hand.", '1/1'],
  ['Raider Test', '{1}{R}', 'Creature — Human Pirate', 'Whenever this creature attacks, defending player loses 1 life.', '2/2'],
  ['Ravager Test', '{2}{B}', 'Creature — Rat', 'Whenever this creature deals combat damage to a player, that player discards a card.', '2/2'],
  ['Wall Test', '{2}{R}', 'Creature — Ogre', "This creature can't block.", '3/3'],
  ['Turn Knight', '{1}{W}', 'Creature — Human Knight', "As long as it's your turn, this creature has first strike.", '2/2'],
  ['Smith Test', '{1}{R}', 'Creature — Dwarf', 'This creature gets +1/+1 and has trample as long as you control an artifact.', '2/2'],
  ['Sky Captain', '{2}{W}', 'Creature — Bird', 'Flying\nCreatures you control with flying get +1/+1.', '1/1', ['Flying']],
  ['Faithless Looting', '{R}', 'Sorcery', 'Draw two cards, then discard two cards.\nFlashback {2}{R} (You may cast this card from your graveyard for its flashback cost. Then exile it.)', null, ['Flashback']],
  ['Claustrophobia', '{1}{U}{U}', 'Enchantment — Aura', "Enchant creature\nWhen this Aura enters, tap enchanted creature.\nEnchanted creature doesn't untap during its controller's untap step."],
  ['Holy Strength', '{W}', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +1/+2.'],
  ['Ball Lightning', '{R}{R}{R}', 'Creature — Elemental', 'Trample, haste\nAt the beginning of the end step, sacrifice Ball Lightning.', '6/1', ['Trample', 'Haste']],
];
const db = dbWith(EXTRA);
const NAMES = [...EXTRA.map((c) => c[0]), 'Grizzly Bears', 'Serra Angel', 'Ornithopter', 'Hill Giant', 'Pacifism', 'Lightning Bolt'];
const T = table(Object.fromEntries(NAMES.map((n) => [n, 2]).concat([['Plains', 10], ['Island', 10], ['Swamp', 10], ['Mountain', 10], ['Forest', 10]])), db);
const { playing, zone, obj, toHand, put, lands, cast, resolveAll, choiceOf, choose, life, onField, tokens } = T;

function settleAll(g) {
  for (let i = 0; i < 40; i++) {
    if (g.choices.length) { const c = g.choices[0]; g.act(c.pid, { type: 'choose', id: c.id, values: c.options.slice(0, c.min || 1).map((o) => o.value) }); continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const attackWith = (g, p, uids, target) => {
  for (const u of uids) g.act(p.id, { type: 'attack', uid: u, target: target.id });
  g.act(p.id, { type: 'declareAttackers' });
  settleAll(g);
};
const cardIn = (g, pid, z, name) => zone(g, pid, z).some((u) => obj(g, u).card === T.ref(name));

test('the drafts', () => {
  const d = (name) => draftScript(db.named(name));
  assert.deepEqual(d('Edict Test').spell[0].do, [{ sacrificeEach: { filter: 'creature', n: 1, label: 'creature' }, to: 'eachOpponent' }]);
  assert.deepEqual(d('Beast Within').spell[0].do[1].to, 'targetController');
  assert.deepEqual(d('Rend Test').spell[0].do, [{ destroy: true }, { loseLife: 2, to: 'targetController' }]);
  assert.deepEqual(d('Zombify').spell[0], { target: 'card.creature.yourGraveyard', do: [{ reanimate: true }] });
  assert.deepEqual(d('Return Test').triggers[0].do, [{ returnDied: 'hand' }]);
  assert.deepEqual(d('Raider Test').triggers[0].do, [{ loseLife: 1, to: 'eventPlayer' }]);
  assert.deepEqual(d('Ravager Test').triggers[0].do, [{ discard: 1, to: 'eventPlayer' }]);
  assert.deepEqual(d('Wall Test').static, [{ grant: ['cantBlock'], filter: 'creature.self' }]);
  assert.deepEqual(d('Turn Knight').static, [{ grant: ['first strike'], filter: 'creature.self', if: { yourTurn: true } }]);
  assert.deepEqual(d('Smith Test').static.map((s) => s.if), [{ control: 'artifact.you' }, { control: 'artifact.you' }]);
  assert.deepEqual(d('Sky Captain').static, [{ anthem: [1, 1], filter: 'creature.you.flying' }]);
  assert.deepEqual(d('Ball Lightning').triggers[0], { on: 'eachEndStep', do: [{ sacrifice: 'self' }], text: 'Sacrifice Ball Lightning.' });
  // both conditions must hold (drafter-abilities.js reads the trailing "as long as")
  assert.deepEqual(draftScript({ name: 'X', type: 'Creature — Elf', layout: 'normal', text: "As long as it's your turn, this creature has first strike as long as you control an Elf." }).static, [{ grant: ['first strike'], filter: 'creature.self', if: [{ control: 'permanent.you.Elf' }, { yourTurn: true }] }]);
});

test('edict: each opponent sacrifices a creature of their choice, in turn order', () => {
  const { g, a, b, c } = playing(3);
  const bBears = put(g, b.id, 'Grizzly Bears');
  const bGiant = put(g, b.id, 'Hill Giant');
  const cBears = put(g, c.id, 'Grizzly Bears');
  put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Swamp', 'Swamp');
  cast(g, a.id, 'Edict Test');
  resolveAll(g);
  const ask = choiceOf(g, b.id);
  assert.ok(ask, 'B picks (two creatures)');
  assert.deepEqual(ask.options.map((o) => o.value).sort(), [bBears, bGiant].sort());
  choose(g, b.id, [bGiant]);
  resolveAll(g);
  assert.ok(!g.choices.length, "C's only creature goes without asking");
  assert.ok(cardIn(g, b.id, 'graveyard', 'Hill Giant'));
  assert.ok(g.zones.battlefield.includes(bBears));
  assert.ok(!g.zones.battlefield.includes(cBears));
  assert.equal(onField(g, 'Grizzly Bears').length, 2, "A's and B's Bears stay");
});

test("its controller: Beast Within's token, Rend Test's life loss", () => {
  const { g, a, b } = playing();
  const giant = put(g, b.id, 'Hill Giant');
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Swamp', 'Swamp');
  cast(g, a.id, 'Beast Within', { targets: [giant] });
  resolveAll(g);
  assert.equal(tokens(g, 'Beast').length, 1);
  assert.equal(tokens(g, 'Beast')[0].controller, b.id, 'the token is for the destroyed permanent\'s controller');
  lands(g, a.id, 'Swamp', 'Swamp');
  cast(g, a.id, 'Rend Test', { targets: [bears] });
  resolveAll(g);
  assert.equal(life(g, b), 18);
  assert.equal(life(g, a), 20);
});

test('Zombify returns a creature card; a creature that dies can return to its owner\'s hand', () => {
  const { g, a } = playing();
  const giant = toHand(g, a.id, 'Hill Giant');
  g.act(a.id, { type: 'move', uid: giant, to: 'graveyard' });
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  const target = zone(g, a.id, 'graveyard').find((u) => obj(g, u).card === T.ref('Hill Giant'));
  cast(g, a.id, 'Zombify', { targets: [target] });
  resolveAll(g);
  assert.equal(onField(g, 'Hill Giant').length, 1);
  assert.equal(obj(g, onField(g, 'Hill Giant')[0]).controller, a.id);
  const spirit = put(g, a.id, 'Return Test');
  g.act(a.id, { type: 'move', uid: spirit, to: 'graveyard' });
  settleAll(g);
  assert.ok(cardIn(g, a.id, 'hand', 'Return Test'), 'back in hand');
});

test('defending player loses life; that player discards; a creature that can\'t block', () => {
  const { g, a, b } = playing();
  const raider = put(g, a.id, 'Raider Test');
  const rat = put(g, a.id, 'Ravager Test');
  const wall = put(g, b.id, 'Wall Test');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  attackWith(g, a, [raider, rat], b);
  assert.equal(life(g, b), 19, 'the attack trigger');
  T.throwsGame(() => g.act(b.id, { type: 'block', uid: wall, attacker: rat }), /can't block/);
  const hand = zone(g, b.id, 'hand').length;
  g.act(b.id, { type: 'declareBlockers' });
  settleAll(g);
  g.act(a.id, { type: 'combatDamage' });
  settleAll(g);
  assert.equal(life(g, b), 15);
  assert.equal(zone(g, b.id, 'hand').length, hand - 1, 'the Rat made B discard');
});

test("as long as: first strike on your turn only, trample and +1/+1 with an artifact; flying creatures' anthem", () => {
  const { g, a, b } = playing();
  const knight = put(g, a.id, 'Turn Knight');
  const smith = put(g, a.id, 'Smith Test');
  assert.ok(hasKeyword(g, obj(g, knight), 'first strike'), "A's turn");
  assert.equal(characteristics(g, obj(g, smith)).power, 2);
  assert.ok(!hasKeyword(g, obj(g, smith), 'trample'));
  put(g, a.id, 'Ornithopter');
  assert.equal(characteristics(g, obj(g, smith)).power, 3);
  assert.ok(hasKeyword(g, obj(g, smith), 'trample'));
  const angel = put(g, a.id, 'Serra Angel');
  put(g, a.id, 'Sky Captain');
  assert.equal(characteristics(g, obj(g, angel)).power, 5);
  assert.equal(characteristics(g, obj(g, smith)).power, 3, 'no flying, no bonus');
  g.act(a.id, { type: 'endTurn' });
  settleAll(g);
  assert.equal(g.turn.active, b.id);
  assert.ok(!hasKeyword(g, obj(g, knight), 'first strike'), "not on B's turn");
});

test('Faithless Looting: two chosen cards are discarded; Ball Lightning goes at the end step', () => {
  const { g, a } = playing();
  const ball = put(g, a.id, 'Ball Lightning');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Faithless Looting');
  resolveAll(g);
  const ask = choiceOf(g, a.id);
  assert.ok(ask, 'pick two');
  const two = ask.options.slice(0, 2).map((o) => o.value);
  const yard = zone(g, a.id, 'graveyard').length;
  choose(g, a.id, two);
  resolveAll(g);
  assert.equal(zone(g, a.id, 'graveyard').length, yard + 3, 'two cards and the Looting');
  for (const u of two) assert.ok(!zone(g, a.id, 'hand').includes(u));
  for (let i = 0; i < 12 && g.turn.step !== 'end'; i++) { g.act(a.id, { type: 'nextStep' }); settleAll(g); if (g.turn.step === 'attackers' && g.combat && !g.combat.declared) g.act(a.id, { type: 'declareAttackers' }); }
  settleAll(g);
  assert.ok(!g.zones.battlefield.includes(ball), 'sacrificed');
});

test('Auras: cast at a creature, attached as they resolve; Pacifism, Claustrophobia, Holy Strength', () => {
  const { g, a, b } = playing();
  const giant = put(g, b.id, 'Hill Giant');
  const bears = put(g, b.id, 'Grizzly Bears');
  const mine = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains', 'Island', 'Island', 'Island', 'Plains');
  T.throwsGame(() => cast(g, a.id, 'Pacifism', { targets: [b.id] }));
  cast(g, a.id, 'Pacifism', { targets: [giant] });
  resolveAll(g);
  const pac = onField(g, 'Pacifism')[0];
  assert.equal(obj(g, pac).attachedTo, giant);
  cast(g, a.id, 'Claustrophobia', { targets: [bears] });
  resolveAll(g);
  settleAll(g);
  assert.equal(obj(g, onField(g, 'Claustrophobia')[0]).attachedTo, bears);
  assert.ok(obj(g, bears).tapped, 'tapped as it entered');
  lands(g, a.id, 'Plains');
  cast(g, a.id, 'Holy Strength', { targets: [mine] });
  resolveAll(g);
  assert.deepEqual([characteristics(g, obj(g, mine)).power, characteristics(g, obj(g, mine)).toughness], [3, 4]);
  endTurn(g, a.id);
  settleAll(g);
  assert.equal(g.turn.active, b.id);
  assert.ok(obj(g, bears).tapped, "doesn't untap");
  assert.equal(cantAttack(g, obj(g, giant)), "it can't attack");
});

test('an Aura whose creature is gone as it resolves goes to the graveyard', () => {
  const { g, a, b } = playing();
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains');
  lands(g, b.id, 'Mountain');
  cast(g, a.id, 'Pacifism', { targets: [bears] });
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Lightning Bolt'), targets: [bears] });
  resolveAll(g);
  settleAll(g);
  assert.equal(onField(g, 'Pacifism').length, 0);
  assert.ok(cardIn(g, a.id, 'graveyard', 'Pacifism'));
});
