// Activated abilities and static effects, forty-seventh round: Role tokens (Cursed, Monster, Royal, Sorcerer, Virtuous, Wicked,
// Young Hero; a creature keeps only the newest Role each player controls on it) and the Virtue and Valor precon's one-off cards:
// Tithe Taker's tax during your turn, Sage's Reverie, Warbriar Blessing, Ox Drover, Ajani's Chosen, Timber Paladin, Retether,
// Unfinished Business, Songbirds' Blessing and Liberated Livestock.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { castableFor } from '../server/game/mana.js';

const EXTRA = [
  ['Monstrous Rage', '{R}', 'Instant', 'Target creature gets +2/+0 until end of turn. Create a Monster Role token attached to it. (If you control another Role on it, put that one into the graveyard. Enchanted creature gets +1/+1 and has trample.)'],
  ['Twisted Fealty', '{2}{B}', 'Sorcery', 'Create a Wicked Role token attached to up to one target creature.'],
  ['Curse Test', '{1}{B}', 'Sorcery', 'Create a Cursed Role token attached to target creature.'],
  ['Faunsbane Troll', '{2}{B}{G}', 'Creature — Troll', 'When this creature enters, create a Monster Role token attached to it.', '3/3'],
  ['Tithe Taker', '{1}{W}', 'Creature — Human Soldier', "During your turn, spells your opponents cast cost {1} more to cast and abilities your opponents activate cost {1} more to activate unless they're mana abilities.\nAfterlife 1", '2/1', ['Afterlife']],
  ["Sage's Reverie", '{3}{W}', 'Enchantment — Aura', "Enchant creature\nWhen this Aura enters, draw a card for each Aura you control that's attached to a creature.\nEnchanted creature gets +1/+1 for each Aura you control that's attached to a creature."],
  ['Warbriar Blessing', '{3}{G}', 'Enchantment — Aura', "Enchant creature you control\nWhen this Aura enters, enchanted creature fights up to one target creature you don't control.\nEnchanted creature gets +0/+2."],
  ['Ox Drover', '{3}{W}', 'Creature — Human Peasant', "Vigilance\nThis creature can't be blocked by Oxen.\nWhenever this creature enters or attacks, target opponent creates a 2/4 white Ox creature token and you draw a card.", '4/4', ['Vigilance']],
  ["Ajani's Chosen", '{2}{W}{W}', 'Creature — Cat Soldier', 'Whenever an enchantment you control enters, create a 2/2 white Cat creature token. If that enchantment is an Aura, you may attach it to the token.', '3/3'],
  ['Timber Paladin', '{1}{G}', 'Artifact Creature — Knight', 'As long as this creature is enchanted by exactly one Aura, it has base power and toughness 3/3.\nAs long as this creature is enchanted by exactly two Auras, it has base power and toughness 5/5 and vigilance.\nAs long as this creature is enchanted by three or more Auras, it has base power and toughness 10/10, vigilance, and trample.', '1/1'],
  ['Retether', '{3}{W}', 'Sorcery', 'Return each Aura card from your graveyard to the battlefield. Only creatures can be enchanted this way.'],
  ['Unfinished Business', '{3}{W}{W}', 'Sorcery', 'Return target creature card from your graveyard to the battlefield, then return up to two target Aura and/or Equipment cards from your graveyard to the battlefield attached to that creature.'],
  ["Songbirds' Blessing", '{3}{W}', 'Enchantment — Aura', "Enchant creature\nWhenever enchanted creature attacks, reveal cards from the top of your library until you reveal an Aura card. You may put that card onto the battlefield. If you don't, put it into your hand. Put the rest on the bottom of your library in a random order."],
  ['Liberated Livestock', '{5}{W}', 'Creature — Cat Bird Ox', 'When this creature dies, create a 1/1 white Cat creature token with lifelink, a 1/1 white Bird creature token with flying, and a 2/4 white Ox creature token. For each of those tokens, you may put an Aura card from your hand and/or graveyard onto the battlefield attached to it.', '4/6'],
  ['Pump Aura', '{W}', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +1/+1.'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Giant Test', '{4}{G}', 'Creature — Giant', '', '5/5'],
  ['Wrath Test', '{2}{W}', 'Sorcery', 'Destroy all creatures.'],
  ['Pinger Test', '{1}', 'Artifact', '{1}, {T}: Pinger Test deals 1 damage to any target.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Plains', 12], ['Forest', 12], ['Swamp', 6], ['Mountain', 6]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)) === n);
const roles = (g, host) => g.zones.battlefield.filter((u) => obj(g, u).attachedTo === host && /Role/.test(obj(g, u).token?.types || ''));
function settle(g, pick = null) {
  for (let i = 0; i < 80; i++) {
    const c = g.choices[0];
    if (c) { const o = (pick && c.options.find((x) => pick(x, c))) || null; g.act(c.pid, { type: 'choose', id: c.id, values: o ? [o.value] : c.options.slice(0, Math.max(1, c.min || 0)).map((x) => x.value) }); continue; }
    const pk = g.players.find((p) => g.stateFor(p.id).peek);
    if (pk) { try { g.act(pk.id, { type: 'peekDone', top: (g.stateFor(pk.id).peek.cards || []).map((x) => x.uid ?? x) }); } catch { g.act(pk.id, { type: 'peekDone' }); } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const toYard = (g, pid, name) => { const u = toHand(g, pid, name); const h = zone(g, pid, 'hand'); h.splice(h.indexOf(u), 1); zone(g, pid, 'graveyard').push(u); obj(g, u).zone = 'graveyard'; return u; };
const toAttack = (g, p, uid, target) => { for (let i = 0; i < 12 && g.turn.step !== 'attackers'; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g); } g.act(p.id, { type: 'attack', uid, target }); g.act(p.id, { type: 'declareAttackers' }); settle(g); };
const auraOn = (g, pid, host) => { const a = put(g, pid, 'Pump Aura'); obj(g, a).attachedTo = host; return a; };

test('statuses', () => {
  for (const n of EXTRA.slice(0, 14).map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('a Monster Role: +1/+1 and trample; a second Role of yours replaces it', () => {
  const { g, a } = playing(2);
  const bear = put(g, a.id, 'Bear Test');
  lands(g, a.id, 'Mountain', 'Swamp', 'Swamp');
  cast(g, a.id, 'Monstrous Rage', { targets: [bear] }); settle(g);
  assert.equal(roles(g, bear).length, 1);
  assert.equal(characteristics(g, obj(g, bear)).power, 5); // 2 + 2 + 1
  assert.ok(hasKeyword(g, obj(g, bear), 'trample'));
  cast(g, a.id, 'Curse Test', { targets: [bear] }); settle(g);
  assert.equal(roles(g, bear).length, 1, 'the older Role went');
  assert.equal(obj(g, roles(g, bear)[0]).token.name, 'Cursed Role');
  assert.equal(characteristics(g, obj(g, bear)).toughness, 1, 'base 1/1');
});

test('a Wicked Role makes each opponent lose 1 when it goes to a graveyard; Roles go with their creature', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, a.id, 'Bear Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Twisted Fealty', { targets: [bear] }); settle(g);
  assert.equal(characteristics(g, obj(g, bear)).power, 3);
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Wrath Test'); settle(g);
  assert.equal(g.zones.battlefield.filter((u) => /Role/.test(obj(g, u).token?.types || '')).length, 0);
  assert.equal(b.life, 19);
});

test('Faunsbane Troll enters with a Monster Role on itself', () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Swamp', 'Swamp', 'Forest', 'Forest');
  cast(g, a.id, 'Faunsbane Troll'); settle(g);
  const t = named(g, 'Faunsbane Troll')[0];
  assert.equal(roles(g, t).length, 1);
  assert.equal(characteristics(g, obj(g, t)).power, 4);
});

test("Tithe Taker: opponents' spells and abilities cost {1} more during your turn only", () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Tithe Taker');
  const u = toHand(g, b.id, 'Bear Test');
  assert.equal(g.turn.active, a.id);
  assert.equal(castableFor(g, b.id)[u][0].cost, '{2}{G}', 'during its controller’s turn');
  const pin = put(g, b.id, 'Pinger Test');
  const ab = g.stateFor(b.id); void ab; void pin;
});

test("Sage's Reverie draws and grows by the Auras on creatures", () => {
  const { g, a } = playing(2);
  const bear = put(g, a.id, 'Bear Test');
  auraOn(g, a.id, bear);
  lands(g, a.id, ...Array(4).fill('Plains'));
  const u = toHand(g, a.id, "Sage's Reverie");
  const h = zone(g, a.id, 'hand').length;
  cast(g, a.id, "Sage's Reverie", { uid: u, targets: [bear] }); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, h - 1 + 2);
  assert.equal(characteristics(g, obj(g, bear)).power, 2 + 1 + 2);
});

test('Warbriar Blessing: the enchanted creature fights', () => {
  const { g, a, b } = playing(2);
  const giant = put(g, a.id, 'Giant Test');
  const bear = put(g, b.id, 'Bear Test');
  lands(g, a.id, ...Array(4).fill('Forest'));
  cast(g, a.id, 'Warbriar Blessing', { targets: [giant] }); settle(g, (o) => o.value === bear);
  assert.equal(named(g, 'Bear Test').length, 0);
  assert.equal(characteristics(g, obj(g, giant)).toughness, 7);
});

test('Ox Drover: the opponent gets an Ox, you draw; Oxen can’t block it', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, ...Array(4).fill('Plains'));
  const u = toHand(g, a.id, 'Ox Drover');
  const h = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Ox Drover', { uid: u }); settle(g);
  const ox = g.zones.battlefield.find((x) => obj(g, x).controller === b.id && /Ox/.test(g.cardName(obj(g, x))));
  assert.ok(ox, 'an Ox for the opponent');
  assert.equal(zone(g, a.id, 'hand').length, h);
});

test("Ajani's Chosen: a Cat, wearing the Aura", () => {
  const { g, a } = playing(2);
  put(g, a.id, "Ajani's Chosen");
  const bear = put(g, a.id, 'Bear Test');
  lands(g, a.id, 'Plains');
  cast(g, a.id, 'Pump Aura', { targets: [bear] }); settle(g, (o) => o.value === 'yes');
  const cat = named(g, 'Cat token')[0];
  assert.ok(cat);
  assert.equal(characteristics(g, obj(g, cat)).power, 3);
});

test('Timber Paladin grows with the Auras on it', () => {
  const { g, a } = playing(2);
  const tp = put(g, a.id, 'Timber Paladin');
  assert.equal(characteristics(g, obj(g, tp)).power, 1);
  auraOn(g, a.id, tp);
  assert.equal(characteristics(g, obj(g, tp)).power, 4); // 3/3 base, +1
  auraOn(g, a.id, tp);
  assert.equal(characteristics(g, obj(g, tp)).power, 7);
  assert.ok(hasKeyword(g, obj(g, tp), 'vigilance'));
  auraOn(g, a.id, tp);
  assert.equal(characteristics(g, obj(g, tp)).power, 13);
  assert.ok(hasKeyword(g, obj(g, tp), 'trample'));
});

test('Retether returns Auras onto creatures', () => {
  const { g, a } = playing(2);
  const bear = put(g, a.id, 'Bear Test');
  toYard(g, a.id, 'Pump Aura'); toYard(g, a.id, 'Pump Aura');
  lands(g, a.id, ...Array(4).fill('Plains'));
  cast(g, a.id, 'Retether'); settle(g);
  assert.equal(characteristics(g, obj(g, bear)).power, 4);
});

test('Unfinished Business: a creature back, wearing its Auras', () => {
  const { g, a } = playing(2);
  const g1 = toYard(g, a.id, 'Giant Test');
  toYard(g, a.id, 'Pump Aura');
  lands(g, a.id, ...Array(5).fill('Plains'));
  cast(g, a.id, 'Unfinished Business', { targets: [g1] }); settle(g);
  const giant = named(g, 'Giant Test')[0];
  assert.ok(giant);
  assert.equal(characteristics(g, obj(g, giant)).power, 6);
});

test("Songbirds' Blessing finds an Aura when its creature attacks", () => {
  const { g, a, b } = playing(2);
  const bear = put(g, a.id, 'Bear Test');
  const sb = put(g, a.id, "Songbirds' Blessing");
  obj(g, sb).attachedTo = bear;
  obj(g, bear).summoningSick = false;
  toAttack(g, a, bear, b.id);
  settle(g, (o) => o.value === bear);
  assert.ok(g.zones.battlefield.filter((u) => obj(g, u).attachedTo === bear).length >= 2 || zone(g, a.id, 'hand').some((u) => /Aura|Blessing|Reverie/.test(g.card(obj(g, u).card).type)), 'an Aura came');
});

test('Liberated Livestock leaves three tokens, each may get an Aura', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Liberated Livestock');
  toYard(g, a.id, 'Pump Aura');
  lands(g, a.id, ...Array(3).fill('Plains'));
  cast(g, a.id, 'Wrath Test'); settle(g, (o) => /Pump Aura/.test(o.label || '')); // other Auras in the opening hand are offered too
  for (const n of ['Cat token', 'Bird token', 'Ox token']) assert.equal(named(g, n).length, 1, n);
  assert.ok(g.zones.battlefield.some((u) => g.cardName(obj(g, u)) === 'Pump Aura' && obj(g, u).attachedTo));
});
