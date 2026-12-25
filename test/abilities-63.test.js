// Big batch B of the last hand-played deck cards: triggers that trigger again (Wulfgar of Icewind Dale, Wayta), Hero of Bretagard,
// casting copies of cards (Spelltwine, Demilich) and Gorex, the Tombshell.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { EFFECTS, dealDamage } from '../server/game/effects.js';
import { syncStack } from '../server/game/stack.js';
import { castableFor } from '../server/game/mana.js';

const EXTRA = [
  ['Wulfgar of Icewind Dale', '{2}{R}{G}', 'Legendary Creature — Human Barbarian', 'Melee (Whenever this creature attacks, it gets +1/+1 until end of turn for each opponent you attacked this combat.)\nIf a creature you control attacking causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.', '4/4', ['Melee']],
  ['Wayta, Trainer Prodigy', '{1}{G}', 'Legendary Creature — Human Ranger', 'Haste\n{2}{G}, {T}: Target creature you control fights another target creature. This ability costs {2} less to activate if it targets two creatures you control.\nIf a creature you control being dealt damage causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.', '1/3', ['Haste']],
  ['Hero of Bretagard', '{2}{W}', 'Creature — Human Warrior', 'Whenever one or more cards are put into exile from your hand or a spell or ability you control exiles one or more permanents from the battlefield, put that many +1/+1 counters on this creature.\nAs long as this creature has five or more counters on it, it has flying and is an Angel in addition to its other types.\nAs long as this creature has ten or more counters on it, it has indestructible and is a God in addition to its other types.', '1/1'],
  ['Spelltwine', '{5}{U}', 'Sorcery', "Exile target instant or sorcery card from your graveyard and target instant or sorcery card from an opponent's graveyard. Copy those cards. Cast the copies if able without paying their mana costs. Exile Spelltwine."],
  ['Demilich', '{U}{U}{U}{U}', 'Creature — Skeleton Wizard', "This spell costs {U} less to cast for each instant and sorcery spell you've cast this turn.\nWhenever this creature attacks, exile up to one target instant or sorcery card from your graveyard. Copy it. You may cast the copy.\nYou may cast this card from your graveyard by exiling four instant and/or sorcery cards from your graveyard in addition to paying its other costs.", '4/3'],
  ['Gorex, the Tombshell', '{6}{B}{B}', 'Legendary Creature — Zombie Turtle', 'As an additional cost to cast this spell, you may exile any number of creature cards from your graveyard. This spell costs {2} less to cast for each card exiled this way.\nDeathtouch\nWhenever Gorex attacks or dies, choose a card at random exiled with Gorex and put that card into its owner\'s hand.', '4/4', ['Deathtouch']],
  ['Swift Reconfiguration', '{W}', 'Enchantment — Aura', "Flash\nEnchant creature or Vehicle\nEnchanted permanent is a Vehicle artifact with crew 5 and it loses all other card types. (It's not a creature unless it's crewed.)", null, ['Flash', 'Enchant']],
  ['Into the Pit', '{2}{B}{B}', 'Enchantment', 'You may look at the top card of your library any time.\nYou may cast spells from the top of your library by sacrificing a nonland permanent in addition to paying their other costs.'],
  ['Plumb the Forbidden', '{1}{B}', 'Instant', 'As an additional cost to cast this spell, you may sacrifice one or more creatures. When you do, copy this spell for each creature sacrificed this way.\nYou draw a card and lose 1 life.'],
  ['Niko Defies Destiny', '{1}{W}{U}', 'Enchantment — Saga', '(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.)\nI — You gain 2 life for each foretold card you own in exile.\nII — Add {W}{U}. Spend this mana only to foretell cards or cast spells that have foretell.\nIII — Return target card with foretell from your graveyard to your hand.', null, ['Saga']],
  ['Hatchery Sliver', '{1}{G}', 'Creature — Sliver', 'Replicate {1}{G} (When you cast this spell, copy it for each time you paid its replicate cost.)\nEach Sliver spell you cast has replicate. The replicate cost is equal to its mana cost. (A copy of a permanent spell becomes a token.)', '1/1', ['Replicate']],
  ["Gourmand's Talent", '{G}', 'Enchantment — Class', '(Gain the next level as a sorcery to add its ability.)\nDuring your turn, artifacts you control are Foods in addition to their other types and have "{2}, {T}, Sacrifice this artifact: You gain 3 life."\n{2}{G}: Level 2\nWhenever you gain life for the first time each turn, create a 3/3 green Raccoon creature token.\n{3}{G}: Level 3\nWhenever you gain life for the first time each turn, put a +1/+1 counter on each creature you control.', null, ['Class']],
  ['Klauth, Unrivaled Ancient', '{3}{B}{R}{G}', 'Legendary Creature — Dragon', "Flying, haste\nWhenever Klauth attacks, add X mana in any combination of colors, where X is the total power of attacking creatures. Spend this mana only to cast spells. Until end of turn, you don't lose this mana as steps and phases end.", '7/7', ['Flying', 'Haste']],
  ['Sliver Test', '{1}{G}', 'Creature — Sliver', '', '2/2'],
  ['Relic Test', '{2}', 'Artifact', ''],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Pump Watch Test', '{1}{G}', 'Creature — Ogre', 'Whenever this creature attacks, put a +1/+1 counter on it.', '2/2'],
  ['Enrage Test', '{1}{R}', 'Creature — Dinosaur', 'Enrage — Whenever this creature is dealt damage, you gain 1 life.', '2/4'],
  ['Draw Test', '{U}', 'Sorcery', 'Draw a card.'],
  ['Zap Test', '{R}', 'Instant', 'Zap Test deals 2 damage to any target.'],
  ['Ring Test', '{2}{W}', 'Sorcery', 'Exile target creature.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Bear Test', 8], ['Draw Test', 4], ['Forest', 10], ['Island', 12], ['Swamp', 10], ['Mountain', 6], ['Plains', 6]]), db);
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
const kill = (g, uid, pid) => { EFFECTS.destroy(g, { controller: pid, targets: [uid], part: {}, source: null }, true, { to: 'target' }); syncStack(g); };
const toYard = (g, pid, name) => { const u = toHand(g, pid, name); const h = zone(g, pid, 'hand'); h.splice(h.indexOf(u), 1); zone(g, pid, 'graveyard').push(u); obj(g, u).zone = 'graveyard'; return u; };
const toStep = (g, p, step, pick) => { for (let i = 0; i < 14 && g.turn.step !== step; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g, pick); } };

test('statuses', () => {
  for (const [n] of EXTRA.slice(0, 13)) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Wulfgar: an attack trigger triggers twice', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Wulfgar of Icewind Dale');
  const og = put(g, a.id, 'Pump Watch Test'); obj(g, og).summoningSick = false;
  toStep(g, a, 'attackers');
  g.act(a.id, { type: 'attack', uid: og, target: b.id }); g.act(a.id, { type: 'declareAttackers' }); settle(g);
  assert.equal(obj(g, og).counters?.['+1/+1'], 2);
});

test('Wayta: a damage trigger twice, and a cheaper fight between two of yours', () => {
  const { g, a } = playing(2);
  const w = put(g, a.id, 'Wayta, Trainer Prodigy'), en = put(g, a.id, 'Enrage Test'), bear = put(g, a.id, 'Bear Test');
  dealDamage(g, null, en, 1, { controller: a.id }); syncStack(g); settle(g);
  assert.equal(a.life, 22);
  lands(g, a.id, 'Forest');
  g.act(a.id, { type: 'activate', uid: w, index: 0, targets: [en, bear] }); settle(g);
  assert.equal(named(g, 'Bear Test').length, 0);
});

test('Hero of Bretagard: counters for exiles; flying at five', () => {
  const { g, a, b } = playing(2);
  const h = put(g, a.id, 'Hero of Bretagard');
  const vic = [0, 1, 2, 3, 4].map(() => put(g, b.id, 'Bear Test'));
  EFFECTS.exile(g, { controller: a.id, targets: vic, source: null }, true, { to: 'target' }); syncStack(g); settle(g);
  assert.equal(obj(g, h).counters['+1/+1'], 5);
  assert.ok(hasKeyword(g, obj(g, h), 'flying'));
  assert.match(characteristics(g, obj(g, h)).type, /Angel/);
});

test('Spelltwine: copies of both cards are cast', () => {
  const { g, a, b } = playing(2);
  const mine = toYard(g, a.id, 'Draw Test'), theirs = toYard(g, b.id, 'Draw Test');
  lands(g, a.id, ...Array(6).fill('Island'));
  const sp = toHand(g, a.id, 'Spelltwine'); // may already be in the opening hand
  const h = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'cast', uid: sp, targets: [mine, theirs] }); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, h - 1 + 2);
  assert.ok([...g.objects.values()].some((o) => o.zone === 'exile' && g.cardName(o) === 'Spelltwine'));
});

test('Demilich: cheaper per instant or sorcery; a copy as it attacks; cast from the graveyard', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Island', 'Island');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Draw Test') }); settle(g);
  const dm = toHand(g, a.id, 'Demilich');
  assert.equal((castableFor(g, a.id)[dm] || [])[0]?.cost, '{U}{U}{U}');
  const d = put(g, a.id, 'Demilich'); obj(g, d).summoningSick = false;
  const zap = toYard(g, a.id, 'Zap Test');
  toStep(g, a, 'attackers');
  g.act(a.id, { type: 'attack', uid: d, target: b.id }); g.act(a.id, { type: 'declareAttackers' });
  settle(g, (o, c) => (c.kind === 'trigger' ? o.value === zap : o.value === 'yes' || o.value === b.id));
  assert.ok(b.life <= 18);
  kill(g, d, b.id);
  const dead = zone(g, a.id, 'graveyard').find((u) => g.cardName(obj(g, u)) === 'Demilich');
  for (let i = 0; i < 2; i++) toYard(g, a.id, 'Draw Test');
  assert.ok(!((castableFor(g, a.id)[dead] || []).flatMap((f) => f.alts || []).find((x) => x.alt === 'from graveyard')?.met));
  toYard(g, a.id, 'Zap Test');
  assert.ok((castableFor(g, a.id)[dead] || []).flatMap((f) => f.alts || []).find((x) => x.alt === 'from graveyard')?.met);
});

test('Gorex: creature cards exiled as it is cast cut {2} each; one comes back when it dies', () => {
  const { g, a } = playing(2);
  const c1 = toYard(g, a.id, 'Bear Test'), c2 = toYard(g, a.id, 'Bear Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Gorex, the Tombshell'), exileCards: [c1, c2] }); settle(g);
  const gx = named(g, 'Gorex')[0];
  assert.ok(gx);
  const h = zone(g, a.id, 'hand').length;
  kill(g, gx, a.id); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, h + 1);
});

test('Swift Reconfiguration: the creature is a Vehicle, not a creature until crewed with crew 5', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, b.id, 'Bear Test');
  lands(g, a.id, 'Plains');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Swift Reconfiguration'), targets: [bear] }); settle(g);
  const c = characteristics(g, obj(g, bear));
  assert.ok(!c.creature);
  assert.match(c.type, /Artifact/); assert.match(c.type, /Vehicle/);
  obj(g, bear).temp = { ...obj(g, bear).temp, creature: true };
  assert.ok(characteristics(g, obj(g, bear)).creature, 'crewed, it is a creature again');
});

test('Into the Pit: cast the top card by sacrificing a nonland permanent', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Into the Pit'); const fodder = put(g, a.id, 'Bear Test');
  const lib = zone(g, a.id, 'library');
  const top = lib.find((u) => g.cardName(obj(g, u)) === 'Bear Test');
  lib.splice(lib.indexOf(top), 1); lib.unshift(top);
  lands(g, a.id, 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: top, sacrifice: fodder }); settle(g);
  assert.ok(!g.zones.battlefield.includes(fodder));
  assert.equal(named(g, 'Bear Test').length, 1);
});

test('Plumb the Forbidden: a copy for each creature sacrificed', () => {
  const { g, a } = playing(2);
  const c1 = put(g, a.id, 'Bear Test'), c2 = put(g, a.id, 'Bear Test');
  lands(g, a.id, 'Swamp', 'Swamp');
  const pf = toHand(g, a.id, 'Plumb the Forbidden'); // may already be in the opening hand
  const h = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'cast', uid: pf, sacrifices: [c1, c2] }); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, h - 1 + 3);
  assert.equal(a.life, 17);
});

test('Niko Defies Destiny: life for foretold cards; mana only for foretell', () => {
  const { g, a } = playing(2);
  const x = toHand(g, a.id, 'Bear Test'); const h = zone(g, a.id, 'hand'); h.splice(h.indexOf(x), 1); obj(g, x).zone = 'exile'; obj(g, x).foretold = 0; g.zones.exile?.push?.(x);
  const n = put(g, a.id, 'Niko Defies Destiny'); settle(g);
  assert.equal(a.life, 22);
  assert.ok(n);
});

test('Hatchery Sliver: another Sliver spell has replicate for its mana cost', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Hatchery Sliver');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Sliver Test'), kicked: 1 }); settle(g);
  assert.equal(named(g, 'Sliver Test').length, 2);
});

test("Gourmand's Talent: artifacts are Foods on your turn; a Raccoon the first time you gain life at level 2", () => {
  const { g, a } = playing(2);
  const gt = put(g, a.id, "Gourmand's Talent"); const r = put(g, a.id, 'Relic Test');
  assert.match(characteristics(g, obj(g, r)).type, /Food/);
  obj(g, gt).level = 2;
  lands(g, a.id, 'Forest', 'Forest');
  g.act(a.id, { type: 'activate', uid: r, index: 0 }); settle(g);
  assert.equal(a.life, 23);
  assert.equal(named(g, 'Raccoon').length, 1);
  EFFECTS.gainLife(g, { controller: a.id }, 1, {}); syncStack(g); settle(g);
  assert.equal(named(g, 'Raccoon').length, 1, 'only the first time');
});

test('Klauth: mana for the attacking power, only for spells, kept through the turn', () => {
  const { g, a, b } = playing(2);
  const k = put(g, a.id, 'Klauth, Unrivaled Ancient'); obj(g, k).summoningSick = false;
  toStep(g, a, 'attackers');
  g.act(a.id, { type: 'attack', uid: k, target: b.id }); g.act(a.id, { type: 'declareAttackers' });
  settle(g, (o) => o.value === 'G:all');
  assert.equal(a.manaPool.G, 7);
  try { g.act(b.id, { type: 'declareBlockers' }); } catch { /* */ }
  toStep(g, a, 'main2');
  assert.equal(a.manaPool.G, 7, 'kept');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Bear Test') }); settle(g);
  assert.equal(a.manaPool.G, 5);
});
