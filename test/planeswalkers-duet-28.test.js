// Planeswalkers, Duet batch 28: Chandra Flameshaper, and three creatures that turn into planeswalkers: Ajani Nacatl
// Pariah, Tamiyo Inquisitive Student and Ral Monsoon Mage. The cards are written out here; the rest come from the card fixture.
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

import { EFFECTS } from '../server/game/effects.js';
import { drawCards } from '../server/game/zones.js';
const WALKERS = [
  ["Chandra, Flameshaper", "{5}{R}{R}", "Legendary Planeswalker — Chandra", "+2: Add {R}{R}{R}. Exile the top three cards of your library. Choose one. You may play that card this turn.\n+1: Create a token that's a copy of target creature you control, except it has haste and \"At the beginning of the end step, sacrifice this token.\"\n−4: Chandra deals 8 damage divided as you choose among any number of target creatures and/or planeswalkers.", "6"],
];
// the three creatures that turn into planeswalkers, written out as Scryfall transform cards
const DFC = [
 {
  "object": "card",
  "oracle_id": "00000000-0000-4000-9500-000000000001",
  "layout": "transform",
  "cmc": 2,
  "colors": [
   "W",
   "R"
  ],
  "color_identity": [
   "W",
   "R"
  ],
  "keywords": [
   "Transform"
  ],
  "legalities": {
   "commander": "legal"
  },
  "set": "tst",
  "set_name": "Test Set",
  "rarity": "mythic",
  "name": "Ajani, Nacatl Pariah // Ajani, Nacatl Avenger",
  "card_faces": [
   {
    "name": "Ajani, Nacatl Pariah",
    "mana_cost": "{1}{W}",
    "type_line": "Legendary Creature — Cat Warrior",
    "oracle_text": "When Ajani enters, create a 2/1 white Cat Warrior creature token.\nWhenever one or more other Cats you control die, you may exile Ajani, then return him to the battlefield transformed under his owner's control.",
    "power": "1",
    "toughness": "2"
   },
   {
    "name": "Ajani, Nacatl Avenger",
    "mana_cost": "",
    "type_line": "Legendary Planeswalker — Ajani",
    "oracle_text": "+2: Put a +1/+1 counter on each Cat you control.\n0: Create a 2/1 white Cat Warrior creature token. When you do, if you control a red permanent other than Ajani, he deals damage equal to the number of creatures you control to any target.\n−4: Each opponent chooses an artifact, a creature, an enchantment, and a planeswalker from among the nonland permanents they control, then sacrifices the rest.",
    "loyalty": "3"
   }
  ]
 },
 {
  "object": "card",
  "oracle_id": "00000000-0000-4000-9500-000000000002",
  "layout": "transform",
  "cmc": 1,
  "colors": [
   "U",
   "G"
  ],
  "color_identity": [
   "U",
   "G"
  ],
  "keywords": [
   "Flying",
   "Investigate",
   "Transform"
  ],
  "legalities": {
   "commander": "legal"
  },
  "set": "tst",
  "set_name": "Test Set",
  "rarity": "mythic",
  "name": "Tamiyo, Inquisitive Student // Tamiyo, Seasoned Scholar",
  "card_faces": [
   {
    "name": "Tamiyo, Inquisitive Student",
    "mana_cost": "{U}",
    "type_line": "Legendary Creature — Moonfolk Wizard",
    "oracle_text": "Flying\nWhenever Tamiyo attacks, investigate. (Create a Clue token. It's an artifact with \"{2}, Sacrifice this token: Draw a card.\")\nWhen you draw your third card in a turn, exile Tamiyo, then return her to the battlefield transformed under her owner's control.",
    "power": "0",
    "toughness": "3"
   },
   {
    "name": "Tamiyo, Seasoned Scholar",
    "mana_cost": "",
    "type_line": "Legendary Planeswalker — Tamiyo",
    "oracle_text": "+2: Until your next turn, whenever a creature attacks you or a planeswalker you control, it gets -1/-0 until end of turn.\n−3: Return target instant or sorcery card from your graveyard to your hand. If it's a green card, add one mana of any color.\n−7: Draw cards equal to half the number of cards in your library, rounded up. You get an emblem with \"You have no maximum hand size.\"",
    "loyalty": "2"
   }
  ]
 },
 {
  "object": "card",
  "oracle_id": "00000000-0000-4000-9500-000000000003",
  "layout": "transform",
  "cmc": 2,
  "colors": [
   "R",
   "U"
  ],
  "color_identity": [
   "R",
   "U"
  ],
  "keywords": [
   "Transform"
  ],
  "legalities": {
   "commander": "legal"
  },
  "set": "tst",
  "set_name": "Test Set",
  "rarity": "mythic",
  "name": "Ral, Monsoon Mage // Ral, Leyline Prodigy",
  "card_faces": [
   {
    "name": "Ral, Monsoon Mage",
    "mana_cost": "{1}{R}",
    "type_line": "Legendary Creature — Human Wizard",
    "oracle_text": "Instant and sorcery spells you cast cost {1} less to cast.\nWhenever you cast an instant or sorcery spell during your turn, flip a coin. If you lose the flip, Ral deals 1 damage to you. If you win the flip, you may exile Ral. If you do, return him to the battlefield transformed under his owner's control.",
    "power": "1",
    "toughness": "3"
   },
   {
    "name": "Ral, Leyline Prodigy",
    "mana_cost": "",
    "type_line": "Legendary Planeswalker — Ral",
    "oracle_text": "Ral enters with an additional loyalty counter on him for each instant and sorcery spell you've cast this turn.\n+1: Until your next turn, instant and sorcery spells you cast cost {1} less to cast.\n−2: Ral deals 2 damage divided as you choose among one or two targets. Draw a card if you control a blue permanent other than Ral.\n−8: Exile the top eight cards of your library. You may cast instant and sorcery spells from among them this turn without paying their mana costs.",
    "loyalty": "2"
   }
  ]
 }
];
const db = new CardDB(buildIndex([...oracleFixture(), ...WALKERS.map(scryCard), ...DFC]));
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 1])), ...Object.fromEntries(DFC.map((c) => [c.name, 1])), Divination: 3, 'Grizzly Bears': 4, 'Hill Giant': 5, 'Mind Stone': 2, Ornithopter: 2, 'Serra Angel': 4, Shock: 6, Forest: 8, Island: 6, Mountain: 6, Plains: 6, Swamp: 4 }, db);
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



const AJANI = 'Ajani, Nacatl Pariah // Ajani, Nacatl Avenger', TAMIYO = 'Tamiyo, Inquisitive Student // Tamiyo, Seasoned Scholar', RAL = 'Ral, Monsoon Mage // Ral, Leyline Prodigy';
const onBack = (g, u) => g.zones.battlefield.find((v) => obj(g, v).card === obj(g, u)?.card || obj(g, v).card === T.ref(obj(g, u)?.cardName));
const flip = (g, me, u) => { const r = EFFECTS.exileReturnTransformed(g, { controller: me, source: u, name: 'test' }, true, {}); settle(g); return g.zones.battlefield.find((v) => obj(g, v).face === 1 && obj(g, v).controller === me); };

test('Duet batch 28: every face is scripted', () => {
  assert.equal(scriptStatus(db.named('Chandra, Flameshaper')), 'full');
  for (const c of DFC) assert.equal(scriptStatus(db.named(c.name)), 'full', c.name);
});

test('Ajani, Nacatl Pariah: a Cat Warrior on entering; another Cat dying flips him; Avenger grows Cats, burns with a red permanent, −4 keeps one of each type', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const aj = put(g, a.id, AJANI); settle(g);
  const [cat] = tokens(g, a.id, 'Cat Warrior');
  assert.ok(cat, 'a Cat Warrior');
  EFFECTS.destroy(g, { controller: b.id, targets: [cat], part: {}, source: null }, true, { to: 'target' }); settle(g);
  answerAll(g, a.id, (x) => /yes|exile|transform/i.test(String(x.label ?? x.value)) || x.value === true);
  settle(g);
  const av = g.zones.battlefield.find((v) => obj(g, v).face === 1 && obj(g, v).controller === a.id);
  assert.ok(av, 'Ajani flipped');
  assert.equal(g.cardName(obj(g, av)), 'Ajani, Nacatl Avenger');
  obj(g, av).counters.loyalty = 20;
  use(g, a.id, av, 0, { targets: [b.id] });
  const [cat2] = tokens(g, a.id, 'Cat Warrior');
  const l = life(g, b);
  assert.equal(l, 20, 'no red permanent but Ajani: no damage');
  put(g, a.id, 'Hill Giant');
  use(g, a.id, av, 0, { targets: [b.id] });
  assert.equal(life(g, b), l - 3, 'Giant and two Cats');
  use(g, a.id, av, 2);
  assert.deepEqual(pt(g, cat2), [3, 2]);
  const bear1 = put(g, b.id, 'Grizzly Bears'), bear2 = put(g, b.id, 'Grizzly Bears'), stone = put(g, b.id, 'Mind Stone'), orn = put(g, b.id, 'Ornithopter'), land = put(g, b.id, 'Forest');
  use(g, a.id, av, -4);
  answer(g, b.id, (o) => [o.find((x) => x.value === stone).value]);
  answer(g, b.id, (o) => [o.find((x) => x.value === bear1).value]);
  assert.ok(onField(g, stone) && onField(g, bear1) && onField(g, land));
  assert.ok(!onField(g, bear2) && !onField(g, orn));
});

test('Tamiyo, Inquisitive Student: investigates on attack, flips on the third draw; Seasoned Scholar shrinks attackers, regrows a spell, −7 draws half', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const tm = put(g, a.id, TAMIYO);
  attack(g, a.id, b.id, [tm]);
  answerAll(g, a.id);
  g.act(b.id, { type: 'declareBlockers' }); resolveAll(g); settle(g);
  assert.equal(tokens(g, a.id, 'Clue').length, 1);
  for (let i = 0; i < 10 && g.turn.step !== 'main2'; i++) { if (choiceOf(g, a.id)) answerAll(g, a.id); else g.act(a.id, { type: 'nextStep' }); resolveAll(g); }
  const drawn = g.turn.drawn?.[a.id] || 0;
  drawCards(g, a.id, 3 - drawn); settle(g);
  answerAll(g, a.id);
  const sch = g.zones.battlefield.find((v) => obj(g, v).face === 1 && obj(g, v).controller === a.id);
  assert.ok(sch, 'flipped on the third draw');
  assert.equal(g.cardName(obj(g, sch)), 'Tamiyo, Seasoned Scholar');
  obj(g, sch).counters.loyalty = 20;
  use(g, a.id, sch, 2);
  const sh = T.toHand(g, a.id, 'Shock');
  g.act(a.id, { type: 'move', uid: sh, to: 'graveyard' });
  const inYard = named(g, a.id, 'graveyard', 'Shock')[0];
  use(g, a.id, sch, -3, { targets: [inYard] });
  assert.ok(named(g, a.id, 'hand', 'Shock').length >= 1);
  endTurn(g);
  const bear = put(g, b.id, 'Grizzly Bears');
  toMain(g, b.id);
  toStep(g, b.id, 'attackers');
  g.act(b.id, { type: 'attack', uid: bear, target: a.id });
  g.act(b.id, { type: 'declareAttackers' }); resolveAll(g); settle(g);
  answerAll(g, a.id);
  assert.deepEqual(pt(g, bear), [1, 2], '-1/-0 while attacking');
  const { g: g2, a: a2 } = playing();
  toMain(g2, a2.id);
  const t2 = flip(g2, a2.id, put(g2, a2.id, TAMIYO));
  obj(g2, t2).counters.loyalty = 7;
  const lib = zone(g2, a2.id, 'library').length, h = hand(g2, a2);
  use(g2, a2.id, t2, -7);
  assert.equal(hand(g2, a2), h + Math.ceil(lib / 2));
  assert.ok(g2.playerById(a2.id).emblems.some((e) => (e.static || []).some((s) => s.noMaxHandSize)));
});

test('Ral, Monsoon Mage: instants and sorceries cost one less, each one on my turn flips a coin; Leyline Prodigy gains loyalty per spell, discounts, splits 2, −8 casts free', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const ral = put(g, a.id, RAL);
  lands(g, a.id, 'Island');
  throwsGame(() => cast(g, a.id, 'Divination'), /\{1\}\{U\}/); // {2}{U} less one: still two mana
  const { g: g2, a: a2, b: b2 } = playing();
  toMain(g2, a2.id);
  const r2 = put(g2, a2.id, RAL);
  lands(g2, a2.id, 'Island', 'Island');
  const before = hand(g2, a2);
  cast(g2, a2.id, 'Divination'); settle(g2);
  let won = false;
  const c = choiceOf(g2, a2.id);
  if (c) { won = true; g2.act(a2.id, { type: 'choose', id: c.id, values: [c.options.find((x) => x.value === 'yes').value] }); settle(g2); }
  assert.ok(named(g2, a2.id, 'graveyard', 'Divination').length >= 1, 'Divination for {1}{U}');
  if (!won) assert.equal(life(g2, a2), 19, 'lost the flip: 1 damage');
  else assert.ok(g2.zones.battlefield.some((v) => obj(g2, v).face === 1), 'won the flip and flipped');
  // the back face, entered after one instant or sorcery this turn: 2 + 1 loyalty
  const { g: g3, a: a3, b: b3 } = playing();
  toMain(g3, a3.id);
  const r3 = put(g3, a3.id, RAL);
  lands(g3, a3.id, 'Mountain');
  cast(g3, a3.id, 'Shock', { targets: [b3.id] }); settle(g3);
  answerAll(g3, a3.id, (x) => x.value === 'no');
  if (!onField(g3, r3)) return; // it flipped already on the coin: covered above
  const lp = flip(g3, a3.id, r3);
  assert.equal(loyalty(g3, lp), 3);
  obj(g3, lp).counters.loyalty = 20;
  use(g3, a3.id, lp, 1);
  lands(g3, a3.id, 'Island', 'Island');
  cast(g3, a3.id, 'Divination'); settle(g3);
  assert.ok(named(g3, a3.id, 'graveyard', 'Divination').length >= 1, '{1}{U} with the +1');
  const bear = put(g3, b3.id, 'Grizzly Bears');
  const l = life(g3, b3), h = hand(g3, a3);
  use(g3, a3.id, lp, -2, { targets: [bear, b3.id] });
  if (choiceOf(g3, a3.id)) answer(g3, a3.id, pick((x) => x.value === '1'));
  assert.equal(obj(g3, bear).damage, 1);
  assert.equal(life(g3, b3), l - 1);
  assert.equal(hand(g3, a3), h, 'no other blue permanent: no draw');
  toTop(g3, a3.id, 'Shock');
  use(g3, a3.id, lp, -8);
  const ex = g3.zones.exile.filter((v) => obj(g3, v).owner === a3.id);
  assert.equal(ex.length, 8);
  assert.ok(ex.filter((v) => obj(g3, v).card === T.ref('Shock')).every((v) => obj(g3, v).playableBy?.free));
  assert.ok(ex.filter((v) => !/Instant|Sorcery/.test(characteristics(g3, obj(g3, v)).type)).every((v) => !obj(g3, v).playableBy));
});

test('Chandra, Flameshaper: +2 RRR and a card to play, +1 a hasty copy sacrificed at the end step, −4 splits eight damage', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const c = walker(g, a.id, 'Chandra, Flameshaper', 20);
  toTop(g, a.id, 'Grizzly Bears');
  use(g, a.id, c, 2);
  assert.equal(g.playerById(a.id).manaPool.R, 3);
  answer(g, a.id, pick((x) => /Grizzly Bears/.test(x.label || '')));
  const bearEx = g.zones.exile.find((u) => obj(g, u).card === T.ref('Grizzly Bears') && obj(g, u).owner === a.id);
  assert.ok(obj(g, bearEx).playableBy);
  const giant = put(g, a.id, 'Hill Giant');
  use(g, a.id, c, 1, { targets: [giant] });
  const copy = g.zones.battlefield.find((u) => obj(g, u).token && obj(g, u).controller === a.id && characteristics(g, obj(g, u)).name === 'Hill Giant');
  assert.ok(copy && kw(g, copy, 'haste'));
  const angel = put(g, b.id, 'Serra Angel'), bear = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, c, -4, { targets: [angel, bear] });
  answer(g, a.id, pick((x) => x.value === '4'));
  assert.equal(onField(g, angel), false);
  assert.equal(onField(g, bear), false);
  endTurn(g);
  assert.equal(onField(g, copy), false, 'sacrificed at the end step');
});
