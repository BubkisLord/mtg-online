// Batch 9 of the hand-played deck cards: Skyclave Apparition, Plague Boiler, Skeletal Scrying (exile X cards from your graveyard
// as a cost), Empty the Laboratory, Replicating Ring, Old Stickfingers, Wrathful Raptors, Loamcrafter Faun, Destiny Spinner and
// Cemetery Tampering.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { EFFECTS, dealDamage } from '../server/game/effects.js';
import { syncStack } from '../server/game/stack.js';

const EXTRA = [
  ['Skyclave Apparition', '{1}{W}{W}', 'Creature — Kor Spirit', "When this creature enters, exile up to one target nonland, nontoken permanent you don't control with mana value 4 or less.\nWhen this creature leaves the battlefield, the exiled card's owner creates an X/X blue Illusion creature token, where X is the mana value of the exiled card.", '2/2'],
  ['Plague Boiler', '{3}', 'Artifact', 'At the beginning of your upkeep, put a plague counter on this artifact.\n{1}{B}{G}: Put a plague counter on this artifact or remove a plague counter from it.\nWhen this artifact has three or more plague counters on it, sacrifice it. If you do, destroy all nonland permanents.'],
  ['Skeletal Scrying', '{X}{B}', 'Instant', 'As an additional cost to cast this spell, exile X cards from your graveyard.\nYou draw X cards and you lose X life.'],
  ['Empty the Laboratory', '{X}{U}{U}', 'Sorcery', 'Sacrifice X Zombies, then reveal cards from the top of your library until you reveal a number of Zombie creature cards equal to the number of Zombies sacrificed this way. Put those cards onto the battlefield and the rest on the bottom of your library in a random order.'],
  ['Replicating Ring', '{3}', 'Snow Artifact', '{T}: Add one mana of any color.\nAt the beginning of your upkeep, put a night counter on this artifact. Then if it has eight or more night counters on it, remove all of them and create eight colorless snow artifact tokens named Replicated Ring with "{T}: Add one mana of any color."'],
  ['Old Stickfingers', '{X}{B}{G}', 'Legendary Creature — Horror', "When you cast this spell, reveal cards from the top of your library until you reveal X creature cards. Put all creature cards revealed this way into your graveyard, then put the rest on the bottom of your library in a random order.\nOld Stickfingers's power and toughness are each equal to the number of creature cards in your graveyard.", '*/*'],
  ['Wrathful Raptors', '{4}{R}', 'Creature — Dinosaur', "Trample\nWhenever a Dinosaur you control is dealt damage, it deals that much damage to any target that isn't a Dinosaur.", '5/4', ['Trample']],
  ['Loamcrafter Faun', '{2}{G}', 'Creature — Satyr Druid', 'When this creature enters, you may discard one or more land cards. When you do, return up to that many target nonland permanent cards from your graveyard to your hand.', '2/3'],
  ['Destiny Spinner', '{1}{G}', 'Enchantment Creature — Human', "Creature and enchantment spells you control can't be countered.\n{3}{G}: Target land you control becomes an X/X Elemental creature with trample and haste until end of turn, where X is the number of enchantments you control. It's still a land.", '2/3'],
  ['Cemetery Tampering', '{2}{B}', 'Enchantment', 'Hideaway 5 (When this enchantment enters, look at the top five cards of your library, exile one of them face down, then put the rest on the bottom of your library in a random order.)\nAt the beginning of your upkeep, you may mill three cards. Then if there are twenty or more cards in your graveyard, you may play the exiled card without paying its mana cost.', null, ['Hideaway']],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Zombie Test', '{1}{B}', 'Creature — Zombie', '', '2/2'],
  ['Dino Test', '{1}{R}', 'Creature — Dinosaur', '', '3/3'],
  ['Relic Test', '{2}', 'Artifact', ''],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Zombie Test', 12], ['Bear Test', 6], ['Forest', 10], ['Island', 10], ['Swamp', 10], ['Mountain', 10], ['Plains', 10]]), db);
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
const firstChoice = (g) => { for (let i = 0; i < 20 && !g.choices[0] && g.priority; i++) g.tick(g.priority.endsAt); return g.choices[0]; };

test('statuses', () => {
  for (const [n] of EXTRA.slice(0, 10)) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Skyclave Apparition: exiles a cheap permanent; when it leaves, the owner gets an X/X Illusion', () => {
  const { g, a, b } = playing(2);
  const relic = put(g, b.id, 'Relic Test');
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Skyclave Apparition');
  const c = firstChoice(g);
  assert.ok(c.options.some((o) => o.value === relic));
  g.act(c.pid, { type: 'choose', id: c.id, values: [relic] }); settle(g);
  assert.equal(named(g, 'Relic Test').length, 0);
  kill(g, named(g, 'Skyclave Apparition')[0], a.id); settle(g);
  const ill = named(g, 'Illusion')[0];
  assert.ok(ill);
  assert.equal(obj(g, ill).controller, b.id);
  assert.equal(characteristics(g, obj(g, ill)).power, 2);
});

test('Plague Boiler: the third counter sacrifices it and destroys every nonland permanent', () => {
  const { g, a, b } = playing(2);
  const pb = put(g, a.id, 'Plague Boiler'); obj(g, pb).counters = { plague: 2 };
  put(g, b.id, 'Bear Test');
  lands(g, a.id, 'Swamp', 'Forest', 'Forest');
  g.act(a.id, { type: 'activate', uid: pb, index: 0 }); settle(g, (o) => o.value === 'remove');
  assert.equal(obj(g, pb).counters.plague, 1);
  obj(g, pb).counters.plague = 2;
  g.act(a.id, { type: 'untapAll' });
  g.act(a.id, { type: 'activate', uid: pb, index: 0 }); settle(g, (o) => o.value === 'add');
  assert.equal(named(g, 'Plague Boiler').length, 0);
  assert.equal(named(g, 'Bear Test').length, 0);
  assert.ok(named(g, 'Forest').length >= 1);
});

test('Skeletal Scrying: exile X cards from your graveyard, draw X, lose X', () => {
  const { g, a } = playing(2);
  toYard(g, a.id, 'Bear Test'); toYard(g, a.id, 'Bear Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp');
  const sc = toHand(g, a.id, 'Skeletal Scrying');
  assert.throws(() => g.act(a.id, { type: 'cast', uid: sc, x: 3 }));
  const h = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'cast', uid: sc, x: 2 }); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, h - 1 + 2);
  assert.equal(a.life, 18);
  assert.equal(zone(g, a.id, 'graveyard').filter((u) => g.cardName(obj(g, u)) === 'Bear Test').length, 0);
});

test('Empty the Laboratory: sacrifice X Zombies, that many Zombie cards come back', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Zombie Test'); put(g, a.id, 'Zombie Test');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Empty the Laboratory'), x: 2 }); settle(g);
  assert.equal(named(g, 'Zombie Test').length, 2);
  assert.equal(zone(g, a.id, 'graveyard').filter((u) => g.cardName(obj(g, u)) === 'Zombie Test').length, 2);
});

test('Replicating Ring: the eighth night counter makes eight Replicated Rings', () => {
  const { g, a } = playing(2);
  const r = put(g, a.id, 'Replicating Ring'); obj(g, r).counters = { night: 7 };
  EFFECTS.ringNight(g, { controller: a.id, source: r });
  assert.ok(!obj(g, r).counters.night);
  const rings = named(g, 'Replicated Ring');
  assert.equal(rings.length, 8);
  g.act(a.id, { type: 'tap', uid: rings[0], mana: 'R' });
  assert.equal(a.manaPool.R, 1);
});

test('Old Stickfingers: X creature cards go to the graveyard as it is cast', () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Swamp', 'Forest', 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Old Stickfingers'), x: 2 }); settle(g);
  const yard = zone(g, a.id, 'graveyard').filter((u) => /\bCreature\b/.test(g.card(obj(g, u).card).type)).length;
  assert.equal(yard, 2);
  assert.equal(characteristics(g, obj(g, named(g, 'Old Stickfingers')[0])).power, 2);
});

test('Wrathful Raptors: damage to a Dinosaur is dealt again to a target that isn\'t one', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Wrathful Raptors'); const d = put(g, a.id, 'Dino Test'); const bd = put(g, b.id, 'Dino Test');
  dealDamage(g, null, d, 2, { controller: b.id }); syncStack(g);
  const c = firstChoice(g);
  assert.ok(!c.options.some((o) => o.value === bd), 'not a Dinosaur');
  g.act(c.pid, { type: 'choose', id: c.id, values: [b.id] }); settle(g);
  assert.equal(b.life, 18);
});

test('Loamcrafter Faun: discard lands, return that many nonland permanent cards', () => {
  const { g, a } = playing(2);
  const dead = toYard(g, a.id, 'Bear Test');
  const f1 = toHand(g, a.id, 'Forest');
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Loamcrafter Faun');
  const c = firstChoice(g);
  g.act(c.pid, { type: 'choose', id: c.id, values: [f1] });
  const c2 = g.choices[0];
  g.act(c2.pid, { type: 'choose', id: c2.id, values: [dead] }); settle(g);
  assert.ok(zone(g, a.id, 'hand').some((u) => g.cardName(obj(g, u)) === 'Bear Test'));
  assert.ok(zone(g, a.id, 'graveyard').some((u) => g.cardName(obj(g, u)) === 'Forest'));
});

test('Destiny Spinner: a land becomes an X/X Elemental for each enchantment', () => {
  const { g, a } = playing(2);
  const ds = put(g, a.id, 'Destiny Spinner'); put(g, a.id, 'Cemetery Tampering'); settle(g);
  const land = put(g, a.id, 'Forest');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  g.act(a.id, { type: 'activate', uid: ds, index: 0, targets: [land] }); settle(g);
  const c = characteristics(g, obj(g, land));
  assert.equal(c.power, 2);
  assert.ok(c.creature);
  assert.ok(hasKeyword(g, obj(g, land), 'haste'));
});

test('Cemetery Tampering: mill three, and with twenty cards in the graveyard the hidden card is free', () => {
  const { g, a } = playing(2);
  const ct = put(g, a.id, 'Cemetery Tampering'); settle(g);
  assert.ok(obj(g, ct).hideaway);
  for (let i = 0; i < 18; i++) toYard(g, a.id, i % 2 ? 'Swamp' : 'Island');
  const ctx = { controller: a.id, source: ct, name: 'Cemetery Tampering', resolving: {} };
  assert.ok(EFFECTS.cemeteryTamper(g, ctx).wait);
  const said = EFFECTS.cemeteryTamper(g, { ...ctx, answer: 'yes' });
  assert.match(said, /free/);
  assert.equal(obj(g, obj(g, ct).hideaway).playableBy?.free, true);
});
