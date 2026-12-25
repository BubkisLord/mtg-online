// Lands that enter tapped unless something: fast lands, Den of the Bugbear, Castles, Dwarven Mine
// ("three or more other Mountains", and its "enters untapped" trigger), Turbulent lands, shock lands
// (pay 2 life), Thriving lands (choose a colour), Vivid lands (charge counters for any colour),
// reveal lands, and what the client is told to ask as one enters.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { draftScript } from '../server/cards/drafter.js';
import { scriptInfo } from '../server/cards/status.js';
import { manaSources } from '../server/game/mana.js';

const LANDS = ['Razorverge Thicket', 'Thriving Grove', 'Watery Grave', 'Vivid Crag', 'Dwarven Mine', 'Turbulent Fen', 'Temple of the Dragon Queen', 'Gilt-Leaf Palace', 'Castle Embereth', 'Den of the Bugbear'];
const T = table(Object.fromEntries(LANDS.map((n) => [n, 4]).concat([['Elvish Mystic', 2], ['Plains', 10], ['Island', 10], ['Mountain', 10], ['Forest', 10]])));
const { playing, obj, toHand, lands, resolveAll, db } = T;
const life = (g, pid) => g.playerById(pid).life;
// a land onto the battlefield (not the land drop), with what the player picked as it entered
const enter = (g, pid, name, extra = {}) => {
  g.act(pid, { type: 'move', uid: toHand(g, pid, name), to: 'battlefield', free: true, ...extra });
  return g.zones.battlefield.findLast((u) => obj(g, u).card === T.ref(name));
};
const tapped = (g, uid) => obj(g, uid).tapped;

test('the enters-tapped wordings draft', () => {
  const d = (n) => draftScript(db.named(n));
  assert.deepEqual(d('Razorverge Thicket').entersTapped, { maxLands: 2 });
  assert.deepEqual(d('Den of the Bugbear').entersTapped, { maxLands: 1 });
  assert.deepEqual(d('Castle Embereth').entersTapped, { unlessControl: ['Mountain'] });
  assert.deepEqual(d('Dwarven Mine').entersTapped, { unlessCount: { type: 'Mountain', n: 3 } });
  assert.equal(d('Dwarven Mine').triggers[0].if, 'selfUntapped');
  assert.deepEqual(d('Turbulent Fen').entersTapped, { unlessOppLands: 8 });
  assert.deepEqual(d('Watery Grave').entersTapped, { payLife: 2 });
  assert.deepEqual([d('Thriving Grove').entersTapped, d('Thriving Grove').chooseColor], [true, { not: 'G' }]);
  assert.deepEqual([d('Vivid Crag').entersTapped, d('Vivid Crag').entersWith], [true, { charge: 2 }]);
  assert.deepEqual(d('Gilt-Leaf Palace').entersTapped, { unlessReveal: ['Elf'] });
  assert.deepEqual(d('Temple of the Dragon Queen').entersTapped, { unlessReveal: ['Dragon'], orControl: ['Dragon'] });
  for (const n of ['Razorverge Thicket', 'Thriving Grove', 'Watery Grave', 'Vivid Crag', 'Dwarven Mine', 'Turbulent Fen', 'Gilt-Leaf Palace', 'Temple of the Dragon Queen']) assert.equal(scriptInfo(db.named(n)).status, 'full', n);
  // the client asks these as the land enters
  assert.deepEqual(scriptInfo(db.named('Watery Grave')).enters, { payLife: 2 });
  assert.deepEqual(scriptInfo(db.named('Thriving Grove')).enters, { chooseColor: { not: 'G' } });
});

test('fast lands and Den of the Bugbear count your other lands; Castles want their basic type', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest', 'Plains');
  assert.equal(tapped(g, enter(g, a.id, 'Razorverge Thicket')), false, 'two other lands: untapped');
  assert.equal(tapped(g, enter(g, a.id, 'Razorverge Thicket')), true, 'three other lands: tapped');
  const { g: g2, a: a2 } = playing();
  lands(g2, a2.id, 'Forest');
  assert.equal(tapped(g2, enter(g2, a2.id, 'Den of the Bugbear')), false);
  assert.equal(tapped(g2, enter(g2, a2.id, 'Den of the Bugbear')), true);
  const { g: g3, a: a3 } = playing();
  assert.equal(tapped(g3, enter(g3, a3.id, 'Castle Embereth')), true, 'no Mountain');
  lands(g3, a3.id, 'Mountain');
  assert.equal(tapped(g3, enter(g3, a3.id, 'Castle Embereth')), false);
});

test('Dwarven Mine: untapped with three other Mountains, and only then makes a Dwarf', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Mountain', 'Mountain');
  const first = enter(g, a.id, 'Dwarven Mine');
  resolveAll(g);
  assert.equal(tapped(g, first), true);
  const dwarves = () => g.zones.battlefield.filter((u) => obj(g, u).token?.name === 'Dwarf').length;
  assert.equal(dwarves(), 0, 'it entered tapped: no trigger');
  enter(g, a.id, 'Dwarven Mine'); // two Mountains + a Mountain (the first Mine)
  resolveAll(g);
  assert.equal(dwarves(), 1);
});

test('Turbulent lands enter untapped once your opponents control eight lands', () => {
  const { g, a, b } = playing();
  assert.equal(tapped(g, enter(g, a.id, 'Turbulent Fen')), true);
  lands(g, b.id, 'Plains', 'Plains', 'Plains', 'Plains', 'Island', 'Island', 'Island', 'Island');
  assert.equal(tapped(g, enter(g, a.id, 'Turbulent Fen')), false);
});

test('shock lands: pay 2 life to have it enter untapped, or it enters tapped', () => {
  const { g, a } = playing();
  const before = life(g, a.id);
  assert.equal(tapped(g, enter(g, a.id, 'Watery Grave', { payLife: true })), false);
  assert.equal(life(g, a.id), before - 2);
  assert.equal(tapped(g, enter(g, a.id, 'Watery Grave')), true, 'no choice: tapped, no life paid');
  assert.equal(life(g, a.id), before - 2);
  assert.ok(g.events.some((e) => /paid 2 life so Watery Grave enters untapped/.test(e.text || '')));
});

test('Thriving lands: the chosen colour (never their own) is one more colour they tap for', () => {
  const { g, a } = playing();
  const grove = enter(g, a.id, 'Thriving Grove', { color: 'U' });
  assert.equal(tapped(g, grove), true);
  assert.equal(obj(g, grove).chosenColor, 'U');
  g.act(a.id, { type: 'untapAll' });
  assert.deepEqual(manaSources(g, a.id).find((s) => s.uid === grove).units, [['G', 'U']]);
  g.act(a.id, { type: 'tap', uid: grove, mana: 'U' });
  assert.equal(g.playerById(a.id).manaPool.U, 1);
  // its own colour isn't a choice: it picks for you, from what your deck casts
  const other = enter(g, a.id, 'Thriving Grove', { color: 'G' });
  assert.ok(['W', 'U', 'B', 'R'].includes(obj(g, other).chosenColor));
});

test('Vivid lands: two charge counters, each spent for a colour other than their own', () => {
  const { g, a } = playing();
  const crag = enter(g, a.id, 'Vivid Crag');
  assert.equal(tapped(g, crag), true);
  assert.equal(obj(g, crag).counters.charge, 2);
  for (let i = 0; i < 2; i++) {
    g.act(a.id, { type: 'untapAll' });
    g.act(a.id, { type: 'tap', uid: crag, mana: 'G' });
  }
  assert.equal(obj(g, crag).counters.charge, 0);
  assert.equal(g.playerById(a.id).manaPool.G, 2);
  g.act(a.id, { type: 'untapAll' });
  assert.deepEqual(manaSources(g, a.id).find((s) => s.uid === crag).units, [['R']], 'no counters left: only red');
  g.act(a.id, { type: 'tap', uid: crag, mana: 'R' });
  assert.equal(obj(g, crag).counters.charge, 0, 'red costs no counter');
  // untapping in the same step gives the mana and the counter back
  g.act(a.id, { type: 'untapAll' });
  obj(g, crag).counters.charge = 1;
  g.act(a.id, { type: 'tap', uid: crag, mana: 'W' });
  g.act(a.id, { type: 'tap', uid: crag });
  assert.equal(obj(g, crag).counters.charge, 1);
});

test('reveal lands enter untapped when you hold the right card, by themselves', () => {
  const { g, a } = playing();
  // any Elf in the opening hand goes to the bottom of the library (not the graveyard), so one can still be fetched below
  const hand = T.zone(g, a.id, 'hand'), lib = T.zone(g, a.id, 'library');
  for (const u of [...hand]) if (obj(g, u).card === T.ref('Elvish Mystic')) { hand.splice(hand.indexOf(u), 1); lib.push(u); obj(g, u).zone = 'library'; }
  assert.equal(tapped(g, enter(g, a.id, 'Gilt-Leaf Palace')), true, 'no Elf in hand');
  toHand(g, a.id, 'Elvish Mystic');
  assert.equal(tapped(g, enter(g, a.id, 'Gilt-Leaf Palace')), false);
  assert.ok(g.events.some((e) => /revealed Elvish Mystic so Gilt-Leaf Palace enters untapped/.test(e.text || '')));
});
