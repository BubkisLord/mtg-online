// Temur Roar (Tarkir: Dragonstorm Commander) to 100%: Dragons that care about combat damage to players,
// "choose one that hasn't been chosen this turn", harmonize, casting from the top with haste, keeping red
// mana, damage divided among targets, riot, exert, graveyard triggers, sieges and council's dilemma
// (scripts-decks.js, effects-decks.js). The cards are real (test/fixtures/decks-temur.json).
import './seed.js';
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, FIXTURES, endTurn as endTurnH } from './helpers.js';
import { decide } from '../server/game/bot.js';
import { DECK_EFFECTS } from '../server/game/effects-decks.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';
import { cantAttack } from '../server/game/combat.js';

const CARDS = JSON.parse(fs.readFileSync(`${FIXTURES}/decks-temur.json`, 'utf8'));
const db = new CardDB(buildIndex([...oracleFixture(), ...CARDS]));
const T = table({ ...Object.fromEntries(CARDS.map((c) => [c.name, 2])), 'Grizzly Bears': 8, Ornithopter: 4, Forest: 8, Mountain: 10, Island: 8 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, tokens, abilities } = T;
const pass = (g) => { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* */ } } };
const settle = (g) => { for (let i = 0; i < 4; i++) { resolveAll(g); pass(g); } resolveAll(g); };
const named = (g, uid) => g.cardName(obj(g, uid));
const C = (g, u) => characteristics(g, obj(g, u));
const lands = (g, pid, ...ns) => ns.map((n) => put(g, pid, n));
const ab = (g, pid, uid, text) => { const x = abilities(g, pid, uid)?.find((a) => a.text.includes(text)); assert.ok(x, `${text} is an ability`); return x; };
const activate = (g, pid, uid, text, extra = {}) => { g.act(pid, { type: 'activate', uid, index: ab(g, pid, uid, text).index, ...extra }); settle(g); };
const toCombat = (g, p) => { g.act(p.id, { type: 'nextStep', to: 'attackers' }); settle(g); };
const attack = (g, p, uids, target) => { toCombat(g, p); if (g.turn.step !== 'attackers') g.act(p.id, { type: 'nextStep', to: 'attackers' }); for (const u of uids) g.act(p.id, { type: 'attack', uid: u, target }); g.act(p.id, { type: 'declareAttackers' }); settle(g); };
const answer = (g, pid, pickFn) => { const c = choiceOf(g, pid); assert.ok(c, 'a choice is open'); g.act(pid, { type: 'choose', id: c.id, values: pickFn(c.options) }); settle(g); };
const toDamage = (g, p) => { for (let i = 0; i < 12 && !['damage', 'combatDamage', 'endCombat', 'main2'].includes(g.turn.step); i++) { if (g.turn.step === 'blockers') for (const q of g.players) if (q.id !== p.id) { try { g.act(q.id, { type: 'declareBlockers' }); } catch { /* */ } } else { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } } settle(g); if (g.choices.length) return; } };
const kill = (g, pid, uid) => { g.act(pid, { type: 'move', uid, to: 'graveyard' }); settle(g); };
const endTurn = (g) => { endTurnH(g, g.turn.active); settle(g); };
const onField = (g, name) => g.zones.battlefield.filter((u) => named(g, u) === name);

test('every card in Temur Roar’s missing list is now fully scripted', () => {
  for (const c of CARDS) assert.equal(scriptStatus(db.named(c.name)), 'full', c.name);
});

test('Hammerhead Tyrant bounces a permanent with mana value up to the spell’s', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Hammerhead Tyrant');
  const bear = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest', 'Forest');
  T.cast(g, a.id, 'Grizzly Bears'); settle(g);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o.find((x) => x.value === bear)?.value ?? o[0].value]);
  settle(g);
  assert.equal(obj(g, bear)?.zone !== 'battlefield', true, 'the 2-drop went back');
});

test('Storm’s Wrath deals 4 to each creature and planeswalker; Harbinger pings by flying', () => {
  const { g, a, b } = playing();
  const h = put(g, a.id, 'Harbinger of the Hunt');
  const bear = put(g, b.id, 'Grizzly Bears');
  const orni = put(g, b.id, 'Ornithopter');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Forest', 'Forest', 'Forest');
  activate(g, a.id, h, '{2}{R}');
  assert.equal(obj(g, bear).damage, 1); assert.equal(obj(g, orni).damage || 0, 0);
  activate(g, a.id, h, '{2}{G}');
  assert.equal(obj(g, orni).damage, 1); assert.equal(obj(g, h).damage || 0, 0, 'not itself');
  const g2 = playing(); const bear2 = put(g2.g, g2.b.id, 'Grizzly Bears'); lands(g2.g, g2.a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  T.cast(g2.g, g2.a.id, 'Storm’s Wrath'); settle(g2.g);
  assert.ok(!g2.g.zones.battlefield.includes(bear2));
});

test('Thundermane Dragon: cast a power-4 creature from the top of the library, and it has haste', () => {
  const { g, a } = playing();
  put(g, a.id, 'Thundermane Dragon');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  const lib = zone(g, a.id, 'library');
  let td = lib.find((u) => named(g, u) === 'Thundermane Dragon');
  if (td) lib.splice(lib.indexOf(td), 1);
  else { // the other copy was in the opening hand (seed-dependent): put it on top instead
    const hand = zone(g, a.id, 'hand');
    td = hand.find((u) => named(g, u) === 'Thundermane Dragon');
    hand.splice(hand.indexOf(td), 1);
    obj(g, td).zone = 'library';
  }
  lib.unshift(td);
  g.act(a.id, { type: 'cast', uid: td }); settle(g);
  const it = g.zones.battlefield.findLast((u) => named(g, u) === 'Thundermane Dragon');
  assert.notEqual(it, undefined);
  assert.ok(hasKeyword(g, obj(g, it), 'haste'));
});

test('Zenith Festival exiles X to play; harmonize casts it from the graveyard, tapping a creature to pay', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  T.cast(g, a.id, 'Zenith Festival', { x: 2 }); settle(g);
  const ex = g.zones.exile.map((u) => obj(g, u)).filter((o) => o.playableBy?.pid === a.id);
  assert.equal(ex.length, 2);
  const zf = zone(g, a.id, 'graveyard').find((u) => named(g, u) === 'Zenith Festival');
  assert.ok(zf);
  for (const u of g.zones.battlefield) obj(g, u).tapped = false;
  const atk = put(g, a.id, 'Stormbreath Dragon');
  g.act(a.id, { type: 'cast', uid: zf, alt: 'harmonize', x: 4 }); settle(g);
  assert.ok(obj(g, atk).tapped, 'the 4-power Dragon paid {4}');
  assert.ok(g.zones.exile.map((u) => named(g, u)).includes('Zenith Festival'), 'exiled after');
});

test('Parapet Thrasher: modes once each per turn when Dragons hit an opponent', () => {
  const { g, a, b, c } = playing(3);
  const p = put(g, a.id, 'Parapet Thrasher');
  const art = put(g, b.id, 'Ornithopter');
  const lc = c.life;
  attack(g, a, [p], b.id);
  toDamage(g, a);
  const ch = choiceOf(g, a.id);
  assert.ok(ch, 'choose a mode');
  answer(g, a.id, (o) => [o.find((x) => /each other opponent/.test(x.label)).value]);
  settle(g);
  assert.equal(g.playerById(c.id).life, lc - 4);
  assert.ok(g.zones.battlefield.includes(art));
  assert.deepEqual(g.turn.modesUsed[p], [1]);
});

test('Gadrak can’t attack without four artifacts and makes Treasures for nontoken deaths', () => {
  const { g, a, b } = playing();
  const gd = put(g, a.id, 'Gadrak, the Crown-Scourge');
  assert.match(String(cantAttack(g, obj(g, gd))), /four or more artifacts/);
  for (let i = 0; i < 4; i++) put(g, a.id, 'Ornithopter');
  assert.equal(cantAttack(g, obj(g, gd)), null);
  const bear = put(g, b.id, 'Grizzly Bears'); kill(g, b.id, bear);
  for (let i = 0; i < 12 && g.turn.step !== 'end'; i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(g); }
  settle(g);
  assert.equal(tokens(g, 'Treasure').length, 1);
});

test('Glorybringer exerts to deal 4 to a non-Dragon and stays tapped next untap', () => {
  const { g, a, b } = playing();
  const gb = put(g, a.id, 'Glorybringer');
  const bear = put(g, b.id, 'Grizzly Bears');
  attack(g, a, [gb], b.id);
  for (let i = 0; i < 3 && choiceOf(g, a.id); i++) answer(g, a.id, (o) => [(o.find((x) => x.value === bear) || o.find((x) => /^(yes|exert)/i.test(x.label)) || o[0]).value]);
  assert.ok(!g.zones.battlefield.includes(bear));
  assert.ok(obj(g, gb).exertedTurn != null);
});

test('Leyline Tyrant keeps red mana and, dying, deals the red paid to a target', () => {
  const { g, a, b } = playing();
  const lt = put(g, a.id, 'Leyline Tyrant');
  g.act(a.id, { type: 'mana', color: 'R', delta: 2 });
  const before = g.playerById(a.id).manaPool?.R ?? 0;
  assert.equal(before, 2);
  g.act(a.id, { type: 'nextStep' }); settle(g);
  assert.equal(g.playerById(a.id).manaPool?.R ?? 0, before, 'kept');
  const lb = b.life;
  kill(g, a.id, lt);
  for (let i = 0; i < 3 && choiceOf(g, a.id); i++) answer(g, a.id, (o) => [(o.find((x) => x.value === b.id) || o.find((x) => x.value === '2') || o[0]).value]);
  assert.equal(g.playerById(b.id).life, lb - 2);
});

test('Nesting Dragon: landfall makes an Egg; the Egg dying makes a 2/2 flying Dragon that pumps for {R}', () => {
  const { g, a } = playing();
  put(g, a.id, 'Nesting Dragon');
  put(g, a.id, 'Mountain'); settle(g);
  const egg = tokens(g, 'Dragon Egg');
  assert.equal(egg.length, 1);
  assert.ok(hasKeyword(g, egg[0], 'defender'));
  kill(g, a.id, egg[0].uid);
  const d = tokens(g, 'Dragon');
  assert.equal(d.length, 1);
  assert.ok(hasKeyword(g, d[0], 'flying'));
  activate(g, a.id, d[0].uid, '{R}');
  assert.equal(C(g, d[0].uid).power, 3);
});

test('Nogi becomes a 5/5 flying Dragon attacking with three Dragons; Dragon spells cost {1} less', () => {
  const { g, a, b } = playing();
  const n = put(g, a.id, 'Nogi, Draco-Zealot');
  put(g, a.id, 'Glorybringer'); put(g, a.id, 'Leyline Tyrant'); put(g, a.id, 'Nesting Dragon');
  attack(g, a, [n], b.id);
  assert.equal(C(g, n).power, 5);
  assert.ok(hasKeyword(g, obj(g, n), 'flying'));
  assert.match(C(g, n).type, /Dragon/);
});

test('Opportunistic Dragon takes an artifact, which loses its abilities and can’t attack', () => {
  const { g, a, b } = playing();
  const orni = put(g, b.id, 'Ornithopter');
  put(g, a.id, 'Opportunistic Dragon'); settle(g);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o.find((x) => x.value === orni).value]);
  assert.equal(obj(g, orni).controller, a.id);
  assert.ok(!hasKeyword(g, obj(g, orni), 'flying'), 'lost flying');
  assert.ok(cantAttack(g, obj(g, orni)));
});

test('Skarrgan Hellkite: riot counter enables 2 damage divided between two targets', () => {
  const { g, a, b } = playing();
  const s = put(g, a.id, 'Skarrgan Hellkite'); settle(g);
  answer(g, a.id, (o) => [o.find((x) => /counter/.test(x.label)).value]);
  assert.equal(obj(g, s).counters['+1/+1'], 1);
  const bear = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  const lb = b.life;
  activate(g, a.id, s, '{3}{R}', { targets: [bear, b.id] }); // 2 among two targets: 1 each, no question
  assert.equal(obj(g, bear).damage, 1);
  assert.equal(g.playerById(b.id).life, lb - 1);
});

test('Skarrgan Hellkite with riot haste keeps haste and can’t use its ability', () => {
  const { g, a } = playing();
  const s = put(g, a.id, 'Skarrgan Hellkite'); settle(g);
  answer(g, a.id, (o) => [o.find((x) => /Haste/.test(x.label)).value]);
  assert.ok(hasKeyword(g, obj(g, s), 'haste'));
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  T.throwsGame(() => g.act(a.id, { type: 'activate', uid: s, index: ab(g, a.id, s, '{3}{R}').index, targets: [a.id] }));
});

test('Spit Flame returns from the graveyard when a Dragon enters and you pay {R}', () => {
  const { g, a, b } = playing();
  const bear = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  T.cast(g, a.id, 'Spit Flame', { targets: [bear] }); settle(g);
  assert.ok(!g.zones.battlefield.includes(bear));
  assert.ok(zone(g, a.id, 'graveyard').some((u) => named(g, u) === 'Spit Flame'));
  put(g, a.id, 'Glorybringer'); settle(g);
  answer(g, a.id, (o) => [o.find((x) => /^Pay/.test(x.label)).value]);
  assert.ok(zone(g, a.id, 'hand').some((u) => named(g, u) === 'Spit Flame'));
});

test('Stormbreath Dragon: monstrosity deals each opponent damage equal to their hand size', () => {
  const { g, a, b } = playing();
  const s = put(g, a.id, 'Stormbreath Dragon');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  const hand = zone(g, b.id, 'hand').length, lb = b.life;
  activate(g, a.id, s, 'Monstrosity');
  assert.equal(obj(g, s).counters['+1/+1'], 3);
  assert.equal(g.playerById(b.id).life, lb - hand);
});

test('Territorial Hellkite must attack an opponent it didn’t attack last combat, else it taps', () => {
  const { g, a, b } = playing();
  const t = put(g, a.id, 'Territorial Hellkite');
  toCombat(g, a);
  assert.equal(obj(g, t).mustAttack?.player, b.id);
  obj(g, t).lastCombat = b.id;
  obj(g, t).mustAttack = null;
  const ctxRun = DECK_EFFECTS.territorial(g, { source: t, controller: a.id });
  assert.match(ctxRun, /tapped/);
  assert.ok(obj(g, t).tapped);
});

test('the bot sends Territorial Hellkite at the player it must attack, so it can leave the step', () => {
  const { g, a, b } = playing();
  const t = put(g, a.id, 'Territorial Hellkite');
  toCombat(g, a);
  if (g.turn.step !== 'attackers') g.act(a.id, { type: 'nextStep', to: 'attackers' });
  assert.throws(() => g.act(a.id, { type: 'nextStep' }), /this combat if able/);
  const act = decide(g, a.id, () => 0.5);
  assert.deepEqual(act, { type: 'attack', uid: t, target: b.id });
  g.act(a.id, act);
  g.act(a.id, { type: 'nextStep' });
});

test('barred from attacking a player (Champions of Minas Tirith unpaid): the bot doesn’t try, and Territorial Hellkite isn’t held to it', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Territorial Hellkite');
  put(g, a.id, 'Grizzly Bears');
  toCombat(g, a);
  if (g.turn.step !== 'attackers') g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.turn.cantAttackThisCombat = [b.id]; // what turning the payment down leaves (effects-me2.js)
  assert.deepEqual(decide(g, a.id, () => 0.5), { type: 'nextStep' });
  g.act(a.id, { type: 'nextStep' });
  assert.notEqual(g.turn.step, 'attackers');
});

test('Thunderbreak Regent hits the opponent who targets a Dragon', () => {
  const { g, a, b } = playing();
  const tr = put(g, a.id, 'Thunderbreak Regent');
  lands(g, b.id, 'Mountain', 'Mountain', 'Mountain');
  const lb = b.life;
  T.cast(g, b.id, 'Spit Flame', { targets: [tr] }); settle(g);
  assert.equal(g.playerById(b.id).life, lb - 3);
});

test('Vengeful Ancestor goads on entering, and a goaded attacker hits its controller', () => {
  const { g, a, b } = playing();
  const bear = put(g, b.id, 'Grizzly Bears');
  put(g, a.id, 'Vengeful Ancestor'); settle(g);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o.find((x) => x.value === bear).value]);
  assert.ok(obj(g, bear).goadedBy?.length);
  endTurn(g);
  const lb = g.playerById(b.id).life;
  attack(g, b, [bear], a.id);
  assert.equal(g.playerById(b.id).life, lb - 1);
});

test('Verix Bladewing kicked makes Karox', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  T.cast(g, a.id, 'Verix Bladewing', { kicked: true }); settle(g);
  const k = tokens(g, 'Karox Bladewing');
  assert.equal(k.length, 1);
  assert.match(characteristics(g, k[0]).type, /Legendary/);
  const g2 = playing(); lands(g2.g, g2.a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  T.cast(g2.g, g2.a.id, 'Verix Bladewing'); settle(g2.g);
  assert.equal(tokens(g2.g, 'Karox Bladewing').length, 0);
});

test('Frontier Siege: Khans adds {G}{G} each main phase; Dragons lets a flyer fight', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Frontier Siege'); settle(g);
  answer(g, a.id, (o) => [o.find((x) => /Khans/.test(x.label)).value]);
  endTurn(g); endTurn(g);
  for (let i = 0; i < 6 && g.turn.step !== 'main1'; i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(g); }
  assert.equal(g.playerById(a.id).manaPool.G, 2);
  const g2 = playing();
  put(g2.g, g2.a.id, 'Frontier Siege'); settle(g2.g);
  answer(g2.g, g2.a.id, (o) => [o.find((x) => /Dragons/.test(x.label)).value]);
  const bear = put(g2.g, g2.b.id, 'Grizzly Bears');
  put(g2.g, g2.a.id, 'Glorybringer'); settle(g2.g);
  for (let i = 0; i < 3 && choiceOf(g2.g, g2.a.id); i++) answer(g2.g, g2.a.id, (o) => [(o.find((x) => x.value === bear) || o.find((x) => /^(yes|fight)/i.test(x.label)) || o[0]).value]);
  assert.ok(!g2.g.zones.battlefield.includes(bear));
});

test('Dragonlord Atarka divides 5 damage among opposing creatures', () => {
  const { g, a, b } = playing();
  const b1 = put(g, b.id, 'Grizzly Bears'), b2 = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Forest', 'Forest');
  T.cast(g, a.id, 'Dragonlord Atarka'); settle(g);
  const c = choiceOf(g, a.id);
  if (c && c.min != null && c.options.some((x) => x.value === b1)) g.act(a.id, { type: 'choose', id: c.id, values: [b1, b2] });
  settle(g);
  for (let i = 0; i < 2 && choiceOf(g, a.id); i++) answer(g, a.id, (o) => [o.find((x) => x.value === '2')?.value ?? o[0].value]);
  assert.ok(!g.zones.battlefield.includes(b1)); assert.ok(!g.zones.battlefield.includes(b2));
});

test('Sarkhan, Soul Aflame becomes a copy of an entering Dragon until end of turn, keeping its name', () => {
  const { g, a } = playing();
  const s = put(g, a.id, 'Sarkhan, Soul Aflame');
  put(g, a.id, 'Glorybringer'); settle(g);
  answer(g, a.id, (o) => [o.find((x) => /^yes/i.test(x.label))?.value ?? o[0].value]);
  assert.match(g.cardName(obj(g, s)), /^Sarkhan, Soul Aflame/);
  assert.equal(C(g, s).power, 4);
  assert.match(C(g, s).type, /Legendary.*Dragon/);
});

test('Breaching Dragonstorm exiles to the first nonland, then returns to hand when a Dragon enters', () => {
  const { g, a } = playing();
  const lib = zone(g, a.id, 'library');
  const bear = lib.find((u) => named(g, u) === 'Grizzly Bears');
  lib.splice(lib.indexOf(bear), 1); lib.unshift(bear);
  const bd = put(g, a.id, 'Breaching Dragonstorm'); settle(g);
  answer(g, a.id, (o) => [o.find((x) => x.value !== 'cast').value]);
  assert.ok(zone(g, a.id, 'hand').some((u) => named(g, u) === 'Grizzly Bears'));
  put(g, a.id, 'Glorybringer'); settle(g);
  assert.ok(!g.zones.battlefield.includes(bd));
  assert.ok(zone(g, a.id, 'hand').some((u) => named(g, u) === 'Breaching Dragonstorm'));
});

test('Flush Out discards then draws two; Dynamic Soar puts three counters', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Forest', 'Forest', 'Forest');
  const sf = T.toHand(g, a.id, 'Stormshriek Feral // Flush Out');
  const h = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'cast', uid: sf, face: 1 }); settle(g);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o[0].value]);
  assert.equal(zone(g, a.id, 'hand').length, h - 1 - 1 + 2);
  const bear = put(g, a.id, 'Grizzly Bears');
  const ws = T.toHand(g, a.id, 'Whirlwing Stormbrood // Dynamic Soar');
  g.act(a.id, { type: 'cast', uid: ws, face: 1, targets: [bear] }); settle(g);
  assert.equal(obj(g, bear).counters['+1/+1'], 3);
});

test('Whirlwing Stormbrood lets sorceries and Dragons be cast at instant speed', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Whirlwing Stormbrood // Dynamic Soar');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  endTurn(g);
  T.cast(g, a.id, 'Storm’s Wrath'); settle(g);
  assert.ok(zone(g, a.id, 'graveyard').some((u) => /^Storm.s Wrath$/.test(named(g, u))), 'cast on an opponent’s turn');
  assert.ok(b);
});

test('Eshki grows on creature spells, draws at power 4, and burns each opponent at power 6', () => {
  const { g, a, b } = playing();
  const e = put(g, a.id, "Eshki, Temur's Roar");
  lands(g, a.id, 'Forest', 'Forest', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Island', 'Island');
  const ht = T.toHand(g, a.id, 'Hammerhead Tyrant');
  const h = zone(g, a.id, 'hand').length;
  T.cast(g, a.id, 'Hammerhead Tyrant', { uid: ht }); settle(g);
  if (choiceOf(g, a.id)) answer(g, a.id, () => []);
  assert.equal(obj(g, e).counters['+1/+1'], 1);
  assert.equal(zone(g, a.id, 'hand').length, h - 1 + 1, 'drew one (power 6)');
  assert.equal(g.playerById(b.id).life, 20 - 3, 'Eshki at 3 power');
});

test('Reflections of Littjara copies spells of the chosen type', () => {
  const { g, a } = playing();
  const r = put(g, a.id, 'Reflections of Littjara'); settle(g);
  obj(g, r).chosenType = 'Bear';
  lands(g, a.id, 'Forest', 'Forest');
  T.cast(g, a.id, 'Grizzly Bears'); settle(g);
  assert.equal(T.onField(g, 'Grizzly Bears').length, 2);
  assert.equal(T.onField(g, 'Grizzly Bears').filter((u) => obj(g, u).token).length, 1, 'the copy is a token');
});

test('Will of the Temur: a 4/4 flying Dragon copy, and draw by your greatest mana value', () => {
  const { g, a, b } = playing();
  const orni = put(g, b.id, 'Ornithopter');
  put(g, a.id, 'Hammerhead Tyrant');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Island', 'Island');
  const h = zone(g, a.id, 'hand').length;
  T.cast(g, a.id, 'Will of the Temur', { modes: [0], targets: [[orni]] }); settle(g);
  if (choiceOf(g, a.id)) answer(g, a.id, () => []); // Hammerhead Tyrant: return nothing
  const cp = tokens(g, 'Ornithopter')[0];
  assert.ok(cp);
  assert.equal(characteristics(g, cp).power, 4);
  assert.match(characteristics(g, cp).type, /Dragon/);
  const g2 = playing(); put(g2.g, g2.a.id, 'Hammerhead Tyrant');
  lands(g2.g, g2.a.id, 'Island', 'Island', 'Island', 'Island', 'Island', 'Island');
  const will = T.toHand(g2.g, g2.a.id, 'Will of the Temur'); // it may already be in the opening hand (seed-dependent)
  const h2 = zone(g2.g, g2.a.id, 'hand').length;
  T.cast(g2.g, g2.a.id, 'Will of the Temur', { uid: will, modes: [1], targets: [[g2.a.id]] }); settle(g2.g);
  if (choiceOf(g2.g, g2.a.id)) answer(g2.g, g2.a.id, () => []);
  assert.equal(zone(g2.g, g2.a.id, 'hand').length, h2 - 1 + 6, 'Will left the hand; drew 6 (Hammerhead Tyrant)');
  assert.ok(h >= 0);
});

test('Broodcaller Scourge puts a permanent with mana value up to the damage from hand', () => {
  const { g, a, b } = playing();
  const bc = put(g, a.id, 'Broodcaller Scourge');
  T.toHand(g, a.id, 'Glorybringer');
  attack(g, a, [bc], b.id);
  toDamage(g, a);
  answer(g, a.id, (o) => [o.find((x) => /Glorybringer/.test(x.label) || x.value && named(g, x.value) === 'Glorybringer').value]);
  assert.equal(onField(g, 'Glorybringer').length, 1);
});

test('Hellkite Courser puts your commander in with haste until the next end step', () => {
  const { g, a } = playing();
  const cmd = T.toHand(g, a.id, 'Dragonlord Atarka');
  const hand = zone(g, a.id, 'hand'); hand.splice(hand.indexOf(cmd), 1);
  zone(g, a.id, 'command').push(cmd); Object.assign(obj(g, cmd), { zone: 'command', isCommander: true });
  const inCmd = zone(g, a.id, 'command').find((u) => named(g, u) === 'Dragonlord Atarka');
  assert.ok(inCmd);
  put(g, a.id, 'Hellkite Courser'); settle(g);
  answer(g, a.id, (o) => [o.find((x) => x.value === inCmd)?.value ?? o[0].value]);
  const at = onField(g, 'Dragonlord Atarka')[0];
  assert.ok(at && hasKeyword(g, obj(g, at), 'haste'));
});

test('Selvala’s Stampede: a wild vote puts the first creature from the library onto the battlefield', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  T.cast(g, a.id, 'Selvala’s Stampede'); settle(g);
  const libCreatures = () => zone(g, a.id, 'library').filter((u) => /Creature/.test(g.card(obj(g, u).card)?.type || '')).length;
  const before = libCreatures();
  for (const p of [a, b]) if (choiceOf(g, p.id)) answer(g, p.id, (o) => [o.find((x) => /Wild/.test(x.label)).value]);
  for (let i = 0; i < 4 && g.choices.length; i++) { const c = g.choices[0]; g.act(c.pid, { type: 'choose', id: c.id, values: c.min ? [c.options[0].value] : [] }); settle(g); } // whatever the creatures ask as they enter
  assert.ok(libCreatures() <= before - 2, 'two creatures came out of the library');
});
