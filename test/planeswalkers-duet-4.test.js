// Planeswalkers, Duet batch 4 (scripts-pw-duet.js): Tamiyo Field Researcher, Jace Cunning Castaway, The Eternal
// Wanderer, Ajani Vengeant, Dovin Hand of Control.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { castableFor } from '../server/game/mana.js';
import { scriptStatus } from '../server/cards/status.js';

const WALKERS = [
  ['Tamiyo, Field Researcher', '{1}{G}{W}{U}', 'Legendary Planeswalker — Tamiyo', '+1: Choose up to two target creatures. Until your next turn, whenever either of those creatures deals combat damage, you draw a card.\n−2: Tap up to two target nonland permanents. They don\'t untap during their controller\'s next untap step.\n−7: Draw three cards. You get an emblem with "You may cast spells from your hand without paying their mana costs."', '4', []],
  ['Jace, Cunning Castaway', '{1}{U}{U}', 'Legendary Planeswalker — Jace', '+1: Whenever one or more creatures you control deal combat damage to a player this turn, draw a card, then discard a card.\n−2: Create a 2/2 blue Illusion creature token with "When this token becomes the target of a spell, sacrifice it."\n−5: Create two tokens that are copies of Jace, except they\'re not legendary.', '3', []],
  ['The Eternal Wanderer', '{4}{W}{W}', 'Legendary Planeswalker', 'No more than one creature can attack The Eternal Wanderer each combat.\n+1: Exile up to one target artifact or creature. Return that card to the battlefield under its owner\'s control at the beginning of that player\'s next end step.\n0: Create a 2/2 white Samurai creature token with double strike.\n−4: For each player, choose a creature that player controls. Each player sacrifices all creatures they control not chosen this way.', '5', []],
  ['Ajani Vengeant', '{2}{R}{W}', 'Legendary Planeswalker — Ajani', '+1: Target permanent doesn\'t untap during its controller\'s next untap step.\n−2: Ajani deals 3 damage to any target and you gain 3 life.\n−7: Destroy all lands target player controls.', '3', []],
  ['Dovin, Hand of Control', '{2}{W/U}', 'Legendary Planeswalker — Dovin', 'Artifact, instant, and sorcery spells your opponents cast cost {1} more to cast.\n−1: Until your next turn, prevent all damage that would be dealt to and dealt by target permanent an opponent controls.', '5', []],
];
const db = dbWith(WALKERS);
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 1])), 'Grizzly Bears': 4, Ornithopter: 2, Shock: 4, Divination: 2, Forest: 12, Island: 12, Mountain: 12, Plains: 8 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, cast, lands, throwsGame, tokens } = T;
const walker = (g, me, name, loyalty) => { const u = put(g, me, name); obj(g, u).counters.loyalty = loyalty; return u; };
const ab = (g, me, u, loyalty, i = 0) => (g.stateFor(me).mana.abilities[u] || []).filter((x) => x.loyalty === loyalty)[i];
const use = (g, me, u, loyalty, extra = {}) => { const a = ab(g, me, u, loyalty); assert.ok(a && !a.manual, `${loyalty} is scripted`); g.act(me, { type: 'activate', uid: u, index: a.index, ...extra }); resolveAll(g); };
const answer = (g, pid, pickFn) => { const c = choiceOf(g, pid); assert.ok(c, 'a choice is open'); g.act(pid, { type: 'choose', id: c.id, values: pickFn(c.options) }); resolveAll(g); };
// Pass the rest of the turn step by step (so end-step triggers happen), with nothing attacking.
const endTurn = (g) => {
  const p = g.turn.active;
  for (const u of zone(g, p, 'hand').slice(7)) g.act(p, { type: 'move', uid: u, to: 'library' });
  for (let i = 0; i < 20 && g.turn.active === p; i++) {
    if (g.turn.step === 'attackers' && g.combat && !g.combat.declared) g.act(p, { type: 'declareAttackers' });
    else g.act(p, { type: 'nextStep' });
    resolveAll(g);
  }
};
const onField = (g, u) => obj(g, u)?.zone === 'battlefield';
const hand = (g, p) => zone(g, p.id ?? p, 'hand').length;
const yard = (g, p) => zone(g, p.id ?? p, 'graveyard').length;
// Attack with these creatures (at a player, or `at` a planeswalker), no blocks, deal the damage.
const attackWith = (g, me, them, uids, at = null) => {
  g.act(me, { type: 'nextStep', to: 'attackers' }); resolveAll(g);
  for (const u of uids) g.act(me, { type: 'attack', uid: u, ...(at ? { at } : { target: them }) });
  g.act(me, { type: 'declareAttackers' }); resolveAll(g);
  g.act(them, { type: 'declareBlockers' }); resolveAll(g);
  g.act(me, { type: 'combatDamage' }); resolveAll(g);
};

test('Duet batch 4: every loyalty ability and static is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Tamiyo, Field Researcher: +1 draws when a watched creature deals combat damage; −2 taps and holds down; −7 free spells', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Tamiyo, Field Researcher', 4);
  const watched = put(g, a.id, 'Grizzly Bears'), other = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, u, 1, { targets: [watched] });
  const h = hand(g, a);
  attackWith(g, a.id, b.id, [watched, other]);
  assert.equal(hand(g, a), h + 1, 'one card: only the watched bear draws');
  endTurn(g);
  // −2 on the opponent's two creatures: tapped, and still tapped after their untap step
  const { g: g2, a: a2, b: b2 } = playing();
  const t2 = walker(g2, a2.id, 'Tamiyo, Field Researcher', 4);
  const x = put(g2, b2.id, 'Grizzly Bears'), y = put(g2, b2.id, 'Ornithopter');
  use(g2, a2.id, t2, -2, { targets: [x, y] });
  assert.ok(obj(g2, x).tapped && obj(g2, y).tapped);
  endTurn(g2);
  assert.equal(g2.turn.active, b2.id);
  assert.ok(obj(g2, x).tapped && obj(g2, y).tapped, "they don't untap");
  // −7: three cards, then spells from hand cost nothing
  const { g: g3, a: a3 } = playing();
  const t3 = walker(g3, a3.id, 'Tamiyo, Field Researcher', 8);
  const h3 = hand(g3, a3);
  use(g3, a3.id, t3, -7);
  assert.equal(hand(g3, a3), h3 + 3);
  const div = T.toHand(g3, a3.id, 'Divination');
  assert.ok(castableFor(g3, a3.id)[div][0].alts.some((x) => x.alt === 'free' && x.ok));
  const before = hand(g3, a3);
  cast(g3, a3.id, 'Divination', { uid: div, alt: 'free' }); resolveAll(g3);
  assert.equal(hand(g3, a3), before - 1 + 2, 'cast with no lands at all');
});

test('Jace, Cunning Castaway: +1 loots once when creatures hit a player this turn; −2 Illusion dies to spells only; −5 two copies', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Jace, Cunning Castaway', 3);
  const x = put(g, a.id, 'Grizzly Bears'), y = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, u, 1);
  const h = hand(g, a), gy = yard(g, a);
  g.act(a.id, { type: 'nextStep', to: 'attackers' }); resolveAll(g);
  for (const c of [x, y]) g.act(a.id, { type: 'attack', uid: c, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); resolveAll(g);
  g.act(b.id, { type: 'declareBlockers' }); resolveAll(g);
  g.act(a.id, { type: 'combatDamage' }); resolveAll(g);
  answer(g, a.id, (o) => [(o.find((x) => !/Ajani/.test(x.label)) || o[0]).value]); // the discard (keep Ajani for later)
  assert.equal(choiceOf(g, a.id), undefined, 'one loot for both creatures');
  assert.equal(hand(g, a), h); assert.equal(yard(g, a), gy + 1);
  endTurn(g); endTurn(g);
  // −2: an ability targeting the Illusion leaves it; a spell makes its controller sacrifice it
  obj(g, u).counters.loyalty = 3;
  use(g, a.id, u, -2);
  const ill = tokens(g, 'Illusion')[0];
  assert.ok(ill); assert.equal(characteristics(g, ill).power, 2);
  const aj = walker(g, a.id, 'Ajani Vengeant', 3);
  use(g, a.id, aj, 1, { targets: [ill.uid] });
  assert.ok(onField(g, ill.uid), 'an ability does not count');
  lands(g, b.id, 'Mountain');
  cast(g, b.id, 'Shock', { targets: [ill.uid] }); resolveAll(g);
  assert.ok(!onField(g, ill.uid), 'sacrificed');
  // −5: two token copies with Jace's loyalty, not legendary
  const { g: g2, a: a2 } = playing();
  const j2 = walker(g2, a2.id, 'Jace, Cunning Castaway', 5);
  use(g2, a2.id, j2, -5);
  const copies = g2.zones.battlefield.map((v) => obj(g2, v)).filter((o) => o.token && /Jace/.test(characteristics(g2, o).name || ''));
  assert.equal(copies.length, 2);
  for (const c of copies) { assert.equal(c.counters.loyalty, 3); assert.ok(!/Legendary/.test(characteristics(g2, c).type)); assert.ok(ab(g2, a2.id, c.uid, 1), 'the copy has his abilities'); }
});

test('The Eternal Wanderer: one attacker at a time; +1 exiles until its owner’s next end step; 0 Samurai; −4 each keeps one', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'The Eternal Wanderer', 5);
  use(g, a.id, u, 0);
  const sam = tokens(g, 'Samurai')[0];
  assert.ok(sam && characteristics(g, sam).keywords.has('double strike'));
  const theirs = put(g, b.id, 'Grizzly Bears');
  endTurn(g);
  // the opponent's turn: two can't attack her, one can
  const two = [theirs, put(g, b.id, 'Grizzly Bears')];
  g.act(b.id, { type: 'nextStep', to: 'attackers' }); resolveAll(g);
  for (const c of two) g.act(b.id, { type: 'attack', uid: c, at: u });
  throwsGame(() => g.act(b.id, { type: 'declareAttackers' }), /No more than one creature/);
  g.act(b.id, { type: 'attack', uid: two[1], target: null });
  g.act(b.id, { type: 'declareAttackers' }); resolveAll(g);
  assert.equal(obj(g, theirs).attackPerm, u);
  // +1 (next turn of a): their bear is away through a's end step and back at b's
  const { g: g2, a: a2, b: b2 } = playing();
  const w2 = walker(g2, a2.id, 'The Eternal Wanderer', 5);
  const bear = put(g2, b2.id, 'Grizzly Bears');
  use(g2, a2.id, w2, 1, { targets: [bear] });
  assert.ok(!onField(g2, bear));
  endTurn(g2);
  assert.equal(g2.zones.battlefield.filter((v) => obj(g2, v).controller === b2.id && /Grizzly/.test(g2.cardName(obj(g2, v)))).length, 0, 'not back at my end step');
  endTurn(g2);
  assert.equal(g2.zones.battlefield.filter((v) => obj(g2, v).controller === b2.id && /Grizzly/.test(g2.cardName(obj(g2, v)))).length, 1, "back at its owner's end step");
  // −4: I choose one creature for each player; the rest are sacrificed
  const { g: g3, a: a3, b: b3 } = playing();
  const w3 = walker(g3, a3.id, 'The Eternal Wanderer', 5);
  const mine = [put(g3, a3.id, 'Grizzly Bears'), put(g3, a3.id, 'Ornithopter')];
  const them = [put(g3, b3.id, 'Grizzly Bears'), put(g3, b3.id, 'Grizzly Bears'), put(g3, b3.id, 'Ornithopter')];
  use(g3, a3.id, w3, -4);
  answer(g3, a3.id, () => [mine[1]]);
  answer(g3, a3.id, () => [them[2]]);
  assert.deepEqual([...mine, ...them].map((v) => onField(g3, v)), [false, true, false, false, true]);
});

test('Ajani Vengeant: +1 holds a permanent down; −2 3 damage and 3 life; −7 destroys a player’s lands', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Ajani Vengeant', 3);
  const land = put(g, b.id, 'Mountain'); obj(g, land).tapped = true;
  use(g, a.id, u, 1, { targets: [land] });
  endTurn(g);
  assert.equal(g.turn.active, b.id);
  assert.ok(obj(g, land).tapped, "it didn't untap");
  endTurn(g);
  const la = g.playerById(a.id).life, lb = g.playerById(b.id).life;
  use(g, a.id, u, -2, { targets: [b.id] });
  assert.equal(g.playerById(b.id).life, lb - 3); assert.equal(g.playerById(a.id).life, la + 3);
  const { g: g2, a: a2, b: b2 } = playing();
  const u2 = walker(g2, a2.id, 'Ajani Vengeant', 8);
  const myLand = put(g2, a2.id, 'Plains');
  const theirLands = [put(g2, b2.id, 'Island'), put(g2, b2.id, 'Island')];
  const bear = put(g2, b2.id, 'Grizzly Bears');
  use(g2, a2.id, u2, -7, { targets: [b2.id] });
  assert.ok(theirLands.every((v) => !onField(g2, v)));
  assert.ok(onField(g2, myLand)); assert.ok(onField(g2, bear));
});

test('Dovin, Hand of Control: opponents’ artifact, instant and sorcery spells cost {1} more; −1 stops damage to and from a permanent', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Dovin, Hand of Control', 5);
  const shock = T.toHand(g, b.id, 'Shock');
  assert.equal(castableFor(g, b.id)[shock][0].cost, '{1}{R}');
  const mine = T.toHand(g, a.id, 'Shock');
  assert.equal(castableFor(g, a.id)[mine][0].cost, '{R}', 'not for Dovin’s controller');
  const bears = put(g, b.id, 'Grizzly Bears');
  const gb = T.toHand(g, b.id, 'Grizzly Bears');
  assert.equal(castableFor(g, b.id)[gb][0].cost, '{1}{G}', 'creature spells are not taxed');
  use(g, a.id, u, -1, { targets: [bears] });
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Shock', { uid: mine, targets: [bears] }); resolveAll(g);
  assert.equal(obj(g, bears).damage || 0, 0, 'no damage to it');
  endTurn(g);
  const life = g.playerById(a.id).life;
  attackWith(g, b.id, a.id, [bears]);
  assert.equal(g.playerById(a.id).life, life, 'no damage from it');
});
