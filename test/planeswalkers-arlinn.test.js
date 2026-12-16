// The two Arlinns (Duet's list): Arlinn Kord // Embraced by the Moon, Arlinn the Pack's Hope // the Moon's Fury.
import './seed.js';
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, FIXTURES, endTurn as endTurnH } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import * as mana from '../server/game/mana.js';
import { EFFECTS } from '../server/game/effects.js';
import { syncStack } from '../server/game/stack.js';
import { manaValueOf } from '../server/game/targets-filter.js';
const await_effects = { EFFECTS }, await_filter = { manaValueOf };

const PW = JSON.parse(fs.readFileSync(`${FIXTURES}/planeswalkers-arlinn.json`, 'utf8'));
const db = new CardDB(buildIndex([...oracleFixture(), ...PW]));
const T = table({ ...Object.fromEntries(PW.map((c) => [c.name, 1])), 'Grizzly Bears': 6, 'Serra Angel': 2, 'Lightning Bolt': 4, Forest: 12, Mountain: 12 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, tokens } = T;
const walker = (g, me, name, loyalty) => { const u = put(g, me, name); obj(g, u).counters.loyalty = loyalty; return u; };
const ab = (g, me, u, loyalty, i = 0) => (g.stateFor(me).mana.abilities[u] || []).filter((x) => x.loyalty === loyalty)[i];
const use = (g, me, u, loyalty, extra = {}, i = 0) => { const a = ab(g, me, u, loyalty, i); assert.ok(a && !a.manual, `${loyalty} is scripted`); g.act(me, { type: 'activate', uid: u, index: a.index, ...extra }); resolveAll(g); };
const answer = (g, pid, pickFn) => { const c = choiceOf(g, pid); assert.ok(c, 'a choice is open'); g.act(pid, { type: 'choose', id: c.id, values: pickFn(c.options) }); resolveAll(g); };
const life = (g, p) => g.playerById(p.id ?? p).life;
const named = (g, pid, z, name) => zone(g, pid, z).filter((u) => g.cardName(obj(g, u)) === name);
const gone = (g, u) => !obj(g, u) || obj(g, u).zone !== 'battlefield';


test('both Arlinns are fully scripted, each face', () => {
  for (const c of PW) assert.equal(scriptStatus(db.named(c.name)), 'full', c.name);
});

test('Arlinn Kord: +1 pumps up to one creature; 0 makes a Wolf and transforms; the Moon side pumps the team, bolts and flips back', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Arlinn Kord // Arlinn, Embraced by the Moon', 6);
  const bears = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, u, 1, { targets: [bears] });
  const c = characteristics(g, obj(g, bears));
  assert.equal(c.power, 4); assert.ok(c.keywords.has('haste') && c.keywords.has('vigilance'));
  const { g: g2, a: a2, b: b2 } = playing();
  const u2 = walker(g2, a2.id, 'Arlinn Kord // Arlinn, Embraced by the Moon', 6);
  use(g2, a2.id, u2, 0);
  assert.equal(tokens(g2, 'Wolf').length, 1);
  assert.equal(g2.cardName(obj(g2, u2)), 'Arlinn, Embraced by the Moon');
  g2.turn.loyaltyUsed = {}; for (const o of g2.objects.values()) delete o.loyaltyUsed;
  delete obj(g2, u2).activatedThisTurn;
  const { g: g3, a: a3, b: b3 } = playing();
  const u3 = walker(g3, a3.id, 'Arlinn Kord // Arlinn, Embraced by the Moon', 6); obj(g3, u3).face = 1;
  const w = put(g3, a3.id, 'Grizzly Bears');
  use(g3, a3.id, u3, 1);
  assert.equal(characteristics(g3, obj(g3, w)).power, 3);
  assert.ok(characteristics(g3, obj(g3, w)).keywords.has('trample'));
  const { g: g4, a: a4, b: b4 } = playing();
  const u4 = walker(g4, a4.id, 'Arlinn Kord // Arlinn, Embraced by the Moon', 6); obj(g4, u4).face = 1;
  use(g4, a4.id, u4, -1, { targets: [b4.id] });
  assert.equal(life(g4, b4), 17);
  assert.equal(g4.cardName(obj(g4, u4)), 'Arlinn Kord');
});

test('Arlinn, Embraced by the Moon −6: the emblem gives haste and a tap-to-deal-power ability', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Arlinn Kord // Arlinn, Embraced by the Moon', 6); obj(g, u).face = 1;
  use(g, a.id, u, -6);
  const bears = put(g, a.id, 'Grizzly Bears');
  assert.ok(characteristics(g, obj(g, bears)).keywords.has('haste'));
  const ab = (g.stateFor(a.id).mana.abilities[bears] || []).find((x) => /equal to its power/.test(x.text || ''));
  assert.ok(ab, 'the granted ability');
  g.act(a.id, { type: 'activate', uid: bears, index: ab.index, targets: [b.id] }); resolveAll(g);
  assert.equal(life(g, b), 18);
});

test('Arlinn, the Pack\'s Hope: +1 creatures at instant speed and +1/+1 counters until your next turn; −3 two Wolves; night side mana and a 5/5', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, "Arlinn, the Pack's Hope // Arlinn, the Moon's Fury", 4);
  assert.equal(g.day, 'day');
  use(g, a.id, u, 1);
  const bears = put(g, a.id, 'Grizzly Bears');
  assert.equal(obj(g, bears).counters['+1/+1'], 1);
  const { timingProblem } = mana;
  const card = g.card(obj(g, bears).card);
  g.turn.step = 'upkeep';
  assert.equal(timingProblem(g, a.id, card, card.faces?.[0] || card), null, 'flash for creatures');
  const { g: g2, a: a2 } = playing();
  use(g2, a2.id, walker(g2, a2.id, "Arlinn, the Pack's Hope // Arlinn, the Moon's Fury", 4), -3);
  assert.equal(tokens(g2, 'Wolf').length, 2);
  const { g: g3, a: a3 } = playing();
  g3.day = 'night';
  const u3 = walker(g3, a3.id, "Arlinn, the Pack's Hope // Arlinn, the Moon's Fury", 4);
  assert.equal(g3.cardName(obj(g3, u3)), "Arlinn, the Moon's Fury");
  use(g3, a3.id, u3, 2);
  assert.deepEqual([g3.playerById(a3.id).manaPool.R, g3.playerById(a3.id).manaPool.G], [1, 1]);
  const { g: g4, a: a4 } = playing();
  g4.day = 'night';
  const u4 = walker(g4, a4.id, "Arlinn, the Pack's Hope // Arlinn, the Moon's Fury", 4);
  use(g4, a4.id, u4, 0);
  const c = characteristics(g4, obj(g4, u4));
  assert.equal(c.creature, true); assert.equal(c.power, 5); assert.ok(c.keywords.has('indestructible'));
});
