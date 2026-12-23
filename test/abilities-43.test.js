// Activated abilities and static effects, forty-third round: the Fireworks precon's one-off cards and what they need.
// "Counter target instant spell." (Bant Charm), "Equipped creature gets +10/+10 and loses flying." (Colossus Hammer), an
// instant's ability from the hand (Creative Outburst), "When you cast this spell, copy it if you control a … Wizard"
// (Mentor's Guidance), "8 damage divided among X targets" (Meteor Swarm), "the next instant or sorcery spell you cast this
// turn costs {X} less" (Kaza, Maelstrom Muse), and spells by X (Multiple Choice).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Charm Test', '{G}{W}{U}', 'Instant', "Choose one —\n• Destroy target artifact.\n• Put target creature on the bottom of its owner's library.\n• Counter target instant spell."],
  ['Hammer Test', '{1}', 'Artifact — Equipment', 'Equipped creature gets +10/+10 and loses flying.\nEquip {8}', null, ['Equip']],
  ['Outburst Test', '{3}{U}{R}', 'Instant', 'Outburst Test deals 5 damage to any target. Look at the top five cards of your library. Put one of them into your hand and the rest on the bottom of your library in a random order.\n{U/R}{U/R}, Discard this card: Create a Treasure token.'],
  ["Mentor's Guidance", '{2}{U}', 'Sorcery', 'When you cast this spell, copy it if you control a planeswalker, Cleric, Druid, Shaman, Warlock, or Wizard.\nScry 1, then draw a card.'],
  ['Swarm Test', '{X}{R}{R}{R}', 'Sorcery', 'Swarm Test deals 8 damage divided as you choose among X target creatures and/or planeswalkers.'],
  ['Kaza, Roil Chaser', '{U}{R}', 'Legendary Creature — Human Wizard', 'Flying, haste\n{T}: The next instant or sorcery spell you cast this turn costs {X} less to cast, where X is the number of Wizards you control as this ability resolves.', '1/1', ['Flying', 'Haste']],
  ['Multiple Choice', '{X}{U}', 'Sorcery', "If X is 1, scry 1, then draw a card.\nIf X is 2, you may choose a player. They return a creature they control to its owner's hand.\nIf X is 3, create a 4/4 blue and red Elemental creature token.\nIf X is 4 or more, do all of the above."],
  ['Wizard Test', '{U}', 'Creature — Human Wizard', '', '1/1'],
  ['Shock Test', '{R}', 'Instant', 'Shock Test deals 2 damage to any target.'],
  ['Divination Test', '{2}{U}', 'Sorcery', 'Draw two cards.'],
  ['Bird Test', '{U}', 'Creature — Bird', 'Flying', '1/1', ['Flying']],
  ['Ogre Test', '{2}{R}', 'Creature — Ogre', '', '3/3'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 4]), ['Island', 12], ['Mountain', 12], ['Forest', 4], ['Plains', 4]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)) === n);
// Resolve everything: choices by `pick` (first option otherwise), looks at the library put back as they are
function settle(g, pick = null) {
  for (let i = 0; i < 60; i++) {
    const c = g.choices[0];
    if (c) { const o = (pick && c.options.find(pick)) || null; g.act(c.pid, { type: 'choose', id: c.id, values: o ? [o.value] : c.options.slice(0, Math.max(1, c.min || 0)).map((x) => x.value) }); continue; }
    const pk = g.players.find((p) => g.stateFor(p.id).peek);
    if (pk) { const v = g.stateFor(pk.id).peek; try { g.act(pk.id, { type: 'peekDone', top: (v.cards || []).map((x) => x.uid ?? x) }); } catch { g.act(pk.id, { type: 'peekDone' }); } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}

test('statuses', () => {
  for (const n of EXTRA.slice(0, 7).map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Bant Charm counters an instant', () => {
  const { g, a, b } = playing(2);
  lands(g, b.id, 'Mountain');
  const shock = cast(g, b.id, 'Shock Test', { targets: [a.id] });
  lands(g, a.id, 'Forest', 'Plains', 'Island');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Charm Test'), modes: [2], targets: [shock] });
  settle(g);
  assert.equal(a.life, 20);
});

test('Colossus Hammer: +10/+10 and no flying', () => {
  const { g, a } = playing(2);
  const bird = put(g, a.id, 'Bird Test');
  const h = put(g, a.id, 'Hammer Test');
  obj(g, h).attachedTo = bird;
  const c = characteristics(g, obj(g, bird));
  assert.equal(c.power, 11); assert.ok(!c.keywords.has('flying'));
});

test('Creative Outburst: discard it from the hand for a Treasure', () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Island', 'Mountain');
  const u = toHand(g, a.id, 'Outburst Test');
  const i = g.stateFor(a.id).mana.abilities[u]?.findIndex((x) => /Treasure/.test(x.text));
  assert.ok(i >= 0, 'offered from the hand');
  g.act(a.id, { type: 'activate', uid: u, index: i }); settle(g);
  assert.equal(T.tokens(g, 'Treasure').length, 1);
  assert.ok(zone(g, a.id, 'graveyard').some((x) => g.cardName(obj(g, x)) === 'Outburst Test'));
});

test("Mentor's Guidance is copied with a Wizard, not without", () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Island', 'Island');
  let u = toHand(g, a.id, "Mentor's Guidance");
  const h0 = zone(g, a.id, 'hand').length;
  cast(g, a.id, "Mentor's Guidance", { uid: u }); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, h0); // cast one, drew one
  put(g, a.id, 'Wizard Test');
  u = toHand(g, a.id, "Mentor's Guidance");
  const h1 = zone(g, a.id, 'hand').length;
  cast(g, a.id, "Mentor's Guidance", { uid: u }); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, h1 + 1); // cast one, drew two
});

test('Meteor Swarm: 8 damage among exactly X targets', () => {
  const { g, a, b } = playing(2);
  const o1 = put(g, b.id, 'Ogre Test'), o2 = put(g, b.id, 'Ogre Test');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  assert.throws(() => cast(g, a.id, 'Swarm Test', { x: 2, targets: [o1] }));
  cast(g, a.id, 'Swarm Test', { x: 2, targets: [o1, o2] });
  settle(g, (o) => o.value === '4');
  assert.equal(named(g, 'Ogre Test').length, 0);
});

test('Kaza makes the next instant or sorcery cheaper by the Wizards you control', () => {
  const { g, a } = playing(2);
  const k = put(g, a.id, 'Kaza, Roil Chaser');
  put(g, a.id, 'Wizard Test');
  lands(g, a.id, 'Island');
  g.act(a.id, { type: 'activate', uid: k, index: 0 }); settle(g);
  cast(g, a.id, 'Divination Test'); settle(g); // {2}{U} for {U}
  assert.ok(zone(g, a.id, 'graveyard').some((x) => g.cardName(obj(g, x)) === 'Divination Test'));
  assert.ok(!(a.emblems || []).some((e) => /next instant/.test(e.text)), 'only the next one');
});

test('Multiple Choice: X = 2 returns a creature, X = 4 does it all', () => {
  const { g, a, b } = playing(2);
  put(g, b.id, 'Ogre Test');
  lands(g, a.id, ...Array(5).fill('Island'));
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Multiple Choice'), x: 2 });
  settle(g, (o) => o.value === b.id);
  assert.equal(named(g, 'Ogre Test').length, 0);
  assert.equal(T.tokens(g, 'Elemental').length, 0);
  for (const u of g.zones.battlefield) obj(g, u).tapped = false;
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Multiple Choice'), x: 4 });
  settle(g, (o) => o.value === 'none');
  assert.equal(T.tokens(g, 'Elemental').length, 1);
});
