// Activated abilities and static effects, twenty-fifth round: "When you control no Islands, sacrifice this creature",
// "Attach this Aura to target creature you control", "Activate no more than twice each turn", "Those creatures don't
// untap during their controller's next untap step", "If a creature dealt damage this way would die this turn, exile it
// instead", "costs {1} less to cast for each creature card in your graveyard", "draw a card at the beginning of the next
// turn's upkeep", and "target creature defending player controls".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { matches } from '../server/game/targets-filter.js';

const EXTRA = [
  ['Fish Test', '{U}{U}', 'Creature — Fish', 'When you control no Islands, sacrifice this creature.', '4/1'],
  ['Umbra Test', '{2}{W}', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature has lifelink.\n{1}{W}: Attach this Aura to target creature you control.'],
  ['Imp Test', '{2}{B}', 'Creature — Imp', '{B}: This creature gets +1/+0 until end of turn. Activate no more than twice each turn.', '1/1'],
  ['Breath Test', '{2}{U}', 'Instant', "Tap up to two target creatures. Those creatures don't untap during their controller's next untap step."],
  ['Pillar Test', '{R}', 'Sorcery', 'Pillar Test deals 2 damage to any target. If a creature dealt damage this way would die this turn, exile it instead.'],
  ['Tree Test', '{7}{G}', 'Creature — Zombie Treefolk', 'This spell costs {1} less to cast for each creature card in your graveyard.', '10/10'],
  ['Pigeon Test', '{1}{W}', 'Creature — Bird', "Flying\nWhen this creature enters, draw a card at the beginning of the next turn's upkeep.", '1/1', ['Flying']],
  ['Diversion Test', '{3}{W}', 'Creature — Human Scout', 'Whenever this creature attacks, tap target creature defending player controls.', '2/2'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Grizzly Bears', 8], ['Plains', 10], ['Island', 10], ['Swamp', 10], ['Mountain', 10], ['Forest', 10]]), db);
const { playing, obj, lands, put, cast, zone, abilities, toHand } = T;
function settle(g, answer) {
  for (let i = 0; i < 40; i++) {
    const c = g.choices[0];
    if (c) { g.act(c.pid, { type: 'choose', id: c.id, values: answer ? answer(c) : c.options.slice(0, c.min || 1).map((o) => o.value) }); continue; }
    if (g.zones.stack.length) { for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const activate = (g, pid, uid, re, extra = {}) => g.act(pid, { type: 'activate', uid, index: abilities(g, pid, uid).find((x) => re.test(x.text)).index, ...extra });

test('every card here plays fully', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('the Fish goes when its Islands are gone; the Umbra moves', () => {
  const { g, a } = playing(2);
  const isle = put(g, a.id, 'Island');
  const fish = put(g, a.id, 'Fish Test');
  settle(g);
  assert.ok(g.zones.battlefield.includes(fish));
  g.act(a.id, { type: 'move', uid: isle, to: 'graveyard' });
  settle(g);
  assert.ok(!g.zones.battlefield.includes(fish), 'no Islands: sacrificed');
  const bears = put(g, a.id, 'Grizzly Bears'), other = put(g, a.id, 'Grizzly Bears');
  const umbra = put(g, a.id, 'Umbra Test');
  obj(g, umbra).attachedTo = bears;
  lands(g, a.id, 'Plains', 'Plains');
  activate(g, a.id, umbra, /Attach/, { targets: [other] });
  settle(g);
  assert.equal(obj(g, umbra).attachedTo, other);
});

test('the Imp pumps at most twice a turn', () => {
  const { g, a } = playing(2);
  const imp = put(g, a.id, 'Imp Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp');
  activate(g, a.id, imp, /gets/); settle(g);
  activate(g, a.id, imp, /gets/); settle(g);
  assert.equal(characteristics(g, obj(g, imp)).power, 3);
  assert.throws(() => activate(g, a.id, imp, /gets/), /twice/);
});

test('Frost Breath holds two creatures; Pillar of Flame exiles what it kills', () => {
  const { g, a, b } = playing(2);
  const x = put(g, b.id, 'Grizzly Bears'), y = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Island', 'Island', 'Island');
  cast(g, a.id, 'Breath Test', { targets: [x, y] });
  settle(g);
  lands(g, a.id, 'Mountain');
  assert.ok(obj(g, x).tapped && obj(g, y).tapped && obj(g, x).skipNextUntap && obj(g, y).skipNextUntap);
  cast(g, a.id, 'Pillar Test', { targets: [x] });
  settle(g);
  assert.ok(!g.zones.battlefield.includes(x));
  assert.ok(!zone(g, b.id, 'graveyard').some((u) => g.cardName(obj(g, u)) === 'Grizzly Bears'));
});

test('Ghoultree costs less for each creature card in your graveyard', () => {
  const { g, a } = playing(2);
  for (let i = 0; i < 5; i++) g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Grizzly Bears'), to: 'graveyard' });
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Tree Test');
  settle(g);
  assert.ok(g.zones.battlefield.some((u) => g.cardName(obj(g, u)) === 'Tree Test'));
});

test('Carrier Pigeons draws at the next upkeep; Master of Diversion taps a defender', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Plains', 'Plains');
  cast(g, a.id, 'Pigeon Test');
  settle(g);
  const hand = zone(g, a.id, 'hand').length;
  endTurn(g, a.id); settle(g);
  assert.ok(zone(g, a.id, 'hand').length >= hand + 1, 'drew at the next upkeep');
  const { g: g2, a: a2, b: b2 } = playing(2);
  const scout = put(g2, a2.id, 'Diversion Test');
  const theirs = put(g2, b2.id, 'Grizzly Bears'), mine = put(g2, a2.id, 'Grizzly Bears');
  g2.act(a2.id, { type: 'nextStep', to: 'attackers' });
  g2.act(a2.id, { type: 'attack', uid: scout, target: b2.id });
  const ctx = { controller: a2.id, source: scout };
  assert.ok(matches(g2, 'creature.defending', obj(g2, theirs), ctx));
  assert.ok(!matches(g2, 'creature.defending', obj(g2, mine), ctx));
});
