// Rules system 3: chosen and shared creature types. "Creatures you control are every creature type" (Maskwood Nexus), "are the
// chosen type in addition" (Rukarumel), "a creature card of the chosen type" (Icon of Ancestry, For the Ancestors), the next spell of
// the chosen type with flash (Progenitor's Icon), a finality counter (From the Rubble), and "shares a creature type with" (Titan of
// Littjara, Descendants' Path, Descendants' Fury).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { matches } from '../server/game/targets-filter.js';
import { EFFECTS } from '../server/game/effects.js';
import { syncStack } from '../server/game/stack.js';

const EXTRA = [
  ['Maskwood Nexus', '{4}', 'Artifact', "Creatures you control are every creature type. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.\n{3}, {T}: Create a 2/2 blue Shapeshifter creature token with changeling. (It is every creature type.)"],
  ['Rukarumel, Biologist', '{2}{G}{U}', 'Legendary Creature — Elf Druid', "As Rukarumel enters, choose a creature type.\nSlivers you control and nontoken creatures you control are the chosen type in addition to their other creature types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.\n{3}, {T}: Create a 1/1 colorless Sliver creature token.", '2/3'],
  ['Icon of Ancestry', '{3}', 'Artifact', 'As this artifact enters, choose a creature type.\nCreatures you control of the chosen type get +1/+1.\n{3}, {T}: Look at the top three cards of your library. You may reveal a creature card of the chosen type from among them and put it into your hand. Put the rest on the bottom of your library in a random order.'],
  ['For the Ancestors', '{2}{G}', 'Instant', 'Choose a creature type. Look at the top six cards of your library. You may reveal any number of cards of the chosen type from among them and put the revealed cards into your hand. Put the rest on the bottom of your library in a random order.\nFlashback {3}{G}', null, ['Flashback']],
  ["Progenitor's Icon", '{3}', 'Artifact', 'As this artifact enters, choose a creature type.\n{T}: Add one mana of any color.\n{T}: The next spell of the chosen type you cast this turn can be cast as though it had flash.'],
  ['From the Rubble', '{3}{W}', 'Enchantment', 'As this enchantment enters, choose a creature type.\nAt the beginning of your end step, return target creature card of the chosen type from your graveyard to the battlefield with a finality counter on it.'],
  ['Titan of Littjara', '{2}', 'Creature — Giant Wizard', 'As this creature enters, choose a creature type.\nThis creature is the chosen type in addition to its other types.\nWhenever this creature enters or attacks, you may draw a card for each other creature you control that shares a creature type with it. If you do, discard a card.', '6/6'],
  ["Descendants' Path", '{2}{G}', 'Enchantment', "At the beginning of your upkeep, reveal the top card of your library. If it's a creature card that shares a creature type with a creature you control, you may cast it without paying its mana cost. If you don't cast it, put it on the bottom of your library."],
  ["Descendants' Fury", '{3}{R}', 'Enchantment', 'Whenever one or more creatures you control deal combat damage to a player, you may sacrifice one of them. If you do, reveal cards from the top of your library until you reveal a creature card that shares a creature type with the sacrificed creature. Put that card onto the battlefield and the rest on the bottom of your library in a random order.'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Wall Test', '{2}{G}', 'Creature — Wall', '', '0/4'],
  ['Elf Test', '{G}', 'Creature — Elf', '', '1/1'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Bear Test', 6], ['Forest', 14], ['Plains', 8], ['Island', 6], ['Mountain', 6]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
function settle(g, pick = null) {
  for (let i = 0; i < 80; i++) {
    const c = g.choices[0];
    if (c) { const o = (pick && c.options.filter((x) => pick(x, c))) || []; g.act(c.pid, { type: 'choose', id: c.id, values: o.length ? o.slice(0, c.max || 1).map((x) => x.value) : c.options.slice(0, Math.max(1, c.min || 0)).map((x) => x.value) }); continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const toStep = (g, p, step, pick) => { for (let i = 0; i < 14 && g.turn.step !== step; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g, pick); } settle(g, pick); };
const toTop = (g, pid, name) => { const u = toHand(g, pid, name); const h = zone(g, pid, 'hand'); h.splice(h.indexOf(u), 1); zone(g, pid, 'library').unshift(u); obj(g, u).zone = 'library'; return u; };
const toYard = (g, pid, name) => { const u = toHand(g, pid, name); const h = zone(g, pid, 'hand'); h.splice(h.indexOf(u), 1); zone(g, pid, 'graveyard').push(u); obj(g, u).zone = 'graveyard'; return u; };
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)) === n);
const kill = (g, uid, pid) => { EFFECTS.destroy(g, { controller: pid, targets: [uid], part: {}, source: null }, true, { to: 'target' }); syncStack(g); };
const toMyTurn = (g, a) => { for (let i = 0; i < 3 && !(g.turn.active === a.id && g.turn.number > 1 && ['upkeep', 'draw', 'main1'].includes(g.turn.step)); i++) { endTurn(g, g.turn.active); settle(g); } };

test('statuses', () => {
  for (const [n] of EXTRA.slice(0, 9)) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Maskwood Nexus: your creatures, and your creature cards elsewhere, are every creature type', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, a.id, 'Bear Test'), theirs = put(g, b.id, 'Bear Test');
  const card = toHand(g, a.id, 'Wall Test');
  assert.equal(matches(g, 'creature.Goblin', obj(g, bear), { controller: a.id }), false);
  put(g, a.id, 'Maskwood Nexus');
  assert.equal(matches(g, 'creature.Goblin', obj(g, bear), { controller: a.id }), true);
  assert.equal(matches(g, 'creature.Goblin', obj(g, theirs), { controller: a.id }), false);
  assert.equal(matches(g, 'card.Goblin', { ...obj(g, card), zone: 'graveyard' }, { controller: a.id }), true, 'a creature card you own');
});

test('Rukarumel: nontoken creatures you control are the chosen type too', () => {
  const { g, a, b } = playing(2);
  const r = put(g, a.id, 'Rukarumel, Biologist'); obj(g, r).chosenType = 'Dragon';
  const bear = put(g, a.id, 'Bear Test'), theirs = put(g, b.id, 'Bear Test');
  assert.match(characteristics(g, obj(g, bear)).type, /\bDragon\b/);
  assert.doesNotMatch(characteristics(g, obj(g, theirs)).type, /\bDragon\b/);
});

test('Icon of Ancestry: +1/+1 for the chosen type; digs a creature card of that type', () => {
  const { g, a } = playing(2);
  const icon = put(g, a.id, 'Icon of Ancestry'); obj(g, icon).chosenType = 'Bear';
  const bear = put(g, a.id, 'Bear Test'), wall = put(g, a.id, 'Wall Test');
  assert.equal(characteristics(g, obj(g, bear)).power, 3);
  assert.equal(characteristics(g, obj(g, wall)).power, 0);
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  const tops = [toHand(g, a.id, 'Wall Test'), toHand(g, a.id, 'Bear Test')];
  for (const u of tops) { const h = zone(g, a.id, 'hand'); h.splice(h.indexOf(u), 1); zone(g, a.id, 'library').unshift(u); obj(g, u).zone = 'library'; }
  const bearsIn = () => zone(g, a.id, 'hand').filter((u) => g.cardName(obj(g, u)) === 'Bear Test').length, b0 = bearsIn();
  g.act(a.id, { type: 'activate', uid: icon, index: 0 }); settle(g, (o) => o.value === tops[1]);
  assert.equal(bearsIn(), b0 + 1);
});

test('For the Ancestors: any number of cards of the chosen type from the top six', () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  const tops = [toHand(g, a.id, 'Bear Test'), toHand(g, a.id, 'Wall Test')];
  tops.push(zone(g, a.id, 'library').find((u) => g.cardName(obj(g, u)) === 'Bear Test') && toHand(g, a.id, 'Bear Test'));
  for (const u of tops.filter(Boolean)) { const h = zone(g, a.id, 'hand'); h.splice(h.indexOf(u), 1); zone(g, a.id, 'library').unshift(u); obj(g, u).zone = 'library'; }
  const fa = toHand(g, a.id, 'For the Ancestors');
  const bearsIn = () => zone(g, a.id, 'hand').filter((u) => g.cardName(obj(g, u)) === 'Bear Test').length;
  const before = zone(g, a.id, 'hand').length - 1, b0 = bearsIn();
  cast(g, a.id, 'For the Ancestors', { uid: fa }); settle(g, (o) => o.value === 'Bear' || /Bear Test/.test(o.label || ''));
  const got = bearsIn() - b0;
  assert.ok(got >= 2, `bears put into hand: ${got}`);
  assert.equal(zone(g, a.id, 'hand').length, before + got);
});

test("Progenitor's Icon: the next spell of the chosen type has flash", () => {
  const { g, a } = playing(2);
  const icon = put(g, a.id, "Progenitor's Icon"); obj(g, icon).chosenType = 'Bear';
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  toStep(g, a, 'beginCombat');
  const bear = toHand(g, a.id, 'Bear Test');
  assert.throws(() => g.act(a.id, { type: 'cast', uid: bear }));
  const flash = g.stateFor(a.id).mana.abilities[icon]?.find((v) => /flash/.test(v.text || ''));
  g.act(a.id, { type: 'activate', uid: icon, index: flash.index }); settle(g);
  g.act(a.id, { type: 'cast', uid: bear }); settle(g);
  assert.equal(named(g, 'Bear Test').length, 1);
  assert.throws(() => g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Bear Test') }), 'only the next one');
});

test('From the Rubble: returns a creature card of the chosen type with a finality counter', () => {
  const { g, a } = playing(2);
  toMyTurn(g, a);
  const fr = put(g, a.id, 'From the Rubble'); obj(g, fr).chosenType = 'Bear';
  toYard(g, a.id, 'Bear Test');
  toStep(g, a, 'end');
  const back = named(g, 'Bear Test')[0];
  assert.ok(back);
  assert.equal(obj(g, back).counters?.finality, 1);
  kill(g, back, a.id); settle(g);
  assert.equal(zone(g, a.id, 'graveyard').filter((u) => g.cardName(obj(g, u)) === 'Bear Test').length, 0, 'exiled instead');
});

test('Titan of Littjara: draws for each other creature that shares a type with it', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Bear Test'); put(g, a.id, 'Bear Test'); put(g, a.id, 'Wall Test');
  lands(g, a.id, 'Forest', 'Forest');
  const before = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Titan of Littjara', { chooseType: 'Bear' }); settle(g);
  const t = named(g, 'Titan of Littjara')[0];
  assert.match(characteristics(g, obj(g, t)).type, /\bBear\b/);
  assert.equal(zone(g, a.id, 'hand').length, before + 2 - 1, 'drew two, discarded one');
});

test("Descendants' Path: casts the top card free when it shares a type with your creature", () => {
  const { g, a } = playing(2);
  put(g, a.id, "Descendants' Path"); put(g, a.id, 'Bear Test');
  toMyTurn(g, a);
  for (let i = 0; i < 3 && !(g.turn.active === a.id); i++) { endTurn(g, g.turn.active); settle(g); }
  if (g.turn.step !== 'upkeep') { endTurn(g, g.turn.active); settle(g); endTurn(g, g.turn.active); settle(g); }
  const n = named(g, 'Bear Test').length;
  toTop(g, a.id, 'Bear Test');
  endTurn(g, g.turn.active); settle(g); endTurn(g, g.turn.active);
  settle(g, (o) => /Cast Bear Test/.test(o.label || ''));
  assert.equal(g.turn.active, a.id);
  assert.equal(named(g, 'Bear Test').length, n + 1);
});

test("Descendants' Fury: sacrifice a creature that dealt damage; the next sharing creature card enters", () => {
  const { g, a, b } = playing(2);
  toMyTurn(g, a);
  put(g, a.id, "Descendants' Fury");
  const bear = put(g, a.id, 'Bear Test'); obj(g, bear).summoningSick = false;
  toTop(g, a.id, 'Bear Test'); toTop(g, a.id, 'Wall Test');
  toStep(g, a, 'attackers');
  g.act(a.id, { type: 'attack', uid: bear, target: b.id }); g.act(a.id, { type: 'declareAttackers' }); settle(g);
  try { g.act(b.id, { type: 'declareBlockers' }); } catch { /* */ }
  settle(g, (o) => o.value === bear);
  toStep(g, a, 'main2', (o) => o.value === bear);
  assert.equal(b.life, 18);
  const bears = named(g, 'Bear Test');
  assert.equal(bears.length, 1);
  assert.notEqual(bears[0], bear);
});
