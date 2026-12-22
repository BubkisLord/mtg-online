// Ways to cast a card, and choices as it enters: blitz, warp, surge, mayhem, jump-start, plot, megamorph; riot, unleash,
// devour, sunburst. And rules sentences read with them: bloodrush, switching power and toughness, damage divided among
// targets, "untap it and gain control of it", mana for mana, and tokens that say "It has …".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { activatedOf } from '../server/game/triggers.js';
import { cantBlock } from '../server/game/combat.js';

const EXTRA = [
  ['Blitz Kw', '{4}{R}', 'Creature — Human', 'Blitz {R}', '3/1', ['Blitz']],
  ['Warp Kw', '{1}{R}', 'Creature — Robot', 'Warp {R}', '2/2', ['Warp']],
  ['Surge Kw', '{4}{R}', 'Sorcery', 'Surge {R}\nYou gain 3 life.', null, ['Surge']],
  ['Mayhem Kw', '{4}{R}', 'Creature — Goblin', 'Mayhem {R}', '2/2', ['Mayhem']],
  ['Jump Kw', '{R}', 'Sorcery', 'You gain 3 life.\nJump-start', null, ['Jump-start']],
  ['Plot Kw', '{4}{R}', 'Creature — Coyote', 'Plot {R}', '3/3', ['Plot']],
  ['Mega Kw', '{4}{R}', 'Creature — Dragon', 'Megamorph {R}', '4/4', ['Megamorph']],
  ['Riot Kw', '{R}', 'Creature — Goblin', 'Riot', '1/1', ['Riot']],
  ['Unleash Kw', '{R}', 'Creature — Goblin', 'Unleash', '1/1', ['Unleash']],
  ['Devour Kw', '{R}', 'Creature — Dragon', 'Devour 2', '1/1', ['Devour']],
  ['Sun Kw', '{3}', 'Artifact Creature — Golem', 'Sunburst', '0/1', ['Sunburst']],
  ['Prism Kw', '{2}', 'Artifact', 'Sunburst\n{T}, Remove a charge counter from this artifact: You gain 1 life.', null, ['Sunburst']],
  ['Rush Kw', '{4}{R}', 'Creature — Beast', 'Bloodrush — {R}, Discard this card: Target attacking creature gets +2/+1 and gains trample until end of turn.', '4/4'],
  ['Switch Kw', '{R}', 'Creature — Ouphe', "{R}: Switch this creature's power and toughness until end of turn.", '1/4'],
  ['Split Kw', '{R}', 'Sorcery', 'Split Kw deals 3 damage divided as you choose among any number of targets.'],
  ['Steal Kw', '{R}', 'Sorcery', 'Untap target creature and gain control of it until end of turn. That creature gains haste until end of turn.'],
  ['Relay Kw', '{2}', 'Artifact', '{1}: Add {W}, {B}, or {G}. Activate only once each turn.'],
  ['Scion Kw', '{R}', 'Sorcery', 'Create a 1/1 colorless Eldrazi Scion creature token. It has "Sacrifice this token: Add {C}."'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Grizzly Bears', 4], ...['Plains', 'Island', 'Mountain', 'Forest'].map((l) => [l, 8])]), db);
const { playing, obj, put, toHand, lands, zone, resolveAll, choiceOf, tokens, throwsGame } = T;
const settle = (g) => { for (let i = 0; i < 4; i++) { resolveAll(g); for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } } };
const counters = (g, u, k = '+1/+1') => obj(g, u).counters?.[k] || 0;
const on = (g, name) => g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === name);
const named = (g, zoneUids, name) => zoneUids.find((u) => g.cardName(obj(g, u)) === name);
const cast = (g, p, uid, extra = {}) => { g.act(p.id, { type: 'cast', uid, ...extra }); settle(g); };
const choose = (g, p, pick) => { const c = choiceOf(g, p.id); g.act(p.id, { type: 'choose', id: c.id, values: [].concat(pick(c)) }); settle(g); };
const nextTurnOf = (g, p) => { for (let i = 0; i < 40 && !(i && g.turn.active === p.id && g.turn.step === 'main1'); i++) { const t = g.turn.number; while (g.turn.number === t) { g.act(g.turn.active, { type: 'endTurn' }); settle(g); const c = g.stateFor(g.turn.active); if (c.discard) g.act(g.turn.active, { type: 'discardToHand', uids: zone(g, g.turn.active, 'hand').slice(0, c.discard) }); } while (g.turn.step !== 'main1') g.act(g.turn.active, { type: 'nextStep' }); } };
const start = (n = 2, ...ls) => { const x = playing(n); lands(x.g, x.a.id, ...(ls.length ? ls : ['Mountain', 'Mountain'])); return x; };

test('every card here plays fully', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('blitz: haste, sacrificed at the end step, and a card for it', () => {
  const { g, a } = start();
  cast(g, a, toHand(g, a.id, 'Blitz Kw'), { alt: 'blitz' });
  const u = on(g, 'Blitz Kw'), hand = zone(g, a.id, 'hand').length;
  assert.ok(characteristics(g, obj(g, u)).keywords.has('haste'));
  g.act(a.id, { type: 'nextStep', to: 'end' }); while (g.turn.step !== 'end') g.act(a.id, { type: 'nextStep' }); settle(g); // it could attack, so the turn stops there
  assert.equal(on(g, 'Blitz Kw'), undefined);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
});

test('warp: exiled at the end step, then cast again on a later turn only', () => {
  const { g, a } = start();
  cast(g, a, toHand(g, a.id, 'Warp Kw'), { alt: 'warp' });
  assert.ok(on(g, 'Warp Kw'));
  g.act(a.id, { type: 'nextStep', to: 'end' }); settle(g);
  const x = named(g, g.zones.exile, 'Warp Kw');
  assert.ok(x);
  throwsGame(() => g.act(a.id, { type: 'cast', uid: x }));
  nextTurnOf(g, a);
  assert.ok(g.stateFor(a.id).mana.castable[x]?.[0].ok, 'offered');
  cast(g, a, x);
  assert.ok(on(g, 'Warp Kw'));
  g.act(a.id, { type: 'nextStep', to: 'end' }); settle(g);
  assert.ok(on(g, 'Warp Kw'), 'for good this time');
});

test('surge only after another spell; mayhem only when just discarded', () => {
  const { g, a } = start();
  const s = toHand(g, a.id, 'Surge Kw');
  throwsGame(() => g.act(a.id, { type: 'cast', uid: s, alt: 'surge' }), /another spell/);
  cast(g, a, toHand(g, a.id, 'Unleash Kw'));
  choose(g, a, (c) => c.options[1].value);
  cast(g, a, s, { alt: 'surge' });
  assert.equal(a.life, 23);
  const { g: h, a: b } = start();
  const m = toHand(h, b.id, 'Mayhem Kw');
  h.act(b.id, { type: 'move', uid: m, to: 'graveyard' });
  cast(h, b, named(h, zone(h, b.id, 'graveyard'), 'Mayhem Kw'), { alt: 'mayhem' });
  const u = on(h, 'Mayhem Kw');
  assert.ok(u);
  h.act(b.id, { type: 'move', uid: u, to: 'graveyard' });
  throwsGame(() => h.act(b.id, { type: 'cast', uid: named(h, zone(h, b.id, 'graveyard'), 'Mayhem Kw'), alt: 'mayhem' }), /discarded it this turn/);
});

test('jump-start: from the graveyard for a card, then exiled', () => {
  const { g, a } = start();
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Jump Kw'), to: 'graveyard' });
  const j = named(g, zone(g, a.id, 'graveyard'), 'Jump Kw'), spare = toHand(g, a.id, 'Forest');
  throwsGame(() => g.act(a.id, { type: 'cast', uid: j, alt: 'jump-start' }), /discard/);
  assert.ok(g.stateFor(a.id).mana.castable[j][0].discard.includes(spare));
  cast(g, a, j, { alt: 'jump-start', discard: spare });
  assert.equal(a.life, 23);
  assert.ok(named(g, g.zones.exile, 'Jump Kw'));
});

test('plot: exiled now, free on a later turn, in a main phase', () => {
  const { g, a, b } = start();
  const p = toHand(g, a.id, 'Plot Kw');
  g.act(a.id, { type: 'activate', uid: p, index: 0 });
  const x = named(g, g.zones.exile, 'Plot Kw');
  assert.ok(x && !g.zones.stack.length);
  throwsGame(() => g.act(a.id, { type: 'cast', uid: x }));
  nextTurnOf(g, b);
  throwsGame(() => g.act(a.id, { type: 'cast', uid: x }), /your own turn/);
  nextTurnOf(g, a);
  for (const u of g.zones.battlefield) if (obj(g, u).controller === a.id) obj(g, u).tapped = true;
  cast(g, a, x);
  assert.ok(on(g, 'Plot Kw'), 'cast without mana');
});

test('megamorph: a +1/+1 counter as it turns up', () => {
  const { g, a } = start(2, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Mega Kw'), alt: 'megamorph' }); settle(g);
  const u = g.zones.battlefield.find((x) => obj(g, x).faceDown);
  g.act(a.id, { type: 'activate', uid: u, index: 0 });
  assert.deepEqual([obj(g, u).faceDown, counters(g, u)], [false, 1]);
});

test('riot, unleash and devour: the choice as it enters', () => {
  const { g, a } = start(2, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  cast(g, a, toHand(g, a.id, 'Riot Kw')); choose(g, a, (c) => c.options[1].value);
  assert.ok(characteristics(g, obj(g, on(g, 'Riot Kw'))).keywords.has('haste'));
  cast(g, a, toHand(g, a.id, 'Unleash Kw')); choose(g, a, (c) => c.options[0].value);
  const u = on(g, 'Unleash Kw');
  assert.equal(counters(g, u), 1);
  assert.match(cantBlock(g, obj(g, u), null), /can't block/);
  obj(g, u).counters = {};
  assert.equal(cantBlock(g, obj(g, u), null), null, 'it can once the counter is gone');
  cast(g, a, toHand(g, a.id, 'Devour Kw')); choose(g, a, () => [u, on(g, 'Riot Kw')]);
  assert.equal(counters(g, on(g, 'Devour Kw')), 4);
  assert.equal(zone(g, a.id, 'graveyard').length, 2);
});

test('sunburst counts the colours spent', () => {
  const { g, a } = start(2, 'Mountain', 'Plains', 'Plains');
  cast(g, a, toHand(g, a.id, 'Sun Kw'));
  assert.equal(counters(g, on(g, 'Sun Kw')), 2);
  lands(g, a.id, 'Island', 'Forest');
  cast(g, a, toHand(g, a.id, 'Prism Kw'));
  assert.equal(counters(g, on(g, 'Prism Kw'), 'charge'), 2);
});

test('bloodrush on an attacker; switched power and toughness', () => {
  const { g, a, b } = start();
  const bears = put(g, a.id, 'Grizzly Bears'), sw = put(g, a.id, 'Switch Kw');
  const rush = toHand(g, a.id, 'Rush Kw');
  g.act(a.id, { type: 'activate', uid: sw, index: 0 }); settle(g);
  const size = (u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
  assert.deepEqual(size(sw), [4, 1]);
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: bears, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); settle(g);
  g.act(b.id, { type: 'declareBlockers' }); settle(g);
  g.act(a.id, { type: 'activate', uid: rush, index: activatedOf(g, obj(g, rush))[0].index, targets: [bears] }); settle(g);
  assert.deepEqual(size(bears), [4, 3]);
  assert.ok(characteristics(g, obj(g, bears)).keywords.has('trample'));
});

test('divided damage, a borrowed creature, mana for mana, a Scion', () => {
  const { g, a, b } = start(2, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  const x = put(g, b.id, 'Grizzly Bears');
  cast(g, a, toHand(g, a.id, 'Split Kw'), { targets: [b.id, x] });
  choose(g, a, (c) => c.options.find((o) => /^2 to/.test(o.label)).value);
  assert.deepEqual([b.life, obj(g, x).damage], [18, 1]);
  obj(g, x).tapped = true;
  cast(g, a, toHand(g, a.id, 'Steal Kw'), { targets: [x] });
  assert.deepEqual([obj(g, x).controller, obj(g, x).tapped], [a.id, false]);
  const r = put(g, a.id, 'Relay Kw');
  g.act(a.id, { type: 'activate', uid: r, index: 0 }); settle(g);
  assert.deepEqual(choiceOf(g, a.id).options.map((o) => o.value), ['W', 'B', 'G']);
  choose(g, a, () => 'B');
  assert.equal(a.manaPool.B, 1);
  cast(g, a, toHand(g, a.id, 'Scion Kw'));
  const [s] = tokens(g, 'Eldrazi Scion');
  g.act(a.id, { type: 'activate', uid: s.uid ?? s, index: 0 }); settle(g);
  assert.equal(a.manaPool.C, 1);
  assert.equal(tokens(g, 'Eldrazi Scion').length, 0);
});
