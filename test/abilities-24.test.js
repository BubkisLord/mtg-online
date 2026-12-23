// Activated abilities and static effects, twenty-fourth round: "Skip your draw step", "At the beginning of your draw step,
// draw an additional card", "Search your library for a card …" (Demonic Tutor), "Target creature deals damage to itself
// equal to its power", "Each player loses 1 life", "return a creature you control to its owner's hand", "Creatures your
// opponents control get -1/-0", "has first strike as long as it's attacking", and "enters tapped unless you control a
// legendary creature".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';

const EXTRA = [
  ['Quiet Test', '{2}{G}{U}', 'Legendary Creature — Human', 'Skip your draw step.', '4/4'],
  ['Skullcap Test', '{3}', 'Artifact', 'At the beginning of your draw step, draw an additional card.'],
  ['Tutor Test', '{1}{B}', 'Sorcery', 'Search your library for a card, put that card into your hand, then shuffle.'],
  ['Strike Test', '{R}{W}', 'Instant', 'Target creature deals damage to itself equal to its power.'],
  ['Harpy Test', '{1}{B}', 'Creature — Harpy', 'Flying\nWhen this creature enters, each player loses 1 life.', '2/1', ['Flying']],
  ['Drake Test', '{U}', 'Creature — Drake', 'Flying\nWhen this creature enters, return a creature you control to its owner\'s hand.', '1/1', ['Flying']],
  ['Cumber Test', '{3}', 'Artifact', 'Creatures your opponents control get -1/-0.'],
  ['Lancer Test', '{2}{W}', 'Creature — Soltari Knight', "This creature has first strike as long as it's attacking.", '2/2'],
  ['Tirith Test', '', 'Legendary Land', 'This land enters tapped unless you control a legendary creature.\n{T}: Add {W}.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Grizzly Bears', 6], ['Plains', 10], ['Island', 10], ['Swamp', 10], ['Mountain', 10], ['Forest', 10]]), db);
const { playing, obj, lands, put, cast, zone, toHand, choiceOf } = T;
function settle(g, answer) {
  for (let i = 0; i < 40; i++) {
    const c = g.choices[0];
    if (c) { g.act(c.pid, { type: 'choose', id: c.id, values: answer ? answer(c) : c.options.slice(0, c.min || 1).map((o) => o.value) }); continue; }
    if (g.zones.stack.length) { for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const named = (g, name) => g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === name);

test('every card here plays fully', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('skip the draw step; the Skullcap draws one more', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Quiet Test');
  endTurn(g, a.id); settle(g);
  endTurn(g, b.id); settle(g);
  assert.equal(g.turn.active, a.id);
  const hand = zone(g, a.id, 'hand').length;
  for (let i = 0; i < 5 && g.turn.step !== 'main1'; i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(g); }
  assert.equal(zone(g, a.id, 'hand').length, hand, 'no draw');
  const toMain = (gg, aa, bb, cap) => {
    if (cap) put(gg, aa.id, 'Skullcap Test');
    endTurn(gg, aa.id); settle(gg);
    const before = zone(gg, aa.id, 'hand').length; // cards drawn in the next turn (the Skullcap may have come out of the hand)
    endTurn(gg, bb.id); settle(gg);
    for (let i = 0; i < 5 && gg.turn.step !== 'main1'; i++) { try { gg.act(aa.id, { type: 'nextStep' }); } catch { /* */ } settle(gg); }
    return zone(gg, aa.id, 'hand').length - before;
  };
  const p1 = playing(2), p2 = playing(2);
  assert.equal(toMain(p2.g, p2.a, p2.b, true), toMain(p1.g, p1.a, p1.b, false) + 1, 'one more card with the Skullcap');
});

test('Demonic Tutor offers any card; Justice Strike hurts the creature itself', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Swamp', 'Swamp', 'Mountain', 'Plains');
  const hand = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Tutor Test');
  let kinds = null;
  settle(g, (c) => { kinds = c.options.length; return [c.options[0].value]; });
  assert.ok(kinds > 5, 'every card in the library');
  assert.equal(zone(g, a.id, 'hand').length, hand + 1, 'the tutor came into the hand and left; the found card stays');
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Mountain', 'Plains');
  cast(g, a.id, 'Strike Test', { targets: [bears] });
  settle(g);
  assert.ok(!g.zones.battlefield.includes(bears), '2 damage to a 2/2');
});

test('the Harpy drains everyone; the Drake bounces one of yours', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Swamp', 'Swamp');
  cast(g, a.id, 'Harpy Test');
  settle(g);
  assert.equal(a.life, 19);
  assert.equal(b.life, 19);
  const bears = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Island');
  cast(g, a.id, 'Drake Test');
  for (let i = 0; i < 20; i++) {
    const c = choiceOf(g, a.id);
    if (c) { g.act(a.id, { type: 'choose', id: c.id, values: [c.options.find((o) => o.value === bears)?.value ?? c.options[0].value] }); continue; }
    if (!g.zones.stack.length) break;
    for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* */ } }
  }
  settle(g);
  assert.ok(!g.zones.battlefield.includes(bears) || !named(g, 'Drake Test'), 'a creature of yours went back');
});

test('Cumber Stone shrinks theirs, the Lancer strikes first when attacking, Minas Tirith wants a legend', () => {
  const { g, a, b } = playing(2);
  const theirs = put(g, b.id, 'Grizzly Bears');
  const mine = put(g, a.id, 'Grizzly Bears');
  put(g, a.id, 'Cumber Test');
  assert.equal(characteristics(g, obj(g, theirs)).power, 1);
  assert.equal(characteristics(g, obj(g, mine)).power, 2);
  const lancer = put(g, a.id, 'Lancer Test');
  assert.ok(!hasKeyword(g, obj(g, lancer), 'first strike'));
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: lancer, target: b.id });
  assert.ok(hasKeyword(g, obj(g, lancer), 'first strike'));
  const { g: g2, a: a2 } = playing(2);
  g2.act(a2.id, { type: 'move', uid: toHand(g2, a2.id, 'Tirith Test'), to: 'battlefield', play: true });
  assert.equal(obj(g2, named(g2, 'Tirith Test')).tapped, true);
  const { g: g3, a: a3 } = playing(2);
  put(g3, a3.id, 'Quiet Test');
  g3.act(a3.id, { type: 'move', uid: toHand(g3, a3.id, 'Tirith Test'), to: 'battlefield', play: true });
  assert.equal(obj(g3, named(g3, 'Tirith Test')).tapped, false);
});
