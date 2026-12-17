// Planeswalkers, Duet batch 9 (scripts-pw-duet.js): Liliana Death Wielder, Chandra Flame's Fury, Serra the
// Benevolent, Samut the Tested, Tezzeret the Schemer, Ellywick Tumblestrum, Saheeli Rai, Dovin Baan.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { dealDamage } from '../server/game/effects.js';
import { scriptStatus } from '../server/cards/status.js';

const WALKERS = [
  ["Liliana, Death Wielder","{5}{B}{B}","Legendary Planeswalker — Liliana","+2: Put a -1/-1 counter on up to one target creature.\n−3: Destroy target creature with a -1/-1 counter on it.\n−10: Return all creature cards from your graveyard to the battlefield.","5",[]],
  ["Chandra, Flame's Fury","{4}{R}{R}","Legendary Planeswalker — Chandra","+1: Chandra deals 2 damage to any target.\n−2: Chandra deals 4 damage to target creature and 2 damage to that creature's controller.\n−8: Chandra deals 10 damage to target player and each creature that player controls.","4",[]],
  ["Serra the Benevolent","{2}{W}{W}","Legendary Planeswalker — Serra","+2: Creatures you control with flying get +1/+1 until end of turn.\n−3: Create a 4/4 white Angel creature token with flying and vigilance.\n−6: You get an emblem with \"If you control a creature, damage that would reduce your life total to less than 1 reduces it to 1 instead.\"","4",[]],
  ["Samut, the Tested","{2}{R}{G}","Legendary Planeswalker — Samut","+1: Up to one target creature gains double strike until end of turn.\n−2: Samut deals 2 damage divided as you choose among one or two targets.\n−7: Search your library for up to two creature and/or planeswalker cards, put them onto the battlefield, then shuffle.","4",[]],
  ["Tezzeret the Schemer","{2}{U}{B}","Legendary Planeswalker — Tezzeret","+1: Create a colorless artifact token named Etherium Cell with \"{T}, Sacrifice this token: Add one mana of any color.\"\n−2: Target creature gets +X/-X until end of turn, where X is the number of artifacts you control.\n−7: You get an emblem with \"At the beginning of combat on your turn, target artifact you control becomes an artifact creature with base power and toughness 5/5.\"","5",[]],
  ["Ellywick Tumblestrum","{2}{G}{G}","Legendary Planeswalker — Ellywick","+1: Venture into the dungeon. (Enter the first room or advance to the next room.)\n−2: Look at the top six cards of your library. You may reveal a creature card from among them and put it into your hand. If it's legendary, you gain 3 life. Put the rest on the bottom of your library in a random order.\n−7: You get an emblem with \"Creatures you control have trample and haste and get +2/+2 for each differently named dungeon you've completed.\"","4",["Venture into the dungeon"]],
  ["Saheeli Rai","{1}{U}{R}","Legendary Planeswalker — Saheeli","+1: Scry 1. Saheeli Rai deals 1 damage to each opponent.\n−2: Create a token that's a copy of target artifact or creature you control, except it's an artifact in addition to its other types. That token gains haste. Exile it at the beginning of the next end step.\n−7: Search your library for up to three artifact cards with different names, put them onto the battlefield, then shuffle.","3",["Scry"]],
  ["Dovin Baan","{2}{W}{U}","Legendary Planeswalker — Dovin","+1: Until your next turn, up to one target creature gets -3/-0 and its activated abilities can't be activated.\n−1: You gain 2 life and draw a card.\n−7: You get an emblem with \"Your opponents can't untap more than two permanents during their untap steps.\"","3",[]],
];
const EXTRA = [
  ['Isamaru Test', '{W}', 'Legendary Creature — Dog', '', '2/2'],
  ['Memnite', '{0}', 'Artifact Creature — Construct', '', '1/1'],
];
const db = dbWith([...WALKERS, ...EXTRA]);
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 2])), 'Isamaru Test': 2, Memnite: 2, 'Grizzly Bears': 4, 'Wind Drake': 2, 'Craw Wurm': 2, Ornithopter: 2, Divination: 3, Shock: 4, Forest: 10, Island: 10, Mountain: 6, Plains: 6 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, cast, lands, tokens } = T;
const walker = (g, me, name, loyalty) => { const u = put(g, me, name); obj(g, u).counters.loyalty = loyalty; return u; };
const ab = (g, me, u, loyalty, i = 0) => (g.stateFor(me).mana.abilities[u] || []).filter((x) => x.loyalty === loyalty)[i];
// (loyaltyTurn reset: each test uses a walker more than once in one turn, as if on later turns)
const use = (g, me, u, loyalty, extra = {}, i = 0) => { delete obj(g, u).loyaltyTurn; const a = ab(g, me, u, loyalty, i); assert.ok(a && !a.manual, `${loyalty} is scripted`); g.act(me, { type: 'activate', uid: u, index: a.index, ...extra }); resolveAll(g); };
const answer = (g, pid, pickFn) => { const c = choiceOf(g, pid); assert.ok(c, 'a choice is open'); g.act(pid, { type: 'choose', id: c.id, values: pickFn(c.options) }); resolveAll(g); };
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
const attackWith = (g, me, them, uids) => {
  g.act(me, { type: 'nextStep', to: 'attackers' }); resolveAll(g);
  for (const u of uids) g.act(me, { type: 'attack', uid: u, target: them });
  g.act(me, { type: 'declareAttackers' }); resolveAll(g);
  g.act(them, { type: 'declareBlockers' }); resolveAll(g);
  g.act(me, { type: 'combatDamage' }); resolveAll(g);
};
const onField = (g, u) => obj(g, u)?.zone === 'battlefield';
const hand = (g, p) => zone(g, p.id ?? p, 'hand').length;
const named = (g, pid, z, name) => zone(g, pid, z).filter((v) => obj(g, v).card === T.ref(name));
const toZone = (g, pid, name, z) => { const u = T.toHand(g, pid, name); g.act(pid, { type: 'move', uid: u, to: z }); return (z === 'exile' ? g.zones.exile : zone(g, pid, z)).findLast((v) => obj(g, v).card === T.ref(name)); };
const toTop = (g, pid, name) => { const lib = zone(g, pid, 'library'); const u = lib.find((v) => obj(g, v).card === T.ref(name)) ?? (() => { const h = T.toHand(g, pid, name); g.act(pid, { type: 'move', uid: h, to: 'library' }); return zone(g, pid, 'library').find((v) => obj(g, v).card === T.ref(name)); })(); lib.splice(lib.indexOf(u), 1); lib.unshift(u); return u; };
const loyalty = (g, u) => obj(g, u).counters.loyalty;

const pt = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
const kw = (g, u, k) => characteristics(g, obj(g, u)).keywords.has(k);

test('Duet batch 9: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Liliana, Death Wielder: +2 puts a −1/−1 counter, −3 destroys only a creature with one, −10 returns your creature cards', () => {
  const { g, a, b } = playing();
  const lili = walker(g, a.id, 'Liliana, Death Wielder', 12);
  const bears = put(g, b.id, 'Grizzly Bears'), wurm = put(g, b.id, 'Craw Wurm');
  use(g, a.id, lili, 2, { targets: [bears] });
  assert.equal(obj(g, bears).counters['-1/-1'], 1);
  assert.deepEqual(pt(g, bears), [1, 1]);
  T.throwsGame(() => { delete obj(g, lili).loyaltyTurn; g.act(a.id, { type: 'activate', uid: lili, index: ab(g, a.id, lili, -3).index, targets: [wurm] }); }); // no counter: not a legal target
  use(g, a.id, lili, -3, { targets: [bears] });
  assert.ok(!onField(g, bears));
  toZone(g, a.id, 'Grizzly Bears', 'graveyard'); toZone(g, a.id, 'Craw Wurm', 'graveyard'); toZone(g, a.id, 'Divination', 'graveyard');
  use(g, a.id, lili, -10);
  assert.equal(named(g, a.id, 'graveyard', 'Divination').length, 1);
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).controller === a.id && /Creature/.test(characteristics(g, obj(g, u)).type)).length, 2);
});

test("Chandra, Flame's Fury: +1 deals 2, −2 deals 4 to a creature and 2 to its controller, −8 hits a player and their creatures", () => {
  const { g, a, b } = playing();
  const ch = walker(g, a.id, "Chandra, Flame's Fury", 20);
  use(g, a.id, ch, 1, { targets: [b.id] });
  assert.equal(b.life, 18);
  const wurm = put(g, b.id, 'Craw Wurm');
  use(g, a.id, ch, -2, { targets: [wurm] });
  assert.ok(!onField(g, wurm)); assert.equal(b.life, 16);
  const x = put(g, b.id, 'Craw Wurm'), y = put(g, b.id, 'Grizzly Bears'), mine = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, ch, -8, { targets: [b.id] });
  assert.equal(b.life, 6);
  assert.ok(!onField(g, x) && !onField(g, y)); assert.ok(onField(g, mine), 'only that player’s creatures');
});

test('Serra the Benevolent: +2 pumps fliers, −3 makes an Angel, −6 keeps you at 1 while you control a creature', () => {
  const { g, a, b } = playing();
  const serra = walker(g, a.id, 'Serra the Benevolent', 12);
  const drake = put(g, a.id, 'Wind Drake'), bears = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, serra, 2);
  assert.deepEqual(pt(g, drake), [3, 3]); assert.deepEqual(pt(g, bears), [2, 2]);
  use(g, a.id, serra, -3);
  const angel = tokens(g, 'Angel')[0];
  assert.ok(angel); assert.deepEqual(pt(g, angel.uid), [4, 4]); assert.ok(kw(g, angel.uid, 'flying') && kw(g, angel.uid, 'vigilance'));
  use(g, a.id, serra, -6);
  a.life = 3;
  dealDamage(g, null, a.id, 5, { controller: b.id });
  assert.equal(a.life, 1, 'noncombat damage stops at 1');
  // combat damage too
  const wurm = put(g, b.id, 'Craw Wurm');
  endTurn(g);
  attackWith(g, b.id, a.id, [wurm]);
  assert.equal(a.life, 1, 'combat damage stops at 1');
  // no creature: no floor
  for (const u of g.zones.battlefield.filter((v) => obj(g, v).controller === a.id && /Creature/.test(characteristics(g, obj(g, v)).type))) g.act(a.id, { type: 'move', uid: u, to: 'graveyard' });
  dealDamage(g, null, a.id, 3, { controller: b.id });
  assert.equal(a.life, -2);
});

test('Samut, the Tested: +1 grants double strike, −2 splits 2 damage over two targets, −7 puts two creature/planeswalker cards onto the battlefield', () => {
  const { g, a, b } = playing();
  const samut = walker(g, a.id, 'Samut, the Tested', 12);
  const bears = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, samut, 1, { targets: [bears] });
  assert.ok(kw(g, bears, 'double strike'));
  const x = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, samut, -2, { targets: [x, b.id] });
  assert.equal(obj(g, x).damage, 1); assert.equal(b.life, 19);
  toTop(g, a.id, 'Craw Wurm'); toTop(g, a.id, 'Wind Drake');
  delete obj(g, samut).loyaltyTurn;
  g.act(a.id, { type: 'activate', uid: samut, index: ab(g, a.id, samut, -7).index }); resolveAll(g);
  const c = choiceOf(g, a.id);
  assert.ok(!c.options.some((o) => o.label === 'Divination'), 'no noncreature cards');
  const pick = [c.options.find((o) => o.label === 'Craw Wurm').value, c.options.find((o) => o.label === 'Wind Drake').value];
  g.act(a.id, { type: 'choose', id: c.id, values: pick }); resolveAll(g);
  assert.ok(g.zones.battlefield.some((u) => obj(g, u).card === T.ref('Craw Wurm') && obj(g, u).controller === a.id));
  assert.ok(g.zones.battlefield.some((u) => obj(g, u).card === T.ref('Wind Drake') && obj(g, u).controller === a.id));
});

test('Tezzeret the Schemer: +1 makes an Etherium Cell, −2 gives +X/−X for your artifacts, −7 animates an artifact each combat', () => {
  const { g, a, b } = playing();
  const tez = walker(g, a.id, 'Tezzeret the Schemer', 12);
  const thopter = put(g, a.id, 'Ornithopter');
  use(g, a.id, tez, 1);
  const cell = tokens(g, 'Etherium Cell')[0];
  assert.ok(cell); assert.match(characteristics(g, cell).type, /Artifact/); assert.ok(!/Creature/.test(characteristics(g, cell).type));
  assert.deepEqual(cell.token.script, { manaSac: { tap: true } });
  const bears = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, tez, -2, { targets: [bears] });
  assert.ok(!onField(g, bears), '+2/−2 with two artifacts: 4/0 dies');
  use(g, a.id, tez, -7);
  assert.equal(a.emblems.length, 1);
  endTurn(g); endTurn(g);
  g.act(a.id, { type: 'nextStep', to: 'beginCombat' }); resolveAll(g);
  const c = choiceOf(g, a.id);
  if (c) answer(g, a.id, (o) => [o.find((x) => x.value === thopter)?.value ?? o[0].value]);
  else resolveAll(g);
  const animated = [thopter, cell.uid].filter((u) => onField(g, u) && pt(g, u)[0] === 5);
  assert.equal(animated.length, 1); assert.deepEqual(pt(g, animated[0]), [5, 5]);
});

test('Ellywick Tumblestrum: +1 ventures, −2 finds a creature and gains 3 if legendary, −7 emblem scales with completed dungeons', () => {
  const { g, a } = playing();
  const elly = walker(g, a.id, 'Ellywick Tumblestrum', 12);
  use(g, a.id, elly, 1);
  answer(g, a.id, (o) => [o[0].value]);
  assert.ok(a.dungeon, 'in a dungeon');
  if (g.stateFor(a.id).peek) { g.act(a.id, { type: 'peekDone', bottom: [] }); resolveAll(g); } // the first room's scry
  toTop(g, a.id, 'Isamaru Test');
  const life0 = a.life, isa = named(g, a.id, 'hand', 'Isamaru Test').length;
  use(g, a.id, elly, -2);
  answer(g, a.id, (o) => [o.find((x) => x.label === 'Isamaru Test').value]);
  assert.equal(named(g, a.id, 'hand', 'Isamaru Test').length, isa + 1); assert.equal(a.life, life0 + 3);
  toTop(g, a.id, 'Grizzly Bears');
  use(g, a.id, elly, -2);
  answer(g, a.id, (o) => [o.find((x) => x.label === 'Grizzly Bears').value]);
  assert.equal(a.life, life0 + 3, 'not legendary: no life');
  const bears = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, elly, -7);
  assert.deepEqual(pt(g, bears), [2, 2]); assert.ok(kw(g, bears, 'trample') && kw(g, bears, 'haste'));
  a.dungeonsDone = ['Tomb of Annihilation', 'Lost Mine of Phandelver', 'Lost Mine of Phandelver'];
  assert.deepEqual(pt(g, bears), [6, 6], 'two differently named dungeons');
});

test('Saheeli Rai: +1 scries and pings each opponent, −2 copies as a hasty artifact exiled at end step, −7 finds artifacts with different names', () => {
  const { g, a, b } = playing();
  const sah = walker(g, a.id, 'Saheeli Rai', 12);
  use(g, a.id, sah, 1);
  assert.equal(g.stateFor(a.id).peek?.reason, 'scry');
  g.act(a.id, { type: 'peekDone', bottom: [] }); resolveAll(g);
  assert.equal(b.life, 19);
  const bears = put(g, a.id, 'Grizzly Bears');
  const theirs = put(g, b.id, 'Grizzly Bears');
  T.throwsGame(() => { delete obj(g, sah).loyaltyTurn; g.act(a.id, { type: 'activate', uid: sah, index: ab(g, a.id, sah, -2).index, targets: [theirs] }); }); // only yours
  use(g, a.id, sah, -2, { targets: [bears] });
  const copy = g.zones.battlefield.map((u) => obj(g, u)).find((o) => o.token && o.uid !== bears && o.card === T.ref('Grizzly Bears'));
  assert.ok(copy, 'a token copy');
  assert.match(characteristics(g, copy).type, /Artifact Creature/); assert.ok(kw(g, copy.uid, 'haste'));
  for (let i = 0; i < 20 && g.turn.step !== 'end'; i++) { if (g.turn.step === 'attackers' && g.combat && !g.combat.declared) g.act(a.id, { type: 'declareAttackers' }); else g.act(a.id, { type: 'nextStep' }); resolveAll(g); }
  assert.ok(onField(g, bears), 'the original stays');
  assert.ok(!onField(g, copy.uid), 'exiled at the end step');
  endTurn(g); endTurn(g);
  for (const n of ['Ornithopter', 'Ornithopter', 'Memnite']) toZone(g, a.id, n, 'library');
  delete obj(g, sah).loyaltyTurn;
  g.act(a.id, { type: 'activate', uid: sah, index: ab(g, a.id, sah, -7).index }); resolveAll(g);
  const c = choiceOf(g, a.id);
  assert.equal(c.options.filter((o) => o.label === 'Ornithopter').length, 1, 'one option per name');
  g.act(a.id, { type: 'choose', id: c.id, values: c.options.map((o) => o.value) }); resolveAll(g);
  const mine = (n) => g.zones.battlefield.filter((u) => obj(g, u).card === T.ref(n) && obj(g, u).controller === a.id).length;
  assert.equal(mine('Ornithopter'), 1); assert.equal(mine('Memnite'), 1);
});

test('Dovin Baan: +1 weakens and silences until your next turn, −1 gains 2 and draws, −7 lets opponents untap only two', () => {
  const { g, a, b } = playing();
  const dov = walker(g, a.id, 'Dovin Baan', 12);
  const bears = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, dov, 1, { targets: [bears] });
  assert.deepEqual(pt(g, bears), [-1, 2]); assert.ok(kw(g, bears, 'noActivate'));
  const h = hand(g, a), life0 = a.life;
  use(g, a.id, dov, -1);
  assert.equal(hand(g, a), h + 1); assert.equal(a.life, life0 + 2);
  use(g, a.id, dov, -7);
  const ls = lands(g, b.id, 'Forest', 'Forest', 'Forest');
  for (const u of [...ls, bears]) obj(g, u).tapped = true;
  endTurn(g);
  assert.equal(g.turn.active, b.id);
  assert.deepEqual(pt(g, bears), [-1, 2], 'still until Dovin’s controller’s next turn');
  assert.ok([...ls, bears].every((u) => obj(g, u).tapped), 'the untap step untapped nothing');
  resolveAll(g);
  const c = choiceOf(g, b.id);
  assert.ok(c, 'the emblem asks which two');
  assert.equal(c.max, 2);
  g.act(b.id, { type: 'choose', id: c.id, values: [ls[0], ls[1]] }); resolveAll(g);
  assert.ok(!obj(g, ls[0]).tapped && !obj(g, ls[1]).tapped && obj(g, ls[2]).tapped && obj(g, bears).tapped);
  for (const u of zone(g, b.id, 'hand')) g.act(b.id, { type: 'move', uid: u, to: 'library' }); // the draw step is still to come
  endTurn(g);
  assert.equal(g.turn.active, a.id);
  assert.deepEqual(pt(g, bears), [2, 2]); assert.ok(!kw(g, bears, 'noActivate'));
});
