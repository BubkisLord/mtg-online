// Attack and block requirements: "~ attacks each combat if able" (Juggernaut), "Juggernauts you control
// attack each combat if able", "target creature can't block this turn", "can't attack or block this
// turn", and goad read from the card text ("Goad all creatures you don't control", "goad target creature").
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { decide } from '../server/game/bot.js';
import { scriptStatus } from '../server/cards/status.js';
import { scriptByName } from '../server/cards/registry.js';
import { hasKeyword } from '../server/game/layers.js';

const EXTRA = [
  ['Jugg Test', '{4}', 'Artifact Creature — Juggernaut', 'This creature attacks each combat if able.', '5/3'],
  ['Graz Test', '{4}', 'Artifact Creature — Juggernaut', 'Other Juggernauts you control attack each combat if able.', '2/2'],
  ['Decorum Test', '{2}{R}', 'Sorcery', "Goad all creatures you don't control."],
  ['Pia Test', '{R}', 'Creature — Human', "{1}: Target creature can't block this turn.", '1/1'],
  ['Bringer Test', '{U}', 'Creature — Wizard', "{T}: Target creature can't attack or block this turn.", '1/1'],
  ['Lee Test', '{R}', 'Creature — Human', "Whenever this creature attacks, you may pay {1}. When you do, target creature can't block this turn.", '1/1'],
];
const db = dbWith(EXTRA);
const T = table({ 'Jugg Test': 1, 'Graz Test': 1, 'Decorum Test': 1, 'Pia Test': 1, 'Bringer Test': 1, 'Lee Test': 1, 'Grizzly Bears': 4, Mountain: 30, Island: 20 }, db);
const { playing, obj, put, lands, cast, resolveAll, throwsGame } = T;
const script = (n) => scriptByName(n, db.named(n));

test('the drafter reads attack requirements, can\'t-block abilities and goad', () => {
  for (const n of ['Jugg Test', 'Graz Test', 'Decorum Test', 'Pia Test', 'Bringer Test']) assert.equal(scriptStatus(db.named(n)), 'full', n);
  assert.deepEqual(script('Jugg Test').static, [{ grant: ['attacksEachCombat'], filter: 'creature.self' }]);
  assert.deepEqual(script('Graz Test').static, [{ grant: ['attacksEachCombat'], filter: 'creature.you.other.Juggernaut' }]);
  assert.deepEqual(script('Decorum Test').spell[0].do, [{ goad: true, to: 'all:creature.notYou' }]);
  assert.deepEqual(script('Pia Test').activated[0].do, [{ grantKeyword: 'cantBlock' }]);
  assert.deepEqual(script('Bringer Test').activated[0].do, [{ grantKeyword: 'cantAttack' }, { grantKeyword: 'cantBlock' }]);
  // "you may pay {1}. When you do, …" is drafted now (lane B, drafter-triggers.js), so no by-hand button is needed
  assert.equal(scriptStatus(db.named('Lee Test')), 'full');
  assert.deepEqual(script('Lee Test').triggers[0].do, [{ mayPay: '{1}', mark: 'paid' }, { grantKeyword: 'cantBlock', ifMarked: 'paid' }]);
  assert.equal(script('Lee Test').triggers[0].target, 'creature');
});

test('a creature that attacks each combat if able must attack, unless it can\'t', () => {
  const { g, a, b } = playing();
  const jugg = put(g, a.id, 'Jugg Test');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  throwsGame(() => g.act(a.id, { type: 'declareAttackers' }), /Jugg Test attacks each combat if able/);
  assert.deepEqual(decide(g, a.id, () => 0.5), { type: 'attack', uid: jugg, target: b.id }, 'a bot attacks with it');
  g.act(a.id, { type: 'attack', uid: jugg, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  assert.equal(g.turn.step, 'blockers');
});

test('a tapped or summoning-sick one need not attack; a lord makes its Juggernauts attack', () => {
  const { g, a } = playing();
  const jugg = put(g, a.id, 'Jugg Test');
  obj(g, jugg).tapped = true;
  const graz = put(g, a.id, 'Graz Test');
  assert.equal(hasKeyword(g, obj(g, graz), 'attacksEachCombat'), false, '"other" Juggernauts');
  assert.equal(hasKeyword(g, obj(g, jugg), 'attacksEachCombat'), true);
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'declareAttackers' });
  assert.notEqual(g.turn.step, 'attackers', 'a tapped Juggernaut is no problem');
});

test("can't block this turn, and can't attack or block, stop the creature", () => {
  const { g, a, b } = playing();
  const pia = put(g, a.id, 'Pia Test');
  const bringer = put(g, a.id, 'Bringer Test');
  lands(g, a.id, 'Mountain');
  const theirs = put(g, b.id, 'Grizzly Bears');
  const other = put(g, b.id, 'Grizzly Bears');
  g.act(a.id, { type: 'activate', uid: pia, index: T.abilities(g, a.id, pia)[0].index, targets: [theirs] });
  resolveAll(g);
  g.act(a.id, { type: 'activate', uid: bringer, index: T.abilities(g, a.id, bringer)[0].index, targets: [other] });
  resolveAll(g);
  assert.equal(hasKeyword(g, obj(g, theirs), 'cantBlock'), true);
  assert.deepEqual([hasKeyword(g, obj(g, other), 'cantAttack'), hasKeyword(g, obj(g, other), 'cantBlock')], [true, true]);
  // a can't-block set by hand (the keywords dialog writes lower case) counts too
  const bears = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'keywords', uid: bears, keywords: ["cantblock"] });
  assert.equal(hasKeyword(g, obj(g, bears), 'cantBlock'), true);
});

test('Goad all creatures you don\'t control, from the card text', () => {
  const { g, a, b, c } = playing(3);
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  const mine = put(g, a.id, 'Grizzly Bears');
  const bs = put(g, b.id, 'Grizzly Bears');
  const cs = put(g, c.id, 'Grizzly Bears');
  cast(g, a.id, 'Decorum Test');
  resolveAll(g);
  assert.deepEqual([obj(g, bs).goadedBy, obj(g, cs).goadedBy, obj(g, mine).goadedBy], [[a.id], [a.id], undefined]);
});
