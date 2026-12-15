// Card automation, twenty-seventh round: "{1}{B}: Return this card from your graveyard to the battlefield
// tapped" (Reassembling Skeleton), "return this enchantment to its owner's hand" (the Dragonstorms),
// "a basic Plains, Island, or Swamp card" (the Landscapes), "Whenever a player casts a spell",
// evolve, melee and myriad, granted melee, and "create a token that's a copy of this creature".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { moveObject } from '../server/game/zones.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [
  ['Skeleton Test', '{1}{B}', 'Creature — Skeleton Warrior', '{1}{B}: Return this card from your graveyard to the battlefield tapped.', '1/1'],
  ['Dragonstorm Test', '{2}{G}', 'Enchantment', 'When this enchantment enters, you gain 1 life.\nWhen a Dragon you control enters, return this enchantment to its owner\'s hand.'],
  ['Wyrm Test', '{4}{R}', 'Creature — Dragon', 'Flying', '4/4', ['Flying']],
  ['Landscape Test', '', 'Land', '{T}: Add {C}.\n{T}, Sacrifice this land: Search your library for a basic Plains, Island, or Swamp card, put it onto the battlefield tapped, then shuffle.'],
  ['Ancient Test', '{3}{G}', 'Creature — Elemental', 'Whenever a player casts a spell, you may put a +1/+1 counter on this creature.', '0/3'],
  ['Evolver Test', '{G}', 'Creature — Ooze', 'Evolve (Whenever a creature you control enters, if that creature has greater power or toughness than this creature, put a +1/+1 counter on this creature.)', '1/1', ['Evolve']],
  ['Melee Test', '{2}{W}', 'Creature — Human Knight', 'Melee (Whenever this creature attacks, it gets +1/+1 until end of turn for each opponent you attacked this combat.)', '2/2', ['Melee']],
  ['Myriad Test', '{3}{W}', 'Creature — Cat', 'Myriad (Whenever this creature attacks, for each opponent other than defending player, you may create a token copy that\'s tapped and attacking that player or a planeswalker they control. Exile the tokens at end of combat.)', '2/2', ['Myriad']],
  ['Pummeler Test', '{3}{G}', 'Creature — Giant', 'Other creatures you control have melee.', '4/4'],
  ['Copier Test', '{2}{W}', 'Creature — Cat', 'Whenever this creature deals combat damage to a player, create a token that\'s a copy of this creature.', '2/2'],
  ['Bolt Test', '{R}', 'Instant', 'Bolt Test deals 3 damage to any target.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 4], ['Plains', 10], ['Island', 4], ['Swamp', 10], ['Mountain', 10], ['Forest', 10]]), db);
const { playing, obj, lands, put, toHand, zone } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const ready = (g, pid, name) => { const u = put(g, pid, name); obj(g, u).summoningSick = false; return u; };
const named = (g, pid, z, name) => zone(g, pid, z).map((u) => obj(g, u)).filter((o) => g.cardName(o) === name);

test('the drafts: every card here is fully scripted', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Reassembling Skeleton: returns from the graveyard tapped; not from the battlefield', () => {
  const { g, a } = playing(2);
  const sk = put(g, a.id, 'Skeleton Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  assert.ok(!g.activatedAbilities?.(obj(g, sk))?.length, 'no ability on the battlefield');
  moveObject(g, obj(g, sk), 'graveyard', { by: null, quiet: true });
  const dead = named(g, a.id, 'graveyard', 'Skeleton Test')[0];
  g.act(a.id, { type: 'activate', uid: dead.uid, index: 0 });
  resolve(g);
  const back = g.zones.battlefield.map((u) => obj(g, u)).find((o) => g.cardName(o) === 'Skeleton Test');
  assert.ok(back, 'on the battlefield');
  assert.equal(back.tapped, true);
  T.throwsGame(() => g.act(a.id, { type: 'activate', uid: back.uid, index: 0 }));
});

test('Dragonstorm: returns to its owner\'s hand when a Dragon of yours enters', () => {
  const { g, a } = playing(2);
  const ds = put(g, a.id, 'Dragonstorm Test');
  resolve(g);
  const inHand = named(g, a.id, 'hand', 'Dragonstorm Test').length;
  put(g, a.id, 'Grizzly Bears');
  resolve(g);
  assert.ok(g.zones.battlefield.includes(ds), 'a Bear is no Dragon');
  put(g, a.id, 'Wyrm Test');
  resolve(g);
  assert.ok(!g.zones.battlefield.includes(ds));
  assert.equal(named(g, a.id, 'hand', 'Dragonstorm Test').length, inHand + 1);
});

test('a Landscape finds a basic of one of its three types, tapped', () => {
  const { g, a } = playing(2);
  const ls = put(g, a.id, 'Landscape Test');
  g.act(a.id, { type: 'activate', uid: ls, index: 0 });
  resolve(g);
  const c = g.choices.find((x) => x.pid === a.id);
  assert.ok(c, 'a search choice');
  const names = new Set(c.options.map((o) => g.cardName(obj(g, o.value))));
  assert.ok(names.has('Plains') && names.has('Swamp') && names.has('Island'));
  assert.ok(!names.has('Forest') && !names.has('Mountain'));
  const pick = c.options.find((o) => g.cardName(obj(g, o.value)) === 'Swamp').value;
  g.act(a.id, { type: 'choose', id: c.id, values: [pick] });
  resolve(g);
  const sw = g.zones.battlefield.map((u) => obj(g, u)).filter((o) => g.cardName(o) === 'Swamp' && o.controller === a.id);
  assert.equal(sw.length, 1);
  assert.equal(sw[0].tapped, true);
});

test('Whenever a player casts a spell: anyone\'s spell counts', () => {
  const { g, a, b } = playing(2);
  const an = put(g, a.id, 'Ancient Test');
  lands(g, b.id, 'Mountain');
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Bolt Test'), targets: [b.id] });
  resolve(g);
  assert.equal(obj(g, an).counters['+1/+1'], 1);
  lands(g, a.id, 'Mountain');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Bolt Test'), targets: [b.id] });
  resolve(g);
  assert.equal(obj(g, an).counters['+1/+1'], 2);
});

test('evolve: a bigger creature entering adds a counter; a smaller one does not', () => {
  const { g, a } = playing(2);
  const ev = put(g, a.id, 'Evolver Test');
  put(g, a.id, 'Grizzly Bears');
  resolve(g);
  assert.equal(obj(g, ev).counters['+1/+1'], 1);
  put(g, a.id, 'Grizzly Bears'); // 2/2 into a 2/2: not bigger
  resolve(g);
  assert.equal(obj(g, ev).counters['+1/+1'], 1);
});

test('melee counts each opponent attacked; Pummeler grants it; myriad copies attack the others and leave at end of combat', () => {
  const { g, a, b, c } = playing(3);
  const m = ready(g, a.id, 'Melee Test');
  const bear = ready(g, a.id, 'Grizzly Bears');
  put(g, a.id, 'Pummeler Test');
  const my = ready(g, a.id, 'Myriad Test');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: m, target: b.id });
  g.act(a.id, { type: 'attack', uid: bear, target: c.id });
  g.act(a.id, { type: 'attack', uid: my, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  resolve(g);
  assert.equal(ch(g, m).power, 4, 'two opponents attacked: +2/+2');
  assert.equal(ch(g, bear).power, 4, 'granted melee');
  const copies = g.zones.battlefield.map((u) => obj(g, u)).filter((o) => o.token && o.attacking === c.id && o.token.name === 'Myriad Test');
  assert.equal(copies.length, 1, 'a copy attacks the other opponent');
  assert.equal(copies[0].tapped, true);
  for (const p of [b, c]) { try { g.act(p.id, { type: 'declareBlockers' }); } catch { /* not theirs yet */ } }
  g.act(a.id, { type: 'combatDamage' });
  resolve(g);
  g.act(a.id, { type: 'nextStep', to: 'main2' });
  assert.ok(!g.zones.battlefield.includes(copies[0].uid), 'exiled at end of combat');
});

test('combat damage to a player makes a token copy of this creature', () => {
  const { g, a, b } = playing(2);
  const cp = ready(g, a.id, 'Copier Test');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: cp, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  resolve(g);
  g.act(b.id, { type: 'declareBlockers' });
  g.act(a.id, { type: 'combatDamage' });
  resolve(g);
  assert.equal(T.tokens(g, 'Copier Test').length, 1);
});
