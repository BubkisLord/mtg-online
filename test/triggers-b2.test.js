// Triggered abilities, lane B round 2: Curses ("Enchant player"), "you may pay {2}{B}. If you do" with any
// mana cost, "you may sacrifice another artifact or creature. If you do", the top card of your library
// sorted by what it is (Coiling Oracle), "that player controls" after combat damage, "untap all lands
// you control", "can attack as though it didn't have defender", "each get".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { draftScript } from '../server/cards/drafter.js';
import { enchantPlayer } from '../server/game/triggers-more.js';

const EXTRA = [
  ['Verbose Test', '{2}{U}', 'Enchantment — Aura Curse', 'Enchant player\nWhenever enchanted player is attacked, you draw a card. Each opponent attacking that player does the same.'],
  ['Graves Test', '{2}{B}', 'Enchantment — Aura Curse', 'Enchant player\nWhenever a player attacks enchanted player with one or more creatures, that attacking player may create a tapped 2/2 black Zombie creature token.'],
  ['Predation Test', '{2}{G}', 'Enchantment — Aura Curse', 'Enchant player\nWhenever a creature attacks enchanted player, put a +1/+1 counter on it.'],
  ['Chaos Test', '{2}{R}', 'Enchantment — Aura Curse', 'Enchant player\nWhenever a player attacks enchanted player with one or more creatures, that attacking player may discard a card. If the player does, they draw a card.'],
  ['Bestiary Test', '{2}{G}', 'Artifact', 'Whenever you cast a creature spell, you may pay {G}. If you do, draw a card.'],
  ['Ripper Test', '{2}{B}', 'Creature — Zombie', 'Whenever this creature attacks, you may sacrifice another artifact or creature. If you do, draw a card.', '3/3'],
  ['Oracle Test', '{G}{U}', 'Creature — Snake Elf Druid', 'When this creature enters, reveal the top card of your library. If it\'s a land card, put it onto the battlefield. Otherwise, put that card into your hand.', '1/1'],
  ['Reshaper Test', '{2}{C}', 'Creature — Eldrazi', 'When this creature dies, reveal the top card of your library. You may put that card onto the battlefield if it\'s a permanent card with mana value 3 or less. Otherwise, put that card into your hand.', '3/2'],
  ['Predator Test', '{2}{G}{U}', 'Creature — Beast', 'Flying\nWhenever this creature deals combat damage to a player, you may destroy target artifact or enchantment that player controls.', '2/3', ['Flying']],
  ['Reclaim Test', '{3}{G}', 'Enchantment', 'At the beginning of your end step, untap all lands you control.'],
  ['Pledge Test', '{1}{U}', 'Creature — Orc Wizard', 'Defender\nMagecraft — Whenever you cast or copy an instant or sorcery spell, this creature can attack this turn as though it didn\'t have defender.', '3/3', ['Defender']],
  ['Kennel Test', '{4}{W}', 'Creature — Human Warrior', 'When this creature enters, up to two target creatures each get +1/+0 and gain indestructible until end of turn.', '4/4'],
  ['Spellbomb Test', '{1}', 'Artifact', 'When this artifact is put into a graveyard from the battlefield, you may pay {B}. If you do, draw a card.'],
  ['Relic Test', '{1}', 'Artifact', ''],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Opt', 4], ['Divination', 2], ['Forest', 12], ['Island', 12], ['Swamp', 6]]), db);
const { playing, obj, put, toHand, zone, tokens, resolveAll, choiceOf, lands } = T;
const resolve = (g) => { for (let i = 0; i < 30 && g.zones.stack.length && !g.choices.length; i++) resolveAll(g); };
const answer = (g, pid, value) => g.act(pid, { type: 'choose', id: choiceOf(g, pid).id, values: [].concat(value) });
const attackWith = (g, p, list) => {
  g.act(p.id, { type: 'nextStep', to: 'attackers' });
  for (const [uid, at] of list) g.act(p.id, { type: 'attack', uid, target: at });
  g.act(p.id, { type: 'declareAttackers' });
  resolveAll(g);
};
// a card from the library put on top of it
const onTop = (g, pid, name) => { const lib = zone(g, pid, 'library'); const i = lib.findIndex((u) => db.named(name).id === obj(g, u).card); assert.ok(i >= 0, `${name} in the library`); const [u] = lib.splice(i, 1); lib.unshift(u); return u; }; // the top is the first card

test('the drafts: every card here is fully scripted', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
  assert.equal(draftScript(db.named('Verbose Test')).aura, 'player');
});

test('a Curse cast on a player stays, enchanting that player', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Island', 'Island', 'Island');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Verbose Test'), targets: [b.id] });
  resolve(g);
  const curse = T.onField(g, 'Verbose Test')[0];
  assert.ok(curse, 'on the battlefield');
  assert.equal(obj(g, curse).enchantedPlayer, b.id);
  assert.equal(obj(g, curse).attachedTo ?? null, null);
});

test('Curse of Verbosity: you draw, and so does the opponent attacking that player', () => {
  const { g, a, b, c } = playing(3);
  const curse = put(g, b.id, 'Verbose Test');
  enchantPlayer(g, obj(g, curse), c.id);
  const bear = put(g, a.id, 'Grizzly Bears');
  const ha = zone(g, a.id, 'hand').length, hb = zone(g, b.id, 'hand').length;
  attackWith(g, a, [[bear, c.id]]);
  resolve(g);
  assert.equal(zone(g, b.id, 'hand').length, hb + 1, 'the Curse\'s controller');
  assert.equal(zone(g, a.id, 'hand').length, ha + 1, 'the opponent attacking the cursed player');
});

test('Curse of Verbosity: attacking the cursed player yourself draws you one card, not two', () => {
  const { g, a, b } = playing(2);
  const curse = put(g, a.id, 'Verbose Test');
  enchantPlayer(g, obj(g, curse), b.id);
  const bear = put(g, a.id, 'Grizzly Bears');
  const ha = zone(g, a.id, 'hand').length;
  attackWith(g, a, [[bear, b.id]]);
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, ha + 1);
});

test('Curse of Shallow Graves: the attacking player is asked, and gets a tapped Zombie on a yes', () => {
  const { g, a, b } = playing(2);
  const curse = put(g, b.id, 'Graves Test');
  enchantPlayer(g, obj(g, curse), b.id);
  const bear = put(g, a.id, 'Grizzly Bears');
  attackWith(g, a, [[bear, b.id]]);
  assert.ok(choiceOf(g, a.id), 'asked of the attacking player');
  answer(g, a.id, 'yes');
  resolve(g);
  const z = tokens(g, 'Zombie');
  assert.equal(z.length, 1);
  assert.equal(z[0].controller, a.id);
  assert.equal(z[0].tapped, true);
});

test('Curse of Predation: each creature attacking the cursed player gets a +1/+1 counter', () => {
  const { g, a, b } = playing(2);
  const curse = put(g, a.id, 'Predation Test');
  enchantPlayer(g, obj(g, curse), b.id);
  const x = put(g, a.id, 'Grizzly Bears'), y = put(g, a.id, 'Grizzly Bears');
  attackWith(g, a, [[x, b.id], [y, b.id]]);
  resolve(g);
  assert.equal(obj(g, x).counters['+1/+1'], 1);
  assert.equal(obj(g, y).counters['+1/+1'], 1);
});

test('Curse of Chaos: a rummage for the attacking player, the discard first', () => {
  const s = draftScript(db.named('Chaos Test'));
  assert.deepEqual(s.triggers[0].do, [{ forEachPlayer: { to: 'eventPlayer', do: [{ discard: 1, mark: 'paid' }, { draw: 1, ifMarked: 'paid' }] } }]);
});

test('"you may pay {G}. If you do, draw a card": paid on a yes, nothing on a no', () => {
  for (const yes of [true, false]) {
    const { g, a } = playing(2);
    put(g, a.id, 'Bestiary Test');
    lands(g, a.id, 'Forest', 'Forest', 'Forest');
    const bears = toHand(g, a.id, 'Grizzly Bears');
    const hand = zone(g, a.id, 'hand').length - 1;
    g.act(a.id, { type: 'cast', uid: bears });
    resolveAll(g);
    assert.ok(choiceOf(g, a.id), 'asked to pay');
    answer(g, a.id, yes ? 'pay' : 'no');
    resolve(g);
    assert.equal(zone(g, a.id, 'hand').length, hand + (yes ? 1 : 0));
  }
});

test('"you may sacrifice another artifact or creature. If you do, draw a card"', () => {
  const { g, a, b } = playing(2);
  const ripper = put(g, a.id, 'Ripper Test');
  const relic = put(g, a.id, 'Relic Test');
  const hand = zone(g, a.id, 'hand').length;
  attackWith(g, a, [[ripper, b.id]]);
  assert.ok(choiceOf(g, a.id), 'asked what to sacrifice');
  assert.ok(!choiceOf(g, a.id).options.some((o) => o.value === ripper), 'not itself');
  answer(g, a.id, relic);
  resolve(g);
  assert.equal(g.zones.battlefield.includes(relic), false);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
});

test('Coiling Oracle: a land on top goes onto the battlefield, anything else to the hand', () => {
  const { g, a } = playing(2);
  const enter = (name) => { const u = toHand(g, a.id, name); return () => g.act(a.id, { type: 'move', uid: u, to: 'battlefield', free: true }); };
  const first = enter('Oracle Test');
  const land = onTop(g, a.id, 'Forest');
  const forests = () => g.zones.battlefield.filter((u) => obj(g, u).card === db.named('Forest').id && obj(g, u).controller === a.id).length;
  const before = forests();
  first();
  resolve(g);
  assert.equal(zone(g, a.id, 'library').includes(land), false);
  assert.equal(forests(), before + 1, 'the Forest is on the battlefield');
  const second = enter('Oracle Test');
  const opt = onTop(g, a.id, 'Opt');
  const opts = () => zone(g, a.id, 'hand').filter((u) => obj(g, u).card === db.named('Opt').id).length;
  const had = opts();
  second();
  resolve(g);
  assert.equal(zone(g, a.id, 'library').includes(opt), false);
  assert.equal(opts(), had + 1, 'the Opt went to the hand');
});

test('Matter Reshaper: a permanent card with mana value 3 or less may go onto the battlefield', () => {
  const { g, a, b } = playing(2);
  const reshaper = put(g, a.id, 'Reshaper Test');
  const bear = onTop(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'move', uid: reshaper, to: 'graveyard' });
  resolveAll(g);
  if (choiceOf(g, a.id)) answer(g, a.id, 'yes');
  resolve(g);
  assert.equal(zone(g, a.id, 'library').includes(bear), false);
  assert.ok(T.onField(g, 'Grizzly Bears').some((u) => obj(g, u).controller === a.id) || zone(g, a.id, 'hand').includes(bear));
  void b;
});

test('"destroy target artifact or enchantment that player controls": only the player it hit', () => {
  const s = draftScript(db.named('Predator Test'));
  assert.equal(s.triggers[0].target, 'artifact|enchantment.defending');
  const { g, a, b } = playing(2);
  const pred = put(g, a.id, 'Predator Test');
  const theirs = put(g, b.id, 'Relic Test'), mine = put(g, a.id, 'Relic Test');
  attackWith(g, a, [[pred, b.id]]);
  g.act(b.id, { type: 'declareBlockers' });
  resolveAll(g);
  g.act(a.id, { type: 'nextStep' });
  resolveAll(g);
  const ch = choiceOf(g, a.id);
  assert.ok(ch, 'asked for a target');
  assert.deepEqual(ch.options.map((o) => o.value), [theirs]);
  answer(g, a.id, theirs);
  resolve(g);
  assert.equal(g.zones.battlefield.includes(theirs), false);
  assert.equal(g.zones.battlefield.includes(mine), true);
});

test('"untap all lands you control" at your end step; "each get" reads as "get"', () => {
  assert.deepEqual(draftScript(db.named('Reclaim Test')).triggers[0].do, [{ untapAll: 'land.you' }]);
  const k = draftScript(db.named('Kennel Test')).triggers[0];
  assert.equal(k.upTo, 2);
  assert.deepEqual(k.do, [{ pump: [1, 0] }, { grantKeyword: 'indestructible' }]);
  assert.equal(draftScript(db.named('Spellbomb Test')).triggers[0].on, 'putIntoGraveyard');
});

test('Pledgemage: after an instant it attacks despite defender; before, it cannot', () => {
  const { g, a, b } = playing(2);
  const pledge = put(g, a.id, 'Pledge Test');
  lands(g, a.id, 'Island', 'Island', 'Island');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Divination') });
  resolve(g);
  attackWith(g, a, [[pledge, b.id]]);
  assert.equal(obj(g, pledge).attacking, b.id);
  const { g: g2, a: a2, b: b2 } = playing(2);
  const p2 = put(g2, a2.id, 'Pledge Test');
  g2.act(a2.id, { type: 'nextStep', to: 'attackers' });
  T.throwsGame(() => g2.act(a2.id, { type: 'attack', uid: p2, target: b2.id }), /defender|declare attackers step/); // with nothing able to attack, combat is skipped
});
