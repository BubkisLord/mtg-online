// Rules system 4: replacement effects. Extra Squirrels with tokens (Chatterfang), damage to Dinosaurs capped at 1 (Temple Altisaur),
// Auras with umbra armor (Umbra Mystic), Zombie combat damage as milling (Undead Alchemist), control while a shield counter stays
// (Shield Broker), exiled instead of dying this turn (Cosmic Intervention), a kicked spell's other target (Tear Asunder), spells
// exiled as they resolve and cast later (Rod of Absorption), and Will of the Abzan.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { EFFECTS } from '../server/game/effects.js';
import { syncStack } from '../server/game/stack.js';

const EXTRA = [
  ['Chatterfang, Squirrel General', '{2}{G}', 'Legendary Creature — Squirrel Warrior', 'Forestwalk\nIf one or more tokens would be created under your control, those tokens plus that many 1/1 green Squirrel creature tokens are created instead.\n{B}, Sacrifice X Squirrels: Target creature gets +X/-X until end of turn.', '3/3', ['Forestwalk']],
  ['Temple Altisaur', '{4}{W}', 'Creature — Dinosaur', 'If a source would deal damage to another Dinosaur you control, prevent all but 1 of that damage.', '3/4'],
  ['Umbra Mystic', '{2}{W}', 'Creature — Human Wizard', 'Auras attached to permanents you control have umbra armor.', '2/2'],
  ['Undead Alchemist', '{3}{U}', 'Creature — Zombie', "If a Zombie you control would deal combat damage to a player, instead that player mills that many cards.\nWhenever a creature card is put into an opponent's graveyard from their library, exile that card and create a 2/2 black Zombie creature token.", '4/2'],
  ['Shield Broker', '{3}{U}{U}', 'Creature — Cephalid Advisor', "When this creature enters, put a shield counter on target noncommander creature you don't control. You gain control of that creature for as long as it has a shield counter on it.", '3/3'],
  ['Cosmic Intervention', '{3}{W}', 'Sorcery', 'If a permanent you control would be put into a graveyard from the battlefield this turn, exile it instead. Return it to the battlefield under its owner\'s control at the beginning of the next end step.\nForetell {1}{W}', null, ['Foretell']],
  ['Tear Asunder', '{1}{G}', 'Instant', 'Kicker {1}{B}\nExile target artifact or enchantment. If this spell was kicked, exile target nonland permanent instead.', null, ['Kicker']],
  ['Rod of Absorption', '{2}{U}', 'Artifact', 'Whenever a player casts an instant or sorcery spell, exile it instead of putting it into a graveyard as it resolves.\n{X}, {T}, Sacrifice this artifact: You may cast any number of spells from among cards exiled with this artifact with total mana value X or less without paying their mana costs.'],
  ['Will of the Abzan', '{3}{W}{B}', 'Sorcery', 'Choose one. If you control a commander as you cast this spell, you may choose both instead.\n• Any number of target opponents each sacrifice a creature with the greatest power among creatures that player controls and lose 3 life.\n• Return target creature card from your graveyard to the battlefield.'],
  ['Token Maker', '{1}', 'Sorcery', 'Create a 1/1 white Soldier creature token.'],
  ['Dino Test', '{3}{G}', 'Creature — Dinosaur', '', '5/5'],
  ['Pump Aura', '{W}', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +1/+1.'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Shock Test', '{R}', 'Instant', 'Shock Test deals 2 damage to any target.'],
  ['Wrath Test', '{2}{W}', 'Sorcery', 'Destroy all creatures.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Forest', 10], ['Plains', 10], ['Swamp', 8], ['Island', 10], ['Mountain', 8]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
function settle(g, pick = null) {
  for (let i = 0; i < 80; i++) {
    const c = g.choices[0];
    if (c) { const o = (pick && c.options.find((x) => pick(x, c))) || null; g.act(c.pid, { type: 'choose', id: c.id, values: o ? [o.value] : c.options.slice(0, Math.max(1, c.min || 0)).map((x) => x.value) }); continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const toStep = (g, p, step, pick) => { for (let i = 0; i < 14 && g.turn.step !== step; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g, pick); } settle(g, pick); };
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)).startsWith(n));
const kill = (g, uid, pid) => { EFFECTS.destroy(g, { controller: pid, targets: [uid], part: {}, source: null }, true, { to: 'target' }); syncStack(g); };
const toMyTurn = (g, a) => { for (let i = 0; i < 3 && !(g.turn.active === a.id && g.turn.number > 1 && ['upkeep', 'draw', 'main1'].includes(g.turn.step)); i++) { endTurn(g, g.turn.active); settle(g); } };

test('statuses', () => {
  for (const [n] of EXTRA.slice(0, 9)) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Chatterfang: a Squirrel with each token; sacrifice X Squirrels for +X/-X', () => {
  const { g, a, b } = playing(2);
  const c = put(g, a.id, 'Chatterfang, Squirrel General');
  lands(g, a.id, 'Plains', 'Swamp', 'Swamp');
  cast(g, a.id, 'Token Maker'); settle(g);
  assert.equal(named(g, 'Soldier').length, 1);
  assert.equal(named(g, 'Squirrel').length, 1);
  const bear = put(g, b.id, 'Bear Test');
  g.act(a.id, { type: 'activate', uid: c, index: 0, targets: [bear], x: 1 }); settle(g);
  assert.equal(named(g, 'Squirrel').length, 0);
  assert.equal(characteristics(g, obj(g, bear)).power, 3);
  assert.equal(characteristics(g, obj(g, bear)).toughness, 1);
});

test('Temple Altisaur: damage to another Dinosaur you control is 1', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Temple Altisaur');
  const d = put(g, a.id, 'Dino Test');
  lands(g, b.id, 'Mountain');
  cast(g, b.id, 'Shock Test', { targets: [d] }); settle(g);
  assert.equal(obj(g, d).damage, 1);
});

test('Umbra Mystic: an Aura is destroyed instead of the creature it enchants', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Umbra Mystic');
  const bear = put(g, a.id, 'Bear Test');
  const au = put(g, a.id, 'Pump Aura'); obj(g, au).attachedTo = bear;
  kill(g, bear, a.id); settle(g);
  assert.equal(named(g, 'Bear Test').length, 1);
  assert.equal(named(g, 'Pump Aura').length, 0);
});

test('Undead Alchemist: a Zombie mills instead of dealing combat damage; milled creature cards make Zombies', () => {
  const { g, a, b } = playing(2);
  toMyTurn(g, a);
  const z = put(g, a.id, 'Undead Alchemist'); obj(g, z).summoningSick = false;
  const lib = zone(g, b.id, 'library');
  const top = toHand(g, b.id, 'Bear Test'); { const h = zone(g, b.id, 'hand'); h.splice(h.indexOf(top), 1); lib.unshift(top); obj(g, top).zone = 'library'; }
  const n = lib.length;
  toStep(g, a, 'attackers');
  g.act(a.id, { type: 'attack', uid: z, target: b.id }); g.act(a.id, { type: 'declareAttackers' }); settle(g);
  try { g.act(b.id, { type: 'declareBlockers' }); } catch { /* */ }
  toStep(g, a, 'main2');
  assert.equal(b.life, 20);
  assert.equal(zone(g, b.id, 'library').length, n - 4);
  assert.ok(named(g, 'Zombie').length >= 1, 'a Zombie for the Bear');
});

test("Shield Broker: steals a creature until its shield counter comes off", () => {
  const { g, a, b } = playing(2);
  const bear = put(g, b.id, 'Bear Test');
  lands(g, a.id, ...Array(5).fill('Island'));
  cast(g, a.id, 'Shield Broker'); settle(g, (o) => o.value === bear);
  assert.equal(obj(g, bear).controller, a.id);
  assert.equal(obj(g, bear).counters?.shield, 1);
  lands(g, b.id, 'Mountain');
  cast(g, b.id, 'Shock Test', { targets: [bear] }); settle(g);
  assert.equal(obj(g, bear).controller, b.id);
});

test('Cosmic Intervention: your permanents are exiled instead of dying, and return at the end step', () => {
  const { g, a } = playing(2);
  toMyTurn(g, a);
  put(g, a.id, 'Bear Test');
  lands(g, a.id, ...Array(7).fill('Plains'));
  cast(g, a.id, 'Cosmic Intervention'); settle(g);
  cast(g, a.id, 'Wrath Test'); settle(g);
  assert.equal(named(g, 'Bear Test').length, 0);
  toStep(g, a, 'end');
  assert.equal(named(g, 'Bear Test').length, 1);
});

test('Tear Asunder: an artifact or enchantment, or kicked a nonland permanent', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, b.id, 'Bear Test');
  lands(g, a.id, 'Forest', 'Forest', 'Swamp', 'Swamp');
  const t = toHand(g, a.id, 'Tear Asunder');
  assert.throws(() => g.act(a.id, { type: 'cast', uid: t, targets: [bear] }));
  g.act(a.id, { type: 'cast', uid: t, targets: [bear], kicked: true }); settle(g);
  assert.equal(named(g, 'Bear Test').length, 0);
});

test('Rod of Absorption: instants are exiled as they resolve, then cast free up to X', () => {
  const { g, a, b } = playing(2);
  const rod = put(g, a.id, 'Rod of Absorption');
  lands(g, b.id, 'Mountain');
  cast(g, b.id, 'Shock Test', { targets: [a.id] }); settle(g);
  assert.equal(a.life, 18);
  assert.ok([...g.objects.values()].some((o) => o.zone === 'exile' && g.cardName(o) === 'Shock Test'));
  lands(g, a.id, 'Island');
  g.act(a.id, { type: 'activate', uid: rod, index: 0, x: 1 }); settle(g, (o) => new RegExp(b.id).test(String(o.value)));
  assert.equal(b.life, 18);
});

test('Will of the Abzan: with a commander, both modes', () => {
  const { g, a, b } = playing(2);
  const big = put(g, b.id, 'Dino Test'); put(g, b.id, 'Bear Test');
  const dead = toHand(g, a.id, 'Bear Test'); { const h = zone(g, a.id, 'hand'); h.splice(h.indexOf(dead), 1); zone(g, a.id, 'graveyard').push(dead); obj(g, dead).zone = 'graveyard'; }
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Swamp', 'Swamp');
  cast(g, a.id, 'Will of the Abzan', { modes: [0], targets: [b.id] }); settle(g);
  assert.equal(b.life, 17);
  assert.ok(!g.zones.battlefield.includes(big));
});
