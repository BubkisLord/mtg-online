// Card automation, tenth round: planeswalker loyalty abilities and emblems.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { draftScript } from '../server/cards/drafter.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';

const EXTRA = [
  ['Champion Test', '{G}{G}', 'Legendary Planeswalker — Elspeth', '+1: Create three 1/1 white Soldier creature tokens.\n−3: Destroy all creatures with power 4 or greater.\n−7: You get an emblem with "Creatures you control get +2/+2 and have flying."', '4'],
  ['Half Test', '{G}', 'Legendary Planeswalker — Test', '+1: You gain 1 life.\n−2: Return all creature cards from your graveyard to your hand and they gain a random ability.', '2'],
  ['Big Test', '{G}', 'Creature — Beast', '', '4/4'],
  ['Mako Test', '{G}', 'Creature — Shark', 'Whenever you discard one or more cards, put that many +1/+1 counters on this creature.', '1/1'],
  ['Loot Test', '{G}', 'Sorcery', 'Draw two cards, then discard two cards.'],
  ['Inti Test', '{G}', 'Creature — Knight', 'Whenever you discard one or more cards, exile the top card of your library. You may play that card until your next end step.', '2/2'],
  ['Walker Test', '{G}', 'Creature — Shapeshifter', 'As this creature enters, choose a creature type.\nYou may look at the top card of your library any time.\nYou may cast creature spells of the chosen type from the top of your library.', '2/3'],
  ['Thunder Test', '{G}', 'Creature — Dragon', 'You may look at the top card of your library any time.\nYou may cast creature spells with power 4 or greater from the top of your library. If you cast a creature spell this way, it gains haste until end of turn.', '4/4'],
  ['Bridge Test', '', 'Land', 'Hideaway 4 (When this land enters, look at the top four cards of your library, exile one face down, then put the rest on the bottom in a random order.)\n{T}: Add {G}.\n{G}, {T}: You may play the exiled card without paying its mana cost if creatures you control have total power 10 or greater.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Big Test', 5], ['Grizzly Bears', 6], ['Forest', 20]]), db);
const { playing, obj, put, throwsGame, cast, choiceOf, choose, lands, zone } = T;
import { castableFor } from '../server/game/mana.js';
import { canSee, moveObject } from '../server/game/zones.js';
const ch = (g, u) => characteristics(g, obj(g, u));
const field = (g, name) => g.zones.battlefield.filter((u) => ch(g, u).name === name);
const abilities = (g, pid, uid) => g.stateFor(pid).mana.abilities[uid] || [];
const use = (g, pid, uid, loyalty) => g.act(pid, { type: 'activate', uid, index: abilities(g, pid, uid).find((x) => x.loyalty === loyalty).index });
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }

test('planeswalker drafts: each loyalty line is a sorcery-speed ability with its loyalty cost', () => {
  const s = draftScript(db.named('Champion Test'));
  assert.equal(scriptStatus(db.named('Champion Test')), 'full');
  assert.deepEqual(s.activated.map((x) => [x.loyalty, x.speed, x.cost]), [[1, 'sorcery', ''], [-3, 'sorcery', ''], [-7, 'sorcery', '']]);
  assert.deepEqual(s.activated[2].do, [{ emblem: { static: [{ anthem: [2, 2], filter: 'creature.you' }, { grant: ['flying'], filter: 'creature.you' }], text: 'Creatures you control get +2/+2 and have flying.' } }]);
  const h = draftScript(db.named('Half Test'));
  assert.equal(h.status, 'partial');
  assert.equal(h.activated.length, 1);
  assert.equal(h.manual.length, 1);
});

test('planeswalker: enters with its loyalty; +1 adds loyalty, one ability a turn, minus costs need the loyalty', () => {
  const { g, a, b } = playing();
  const pw = put(g, a.id, 'Champion Test');
  assert.equal(obj(g, pw).counters.loyalty, 4);
  use(g, a.id, pw, 1);
  assert.equal(obj(g, pw).counters.loyalty, 5, 'the cost is paid as it is activated');
  resolve(g);
  assert.equal(field(g, 'Soldier').length, 3);
  assert.ok(abilities(g, a.id, pw).every((x) => !x.ok && /one loyalty ability/.test(x.why)));
  throwsGame(() => use(g, a.id, pw, -3));
  endTurn(g, a.id);
  assert.ok(abilities(g, a.id, pw).every((x) => !x.ok), 'not on an opponent’s turn');
  endTurn(g, b.id);
  const big = put(g, b.id, 'Big Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, pw, -3);
  resolve(g);
  assert.equal(obj(g, pw).counters.loyalty, 2);
  assert.ok(!g.zones.battlefield.includes(big), 'the 4/4 is destroyed');
  assert.ok(g.zones.battlefield.includes(bears));
  endTurn(g, a.id); endTurn(g, b.id);
  assert.equal(abilities(g, a.id, pw).find((x) => x.loyalty === -3).ok, false, 'two loyalty is not enough for −3');
  throwsGame(() => use(g, a.id, pw, -3));
});

test('planeswalker: an ability that takes the last loyalty puts it in the graveyard; the emblem stays', () => {
  const { g, a, b } = playing();
  const pw = put(g, a.id, 'Champion Test');
  obj(g, pw).counters.loyalty = 7;
  const bears = put(g, a.id, 'Grizzly Bears');
  const theirs = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, pw, -7);
  resolve(g);
  assert.ok(!g.zones.battlefield.includes(pw), 'no loyalty left');
  assert.deepEqual([ch(g, bears).power, ch(g, bears).toughness], [4, 4]);
  assert.equal(hasKeyword(g, obj(g, bears), 'flying'), true);
  assert.equal(ch(g, theirs).power, 2, "only the emblem owner's creatures");
  const later = put(g, a.id, 'Grizzly Bears');
  assert.equal(ch(g, later).power, 4);
  assert.deepEqual(g.stateFor(b.id).players.find((p) => p.id === a.id).emblems, [{ from: 'Champion Test', text: 'Creatures you control get +2/+2 and have flying.' }]);
});

test('a partly scripted planeswalker still has its scripted abilities', () => {
  const { g, a } = playing();
  const pw = put(g, a.id, 'Half Test');
  assert.equal(obj(g, pw).counters.loyalty, 2);
  use(g, a.id, pw, 1);
  resolve(g);
  assert.equal(obj(g, pw).counters.loyalty, 3);
});

test('"whenever you discard one or more cards": one trigger per discard, "that many" counters', () => {
  const { g, a } = playing();
  const mako = put(g, a.id, 'Mako Test');
  lands(g, a.id, 'Forest');
  cast(g, a.id, 'Loot Test');
  resolve(g);
  const c = choiceOf(g, a.id);
  choose(g, a.id, c.options.slice(0, 2).map((o) => o.value));
  resolve(g);
  assert.equal(obj(g, mako).counters['+1/+1'], 2, 'one trigger for both cards');
  assert.equal(g.zones.stack.length, 0);
});

test('"you may play that card until your next end step": this turn on your own turn', () => {
  const { g, a } = playing();
  put(g, a.id, 'Inti Test');
  lands(g, a.id, 'Forest');
  cast(g, a.id, 'Loot Test');
  resolve(g);
  choose(g, a.id, choiceOf(g, a.id).options.slice(0, 2).map((o) => o.value));
  resolve(g);
  const ex = g.zones.exile.map((u) => obj(g, u)).filter((o) => o.playableBy?.pid === a.id);
  assert.equal(ex.length, 1);
  assert.equal(!!ex[0].playableBy.untilNext, false);
});

test('the top of your library: you see it, and cast creature spells of the chosen type or power 4+ from it', () => {
  const { g, a, b } = playing();
  const lib = zone(g, a.id, 'library');
  const topIs = (name) => { const i = lib.findIndex((u) => ch(g, u).name === name); const [u] = lib.splice(i, 1); lib.unshift(u); return u; };
  const big = topIs('Big Test');
  assert.equal(canSee(g, obj(g, big), a.id), false);
  const thunder = put(g, a.id, 'Thunder Test');
  assert.equal(canSee(g, obj(g, big), a.id), true, 'the owner may look');
  assert.equal(canSee(g, obj(g, big), b.id), false, 'the opponent may not');
  assert.ok(castableFor(g, a.id)[big], 'a 4/4 from the top');
  const bears = topIs('Grizzly Bears');
  assert.equal(castableFor(g, a.id)[bears], undefined, 'a 2/2 is not');
  lands(g, a.id, 'Forest', 'Forest');
  moveObject(g, obj(g, thunder), 'graveyard', { by: null, quiet: true });
  const walker = put(g, a.id, 'Walker Test');
  obj(g, walker).chosenType = 'Bear';
  assert.ok(castableFor(g, a.id)[bears], 'a Bear with Bear chosen');
  g.act(a.id, { type: 'cast', uid: bears });
  resolve(g);
  assert.equal(field(g, 'Grizzly Bears').length, 1);
});

test('the drafts for discard triggers and the top of the library', () => {
  for (const n of ['Mako Test', 'Inti Test', 'Walker Test']) assert.equal(scriptStatus(db.named(n)), 'full', n);
  assert.equal(scriptStatus(db.named('Thunder Test')), 'partial', 'the haste rider is by hand');
});

test('Hideaway: one of the top four exiled face down; its ability plays it free once the condition holds', () => {
  const { g, a, b } = playing();
  const lib = zone(g, a.id, 'library');
  const bridge = put(g, a.id, 'Bridge Test'); // its trigger waits; the library is read after the card left it
  const i = lib.findIndex((u) => ch(g, u).name === 'Big Test');
  lib.unshift(...lib.splice(i, 1));
  const top4 = lib.slice(0, 4);
  resolve(g);
  const c = choiceOf(g, a.id);
  assert.equal(c.options.length, 4);
  assert.equal(c.min, 1);
  choose(g, a.id, [top4[0]]);
  resolve(g);
  const hidden = obj(g, bridge).hideaway;
  assert.equal(obj(g, hidden).zone, 'exile');
  assert.equal(obj(g, hidden).faceDown, true);
  assert.equal(canSee(g, obj(g, hidden), a.id), true);
  assert.equal(canSee(g, obj(g, hidden), b.id), false);
  assert.deepEqual(zone(g, a.id, 'library').slice(-3).sort(), top4.slice(1).sort(), 'the rest on the bottom');
  lands(g, a.id, 'Forest');
  const ab = () => abilities(g, a.id, bridge).find((x) => /exiled card/.test(x.text));
  g.act(a.id, { type: 'activate', uid: bridge, index: ab().index });
  resolve(g);
  assert.equal(castableFor(g, a.id)[hidden], undefined, 'total power under 10: nothing');
  endTurn(g, a.id); endTurn(g, b.id);
  for (let k = 0; k < 3; k++) put(g, a.id, 'Big Test');
  lands(g, a.id, 'Forest');
  g.act(a.id, { type: 'activate', uid: bridge, index: ab().index });
  resolve(g);
  const f = castableFor(g, a.id)[hidden]?.[0];
  assert.ok(f?.ok && f.free && f.cost === '{0}');
  const before = field(g, 'Big Test').length;
  g.act(a.id, { type: 'cast', uid: hidden });
  resolve(g);
  assert.equal(field(g, 'Big Test').length, before + 1, 'played free');
});

test('Hideaway drafts', () => {
  assert.equal(scriptStatus(db.named('Bridge Test')), 'full');
});
