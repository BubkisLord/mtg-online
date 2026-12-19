// Planeswalkers, Duet batch 29: Nahiri the Lithomancer, Ral Zarek Guest Lecturer, Ob Nixilis of the Black Oath, Vraska Scheming
// Gorgon. The walkers are written out here; the other cards come from the card fixture.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, scryCard } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { characteristics } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';
import { syncStack } from '../server/game/stack.js';

const WALKERS = [
  ["Nahiri, the Lithomancer","{3}{W}{W}","Legendary Planeswalker — Nahiri","+2: Create a 1/1 white Kor Soldier creature token. You may attach an Equipment you control to it.\n−2: You may put an Equipment card from your hand or graveyard onto the battlefield.\n−10: Create a colorless Equipment artifact token named Stoneforged Blade. It has indestructible, \"Equipped creature gets +5/+5 and has double strike,\" and equip {0}.\nNahiri, the Lithomancer can be your commander.","3"],
  ["Ral Zarek, Guest Lecturer","{1}{B}{B}","Legendary Planeswalker — Ral","+1: Surveil 2.\n−1: Any number of target players each discard a card.\n−2: Return target creature card with mana value 3 or less from your graveyard to the battlefield.\n−7: Flip five coins. Target opponent skips their next X turns, where X is the number of coins that came up heads.","3"],
  ["Ob Nixilis of the Black Oath","{3}{B}{B}","Legendary Planeswalker — Nixilis","+2: Each opponent loses 1 life. You gain life equal to the life lost this way.\n−2: Create a 5/5 black Demon creature token with flying. You lose 2 life.\n−8: You get an emblem with \"{1}{B}, Sacrifice a creature: You gain X life and draw X cards, where X is the sacrificed creature's power.\"\nOb Nixilis of the Black Oath can be your commander.","3"],
  ["Vraska, Scheming Gorgon","{4}{B}{B}","Legendary Planeswalker — Vraska","+2: Creatures you control get +1/+0 until end of turn.\n−3: Destroy target creature.\n−10: Until end of turn, creatures you control gain deathtouch and \"Whenever this creature deals damage to an opponent, that player loses the game.\"","5"],
];
const db = new CardDB(buildIndex([...oracleFixture(), ...WALKERS.map(scryCard)]));
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 1])), Bonesplitter: 1, 'Lightning Greaves': 1, Divination: 2, 'Grizzly Bears': 4, 'Hill Giant': 5, 'Mind Stone': 2, 'Serra Angel': 4, Shock: 4, Forest: 8, Island: 6, Mountain: 6, Plains: 6, Swamp: 4 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, cast, lands, throwsGame } = T;
const tokens = (g, pid, name) => g.zones.battlefield.filter((u) => obj(g, u).controller === pid && obj(g, u).token && (!name || new RegExp(name).test(obj(g, u).token.name)));
const walker = (g, me, name, loyalty) => { const u = put(g, me, name); obj(g, u).counters.loyalty = loyalty; return u; };
const ab = (g, me, u, loyalty, i = 0) => (g.stateFor(me).mana.abilities[u] || []).filter((x) => x.loyalty === loyalty)[i];
const use = (g, me, u, loyalty, extra = {}, i = 0) => { delete obj(g, u).loyaltyTurn; const a = ab(g, me, u, loyalty, i); assert.ok(a && !a.manual, `${loyalty} is scripted`); g.act(me, { type: 'activate', uid: u, index: a.index, ...extra }); resolveAll(g); };
const answer = (g, pid, pickFn) => { const c = choiceOf(g, pid); assert.ok(c, 'a choice is open'); g.act(pid, { type: 'choose', id: c.id, values: pickFn(c.options) }); resolveAll(g); };
const settle = (g) => { syncStack(g); resolveAll(g); };
const toMain = (g, me) => { if (g.turn.step !== 'main1') { g.act(me, { type: 'nextStep', to: 'main1' }); resolveAll(g); } };
const toStep = (g, me, step) => { g.act(me, { type: 'nextStep', to: step }); resolveAll(g); };
const onField = (g, u) => obj(g, u)?.zone === 'battlefield';
const hand = (g, p) => zone(g, p.id ?? p, 'hand').length;
const life = (g, p) => g.playerById(p.id ?? p).life;
const loyalty = (g, u) => obj(g, u).counters.loyalty;
const pt = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
const kw = (g, u, k) => characteristics(g, obj(g, u)).keywords.has(k);
const named = (g, pid, z, name) => zone(g, pid, z).filter((v) => obj(g, v).card === T.ref(name));
const toTop = (g, pid, name) => { const lib = zone(g, pid, 'library'); const u = lib.find((v) => obj(g, v).card === T.ref(name)) ?? (() => { g.act(pid, { type: 'move', uid: T.toHand(g, pid, name), to: 'library' }); return lib.find((v) => obj(g, v).card === T.ref(name)); })(); lib.splice(lib.indexOf(u), 1); lib.unshift(u); return u; };
const pick = (fn) => (o) => [(o.find(fn) || o[0]).value];
const endTurn = (g) => {
  const p = g.turn.active;
  for (const u of zone(g, p, 'hand').slice(7)) g.act(p, { type: 'move', uid: u, to: 'library' });
  for (let i = 0; i < 20 && g.turn.active === p; i++) {
    if (choiceOf(g, p)) answer(g, p, (o) => [o[0].value]);
    else if (g.turn.step === 'attackers' && g.combat && !g.combat.declared) g.act(p, { type: 'declareAttackers' });
    else g.act(p, { type: 'nextStep' });
    resolveAll(g);
  }
};
const attack = (g, me, them, uids) => {
  toStep(g, me, 'attackers');
  for (const u of uids) g.act(me, { type: 'attack', uid: u, target: them });
  g.act(me, { type: 'declareAttackers' }); resolveAll(g); settle(g);
};

const answerAll = (g, pid, fn = () => true) => { for (let i = 0; i < 8 && choiceOf(g, pid); i++) answer(g, pid, pick(fn)); };
const extraTurn = (g, me) => {
  const turn = g.turn.number;
  for (let i = 0; i < 20 && g.turn.number === turn; i++) {
    if (choiceOf(g, me)) answer(g, me, (o) => [o[0].value]);
    else { for (const u of zone(g, me, 'hand').slice(7)) g.act(me, { type: 'move', uid: u, to: 'library' }); g.act(me, { type: 'nextStep' }); }
    resolveAll(g);
  }
  return turn;
};




const useX = (g, me, u, x, extra = {}) => { delete obj(g, u).loyaltyTurn; const a = (g.stateFor(me).mana.abilities[u] || []).find((y) => y.loyalty === '−X'); assert.ok(a && !a.manual, '−X is scripted'); g.act(me, { type: 'activate', uid: u, index: a.index, x, ...extra }); resolveAll(g); };
const pool = (g, p) => Object.values(g.playerById(p.id ?? p).manaPool).reduce((s, v) => s + (typeof v === 'number' ? v : 0), 0);



const toMain2 = (g, me) => { for (let i = 0; i < 12 && g.turn.step !== 'main2'; i++) { const other = g.players.find((q) => q.id !== me && choiceOf(g, q.id)); if (choiceOf(g, me)) answerAll(g, me); else if (other) answerAll(g, other.id); else if (g.turn.step === 'blockers' && g.combat && !(g.combat.blocksDone || []).length) { for (const q of g.players) if (q.id !== me) { try { g.act(q.id, { type: 'declareBlockers' }); } catch { /* */ } } } else g.act(me, { type: 'nextStep' }); resolveAll(g); if (g.phase !== 'playing') break; } };

test('Duet batch 29: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Nahiri, the Lithomancer: +2 Kor Soldier wearing an Equipment, −2 Equipment from the graveyard, −10 Stoneforged Blade', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const n = walker(g, a.id, 'Nahiri, the Lithomancer', 20);
  const bs = put(g, a.id, 'Bonesplitter');
  use(g, a.id, n, 2);
  answer(g, a.id, pick((x) => x.value === bs));
  const [kor] = tokens(g, a.id, 'Kor Soldier');
  assert.deepEqual(pt(g, kor), [3, 1], 'wearing Bonesplitter');
  const lg = T.toHand(g, a.id, 'Lightning Greaves');
  g.act(a.id, { type: 'move', uid: lg, to: 'graveyard' });
  use(g, a.id, n, -2);
  answer(g, a.id, pick((x) => /Lightning Greaves/.test(x.label || '')));
  assert.ok(g.zones.battlefield.some((u) => obj(g, u).card === T.ref('Lightning Greaves')));
  use(g, a.id, n, -10);
  const [blade] = tokens(g, a.id, 'Stoneforged Blade');
  assert.ok(blade && kw(g, blade, 'indestructible'));
  const bear = put(g, a.id, 'Grizzly Bears');
  const eq = (g.stateFor(a.id).mana.abilities[blade] || []).find((x) => /Equip/.test(x.text || ''));
  assert.ok(eq, 'equip {0}');
  g.act(a.id, { type: 'activate', uid: blade, index: eq.index, targets: [bear] }); resolveAll(g); settle(g);
  assert.deepEqual(pt(g, bear), [7, 7]);
  assert.ok(kw(g, bear, 'double strike'));
});

test('Ral Zarek, Guest Lecturer: +1 surveils, −1 makes chosen players discard, −2 reanimates a small creature, −7 skips their turns', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const r = walker(g, a.id, 'Ral Zarek, Guest Lecturer', 20);
  const lib = zone(g, a.id, 'library').length;
  use(g, a.id, r, 1);
  const peek = g.playerById(a.id).peek;
  assert.ok(peek && peek.uids.length === 2);
  g.act(a.id, { type: 'peekDone', graveyard: peek.uids }); resolveAll(g);
  assert.equal(zone(g, a.id, 'library').length, lib - 2);
  const ha = hand(g, a), hb = hand(g, b);
  use(g, a.id, r, -1, { targets: [a.id, b.id] });
  answerAll(g, a.id); answerAll(g, b.id);
  assert.equal(hand(g, a), ha - 1);
  assert.equal(hand(g, b), hb - 1);
  const bear = T.toHand(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'move', uid: bear, to: 'graveyard' });
  const inYard = named(g, a.id, 'graveyard', 'Grizzly Bears')[0];
  use(g, a.id, r, -2, { targets: [inYard] });
  assert.ok(g.zones.battlefield.some((u) => obj(g, u).card === T.ref('Grizzly Bears') && obj(g, u).controller === a.id));
  use(g, a.id, r, -7, { targets: [b.id] });
  const k = g.playerById(b.id).skipTurns || 0;
  assert.ok(k >= 0 && k <= 5);
  const turn = g.turn.number;
  for (const u of zone(g, a.id, 'hand').slice(7)) g.act(a.id, { type: 'move', uid: u, to: 'library' });
  for (let i = 0; i < 20 && g.turn.number === turn; i++) { if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o[0].value]); else g.act(a.id, { type: 'nextStep' }); resolveAll(g); }
  assert.equal(g.turn.active, k ? a.id : b.id, k ? 'their turn is skipped' : 'no heads: their turn as usual');
  assert.equal(g.turn.number, turn + 1);
});

test('Ob Nixilis of the Black Oath: +2 drains, −2 a flying Demon for 2 life, −8 emblem sacrifices for life and cards', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const o = walker(g, a.id, 'Ob Nixilis of the Black Oath', 20);
  use(g, a.id, o, 2);
  assert.equal(life(g, b), 19);
  assert.equal(life(g, a), 21);
  use(g, a.id, o, -2);
  const [demon] = tokens(g, a.id, 'Demon');
  assert.deepEqual(pt(g, demon), [5, 5]);
  assert.ok(kw(g, demon, 'flying'));
  assert.equal(life(g, a), 19);
  use(g, a.id, o, -8);
  const giant = put(g, a.id, 'Hill Giant');
  lands(g, a.id, 'Swamp', 'Swamp');
  const em = (g.stateFor(a.id).mana.abilities[giant] || []).find((x) => /emblem/.test(x.text || ''));
  assert.ok(em, 'the emblem’s ability');
  const l = life(g, a), h = hand(g, a);
  g.act(a.id, { type: 'activate', uid: giant, index: em.index, sacrifice: giant }); resolveAll(g); settle(g);
  assert.equal(onField(g, giant), false);
  assert.equal(life(g, a), l + 3);
  assert.equal(hand(g, a), h + 3);
});

test('Vraska, Scheming Gorgon: +2 pumps, −3 destroys, −10 deathtouch and a hit means they lose', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const v = walker(g, a.id, 'Vraska, Scheming Gorgon', 20);
  const bear = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, v, 2);
  assert.deepEqual(pt(g, bear), [3, 2]);
  const giant = put(g, b.id, 'Hill Giant');
  use(g, a.id, v, -3, { targets: [giant] });
  assert.equal(onField(g, giant), false);
  use(g, a.id, v, -10);
  assert.ok(kw(g, bear, 'deathtouch'));
  attack(g, a.id, b.id, [bear]);
  toMain2(g, a.id);
  settle(g);
  assert.equal(g.playerById(b.id).lost, true, 'they lose the game');
});
