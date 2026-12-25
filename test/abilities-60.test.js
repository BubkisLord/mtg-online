// Batch 10 of the hand-played deck cards: Dinosaur Egg, Quartzwood Crasher, Runic Armasaur ("of a creature or land"), Reincarnation
// (a granted "when it dies this turn"), Insatiable Frugivore and Arthur, Marigold Knight.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { EFFECTS } from '../server/game/effects.js';
import { syncStack } from '../server/game/stack.js';

const EXTRA = [
  ['Dinosaur Egg', '{1}{G}', 'Creature — Dinosaur Egg', 'Evolve (Whenever a creature you control enters, if that creature has greater power or toughness than this creature, put a +1/+1 counter on this creature.)\nWhen this creature dies, you may discover X, where X is its toughness.', '0/3', ['Evolve']],
  ['Quartzwood Crasher', '{2}{R}{R}{G}', 'Creature — Dinosaur Beast', 'Trample\nWhenever one or more creatures you control with trample deal combat damage to a player, create an X/X green Dinosaur Beast creature token with trample, where X is the amount of damage those creatures dealt to that player.', '6/6', ['Trample']],
  ['Runic Armasaur', '{1}{G}{G}', 'Creature — Dinosaur', "Whenever an opponent activates an ability of a creature or land that isn't a mana ability, you may draw a card.", '2/5'],
  ['Reincarnation', '{G}{G}', 'Instant', "Choose target creature. When that creature dies this turn, return a creature card from its owner's graveyard to the battlefield under the control of that creature's owner."],
  ['Insatiable Frugivore', '{4}{B}', 'Creature — Raccoon', 'When this creature enters, create a Food token, then you may exile three cards from your graveyard. If you do, repeat this process.\n{3}{B}, Sacrifice X Foods: Creatures you control get +X/+0 and gain menace until end of turn.', '3/3'],
  ['Arthur, Marigold Knight', '{1}{R}{W}', 'Legendary Creature — Mouse Knight', "Haste\nWhenever Arthur and at least one other creature attack, look at the top six cards of your library. You may put a creature card from among them onto the battlefield tapped and attacking. Put the rest on the bottom of your library in a random order. Return that creature to its owner's hand at end of combat.", '3/3', ['Haste']],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Giant Test', '{4}{G}', 'Creature — Giant', '', '5/5'],
  ['Pinger Test', '{1}{R}', 'Creature — Goblin', '{T}: This creature deals 1 damage to any target.', '1/1'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Bear Test', 14], ['Forest', 10], ['Swamp', 10], ['Mountain', 10], ['Plains', 10]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
function settle(g, pick = null) {
  for (let i = 0; i < 80; i++) {
    const c = g.choices[0];
    if (c) { const o = (pick && c.options.find((x) => pick(x, c))) || null; g.act(c.pid, { type: 'choose', id: c.id, values: o ? [].concat(o.value) : c.options.slice(0, Math.max(1, c.min || 0)).map((x) => x.value) }); continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)).startsWith(n));
const kill = (g, uid, pid) => { EFFECTS.destroy(g, { controller: pid, targets: [uid], part: {}, source: null }, true, { to: 'target' }); syncStack(g); };
const toYard = (g, pid, name) => { const u = toHand(g, pid, name); const h = zone(g, pid, 'hand'); h.splice(h.indexOf(u), 1); zone(g, pid, 'graveyard').push(u); obj(g, u).zone = 'graveyard'; return u; };
const toStep = (g, p, step) => { for (let i = 0; i < 14 && g.turn.step !== step; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g); } };

test('statuses', () => {
  for (const [n] of EXTRA.slice(0, 6)) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Dinosaur Egg: evolves, and discovers its toughness when it dies', () => {
  const { g, a } = playing(2);
  const egg = put(g, a.id, 'Dinosaur Egg'); settle(g);
  put(g, a.id, 'Giant Test'); settle(g);
  assert.equal(obj(g, egg).counters?.['+1/+1'], 1);
  const before = g.events.length;
  kill(g, egg, a.id); settle(g, (o) => o.value === true || o.value === 'yes' || o.value === 'cast');
  assert.ok(g.events.slice(before).some((e) => /discover/i.test(e.text || '')));
});

test('Quartzwood Crasher: an X/X Dinosaur Beast for the damage tramplers dealt', () => {
  const { g, a, b } = playing(2);
  const q = put(g, a.id, 'Quartzwood Crasher');
  (g.trig ||= []).push({ type: 'combatDamageHits', hits: [{ controller: a.id, player: b.id, n: 6, snap: obj(g, q) }] });
  syncStack(g); settle(g);
  const beast = named(g, 'Dinosaur Beast')[0];
  assert.ok(beast);
  assert.equal(characteristics(g, obj(g, beast)).power, 6);
  assert.ok(hasKeyword(g, obj(g, beast), 'trample'));
});

test("Runic Armasaur: draws for an opponent's creature ability", () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Runic Armasaur');
  const pg = put(g, b.id, 'Pinger Test'); obj(g, pg).summoningSick = false;
  const h = zone(g, a.id, 'hand').length;
  g.act(b.id, { type: 'activate', uid: pg, index: 0, targets: [a.id] }); settle(g, (o) => o.value === true || o.value === 'yes');
  assert.equal(zone(g, a.id, 'hand').length, h + 1);
});

test('Reincarnation: when the creature dies this turn, a creature card comes back for its owner', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, b.id, 'Bear Test');
  toYard(g, b.id, 'Giant Test');
  lands(g, a.id, 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Reincarnation'), targets: [bear] }); settle(g);
  kill(g, bear, b.id); settle(g, (o) => /Giant/.test(o.label || ''));
  const giant = named(g, 'Giant Test')[0];
  assert.ok(giant);
  assert.equal(obj(g, giant).controller, b.id);
});

test('Insatiable Frugivore: a Food, then more for three cards each; Foods pump the team', () => {
  const { g, a } = playing(2);
  for (let i = 0; i < 6; i++) toYard(g, a.id, 'Plains');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Insatiable Frugivore'); settle(g, (o) => o.value === 'yes');
  assert.equal(named(g, 'Food').length, 3);
  assert.equal(zone(g, a.id, 'graveyard').length, 0);
  const fr = named(g, 'Insatiable Frugivore')[0];
  g.act(a.id, { type: 'untapAll' });
  g.act(a.id, { type: 'activate', uid: fr, index: 0, x: 2 }); settle(g);
  assert.equal(named(g, 'Food').length, 1);
  assert.equal(characteristics(g, obj(g, fr)).power, 5);
  assert.ok(hasKeyword(g, obj(g, fr), 'menace'));
});

test('Arthur: with another attacker, a creature from the top six joins the attack and returns at end of combat', () => {
  const { g, a, b } = playing(2);
  const ar = put(g, a.id, 'Arthur, Marigold Knight'), bear = put(g, a.id, 'Bear Test');
  obj(g, bear).summoningSick = false;
  toStep(g, a, 'attackers');
  for (const u of [ar, bear]) g.act(a.id, { type: 'attack', uid: u, target: b.id });
  const lib = zone(g, a.id, 'library');
  const want = lib.slice(0, 6).find((u) => /\bCreature\b/.test(g.card(obj(g, u).card).type));
  const name = want && g.cardName(obj(g, want));
  g.act(a.id, { type: 'declareAttackers' }); settle(g, (o) => o.value === want);
  if (want) {
    const now = g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === name && obj(g, u).attacking != null && u !== bear);
    assert.ok(now, 'it attacks');
    assert.ok(obj(g, now).tapped);
    try { g.act(b.id, { type: 'declareBlockers' }); } catch { /* */ }
    toStep(g, a, 'main2');
    assert.ok(zone(g, a.id, 'hand').some((u) => g.cardName(obj(g, u)) === name));
  }
});
