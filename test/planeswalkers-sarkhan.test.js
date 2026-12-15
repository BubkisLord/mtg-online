// Every Sarkhan planeswalker (Sarkhan, Fireblood and Sarkhan, Dragonsoul are in planeswalkers.test.js).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { stateFor } from '../server/game/view.js';

const EXTRA = [["Sarkhan the Masterless","{3}{R}{R}","Legendary Planeswalker — Sarkhan","Whenever a creature attacks you or a planeswalker you control, each Dragon you control deals 1 damage to that creature.\n+1: Until end of turn, each planeswalker you control becomes a 4/4 red Dragon creature and gains flying.\n−3: Create a 4/4 red Dragon creature token with flying.","5",[]],
  ["Sarkhan, the Dragonspeaker","{3}{R}{R}","Legendary Planeswalker — Sarkhan","+1: Until end of turn, Sarkhan becomes a legendary 4/4 red Dragon creature with flying, indestructible, and haste. (He doesn't lose loyalty while he's not a planeswalker.)\n−3: Sarkhan deals 4 damage to target creature.\n−6: You get an emblem with \"At the beginning of your draw step, draw two additional cards\" and \"At the beginning of your end step, discard your hand.\"","4",[]],
  ["Sarkhan Unbroken","{2}{G}{U}{R}","Legendary Planeswalker — Sarkhan","+1: Draw a card, then add one mana of any color.\n−2: Create a 4/4 red Dragon creature token with flying.\n−8: Search your library for any number of Dragon creature cards, put them onto the battlefield, then shuffle.","4",[]],
  ["Sarkhan the Mad","{3}{B}{R}","Legendary Planeswalker — Sarkhan","0: Reveal the top card of your library and put it into your hand. Sarkhan deals damage to himself equal to that card's mana value.\n−2: Target creature's controller sacrifices it, then that player creates a 5/5 red Dragon creature token with flying.\n−4: Each Dragon creature you control deals damage equal to its power to target player or planeswalker.","7",[]],
  ["Shivan Dragon","{4}{R}{R}","Creature — Dragon","Flying\n{R}: This creature gets +1/+0 until end of turn.","5/5",["Flying"]]];
const db = dbWith(EXTRA);
const T = table({ ...Object.fromEntries(EXTRA.map((r) => [r[0], 2])), 'Grizzly Bears': 6, Mountain: 30 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, tokens } = T;
const walker = (g, me, name, loyalty) => { const u = put(g, me, name); obj(g, u).counters.loyalty = loyalty; return u; };
const ab = (g, me, u, loyalty) => g.stateFor(me).mana.abilities[u].find((x) => x.loyalty === loyalty);
const use = (g, me, u, loyalty, extra = {}) => { const a = ab(g, me, u, loyalty); assert.ok(a && !a.manual, `${loyalty} is scripted`); g.act(me, { type: 'activate', uid: u, index: a.index, ...extra }); resolveAll(g); };
const dragons = (g, pid) => tokens(g, 'Dragon').filter((o) => o.controller === pid);

test('Sarkhan the Masterless: +1 turns your planeswalkers into 4/4 flying Dragons; −3 makes a Dragon', () => {
  const { g, a: { id: me } } = playing();
  const u = walker(g, me, 'Sarkhan the Masterless', 5);
  use(g, me, u, 1);
  const c = characteristics(g, obj(g, u));
  assert.equal(c.creature, true);
  assert.equal(c.power, 4);
  assert.ok(c.keywords.has('flying'));
  assert.match(c.type, /Planeswalker/);
  const { g: g2, a: { id: me2 } } = playing();
  const u2 = walker(g2, me2, 'Sarkhan the Masterless', 5);
  use(g2, me2, u2, -3);
  assert.equal(dragons(g2, me2).length, 1);
  assert.deepEqual(dragons(g2, me2)[0].token.pt, [4, 4]);
});

test('Sarkhan the Masterless: each Dragon you control deals 1 damage to a creature attacking you', () => {
  const { g, a, b } = playing();
  walker(g, b.id, 'Sarkhan the Masterless', 5);
  put(g, b.id, 'Shivan Dragon'); put(g, b.id, 'Shivan Dragon');
  const bears = put(g, a.id, 'Grizzly Bears');
  obj(g, bears).summoningSick = false;
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: bears, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  resolveAll(g);
  assert.notEqual(obj(g, bears)?.zone, 'battlefield'); // 2 damage killed the 2/2
});

test('Sarkhan, the Dragonspeaker: +1 he becomes a legendary 4/4 Dragon, not a planeswalker, until end of turn', () => {
  const { g, a: { id: me } } = playing();
  const u = walker(g, me, 'Sarkhan, the Dragonspeaker', 4);
  use(g, me, u, 1);
  const c = characteristics(g, obj(g, u));
  assert.equal(c.creature, true);
  assert.doesNotMatch(c.type, /Planeswalker/);
  assert.match(c.type, /Legendary Creature — Dragon/);
  for (const k of ['flying', 'indestructible', 'haste']) assert.ok(c.keywords.has(k), k);
  assert.equal(obj(g, u).counters.loyalty, 5);
  // the client draws, rows and attacks from the live type, so the view must carry it
  const live = stateFor(g, me).objects[u].live;
  assert.equal(live.creature, true);
  assert.match(live.type, /Creature — Dragon/);
  assert.equal(live.power, 4);
});

test('Sarkhan, the Dragonspeaker: −3 deals 4 to a creature; −6 emblem draws two more and discards at end step', () => {
  const { g, a: { id: me }, b: { id: opp } } = playing();
  const u = walker(g, me, 'Sarkhan, the Dragonspeaker', 4);
  const bears = put(g, opp, 'Grizzly Bears');
  use(g, me, u, -3, { targets: [bears] });
  assert.notEqual(obj(g, bears)?.zone, 'battlefield');
  const { g: g2, a: { id: me2 } } = playing();
  const u2 = walker(g2, me2, 'Sarkhan, the Dragonspeaker', 6);
  use(g2, me2, u2, -6);
  assert.equal(g2.playerById(me2).emblems.length, 1);
  g2.act(me2, { type: 'nextStep', to: 'end' }); resolveAll(g2);
  assert.equal(zone(g2, me2, 'hand').length, 0);
});

test('Sarkhan Unbroken: +1 draws and adds one mana of your choice; −2 Dragon; −8 Dragons from the library', () => {
  const { g, a: { id: me } } = playing();
  const u = walker(g, me, 'Sarkhan Unbroken', 8);
  const hand = zone(g, me, 'hand').length;
  use(g, me, u, 1);
  const c = choiceOf(g, me);
  assert.equal(c.options.length, 5);
  g.act(me, { type: 'choose', id: c.id, values: ['G'] }); resolveAll(g);
  assert.equal(zone(g, me, 'hand').length, hand + 1);
  assert.equal(g.playerById(me).manaPool.G, 1);
  const { g: g2, a: { id: me2 } } = playing();
  use(g2, me2, walker(g2, me2, 'Sarkhan Unbroken', 4), -2);
  assert.equal(dragons(g2, me2).length, 1);
  const { g: g3, a: { id: me3 } } = playing();
  for (const x of [...zone(g3, me3, 'hand')]) if (obj(g3, x).card === T.ref('Shivan Dragon')) g3.act(me3, { type: 'move', uid: x, to: 'library' });
  use(g3, me3, walker(g3, me3, 'Sarkhan Unbroken', 8), -8);
  const c3 = choiceOf(g3, me3);
  g3.act(me3, { type: 'choose', id: c3.id, values: c3.options.map((o) => o.value) }); resolveAll(g3);
  assert.equal(g3.zones.battlefield.filter((x) => obj(g3, x).card === T.ref('Shivan Dragon')).length, 2);
});

test('Sarkhan the Mad: 0 puts the top card in hand and costs loyalty equal to its mana value', () => {
  const { g, a: { id: me } } = playing();
  const u = walker(g, me, 'Sarkhan the Mad', 7);
  const top = zone(g, me, 'library')[0];
  const mv = { 'Shivan Dragon': 6, 'Grizzly Bears': 2, 'Sarkhan the Masterless': 5, 'Sarkhan, the Dragonspeaker': 5, 'Sarkhan Unbroken': 5, 'Sarkhan the Mad': 5, Mountain: 0 }[g.cardName(obj(g, top))];
  const card = obj(g, top).card;
  use(g, me, u, 0);
  assert.ok(zone(g, me, 'hand').some((x) => obj(g, x).card === card));
  if (7 - mv > 0) assert.equal(obj(g, u).counters.loyalty, 7 - mv);
  else assert.notEqual(obj(g, u)?.zone, 'battlefield');
});

test('Sarkhan the Mad: −2 its controller sacrifices the creature and gets a 5/5 Dragon; −4 Dragons hit a player', () => {
  const { g, a: { id: me }, b: { id: opp } } = playing();
  const u = walker(g, me, 'Sarkhan the Mad', 7);
  const bears = put(g, opp, 'Grizzly Bears');
  use(g, me, u, -2, { targets: [bears] });
  assert.ok(zone(g, opp, 'graveyard').some((x) => obj(g, x).card === T.ref('Grizzly Bears')));
  assert.equal(dragons(g, opp).length, 1);
  assert.deepEqual(dragons(g, opp)[0].token.pt, [5, 5]);
  const { g: g2, a: { id: me2 }, b: { id: opp2 } } = playing();
  const u2 = walker(g2, me2, 'Sarkhan the Mad', 7);
  put(g2, me2, 'Shivan Dragon'); put(g2, me2, 'Shivan Dragon');
  const life = g2.playerById(opp2).life;
  use(g2, me2, u2, -4, { targets: [opp2] });
  assert.equal(g2.playerById(opp2).life, life - 10);
});
