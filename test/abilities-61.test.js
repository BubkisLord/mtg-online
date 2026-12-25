// Batch 11 of the hand-played deck cards: Rootcast Apprenticeship (a mode chosen more than once), Wall of Roots (a counter as the
// cost of a mana ability), Careful Cultivation (channel), Portal Mage, Surtland Elementalist, Katsumasa and Mobilizer Mech ("becomes
// crewed").
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';

const EXTRA = [
  ['Rootcast Apprenticeship', '{3}{G}', 'Sorcery', 'Choose three. You may choose the same mode more than once.\n• Put two +1/+1 counters on target creature.\n• Create a token that\'s a copy of target token you control.\n• Target player creates a 1/1 green Squirrel creature token.\n• Target opponent sacrifices a nontoken artifact of their choice.'],
  ['Wall of Roots', '{1}{G}', 'Creature — Plant Wall', 'Defender\nPut a -0/-1 counter on this creature: Add {G}. Activate only once each turn.', '0/5', ['Defender']],
  ['Careful Cultivation', '{2}{G}', 'Enchantment — Aura', 'Enchant artifact or creature\nAs long as enchanted permanent is a creature, it gets +1/+3 and has reach and "{T}: Add {G}{G}."\nChannel — {1}{G}, Discard this card: Create a 1/1 green Human Monk creature token with "{T}: Add {G}."', null, ['Enchant', 'Channel']],
  ['Portal Mage', '{2}{U}', 'Creature — Human Wizard', 'Flash\nWhen this creature enters during the declare attackers step, you may reselect which player or permanent target attacking creature is attacking. (It can\'t attack its controller or their permanents.)', '2/2', ['Flash']],
  ['Surtland Elementalist', '{5}{U}{U}', 'Creature — Giant Wizard', 'As an additional cost to cast this spell, reveal a Giant card from your hand or pay {2}.\nWhenever this creature attacks, you may cast an instant or sorcery spell from your hand without paying its mana cost.', '8/8'],
  ['Katsumasa, the Animator', '{2}{U}', 'Legendary Creature — Human Artificer', '{2}{U}: Until end of turn, target noncreature artifact you control becomes an artifact creature and gains flying. If it\'s not a Vehicle, it has base power and toughness 1/1 until end of turn.\nAt the beginning of your upkeep, put a +1/+1 counter on each of up to three target noncreature artifacts.', '2/2'],
  ['Mobilizer Mech', '{1}{U}', 'Artifact — Vehicle', 'Flying\nWhenever this Vehicle becomes crewed, up to one other target Vehicle you control becomes an artifact creature until end of turn.\nCrew 3', '3/4', ['Flying', 'Crew']],
  ['Rendmaw, Creaking Nest', '{3}{B}{G}', 'Legendary Creature — Scarecrow', 'Reach, menace\nWhen Rendmaw enters and whenever you play a card with two or more card types, each player creates a tapped 2/2 black Bird creature token with flying. The tokens are goaded for the rest of the game. (They attack each combat if able and attack a player other than you if able.)', '5/5', ['Reach', 'Menace']],
  ['Pollywog Prodigy', '{U}', 'Creature — Frog Wizard', "Evolve (Whenever a creature you control enters, if that creature has greater power or toughness than this creature, put a +1/+1 counter on this creature.)\nWhenever an opponent casts a noncreature spell with mana value less than this creature's power, draw a card.", '0/1', ['Evolve']],
  ['Rapid Augmenter', '{1}{U}{R}', 'Creature — Otter Artificer', "Haste\nWhenever another creature you control with base power 1 enters, it gains haste until end of turn.\nWhenever another creature you control enters, if it wasn't cast, put a +1/+1 counter on this creature and this creature can't be blocked this turn.", '1/3', ['Haste']],
  ['Golem Test', '{3}', 'Artifact Creature — Golem', '', '1/1'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Relic Test', '{2}', 'Artifact', ''],
  ['Cart Test', '{2}', 'Artifact — Vehicle', 'Crew 1', '4/4', ['Crew']],
  ['Bolt Test', '{R}', 'Instant', 'Bolt Test deals 3 damage to any target.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Bear Test', 10], ['Forest', 10], ['Island', 10], ['Mountain', 10]]), db);
const { playing, obj, lands, put, zone, toHand } = T;
function settle(g, pick = null) {
  for (let i = 0; i < 80; i++) {
    const c = g.choices[0];
    if (c) { const o = (pick && c.options.find((x) => pick(x, c))) || null; g.act(c.pid, { type: 'choose', id: c.id, values: o ? [].concat(o.value) : c.options.slice(0, Math.max(1, c.min || 0)).map((x) => x.value) }); continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)).startsWith(n));
const toStep = (g, p, step) => { for (let i = 0; i < 14 && g.turn.step !== step; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g); } };
const firstChoice = (g) => { for (let i = 0; i < 20 && !g.choices[0] && g.priority; i++) g.tick(g.priority.endsAt); return g.choices[0]; };

test('statuses', () => {
  for (const [n] of EXTRA.slice(0, 10)) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Rootcast Apprenticeship: the same mode three times', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, a.id, 'Bear Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Rootcast Apprenticeship'), modes: [0, 0, 2], targets: [[bear], [bear], [b.id]] }); settle(g);
  assert.equal(obj(g, bear).counters['+1/+1'], 4);
  assert.equal(named(g, 'Squirrel').filter((u) => obj(g, u).controller === b.id).length, 1);
});

test('Wall of Roots: a -0/-1 counter for {G}, once each turn', () => {
  const { g, a } = playing(2);
  const w = put(g, a.id, 'Wall of Roots');
  g.act(a.id, { type: 'activate', uid: w, index: 0 }); settle(g);
  assert.equal(a.manaPool.G, 1);
  assert.equal(characteristics(g, obj(g, w)).toughness, 4);
  assert.throws(() => g.act(a.id, { type: 'activate', uid: w, index: 0 }));
});

test('Careful Cultivation: +1/+3, reach and {G}{G}; channel makes a Monk', () => {
  const { g, a } = playing(2);
  const bear = put(g, a.id, 'Bear Test'); obj(g, bear).summoningSick = false;
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Careful Cultivation'), targets: [bear] }); settle(g);
  const c = characteristics(g, obj(g, bear));
  assert.deepEqual([c.power, c.toughness], [3, 5]);
  assert.ok(hasKeyword(g, obj(g, bear), 'reach'));
  g.act(a.id, { type: 'tap', uid: bear, mana: 'G' }); settle(g);
  assert.equal(a.manaPool.G, 2);
  lands(g, a.id, 'Forest', 'Forest');
  const cc = toHand(g, a.id, 'Careful Cultivation');
  g.act(a.id, { type: 'activate', uid: cc, index: 0 }); settle(g);
  assert.equal(named(g, 'Human Monk').length, 1);
});

test('Portal Mage: an attacker turns to another player', () => {
  const { g, a, b, c } = playing(3);
  const bear = put(g, a.id, 'Bear Test'); obj(g, bear).summoningSick = false;
  toStep(g, a, 'attackers');
  g.act(a.id, { type: 'attack', uid: bear, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  g.turn.step = 'attackers'; // flashed in while the attack is declared (the test's priority passes on its own)
  const pm = put(g, b.id, 'Portal Mage');
  const ch = firstChoice(g);
  if (ch?.kind === 'trigger') g.act(ch.pid, { type: 'choose', id: ch.id, values: [bear] });
  settle(g, (o) => o.value === c.id);
  assert.ok(pm);
  assert.equal(obj(g, bear).attacking, c.id);
});

test('Surtland Elementalist: an instant from hand, free, as it attacks', () => {
  const { g, a, b } = playing(2);
  const s = put(g, a.id, 'Surtland Elementalist'); obj(g, s).summoningSick = false;
  toHand(g, a.id, 'Bolt Test');
  toStep(g, a, 'attackers');
  g.act(a.id, { type: 'attack', uid: s, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  settle(g, (o, c) => (c.kind === 'trigger' ? o.value === b.id : o.value === true || o.value === 'yes' || /Bolt/.test(o.label || '')));
  assert.ok(b.life <= 17, `life ${b.life}`);
});

test('Katsumasa: a noncreature artifact becomes a 1/1 flyer; a Vehicle keeps its size', () => {
  const { g, a } = playing(2);
  const k = put(g, a.id, 'Katsumasa, the Animator'), r = put(g, a.id, 'Relic Test'), cart = put(g, a.id, 'Cart Test');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Island', 'Island');
  g.act(a.id, { type: 'activate', uid: k, index: 0, targets: [r] }); settle(g);
  let c = characteristics(g, obj(g, r));
  assert.ok(c.creature); assert.equal(c.power, 1); assert.ok(hasKeyword(g, obj(g, r), 'flying'));
  g.act(a.id, { type: 'activate', uid: k, index: 0, targets: [cart] }); settle(g);
  c = characteristics(g, obj(g, cart));
  assert.ok(c.creature); assert.equal(c.power, 4);
});

test('Mobilizer Mech: crewing it animates another Vehicle', () => {
  const { g, a } = playing(2);
  const mm = put(g, a.id, 'Mobilizer Mech'), cart = put(g, a.id, 'Cart Test');
  const pilots = [0, 1].map(() => { const x = put(g, a.id, 'Bear Test'); obj(g, x).summoningSick = false; return x; });
  const crew = g.objects.get(mm);
  g.act(a.id, { type: 'activate', uid: mm, index: 0, crew: pilots }); settle(g, (o, c) => c.kind === 'trigger' && o.value === cart);
  assert.ok(characteristics(g, crew).creature, 'the Mech is crewed');
  assert.ok(characteristics(g, obj(g, cart)).creature, 'the other Vehicle too');
});

test('Rendmaw: each player gets a tapped, goaded Bird as it enters and for a card with two card types', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Rendmaw, Creaking Nest'); settle(g);
  let birds = named(g, 'Bird');
  assert.equal(birds.length, 2);
  assert.ok(birds.every((u) => obj(g, u).tapped && obj(g, u).goadedForever?.includes(a.id)));
  lands(g, a.id, 'Island', 'Island', 'Island');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Golem Test') }); settle(g);
  assert.equal(named(g, 'Bird').length, 4);
  assert.ok(b);
});

test('Pollywog Prodigy: draws when an opponent casts a cheaper noncreature spell', () => {
  const { g, a, b } = playing(2);
  const pp = put(g, a.id, 'Pollywog Prodigy'); obj(g, pp).counters = { '+1/+1': 2 };
  const h = zone(g, a.id, 'hand').length;
  lands(g, b.id, 'Mountain');
  g.turn.active = b.id;
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Bolt Test'), targets: [a.id] }); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, h + 1);
});

test('Rapid Augmenter: haste for base power 1; a counter and unblockable when one enters uncast', () => {
  const { g, a } = playing(2);
  const ra = put(g, a.id, 'Rapid Augmenter');
  const golem = put(g, a.id, 'Golem Test'); settle(g);
  assert.ok(hasKeyword(g, obj(g, golem), 'haste'));
  assert.equal(obj(g, ra).counters?.['+1/+1'], 1);
  assert.ok(hasKeyword(g, obj(g, ra), 'unblockable'));
  lands(g, a.id, 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Bear Test') }); settle(g);
  assert.equal(obj(g, ra).counters['+1/+1'], 1, 'a cast creature adds none');
});
