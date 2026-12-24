// Activated abilities and static effects, forty-fourth round: the Draconic Rage precon's one-off cards. A punisher ("deals 5
// damage to target opponent unless that player sacrifices a creature"), "Whenever a source you control deals 5 or more
// damage to a player", "roll X d6" as it enters, reveal-until by a die, each player choosing what to destroy, Kindred
// Summons, an Aura on a player that jumps, Barbarian Class (an extra die, and a trigger whenever you roll), and an
// instant's "When you cycle this card" (Decree of Savagery).
import { manaValueOf } from '../server/game/targets-filter.js';
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Demanding Dragon', '{3}{R}{R}', 'Creature — Dragon', 'Flying\nWhen this creature enters, it deals 5 damage to target opponent unless that player sacrifices a creature of their choice.', '5/5', ['Flying']],
  ['Dragonborn Champion', '{4}{G}', 'Creature — Dragon Warrior', 'Trample\nWhenever a source you control deals 5 or more damage to a player, draw a card.', '4/4', ['Trample']],
  ['Neverwinter Hydra', '{X}{G}{G}', 'Creature — Hydra', 'As this creature enters, roll X d6. It enters with a number of +1/+1 counters on it equal to the total of those results.\nTrample\nWard {4}', '0/0', ['Trample', 'Ward']],
  ['Bag of Tricks', '{3}', 'Artifact', '{4}{G}, {T}: Roll a d8. Reveal cards from the top of your library until you reveal a creature card with mana value equal to the result. Put that card onto the battlefield and the rest on the bottom of your library in a random order.'],
  ['Druid of Purification', '{3}{G}', 'Creature — Human Druid', "When this creature enters, starting with you, each player may choose an artifact or enchantment you don't control. Destroy each permanent chosen this way.", '2/3'],
  ['Kindred Summons', '{5}{G}{G}', 'Instant', 'Choose a creature type. Reveal cards from the top of your library until you reveal X creature cards of the chosen type, where X is the number of creatures you control of that type. Put those cards onto the battlefield, then shuffle the rest of the revealed cards into your library.'],
  ['Maddening Hex', '{1}{R}', 'Enchantment — Aura Curse', 'Enchant player\nWhenever enchanted player casts a noncreature spell, roll a d6. This Aura deals damage to that player equal to the result. Then attach this Aura to another one of your opponents chosen at random.', null, ['Enchant']],
  ['Barbarian Class', '{R}', 'Enchantment — Class', '(Gain the next level as a sorcery to add its ability.)\nIf you would roll one or more dice, instead roll that many dice plus one and ignore the lowest roll.\n{1}{R}: Level 2\nWhenever you roll one or more dice, target creature you control gets +2/+0 and gains menace until end of turn.\n{2}{R}: Level 3\nCreatures you control have haste.'],
  ['Decree Test', '{5}{G}{G}', 'Sorcery', 'Put four +1/+1 counters on each creature you control.\nCycling {4}{G}{G}\nWhen you cycle this card, you may put four +1/+1 counters on target creature.', null, ['Cycling']],
  ['Component Pouch', '{2}', 'Artifact', '{T}, Remove a component counter from this artifact: Add two mana of different colors.\n{T}: Roll a d20.\n1—9 | Put a component counter on this artifact.\n10—20 | Put two component counters on this artifact.'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Elf Test', '{G}', 'Creature — Elf', '', '1/1'],
  ['Totem Test', '{2}', 'Artifact', ''],
  ['Fling Test', '{R}', 'Sorcery', 'Fling Test deals 5 damage to target player.'],
  ['Roll Test', '{R}', 'Instant', 'Roll a d4.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Forest', 14], ['Mountain', 14]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)) === n);
function settle(g, pick = null) {
  for (let i = 0; i < 60; i++) {
    const c = g.choices[0];
    if (c) { const o = (pick && c.options.find(pick)) || null; g.act(c.pid, { type: 'choose', id: c.id, values: o ? [o.value] : c.options.slice(0, Math.max(1, c.min || 0)).map((x) => x.value) }); continue; }
    const pk = g.players.find((p) => g.stateFor(p.id).peek);
    if (pk) { try { g.act(pk.id, { type: 'peekDone', top: (g.stateFor(pk.id).peek.cards || []).map((x) => x.uid ?? x) }); } catch { g.act(pk.id, { type: 'peekDone' }); } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}

test('statuses', () => {
  for (const n of EXTRA.slice(0, 10).map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Demanding Dragon: the opponent sacrifices a creature, or takes 5', () => {
  const { g, a, b } = playing(2);
  put(g, b.id, 'Bear Test');
  lands(g, a.id, ...Array(5).fill('Mountain'));
  cast(g, a.id, 'Demanding Dragon', { targets: [b.id] }); settle(g, (o) => o.value === 'damage');
  assert.equal(b.life, 15);
  for (const u of g.zones.battlefield) obj(g, u).tapped = false;
  cast(g, a.id, 'Demanding Dragon', { targets: [b.id] }); settle(g, (o) => o.value !== 'damage');
  assert.equal(named(g, 'Bear Test').length, 0); assert.equal(b.life, 15);
});

test('Dragonborn Champion draws when a source of yours deals 5 to a player', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Dragonborn Champion');
  lands(g, a.id, 'Mountain');
  const u = toHand(g, a.id, 'Fling Test');
  const h = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Fling Test', { uid: u, targets: [b.id] }); settle(g);
  assert.equal(b.life, 15);
  assert.equal(zone(g, a.id, 'hand').length, h);  // cast one, drew one
});

test('Neverwinter Hydra enters with the total of X d6 in counters', () => {
  const { g, a } = playing(2);
  lands(g, a.id, ...Array(5).fill('Forest'));
  cast(g, a.id, 'Neverwinter Hydra', { x: 3 }); settle(g);
  const h = named(g, 'Neverwinter Hydra')[0];
  assert.ok(h, 'survives');
  const n = obj(g, h).counters['+1/+1'];
  assert.ok(n >= 3 && n <= 18); assert.equal(n, g.lastRoll.result);
});

test('Bag of Tricks puts a creature with the rolled mana value onto the battlefield', () => {
  const { g, a } = playing(2);
  const bag = put(g, a.id, 'Bag of Tricks');
  lands(g, a.id, ...Array(5).fill('Forest'));
  g.act(a.id, { type: 'activate', uid: bag, index: 0 }); settle(g);
  const r = g.lastRoll.result;
  // the deck has other creatures too (Demanding Dragon is a 5), so any creature card with that mana value counts;
  // a 2 may also find Neverwinter Hydra ({X}{G}{G}: mana value 2), which enters with no counters and dies
  const hit = [...g.zones.battlefield, ...zone(g, a.id, 'graveyard')].map((u) => obj(g, u)).find((o) => o.owner === a.id && /\bCreature\b/.test(g.card(o.card)?.type || '') && manaValueOf(g, o) === r);
  const anyInLibrary = [...g.objects.values()].some((o) => o.owner === a.id && /\bCreature\b/.test(g.card(o.card)?.type || '') && manaValueOf(g, o) === r);
  if (anyInLibrary) assert.ok(hit, `a creature with mana value ${r}`);
});

test('Druid of Purification: each player picks one of the others’ artifacts or enchantments', () => {
  const { g, a, b } = playing(2);
  const t = put(g, b.id, 'Totem Test');
  lands(g, a.id, ...Array(4).fill('Forest'));
  cast(g, a.id, 'Druid of Purification'); settle(g, (o) => o.value === t);
  assert.equal(named(g, 'Totem Test').length, 0);
});

test('Kindred Summons: as many of the chosen type as you control', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Bear Test');
  const hand = zone(g, a.id, 'hand'); // a Bear in the opening hand can't be revealed: back into the library with it
  for (const u of hand.filter((x) => g.cardName(obj(g, x)) === 'Bear Test')) { hand.splice(hand.indexOf(u), 1); zone(g, a.id, 'library').push(u); obj(g, u).zone = 'library'; }
  lands(g, a.id, ...Array(7).fill('Forest'));
  cast(g, a.id, 'Kindred Summons'); settle(g, (o) => o.value === 'Bear');
  assert.equal(named(g, 'Bear Test').length, 2);
});

test('Maddening Hex: a noncreature spell costs its player a d6 of damage', () => {
  const { g, a, b } = playing(2);
  const hx = put(g, a.id, 'Maddening Hex');
  obj(g, hx).enchantedPlayer = b.id;
  lands(g, b.id, 'Mountain');
  cast(g, b.id, 'Roll Test'); settle(g);
  const lost = 20 - b.life;
  assert.ok(lost >= 1 && lost <= 6, `lost ${lost}`);
});

test('Barbarian Class: an extra die, and at level 2 a pump whenever you roll', () => {
  const { g, a } = playing(2);
  const cls = put(g, a.id, 'Barbarian Class');
  const bear = put(g, a.id, 'Bear Test');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  g.act(a.id, { type: 'activate', uid: cls, index: 0 }); settle(g);
  assert.equal(obj(g, cls).level, 2);
  cast(g, a.id, 'Roll Test', { uid: toHand(g, a.id, 'Roll Test') }); settle(g, (o) => o.value === bear);
  const c = characteristics(g, obj(g, bear));
  assert.equal(c.power, 4); assert.ok(c.keywords.has('menace'));
});

test('Decree of Savagery: cycle it to put four counters on a creature', () => {
  const { g, a } = playing(2);
  const bear = put(g, a.id, 'Bear Test');
  lands(g, a.id, ...Array(6).fill('Forest'));
  const u = toHand(g, a.id, 'Decree Test');
  const i = g.stateFor(a.id).mana.abilities[u].findIndex((x) => /Cycling/.test(x.text));
  g.act(a.id, { type: 'activate', uid: u, index: i, targets: [bear] }); settle(g);
  assert.equal(obj(g, bear).counters?.['+1/+1'], 4);
});

test('Component Pouch: a component counter for two mana of different colours', () => {
  const { g, a } = playing(2);
  const p = put(g, a.id, 'Component Pouch');
  obj(g, p).counters = { component: 1 };
  cast(g, a.id, 'Bear Test', { pay: [p] }); settle(g);
  assert.equal(named(g, 'Bear Test').length, 1);
  assert.equal(obj(g, p).counters?.component || 0, 0);
});
