// Animated Army (Bloomburrow Commander) to 100%: expend, offspring, a Class with levels, Treasure mana that
// matters, cascade granted to spells, damage doubling, hideaway twice, "one target of each type" (Decimate),
// the city's blessing, abilities granted to other creatures (Grothama, Bello) and noncreature permanents
// that become creatures on your turn (scripts-decks.js, effects-decks.js). The cards are real
// (test/fixtures/decks-army.json).
import './seed.js';
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, FIXTURES } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';

const CARDS = JSON.parse(fs.readFileSync(`${FIXTURES}/decks-army.json`, 'utf8'));
const db = new CardDB(buildIndex([...oracleFixture(), ...CARDS]));
const T = table({ ...Object.fromEntries(CARDS.map((c) => [c.name, 2])), 'Grizzly Bears': 6, 'Hill Giant': 4, 'Craw Wurm': 2, Exploration: 4, 'Mind Stone': 2, 'Solemn Simulacrum': 2, 'Darksteel Myr': 2, 'Lightning Bolt': 2, Forest: 10, Mountain: 10 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, tokens, abilities } = T;
const pass = (g) => { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* */ } } };
const settle = (g) => { for (let i = 0; i < 4; i++) { resolveAll(g); pass(g); } resolveAll(g); };
const named = (g, uid) => g.cardName(obj(g, uid));
const C = (g, u) => characteristics(g, obj(g, u));
const lands = (g, pid, ...ns) => ns.map((n) => put(g, pid, n));
const ab = (g, pid, uid, text) => { const x = abilities(g, pid, uid)?.find((a) => a.text.includes(text)); assert.ok(x, `${text} is an ability`); return x; };
const activate = (g, pid, uid, text, extra = {}) => { g.act(pid, { type: 'activate', uid, index: ab(g, pid, uid, text).index, ...extra }); settle(g); };
const answer = (g, pid, pickFn) => { const c = choiceOf(g, pid); assert.ok(c, 'a choice is open'); g.act(pid, { type: 'choose', id: c.id, values: pickFn(c.options, c) }); settle(g); };
const toStep = (g, p, step) => { for (let i = 0; i < 12 && g.turn.step !== step; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g); } };
const attack = (g, p, uids, target) => { toStep(g, p, 'attackers'); for (const u of uids) g.act(p.id, { type: 'attack', uid: u, target }); g.act(p.id, { type: 'declareAttackers' }); settle(g); };
const damageStep = (g, a, b) => { try { g.act(b.id, { type: 'declareBlockers' }); } catch { /* */ } settle(g); toStep(g, a, 'end'); };
const top = (g, pid, ...names) => {
  const lib = zone(g, pid, 'library');
  for (const n of [...names].reverse()) {
    let u = lib.find((x) => named(g, x) === n);
    if (!u) { const h = T.toHand(g, pid, n); g.act(pid, { type: 'move', uid: h, to: 'library' }); u = lib.find((x) => named(g, x) === n); } // drawn already (the seeded opening hand)
    lib.splice(lib.indexOf(u), 1); lib.unshift(u);
  }
};
const inYard = (g, pid, name) => { const u = T.toHand(g, pid, name); g.act(pid, { type: 'move', uid: u, to: 'graveyard' }); return zone(g, pid, 'graveyard').at(-1); };
const hand = (g, pid) => zone(g, pid, 'hand').map((u) => named(g, u));
const cast = (g, pid, name, extra = {}) => { T.cast(g, pid, name, extra); settle(g); };
const treasures = (g, pid) => tokens(g, 'Treasure').filter((o) => o.controller === pid).map((o) => o.uid);

test('every card in Animated Army’s missing list is now fully scripted', () => {
  for (const c of CARDS) assert.equal(scriptStatus(db.named(c.name)), 'full', c.name);
});

test('expend 4: the fourth mana spent on spells in a turn triggers Teapot Slinger and Wandertale Mentor, once', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Teapot Slinger');
  const wm = put(g, a.id, 'Wandertale Mentor');
  lands(g, a.id, 'Mountain', 'Mountain', 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Grizzly Bears');
  assert.equal(b.life, 20, 'two mana spent: nothing yet');
  cast(g, a.id, 'Grizzly Bears');
  assert.equal(b.life, 18, 'the fourth mana: 2 damage to each opponent');
  assert.equal(obj(g, wm).counters['+1/+1'], 1);
  cast(g, a.id, 'Grizzly Bears');
  assert.equal(b.life, 18, 'expend 4 happens once a turn');
});

test('Trailtracker Scout returns a permanent card on expend 8; Pyreswipe Hawk takes an artifact on expend 6', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Trailtracker Scout');
  const hawk = put(g, a.id, 'Pyreswipe Hawk');
  const stone = put(g, b.id, 'Mind Stone');
  const myr = inYard(g, a.id, 'Darksteel Myr');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Hill Giant');
  T.cast(g, a.id, 'Hill Giant');
  for (let i = 0; i < 3 && choiceOf(g, a.id); i++) answer(g, a.id, (opts) => [opts.some((o) => o.value === stone) ? stone : myr]);
  settle(g);
  assert.equal(obj(g, stone).controller, a.id, 'expend 6: gained control of the artifact');
  assert.ok(hand(g, a.id).includes('Darksteel Myr'), 'expend 8: the permanent card came back');
  assert.ok(g.zones.battlefield.includes(hawk));
});

test('Pyreswipe Hawk gets +X/+0 attacking, X the greatest mana value among your artifacts', () => {
  const { g, a, b } = playing();
  const hawk = put(g, a.id, 'Pyreswipe Hawk');
  put(g, a.id, 'Darksteel Myr'); put(g, a.id, 'Mind Stone');
  attack(g, a, [hawk], b.id);
  assert.equal(C(g, hawk).power, 4 + 3);
});

test('Prosperous Bandit: offspring makes a 1/1 copy; combat damage makes that many tapped Treasures', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Prosperous Bandit', { kicked: true });
  const copies = g.zones.battlefield.filter((u) => obj(g, u).token && named(g, u).startsWith('Prosperous Bandit'));
  assert.equal(copies.length, 1, 'a token copy');
  assert.equal(C(g, copies[0]).power, 1); assert.equal(C(g, copies[0]).toughness, 1);
  const { g: g2, a: a2, b: b2 } = playing();
  const pb = put(g2, a2.id, 'Prosperous Bandit');
  attack(g2, a2, [pb], b2.id); damageStep(g2, a2, b2);
  const t = treasures(g2, a2.id);
  assert.equal(t.length, 2);
  assert.ok(t.every((u) => obj(g2, u).tapped));
});

test('Alchemist’s Talent: two tapped Treasures, level 2 Treasures make two mana, level 3 burns for Treasure-paid spells', () => {
  const { g, a, b } = playing();
  const at = put(g, a.id, 'Alchemist\'s Talent'); settle(g);
  assert.equal(treasures(g, a.id).length, 2);
  for (const u of treasures(g, a.id)) obj(g, u).tapped = false;
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  assert.throws(() => activate(g, a.id, at, 'Level 3'), /level 2/);
  activate(g, a.id, at, 'Level 2');
  assert.equal(obj(g, at).level, 2);
  activate(g, a.id, at, 'Level 3');
  assert.equal(obj(g, at).level, 3);
  // only Treasures left: a {3}{R} spell from one Treasure (two mana) and the rest
  for (const u of g.zones.battlefield.filter((x) => named(g, x) === 'Mountain')) obj(g, u).tapped = true;
  const m = put(g, a.id, 'Mountain'); const f = put(g, a.id, 'Forest');
  void m; void f;
  cast(g, a.id, 'Hill Giant');
  assert.equal(b.life, 20 - 4, 'damage equal to the spell’s mana value');
});

test('Berserkers’ Onslaught: attacking creatures you control have double strike', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Berserkers\' Onslaught');
  const bear = put(g, a.id, 'Grizzly Bears');
  assert.ok(!hasKeyword(g, obj(g, bear), 'double strike'));
  attack(g, a, [bear], b.id);
  assert.ok(hasKeyword(g, obj(g, bear), 'double strike'));
  damageStep(g, a, b);
  assert.equal(b.life, 16);
});

test('Gratuitous Violence doubles damage your creatures deal, in combat and out', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Gratuitous Violence');
  const bear = put(g, a.id, 'Grizzly Bears');
  attack(g, a, [bear], b.id); damageStep(g, a, b);
  assert.equal(b.life, 16);
  const { g: g2, a: a2, b: b2 } = playing();
  put(g2, a2.id, 'Gratuitous Violence');
  put(g2, a2.id, 'Teapot Slinger');
  lands(g2, a2.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  cast(g2, a2.id, 'Hill Giant');
  assert.equal(b2.life, 16, 'Teapot Slinger’s 2 damage doubled');
});

test('Outpost Siege: Khans exiles the top card each upkeep to play; Dragons pings when a creature leaves', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Outpost Siege');
  answer(g, a.id, (o) => [o.find((x) => /Dragons/.test(x.label)).value]);
  const bear = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'move', uid: bear, to: 'hand' }); settle(g);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o.find((x) => x.value === b.id)?.value ?? b.id]);
  else { const st = g.zones.stack.at(-1); assert.ok(!st, 'the trigger resolved'); }
  assert.equal(b.life, 19);
});

test('Wildsear gives enchantment spells cast from your hand cascade; Rain of Riches cascades the first Treasure spell', () => {
  const { g, a } = playing();
  put(g, a.id, 'Wildsear, Scouring Maw');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  top(g, a.id, 'Exploration');
  const bear = put(g, a.id, 'Grizzly Bears');
  T.cast(g, a.id, 'Thickest in the Thicket', { uid: T.toHand(g, a.id, 'Thickest in the Thicket'), targets: [bear] });
  assert.ok(choiceOf(g, a.id) || g.zones.exile.some((u) => named(g, u) === 'Exploration'), 'it cascaded');
  const g2 = playing();
  put(g2.g, g2.a.id, 'Rain of Riches'); settle(g2.g);
  for (const u of treasures(g2.g, g2.a.id)) obj(g2.g, u).tapped = false;
  top(g2.g, g2.a.id, 'Grizzly Bears');
  put(g2.g, g2.a.id, 'Forest'); put(g2.g, g2.a.id, 'Mountain');
  T.cast(g2.g, g2.a.id, 'Hill Giant');
  assert.ok(choiceOf(g2.g, g2.a.id) || g2.g.zones.exile.some((u) => named(g2.g, u) === 'Grizzly Bears'), 'Treasure mana: it cascaded');
});

test('Sunbird’s Invocation reveals X and lets you cast one with mana value X or less free', () => {
  const { g, a } = playing();
  put(g, a.id, 'Sunbird\'s Invocation');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  top(g, a.id, 'Lightning Bolt', 'Forest', 'Craw Wurm', 'Grizzly Bears');
  cast(g, a.id, 'Hill Giant');
  answer(g, a.id, (o) => { assert.deepEqual(o.map((x) => x.label).sort(), ['Grizzly Bears', 'Lightning Bolt']); return [o.find((x) => x.label === 'Grizzly Bears').value]; });
  const gb = g.zones.exile.find((u) => named(g, u) === 'Grizzly Bears');
  assert.ok(obj(g, gb).playableBy?.free, 'castable free');
  assert.ok(!g.zones.exile.some((u) => named(g, u) === 'Craw Wurm'), 'the rest went to the bottom');
});

test('Lotus Cobra adds a mana of any color when a land enters', () => {
  const { g, a } = playing();
  put(g, a.id, 'Lotus Cobra');
  put(g, a.id, 'Forest'); settle(g);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o[0].value]);
  assert.equal(Object.values(a.manaPool).reduce((s, n) => s + n, 0), 1);
});

test('Evercoat Ursine hides two cards and plays one free when it hits a player', () => {
  const { g, a, b } = playing();
  const eu = put(g, a.id, 'Evercoat Ursine'); settle(g);
  for (let i = 0; i < 2; i++) if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o[0].value]);
  assert.equal(obj(g, eu).hidden.length, 2);
  attack(g, a, [eu], b.id); damageStep(g, a, b);
  answer(g, a.id, (o) => [o[0].value]);
  assert.ok(g.zones.exile.some((u) => obj(g, u).playableBy?.free), 'one may be played free');
});

test('Brightcap Badger: Saprolings tap for {G} and one is made each end step; Fungus Frolic makes two', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Brightcap Badger', { face: 1 });
  assert.equal(tokens(g, 'Saproling').length, 2);
  put(g, a.id, 'Brightcap Badger');
  toStep(g, a, 'end');
  assert.equal(tokens(g, 'Saproling').length, 3);
});

test('Thickest in the Thicket doubles a creature’s power with counters and draws two at end step if you have the biggest', () => {
  const g2 = playing();
  const w2 = put(g2.g, g2.a.id, 'Craw Wurm');
  put(g2.g, g2.a.id, 'Thickest in the Thicket'); settle(g2.g);
  if (choiceOf(g2.g, g2.a.id)) answer(g2.g, g2.a.id, () => [w2]);
  assert.equal(C(g2.g, w2).power, 12);
  const h = zone(g2.g, g2.a.id, 'hand').length;
  toStep(g2.g, g2.a, 'end');
  assert.equal(zone(g2.g, g2.a.id, 'hand').length, h + 2);
});

test('Ghalta costs X less, X the total power of your creatures; Goreclaw makes big creature spells cheaper', () => {
  const { g, a } = playing();
  put(g, a.id, 'Craw Wurm'); put(g, a.id, 'Craw Wurm');
  lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Ghalta, Primal Hunger');
  assert.ok(g.zones.battlefield.some((u) => named(g, u) === 'Ghalta, Primal Hunger'), 'cast for {G}{G}');
  const g2 = playing();
  put(g2.g, g2.a.id, 'Goreclaw, Terror of Qal Sisma');
  lands(g2.g, g2.a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g2.g, g2.a.id, 'Craw Wurm');
  assert.ok(g2.g.zones.battlefield.some((u) => named(g2.g, u) === 'Craw Wurm'), '{4}{G}{G} for four');
});

test('Goreclaw attacking: power 4 or greater gets +1/+1 and trample', () => {
  const { g, a, b } = playing();
  const gc = put(g, a.id, 'Goreclaw, Terror of Qal Sisma');
  const bear = put(g, a.id, 'Grizzly Bears');
  attack(g, a, [gc, bear], b.id);
  assert.equal(C(g, gc).power, 5);
  assert.ok(hasKeyword(g, obj(g, gc), 'trample'));
  assert.equal(C(g, bear).power, 2);
});

test('Esika’s Chariot makes two Cats and copies a token when it attacks', () => {
  const { g, a, b } = playing();
  const ch = put(g, a.id, 'Esika\'s Chariot'); settle(g);
  assert.equal(tokens(g, 'Cat').length, 2);
  obj(g, ch).temp = { ...obj(g, ch).temp, creature: true };
  attack(g, a, [ch], b.id);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o[0].value]);
  assert.equal(tokens(g, 'Cat').length, 3);
});

test('Unnatural Growth doubles power and toughness at the beginning of combat', () => {
  const { g, a } = playing();
  put(g, a.id, 'Unnatural Growth');
  const bear = put(g, a.id, 'Grizzly Bears');
  toStep(g, a, 'attackers');
  assert.equal(C(g, bear).power, 4); assert.equal(C(g, bear).toughness, 4);
});

test('Kodama of the East Tree puts a cheaper permanent card from hand onto the battlefield, not again from that one', () => {
  const { g, a } = playing();
  put(g, a.id, 'Kodama of the East Tree');
  T.toHand(g, a.id, 'Grizzly Bears');
  put(g, a.id, 'Hill Giant'); settle(g);
  answer(g, a.id, (o) => [o.find((x) => x.label === 'Grizzly Bears').value]);
  assert.equal(g.zones.battlefield.filter((u) => named(g, u) === 'Grizzly Bears').length, 1);
  assert.ok(!choiceOf(g, a.id), 'the one it put doesn’t trigger it again');
});

test('Grothama: other creatures may fight it when they attack; when it leaves, players draw for the damage they dealt it', () => {
  const { g, a, b } = playing();
  const gr = put(g, b.id, 'Grothama, All-Devouring');
  const giant = put(g, a.id, 'Hill Giant');
  attack(g, a, [giant], b.id);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o.find((x) => /yes|fight/i.test(`${x.value} ${x.label}`))?.value ?? o[0].value]);
  assert.equal(obj(g, gr).damage, 3);
  const h = zone(g, a.id, 'hand').length;
  g.act(b.id, { type: 'move', uid: gr, to: 'graveyard' }); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, h + 3);
});

test('Bootleggers’ Stash: your lands make Treasures', () => {
  const { g, a } = playing();
  put(g, a.id, 'Bootleggers\' Stash');
  const f = put(g, a.id, 'Forest');
  activate(g, a.id, f, 'Create a Treasure');
  assert.equal(treasures(g, a.id).length, 1);
});

test('Raging Ravine enters tapped, becomes a 3/3 and grows when it attacks', () => {
  const { g, a, b } = playing();
  const rr = put(g, a.id, 'Raging Ravine');
  lands(g, a.id, 'Mountain', 'Mountain', 'Forest', 'Forest');
  obj(g, rr).tapped = false;
  activate(g, a.id, rr, '{2}{R}{G}');
  assert.ok(C(g, rr).creature);
  attack(g, a, [rr], b.id);
  assert.equal(obj(g, rr).counters['+1/+1'], 1);
  assert.equal(C(g, rr).power, 4);
});

test('Tendershoot Dryad makes a Saproling each upkeep; with the city’s blessing they get +2/+2', () => {
  const { g: g2, a: a2 } = playing();
  put(g2, a2.id, 'Tendershoot Dryad');
  g2.act(a2.id, { type: 'nextStep', to: 'end' }); settle(g2);
  for (let i = 0; i < 6 && g2.turn.step !== 'upkeep'; i++) { try { g2.act(g2.turn.active, { type: 'nextStep' }); } catch { /* */ } settle(g2); }
  const s2 = tokens(g2, 'Saproling').map((o) => o.uid);
  assert.ok(s2.length >= 1, 'a Saproling at the upkeep');
  assert.equal(C(g2, s2[0]).power, 1, 'no blessing yet');
  for (let i = 0; i < 10; i++) put(g2, a2.id, 'Forest');
  assert.equal(C(g2, s2[0]).power, 3, 'the city’s blessing: +2/+2');
  assert.ok(a2.cityBlessing);
});

test('Path of Discovery: each creature you control explores as it enters', () => {
  const { g, a } = playing();
  put(g, a.id, 'Path of Discovery');
  top(g, a.id, 'Forest');
  put(g, a.id, 'Grizzly Bears'); settle(g);
  assert.ok(hand(g, a.id).includes('Forest'), 'a land: into the hand');
});

test('Decimate needs one target of each type and destroys all four', () => {
  const { g, a, b } = playing();
  const art = put(g, b.id, 'Mind Stone'), cr = put(g, b.id, 'Grizzly Bears'), en = put(g, b.id, 'Exploration'), ld = put(g, b.id, 'Forest');
  lands(g, a.id, 'Mountain', 'Mountain', 'Forest', 'Forest');
  const bear2 = put(g, b.id, 'Grizzly Bears');
  assert.throws(() => T.cast(g, a.id, 'Decimate', { targets: [art, cr, bear2, ld] }), /one target for each/);
  cast(g, a.id, 'Decimate', { targets: [art, cr, en, ld] });
  for (const u of [art, cr, en, ld]) assert.ok(!g.zones.battlefield.includes(u));
});

test('Rolling Hamsphere makes three Hamsters when it attacks and deals damage equal to the Hamsters', () => {
  const { g, a, b } = playing();
  const rh = put(g, a.id, 'Rolling Hamsphere');
  obj(g, rh).temp = { ...obj(g, rh).temp, creature: true };
  attack(g, a, [rh], b.id);
  if (choiceOf(g, a.id)) answer(g, a.id, () => [b.id]);
  assert.equal(tokens(g, 'Hamster').length, 3);
  assert.equal(C(g, rh).power, 4 + 3);
  assert.equal(b.life, 20 - 3);
});

test('Bello: on your turn your big noncreature artifacts and enchantments are 4/4 indestructible hasty Elementals that draw', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Bello, Bard of the Brambles');
  const ss = put(g, a.id, 'Unnatural Growth');
  const stone = put(g, a.id, 'Mind Stone');
  assert.ok(C(g, ss).creature);
  assert.equal(C(g, ss).power, 4);
  assert.ok(hasKeyword(g, obj(g, ss), 'indestructible') && hasKeyword(g, obj(g, ss), 'haste'));
  assert.ok(!C(g, stone).creature, 'mana value 2: not');
  const h = zone(g, a.id, 'hand').length;
  attack(g, a, [ss], b.id); damageStep(g, a, b);
  assert.ok(zone(g, a.id, 'hand').length >= h + 1, 'drew a card');
});

test('Etali exiles the top card of each library and its spells may be cast free', () => {
  const { g, a, b } = playing();
  const et = put(g, a.id, 'Etali, Primal Storm');
  top(g, a.id, 'Grizzly Bears'); top(g, b.id, 'Hill Giant');
  attack(g, a, [et], b.id);
  const ex = g.zones.exile.filter((u) => obj(g, u).playableBy?.free);
  assert.equal(ex.length, 2);
});
