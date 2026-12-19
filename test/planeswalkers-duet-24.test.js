// Planeswalkers, Duet batch 24 (HANDOFF-planeswalkers.md): Teferi Timeless Voyager, Tezzeret Cruel Captain, Tezzeret
// Master of Metal, The Theorist Jace Beleren, Vivien Nature's Avenger, Vraska Regal Gorgon, Vronos Masked Inquisitor,
// Will Kenrith. The walkers are written out here; the other cards come from the card fixture.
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
  ["Teferi, Timeless Voyager","{4}{U}{U}","Legendary Planeswalker — Teferi","+1: Draw a card.\n−3: Put target creature on top of its owner's library.\n−8: Each creature target opponent controls phases out. Until the end of your next turn, they can't phase in. (Treat them and anything attached to them as though they don't exist.)","4"],
  ["Tezzeret, Cruel Captain","{3}","Legendary Planeswalker — Tezzeret","Whenever an artifact you control enters, put a loyalty counter on Tezzeret.\n0: Untap target artifact or creature. If it's an artifact creature, put a +1/+1 counter on it.\n−3: Search your library for an artifact card with mana value 1 or less, reveal it, put it into your hand, then shuffle.\n−7: You get an emblem with \"At the beginning of combat on your turn, put three +1/+1 counters on target artifact you control. If it's not a creature, it becomes a 0/0 Robot artifact creature.\"","4"],
  ["Tezzeret, Master of Metal","{4}{U}{B}","Legendary Planeswalker — Tezzeret","+1: Reveal cards from the top of your library until you reveal an artifact card. Put that card into your hand and the rest on the bottom of your library in a random order.\n−3: Target opponent loses life equal to the number of artifacts you control.\n−8: Gain control of all artifacts and creatures target opponent controls.","5"],
  ["The Theorist, Jace Beleren","{2}{U}{U}","Legendary Planeswalker — Jace","At the beginning of each opponent's draw step, you draw a card.\n+1: Create a 1/1 blue Illusion creature token.\n−2: For each opponent, return up to one target artifact or creature that player controls to its owner's hand.\n−6: Draw three cards. Then put X +1/+1 counters on each creature you control, where X is the number of cards in your hand.","3"],
  ["Vivien, Nature's Avenger","{4}{G}{G}","Legendary Planeswalker — Vivien","+1: Put three +1/+1 counters on up to one target creature.\n−1: Reveal cards from the top of your library until you reveal a creature card. Put that card into your hand and the rest on the bottom of your library in a random order.\n−6: Target creature gets +10/+10 and gains trample until end of turn.","3"],
  ["Vraska, Regal Gorgon","{5}{B}{G}","Legendary Planeswalker — Vraska","+2: Put a +1/+1 counter on up to one target creature. That creature gains menace until end of turn.\n−3: Destroy target creature.\n−10: For each creature card in your graveyard, put a +1/+1 counter on each creature you control.","5"],
  ["Vronos, Masked Inquisitor","{3}{U}{U}","Legendary Planeswalker — Vronos","+1: Up to two other target planeswalkers you control phase out at the beginning of the next end step. (Treat them and anything attached to them as though they don't exist until your next turn.)\n−2: For each opponent, return up to one target nonland permanent that player controls to its owner's hand.\n−7: Target artifact you control becomes a 9/9 Construct artifact creature and gains vigilance, indestructible, and \"This creature can't be blocked.\"","5"],
  ["Will Kenrith","{4}{U}{U}","Legendary Planeswalker — Will","+2: Until your next turn, up to two target creatures each have base power and toughness 0/3 and lose all abilities.\n−2: Target player draws two cards. Until your next turn, instant, sorcery, and planeswalker spells that player casts cost {2} less to cast.\n−8: Target player gets an emblem with \"Whenever you cast an instant or sorcery spell, copy it. You may choose new targets for the copy.\"\nPartner with Rowan Kenrith\nWill Kenrith can be your commander.","4"],
];
// Will Kenrith's partner, for its "Partner with" trigger
const ROWAN = ['Rowan Kenrith', '{4}{R}{R}', 'Legendary Planeswalker — Rowan', '+2: During target player’s next turn, each creature that player controls attacks if able.', '4'];
const db = new CardDB(buildIndex([...oracleFixture(), ...WALKERS.map(scryCard), scryCard(ROWAN, 50)]));
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 1])), 'Rowan Kenrith': 1, Divination: 2, 'Grizzly Bears': 4, 'Hill Giant': 5, 'Mind Stone': 2, Ornithopter: 2, 'Serra Angel': 4, Shock: 4, Forest: 6, Island: 8, Mountain: 6, Plains: 6, Swamp: 4 }, db);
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


test('Duet batch 24: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Teferi, Timeless Voyager: +1 draws, −3 puts a creature on top, −8 phases their creatures out until after my next turn', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const t = walker(g, a.id, 'Teferi, Timeless Voyager', 20);
  const n = hand(g, a);
  use(g, a.id, t, 1);
  assert.equal(hand(g, a), n + 1);
  const giant = put(g, b.id, 'Hill Giant');
  use(g, a.id, t, -3, { targets: [giant] });
  assert.equal(obj(g, zone(g, b.id, 'library')[0]).card, T.ref('Hill Giant'));
  const bear = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, t, -8, { targets: [b.id] });
  assert.equal(obj(g, bear).zone, 'phased');
  endTurn(g);
  assert.equal(obj(g, bear).zone, 'phased', 'not on their next untap');
  endTurn(g);
  assert.equal(obj(g, bear).zone, 'phased', 'still out through my next turn');
  endTurn(g);
  assert.equal(obj(g, bear).zone, 'battlefield', 'back on their untap after my next turn');
});

test('Tezzeret, Cruel Captain: artifacts add loyalty, 0 untaps and grows an artifact creature, −3 finds a cheap artifact, −7 emblem makes Robots', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const t = walker(g, a.id, 'Tezzeret, Cruel Captain', 20);
  const orn = put(g, a.id, 'Ornithopter'); settle(g);
  assert.equal(loyalty(g, t), 21, 'an artifact entered');
  obj(g, orn).tapped = true;
  use(g, a.id, t, 0, { targets: [orn] });
  assert.equal(obj(g, orn).tapped, false);
  assert.deepEqual(pt(g, orn), [1, 3]);
  const bear = put(g, a.id, 'Grizzly Bears'); obj(g, bear).tapped = true;
  use(g, a.id, t, 0, { targets: [bear] });
  assert.equal(obj(g, bear).tapped, false);
  assert.deepEqual(pt(g, bear), [2, 2], 'no counter on a plain creature');
  toTop(g, a.id, 'Ornithopter');
  use(g, a.id, t, -3);
  answerAll(g, a.id, (x) => /Ornithopter/.test(x.label || ''));
  assert.equal(named(g, a.id, 'hand', 'Ornithopter').length >= 1, true);
  use(g, a.id, t, -7);
  const stone = put(g, a.id, 'Mind Stone'); settle(g);
  endTurn(g); endTurn(g);
  toStep(g, a.id, 'beginCombat'); settle(g);
  answerAll(g, a.id, (x) => x.value === stone);
  settle(g);
  assert.deepEqual(pt(g, stone), [3, 3], 'a 0/0 Robot with three counters');
  assert.match(characteristics(g, obj(g, stone)).type, /Robot/);
});

test('Tezzeret, Master of Metal: +1 reveals to an artifact, −3 drains per artifact, −8 takes their artifacts and creatures', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const t = walker(g, a.id, 'Tezzeret, Master of Metal', 20);
  toTop(g, a.id, 'Ornithopter'); toTop(g, a.id, 'Island');
  const n = named(g, a.id, 'hand', 'Ornithopter').length;
  use(g, a.id, t, 1);
  assert.equal(named(g, a.id, 'hand', 'Ornithopter').length, n + 1);
  put(g, a.id, 'Mind Stone'); put(g, a.id, 'Mind Stone');
  const l = life(g, b);
  use(g, a.id, t, -3, { targets: [b.id] });
  assert.equal(life(g, b), l - 2);
  const bear = put(g, b.id, 'Grizzly Bears'), orn = put(g, b.id, 'Ornithopter'), land = put(g, b.id, 'Forest');
  use(g, a.id, t, -8, { targets: [b.id] });
  assert.equal(obj(g, bear).controller, a.id);
  assert.equal(obj(g, orn).controller, a.id);
  assert.equal(obj(g, land).controller, b.id, 'lands stay');
});

test('The Theorist, Jace Beleren: draws on their draw step, +1 Illusion, −2 returns one per opponent, −6 grows by hand size', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const j = walker(g, a.id, 'The Theorist, Jace Beleren', 20);
  use(g, a.id, j, 1);
  const [ill] = tokens(g, a.id, 'Illusion');
  assert.deepEqual(pt(g, ill), [1, 1]);
  const x = put(g, b.id, 'Grizzly Bears'), y = put(g, b.id, 'Ornithopter');
  use(g, a.id, j, -2, { targets: [x, y] });
  assert.equal([x, y].filter((u) => onField(g, u)).length, 1, 'only one of that player’s');
  use(g, a.id, j, -6);
  const n = hand(g, a);
  assert.deepEqual(pt(g, ill), [1 + n, 1 + n]);
  for (const u of zone(g, a.id, 'hand').slice(5)) g.act(a.id, { type: 'move', uid: u, to: 'library' });
  endTurn(g); settle(g);
  assert.equal(g.turn.active, b.id);
  assert.equal(hand(g, a), 6, 'I drew on their draw step');
});

test('Vivien, Nature’s Avenger: +1 three counters, −1 reveals to a creature, −6 +10/+10 and trample', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const v = walker(g, a.id, "Vivien, Nature's Avenger", 20);
  const bear = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, v, 1, { targets: [bear] });
  assert.deepEqual(pt(g, bear), [5, 5]);
  toTop(g, a.id, 'Hill Giant'); toTop(g, a.id, 'Island');
  const n = named(g, a.id, 'hand', 'Hill Giant').length;
  use(g, a.id, v, -1);
  assert.equal(named(g, a.id, 'hand', 'Hill Giant').length, n + 1);
  use(g, a.id, v, -6, { targets: [bear] });
  assert.deepEqual(pt(g, bear), [15, 15]);
  assert.ok(kw(g, bear, 'trample'));
});

test('Vraska, Regal Gorgon: +2 counter and menace, −3 destroys, −10 counters per creature card in my graveyard', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const v = walker(g, a.id, 'Vraska, Regal Gorgon', 20);
  const bear = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, v, 2, { targets: [bear] });
  assert.deepEqual(pt(g, bear), [3, 3]);
  assert.ok(kw(g, bear, 'menace'));
  const giant = put(g, b.id, 'Hill Giant');
  use(g, a.id, v, -3, { targets: [giant] });
  assert.equal(onField(g, giant), false);
  for (const name of ['Hill Giant', 'Serra Angel']) g.act(a.id, { type: 'move', uid: put(g, a.id, name), to: 'graveyard' });
  const k = zone(g, a.id, 'graveyard').filter((u) => characteristics(g, obj(g, u)).creature).length;
  assert.ok(k >= 2);
  use(g, a.id, v, -10);
  assert.deepEqual(pt(g, bear), [3 + k, 3 + k]);
});

test('Vronos, Masked Inquisitor: +1 phases my other walkers out at the end step, −2 returns one per opponent, −7 makes a 9/9 Construct', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const v = walker(g, a.id, 'Vronos, Masked Inquisitor', 20);
  const other = walker(g, a.id, 'Vivien, Nature\'s Avenger', 5);
  use(g, a.id, v, 1, { targets: [other] });
  assert.equal(onField(g, other), true, 'not yet');
  const x = put(g, b.id, 'Mind Stone'), y = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, v, -2, { targets: [x, y] });
  assert.equal([x, y].filter((u) => onField(g, u)).length, 1);
  const stone = put(g, a.id, 'Mind Stone');
  use(g, a.id, v, -7, { targets: [stone] });
  assert.deepEqual(pt(g, stone), [9, 9]);
  for (const k of ['vigilance', 'indestructible']) assert.ok(kw(g, stone, k), k);
  assert.match(characteristics(g, obj(g, stone)).type, /Construct/);
  for (let i = 0; i < 10 && g.turn.step !== 'end'; i++) { if (g.turn.step === 'attackers' && g.combat && !g.combat.declared) g.act(a.id, { type: 'declareAttackers' }); else g.act(a.id, { type: 'nextStep', to: 'end' }); resolveAll(g); }
  settle(g);
  assert.equal(obj(g, other).zone, 'phased', 'phased out at the end step');
  assert.equal(onField(g, v), true);
  endTurn(g); endTurn(g);
  assert.equal(obj(g, other).zone, 'battlefield', 'back on my untap');
});

test('Will Kenrith: partner fetches Rowan, +2 makes two 0/3s with no abilities, −2 draws two and discounts, −8 emblem copies spells', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  toTop(g, a.id, 'Rowan Kenrith');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Will Kenrith'); settle(g);
  answerAll(g, a.id, (x) => x.value === a.id || /Rowan/.test(x.label || ''));
  assert.equal(named(g, a.id, 'hand', 'Rowan Kenrith').length, 1, 'Rowan found');
  const w = g.zones.battlefield.find((u) => obj(g, u).card === T.ref('Will Kenrith'));
  obj(g, w).counters.loyalty = 20;
  const angel = put(g, b.id, 'Serra Angel'), giant = put(g, b.id, 'Hill Giant');
  use(g, a.id, w, 2, { targets: [angel, giant] });
  assert.deepEqual(pt(g, angel), [0, 3]);
  assert.deepEqual(pt(g, giant), [0, 3]);
  assert.equal(kw(g, angel, 'flying'), false);
  const n = hand(g, a);
  use(g, a.id, w, -2, { targets: [a.id] });
  assert.equal(hand(g, a), n + 2);
  lands(g, a.id, 'Island');
  cast(g, a.id, 'Divination'); settle(g); // {2}{U} less two
  assert.equal(zone(g, a.id, 'graveyard').some((u) => obj(g, u).card === T.ref('Divination')), true, 'Divination for one mana');
  use(g, a.id, w, -8, { targets: [a.id] });
  lands(g, a.id, 'Mountain');
  const before = life(g, b);
  cast(g, a.id, 'Shock', { targets: [b.id] });
  for (let i = 0; i < 10 && (choiceOf(g, a.id) || g.priority); i++) {
    const c = choiceOf(g, a.id);
    if (c) g.act(a.id, { type: 'choose', id: c.id, values: [(c.options.find((x) => x.value === b.id) || c.options[0]).value] });
    resolveAll(g);
  }
  assert.equal(life(g, b), before - 4, 'Shock and its copy');
  endTurn(g); endTurn(g);
  assert.deepEqual(pt(g, angel), [4, 4], 'back as my next turn begins');
});
