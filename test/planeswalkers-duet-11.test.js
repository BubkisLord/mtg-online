// Planeswalkers, Duet batch 11 (scripts-pw-duet.js): Vraska Betrayal's Sting, Vivien Champion of the Wilds, Narset
// Transcendent, Tamiyo Collector of Tales, Mordenkainen, Jaya Fiery Negotiator, Kaya Ghost Assassin, Ajani Sleeper Agent.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { EFFECTS } from '../server/game/effects.js';
import { manaAbilitiesOf } from '../server/game/mana.js';
import { scriptStatus } from '../server/cards/status.js';

const WALKERS = [
  ["Vraska, Betrayal's Sting","{4}{B}{B/P}","Legendary Planeswalker — Vraska","Compleated ({B/P} can be paid with {B} or 2 life. If life was paid, this planeswalker enters with two fewer loyalty counters.)\n0: You draw a card and lose 1 life. Proliferate.\n−2: Target creature becomes a Treasure artifact with \"{T}, Sacrifice this artifact: Add one mana of any color\" and loses all other card types and abilities.\n−9: If target player has fewer than nine poison counters, they get a number of poison counters equal to the difference.","6",["Proliferate","Compleated"]],
  ["Vivien, Champion of the Wilds","{2}{G}","Legendary Planeswalker — Vivien","You may cast creature spells as though they had flash.\n+1: Until your next turn, up to one target creature gains reach and vigilance.\n−2: Look at the top three cards of your library. Exile one face down and put the rest on the bottom of your library in any order. For as long as it remains exiled, you may cast it if it's a creature spell.","4",[]],
  ["Narset Transcendent","{2}{W}{U}","Legendary Planeswalker — Narset","+1: Look at the top card of your library. If it's a noncreature, nonland card, you may reveal it and put it into your hand.\n−2: When you next cast an instant or sorcery spell from your hand this turn, it gains rebound. (Exile the spell as it resolves. At the beginning of your next upkeep, you may cast that card from exile without paying its mana cost.)\n−9: You get an emblem with \"Your opponents can't cast noncreature spells.\"","6",[]],
  ["Tamiyo, Collector of Tales","{2}{G}{U}","Legendary Planeswalker — Tamiyo","Spells and abilities your opponents control can't cause you to discard cards or sacrifice permanents.\n+1: Choose a nonland card name, then reveal the top four cards of your library. Put all cards with the chosen name from among them into your hand and the rest into your graveyard.\n−3: Return target card from your graveyard to your hand.","5",[]],
  ["Mordenkainen","{4}{U}{U}","Legendary Planeswalker — Mordenkainen","+2: Draw two cards, then put a card from your hand on the bottom of your library.\n−2: Create a blue Dog Illusion creature token with \"This token's power and toughness are each equal to twice the number of cards in your hand.\"\n−10: Exchange your hand and library, then shuffle. You get an emblem with \"You have no maximum hand size.\"","5",[]],
  ["Jaya, Fiery Negotiator","{2}{R}{R}","Legendary Planeswalker — Jaya","+1: Create a 1/1 red Monk creature token with prowess.\n−1: Exile the top two cards of your library. Choose one of them. You may play that card this turn.\n−2: Choose target creature an opponent controls. Whenever you attack this turn, Jaya deals damage equal to the number of attacking creatures to that creature.\n−8: You get an emblem with \"Whenever you cast a red instant or sorcery spell, copy it twice. You may choose new targets for the copies.\"","4",[]],
  ["Kaya, Ghost Assassin","{2}{W}{B}","Legendary Planeswalker — Kaya","0: Exile Kaya or up to one target creature. Return that card to the battlefield under its owner's control at the beginning of your next upkeep. You lose 2 life.\n−1: Each opponent loses 2 life and you gain 2 life.\n−2: Each opponent discards a card and you draw a card.","5",[]],
  ["Ajani, Sleeper Agent","{1}{G}{G/W/P}{W}","Legendary Planeswalker — Ajani","Compleated ({G/W/P} can be paid with {G}, {W}, or 2 life. If life was paid, this planeswalker enters with two fewer loyalty counters.)\n+1: Reveal the top card of your library. If it's a creature or planeswalker card, put it into your hand. Otherwise, you may put it on the bottom of your library.\n−3: Distribute three +1/+1 counters among up to three target creatures. They gain vigilance until end of turn.\n−6: You get an emblem with \"Whenever you cast a creature or planeswalker spell, target opponent gets two poison counters.\"","4",["Compleated"]]
];
const db = dbWith(WALKERS);
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 2])), 'Grizzly Bears': 4, 'Wind Drake': 2, 'Craw Wurm': 2, Ornithopter: 2, Divination: 3, Shock: 4, 'Lightning Bolt': 2, Forest: 8, Island: 8, Mountain: 6, Plains: 6, Swamp: 6 }, db);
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
const life = (g, p) => g.playerById(p.id ?? p).life;
const mine = (g, pid, name) => g.zones.battlefield.filter((u) => obj(g, u).controller === pid && obj(g, u).card === T.ref(name));
// answer every open "you may" choice with nothing
const declineAll = (g, pid) => { for (let i = 0; i < 10 && choiceOf(g, pid); i++) answer(g, pid, () => []); };

const answerAll = (g, pid) => { for (let i = 0; i < 10 && choiceOf(g, pid); i++) answer(g, pid, (o) => o.map((x) => x.value)); };
const toMain = (g, me) => { if (g.turn.step !== 'main1') { g.act(me, { type: 'nextStep', to: 'main1' }); resolveAll(g); } };

test('Duet batch 11: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Compleated: paying life for the Phyrexian symbol makes the planeswalker enter with two fewer loyalty', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  T.lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Swamp');
  const before = life(g, a);
  cast(g, a.id, "Vraska, Betrayal's Sting"); resolveAll(g);
  const [v] = T.onField(g, "Vraska, Betrayal's Sting");
  assert.equal(loyalty(g, v), 4);
  assert.equal(life(g, a), before - 2);
  // paid with mana: the printed loyalty
  const { g: g2, a: a2 } = playing();
  toMain(g2, a2.id);
  T.lands(g2, a2.id, 'Forest', 'Plains', 'Forest', 'Plains');
  cast(g2, a2.id, 'Ajani, Sleeper Agent'); resolveAll(g2);
  assert.equal(loyalty(g2, T.onField(g2, 'Ajani, Sleeper Agent')[0]), 4);
  const { g: g3, a: a3 } = playing();
  toMain(g3, a3.id);
  T.lands(g3, a3.id, 'Forest', 'Island', 'Plains');
  cast(g3, a3.id, 'Ajani, Sleeper Agent'); resolveAll(g3);
  assert.equal(loyalty(g3, T.onField(g3, 'Ajani, Sleeper Agent')[0]), 2);
});

test("Vraska, Betrayal's Sting: 0 draws, loses 1 and proliferates; −2 turns a creature into a Treasure; −9 tops poison up to nine", () => {
  const { g, a, b } = playing();
  const v = walker(g, a.id, "Vraska, Betrayal's Sting", 20);
  const bears = put(g, a.id, 'Grizzly Bears');
  obj(g, bears).counters['+1/+1'] = 1;
  const h = hand(g, a), l = life(g, a);
  use(g, a.id, v, 0);
  answerAll(g, a.id);
  assert.equal(hand(g, a), h + 1);
  assert.equal(life(g, a), l - 1);
  assert.equal(obj(g, bears).counters['+1/+1'], 2);
  const wurm = put(g, b.id, 'Craw Wurm');
  use(g, a.id, v, -2, { targets: [wurm] });
  const c = characteristics(g, obj(g, wurm));
  assert.match(c.type, /Artifact — Treasure/);
  assert.doesNotMatch(c.type, /Creature/);
  assert.equal(c.name, 'Craw Wurm');
  assert.ok(manaAbilitiesOf(g, obj(g, wurm)).some((m) => m.sacrifice));
  g.playerById(b.id).poison = 3;
  use(g, a.id, v, -9, { targets: [b.id] });
  assert.equal(g.playerById(b.id).poison, 9);
  g.playerById(b.id).poison = 11; // a player at nine or more is left as is
  use(g, a.id, v, -9, { targets: [b.id] });
  assert.equal(g.playerById(b.id).poison, 11);
});

test('Vivien, Champion of the Wilds: creatures have flash, +1 grants vigilance and reach, −2 exiles one of three (castable if a creature)', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const v = walker(g, a.id, 'Vivien, Champion of the Wilds', 10);
  const bears = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, v, 1, { targets: [bears] });
  assert.ok(kw(g, bears, 'vigilance') && kw(g, bears, 'reach'));
  toTop(g, a.id, 'Island'); toTop(g, a.id, 'Wind Drake'); toTop(g, a.id, 'Shock');
  const n = zone(g, a.id, 'library').length;
  use(g, a.id, v, -2);
  answer(g, a.id, (o) => [o.find((x) => x.label === 'Wind Drake').value]);
  const drake = g.zones.exile.map((u) => obj(g, u)).find((o) => o.card === T.ref('Wind Drake'));
  assert.ok(drake?.playableBy?.whileExiled, 'the creature is castable while exiled');
  assert.equal(zone(g, a.id, 'library').length, n - 1);
  assert.deepEqual(zone(g, a.id, 'library').slice(-2).map((u) => obj(g, u).card).sort(), [T.ref('Shock'), T.ref('Island')].sort(), 'the rest went to the bottom');
  // a noncreature card exiled this way can't be cast
  toTop(g, a.id, 'Shock');
  use(g, a.id, v, -2);
  answer(g, a.id, (o) => [o.find((x) => x.label === 'Shock').value]);
  const shock = g.zones.exile.map((u) => obj(g, u)).find((o) => o.card === T.ref('Shock'));
  assert.ok(shock && !shock.playableBy);
  // flash for creature spells, only while Vivien is out
  T.lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  for (let i = 0; i < 10 && g.turn.step !== 'end'; i++) { if (g.turn.step === 'attackers' && g.combat && !g.combat.declared) g.act(a.id, { type: 'declareAttackers' }); else g.act(a.id, { type: 'nextStep', to: 'end' }); resolveAll(g); }
  assert.equal(g.turn.step, 'end');
  cast(g, a.id, 'Grizzly Bears'); resolveAll(g);
  assert.equal(mine(g, a.id, 'Grizzly Bears').length, 2, 'cast at instant speed');
  g.act(a.id, { type: 'move', uid: v, to: 'graveyard' });
  T.throwsGame(() => cast(g, a.id, 'Grizzly Bears'), /main phase/);
});

test('Narset Transcendent: +1 takes a noncreature, nonland top card, −2 gives the next instant or sorcery rebound, −9 stops opponents’ noncreature spells', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const n = walker(g, a.id, 'Narset Transcendent', 20);
  toTop(g, a.id, 'Divination');
  const h = hand(g, a);
  use(g, a.id, n, 1);
  answer(g, a.id, (o) => [o.find((x) => x.value === 'take').value]);
  assert.equal(hand(g, a), h + 1);
  toTop(g, a.id, 'Grizzly Bears');
  use(g, a.id, n, 1);
  assert.ok(!choiceOf(g, a.id), 'a creature on top: no choice');
  assert.equal(obj(g, zone(g, a.id, 'library')[0]).card, T.ref('Grizzly Bears'));
  use(g, a.id, n, -2);
  T.lands(g, a.id, 'Island', 'Island', 'Island');
  cast(g, a.id, 'Divination'); resolveAll(g);
  const div = g.zones.exile.map((u) => obj(g, u)).find((o) => o.card === T.ref('Divination'));
  assert.ok(div?.reboundBy, 'Divination was exiled with rebound');
  use(g, a.id, n, -9);
  T.lands(g, b.id, 'Mountain');
  T.throwsGame(() => cast(g, b.id, 'Shock', { targets: [a.id] }), /noncreature/);
});

test('Tamiyo, Collector of Tales: +1 names a card and takes those of the top four, −3 returns a card, and opponents can’t make you discard or sacrifice', () => {
  const { g, a, b } = playing();
  const t = walker(g, a.id, 'Tamiyo, Collector of Tales', 20);
  for (let i = 0; i < 4 && named(g, a.id, 'library', 'Grizzly Bears').length < 2; i++) g.act(a.id, { type: 'move', uid: named(g, a.id, 'hand', 'Grizzly Bears')[0], to: 'library' });
  { const lib = zone(g, a.id, 'library'); const [x, y] = named(g, a.id, 'library', 'Grizzly Bears'); const s1 = named(g, a.id, 'library', 'Shock')[0] ?? toTop(g, a.id, 'Shock'); const i1 = toTop(g, a.id, 'Island');
    for (const u of [x, y, s1, i1]) lib.splice(lib.indexOf(u), 1); lib.unshift(x, s1, y, i1); }
  assert.equal(zone(g, a.id, 'library').slice(0, 4).filter((v) => obj(g, v).card === T.ref('Grizzly Bears')).length, 2);
  const h = hand(g, a), gy = zone(g, a.id, 'graveyard').length;
  use(g, a.id, t, 1);
  answer(g, a.id, (o) => [o.find((x) => x.value === 'Grizzly Bears').value]);
  assert.equal(hand(g, a), h + 2);
  assert.equal(zone(g, a.id, 'graveyard').length, gy + 2);
  const shock = named(g, a.id, 'graveyard', 'Shock')[0];
  use(g, a.id, t, -3, { targets: [shock] });
  assert.ok(named(g, a.id, 'hand', 'Shock').length >= 1);
  // an opponent's Kaya: Tamiyo's controller keeps their hand
  const k = walker(g, b.id, 'Kaya, Ghost Assassin', 10);
  const h2 = hand(g, a);
  g.turn.active = b.id;
  use(g, b.id, k, -2);
  assert.ok(!choiceOf(g, a.id));
  assert.equal(hand(g, a), h2);
  const bears = put(g, a.id, 'Grizzly Bears');
  EFFECTS.sacrificeEach(g, { controller: b.id, targets: [a.id], name: 'Edict', source: null }, { filter: 'creature', n: 1, label: 'creature' }, { to: 'target' });
  assert.ok(onField(g, bears), 'an opponent’s edict does nothing');
  // their own effects still work
  EFFECTS.sacrificeEach(g, { controller: a.id, targets: [a.id], name: 'Own', source: null }, { filter: 'creature', n: 1, label: 'creature' }, { to: 'target' });
  resolveAll(g);
  assert.ok(!onField(g, bears));
});

test('Mordenkainen: +2 draws two and bottoms one, −2 makes a Dog Illusion twice your hand size, −10 swaps hand and library', () => {
  const { g, a } = playing();
  const m = walker(g, a.id, 'Mordenkainen', 20);
  const h = hand(g, a);
  use(g, a.id, m, 2);
  const pick = choiceOf(g, a.id).options[0].value, pickCard = obj(g, pick).card;
  answer(g, a.id, () => [pick]);
  assert.equal(hand(g, a), h + 1);
  assert.equal(obj(g, zone(g, a.id, 'library').at(-1)).card, pickCard, 'the card went to the bottom');
  use(g, a.id, m, -2);
  const [dog] = tokens(g, 'Dog Illusion');
  assert.deepEqual(pt(g, dog.uid), [2 * hand(g, a), 2 * hand(g, a)]);
  const handN = hand(g, a), libN = zone(g, a.id, 'library').length;
  use(g, a.id, m, -10);
  assert.equal(hand(g, a), libN);
  assert.equal(zone(g, a.id, 'library').length, handN);
  assert.ok(g.playerById(a.id).emblems.some((e) => e.static?.some((s) => s.noMaxHandSize)));
});

test('Jaya, Fiery Negotiator: +1 Monk, −1 exiles two to play one, −2 burns per attacker, −8 copies red spells twice', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const j = walker(g, a.id, 'Jaya, Fiery Negotiator', 20);
  use(g, a.id, j, 1);
  const [monk] = tokens(g, 'Monk');
  assert.ok(monk && kw(g, monk.uid, 'prowess'));
  toTop(g, a.id, 'Shock'); toTop(g, a.id, 'Island');
  use(g, a.id, j, -1);
  answer(g, a.id, (o) => [o.find((x) => x.label === 'Shock').value]);
  const ex = g.zones.exile.map((u) => obj(g, u)).filter((o) => o.card === T.ref('Shock') || o.card === T.ref('Island'));
  assert.equal(ex.length, 2);
  assert.ok(ex.find((o) => o.card === T.ref('Shock')).playableBy && !ex.find((o) => o.card === T.ref('Island')).playableBy);
  const wurm = put(g, b.id, 'Craw Wurm');
  use(g, a.id, j, -2, { targets: [wurm] });
  const b1 = put(g, a.id, 'Grizzly Bears'), b2 = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'nextStep', to: 'attackers' }); resolveAll(g);
  for (const u of [b1, b2]) g.act(a.id, { type: 'attack', uid: u, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); resolveAll(g);
  answerAll(g, a.id);
  assert.equal(obj(g, wurm).damage, 2);
  const { g: g2, a: a2, b: b2p } = playing();
  toMain(g2, a2.id);
  const j2 = walker(g2, a2.id, 'Jaya, Fiery Negotiator', 20);
  use(g2, a2.id, j2, -8);
  T.lands(g2, a2.id, 'Mountain');
  const before = life(g2, b2p);
  cast(g2, a2.id, 'Shock', { targets: [b2p.id] });
  for (let i = 0; i < 10 && (choiceOf(g2, a2.id) || g2.priority); i++) {
    const c = choiceOf(g2, a2.id);
    if (c) g2.act(a2.id, { type: 'choose', id: c.id, values: [(c.options.find((x) => x.value === b2p.id) || c.options[0]).value] });
    resolveAll(g2);
  }
  assert.equal(life(g2, b2p), before - 6);
});

test('Kaya, Ghost Assassin: 0 exiles a creature (or Kaya) until your next upkeep, −1 drains 2, −2 makes opponents discard while you draw', () => {
  const { g, a, b } = playing();
  const k = walker(g, a.id, 'Kaya, Ghost Assassin', 20);
  const wurm = put(g, b.id, 'Craw Wurm');
  const l = life(g, a);
  use(g, a.id, k, 0, { targets: [wurm] });
  assert.ok(!onField(g, wurm));
  assert.equal(life(g, a), l - 2);
  endTurn(g); endTurn(g);
  assert.equal(g.turn.active, a.id);
  toMain(g, a.id);
  assert.equal(mine(g, b.id, 'Craw Wurm').length, 1, 'back under its owner at the upkeep');
  // no target: Kaya herself
  use(g, a.id, k, 0, { targets: [] });
  assert.ok(!onField(g, k));
  assert.equal(T.onField(g, 'Kaya, Ghost Assassin').length, 0);
  endTurn(g); endTurn(g);
  toMain(g, a.id);
  const [k2] = T.onField(g, 'Kaya, Ghost Assassin');
  assert.ok(k2, 'Kaya came back');
  assert.equal(loyalty(g, k2), 5);
  const la = life(g, a), lb = life(g, b);
  use(g, a.id, k2, -1);
  assert.equal(life(g, a), la + 2);
  assert.equal(life(g, b), lb - 2);
  const ha = hand(g, a), hb = hand(g, b);
  use(g, a.id, k2, -2);
  if (choiceOf(g, b.id)) answer(g, b.id, (o) => [o[0].value]);
  assert.equal(hand(g, a), ha + 1);
  assert.equal(hand(g, b), hb - 1);
});

test('Ajani, Sleeper Agent: +1 takes a creature or may bottom the rest, −3 spreads three counters with vigilance, −6 poisons on creature spells', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const j = walker(g, a.id, 'Ajani, Sleeper Agent', 20);
  toTop(g, a.id, 'Grizzly Bears');
  const h = hand(g, a);
  use(g, a.id, j, 1);
  assert.equal(hand(g, a), h + 1);
  toTop(g, a.id, 'Shock');
  use(g, a.id, j, 1);
  answer(g, a.id, (o) => [o.find((x) => x.value === 'bottom').value]);
  assert.equal(obj(g, zone(g, a.id, 'library').at(-1)).card, T.ref('Shock'));
  const b1 = put(g, a.id, 'Grizzly Bears'), b2 = put(g, a.id, 'Grizzly Bears'), b3 = put(g, a.id, 'Ornithopter');
  use(g, a.id, j, -3, { targets: [b1, b2, b3] });
  for (const u of [b1, b2, b3]) { assert.equal(obj(g, u).counters['+1/+1'], 1); assert.ok(kw(g, u, 'vigilance')); }
  use(g, a.id, j, -6);
  T.lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Grizzly Bears'); resolveAll(g);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o.find((x) => x.value === b.id).value]);
  assert.equal(g.playerById(b.id).poison, 2);
});
