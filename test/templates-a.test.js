// Card templates, round A (17 Dec 2026): Opal Palace's commander mana and the counters it gives,
// then the most common gaps across the decks. The cards are real (test/fixtures/templates-a.json).
import './seed.js';
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, FIXTURES } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { scriptStatus } from '../server/cards/status.js';
import { manaSources } from '../server/game/mana.js';

const CARDS = JSON.parse(fs.readFileSync(`${FIXTURES}/templates-a.json`, 'utf8'));
const db = new CardDB(buildIndex([...oracleFixture(), ...CARDS]));
const T = table({ ...Object.fromEntries(CARDS.map((c) => [c.name, 2])), 'Grizzly Bears': 6, 'Hill Giant': 4, Forest: 10, Mountain: 10, Plains: 10, Swamp: 10 }, db);
const { playing, obj, put, resolveAll, choiceOf } = T;
const pass = (g) => { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* */ } } };
const settle = (g) => { for (let i = 0; i < 4; i++) { resolveAll(g); pass(g); } resolveAll(g); };
const named = (g, uid) => g.cardName(obj(g, uid));
const cast = (g, pid, name, extra = {}) => { T.cast(g, pid, name, extra); settle(g); };
void choiceOf;

test('every card in round A is fully scripted', () => {
  for (const c of CARDS) assert.equal(scriptStatus(db.named(c.name)), 'full', c.name);
});

test('Opal Palace: {1},{T} makes a colour of your commander; spent on the commander, it enters with a counter per command-zone cast', () => {
  const { g, a } = playing();
  const opal = put(g, a.id, 'Opal Palace');
  put(g, a.id, 'Mountain');
  const isamaru = T.toHand(g, a.id, 'Isamaru, Hound of Konda');
  const src = () => manaSources(g, a.id).find((x) => x.uid === opal);
  obj(g, isamaru).isCommander = true;
  assert.deepEqual(src().filter.units, [['W']], "the commander's colour");
  g.playerById(a.id).commanderCasts = 2;
  cast(g, a.id, 'Isamaru, Hound of Konda', { uid: isamaru });
  const it = g.zones.battlefield.find((u) => named(g, u) === 'Isamaru, Hound of Konda');
  assert.ok(it, 'cast with Opal Palace paying {W} (the Mountain paid its {1})');
  assert.equal(obj(g, it).counters['+1/+1'], 2, 'two counters: it was cast from the command zone twice');
});

test('Opal Palace makes nothing coloured without a commander, and other mana gives no counters', () => {
  const { g, a } = playing();
  const opal = put(g, a.id, 'Opal Palace');
  assert.equal(manaSources(g, a.id).find((x) => x.uid === opal)?.filter ?? null, null, 'no commander: no filter');
  put(g, a.id, 'Plains');
  const isamaru = T.toHand(g, a.id, 'Isamaru, Hound of Konda');
  obj(g, isamaru).isCommander = true;
  g.playerById(a.id).commanderCasts = 1;
  cast(g, a.id, 'Isamaru, Hound of Konda', { uid: isamaru });
  const it = g.zones.battlefield.find((u) => named(g, u) === 'Isamaru, Hound of Konda');
  assert.ok(!obj(g, it).counters['+1/+1'], 'paid with the Plains: no counters');
});

// ── Foretell ──
const answerAll = (g) => { for (let i = 0; i < 6 && g.choices?.length; i++) { const c = g.choices[0]; try { g.act(c.pid, { type: 'choose', id: c.id, values: [] }); } catch { g.act(c.pid, { type: 'choose', id: c.id, values: [c.options[0].value] }); } settle(g); } };
const foretold = (g, pid) => g.zones.exile.find((u) => obj(g, u).owner === pid && obj(g, u).foretold != null);
const lands = (g, pid, name, n) => { for (let i = 0; i < n; i++) put(g, pid, name); };
const foretell = (g, pid, name) => {
  const u = T.toHand(g, pid, name);
  g.act(pid, { type: 'activate', uid: u, index: g.stateFor(pid).mana.abilities[u].findIndex((a) => /^Foretell/.test(a.text)) });
  return foretold(g, pid);
};

test('Foretell: pay {2} to exile it face down; it casts on a later turn for its foretell cost, not the same turn', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Plains', 2);
  const f = foretell(g, a.id, 'Poison the Cup');
  assert.ok(f, 'exiled');
  assert.ok(obj(g, f).faceDown, 'face down');
  const bear = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Swamp', 2);
  assert.throws(() => T.cast(g, a.id, 'Poison the Cup', { uid: f, targets: [bear] }), /turn you foretold/);
  g.turn.number++;
  T.cast(g, a.id, 'Poison the Cup', { uid: f, targets: [bear] });

  answerAll(g);
  settle(g);
  assert.ok(!g.zones.battlefield.includes(bear), 'destroyed for {1}{B}: ' + g.events.slice(-5).map((e) => e.text).join(' | '));
});

test('Starnheim Unleashed: one Angel from hand, X Angels when foretold', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Plains', 4);
  cast(g, a.id, 'Starnheim Unleashed');
  const angels = () => g.zones.battlefield.filter((u) => named(g, u).startsWith('Angel Warrior')).length;
  assert.equal(angels(), 1);
  const { g: g2, a: a2 } = playing();
  lands(g2, a2.id, 'Plains', 7);
  const f = foretell(g2, a2.id, 'Starnheim Unleashed');
  g2.turn.number++;
  T.cast(g2, a2.id, 'Starnheim Unleashed', { uid: f, x: 2 });
  settle(g2);
  assert.equal(g2.zones.battlefield.filter((u) => named(g2, u).startsWith('Angel Warrior')).length, 2, 'X = 2');
});

test("Cosmos Charger: foretelling costs {1} less and works on an opponent's turn", () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Cosmos Charger');
  lands(g, a.id, 'Plains', 1);
  g.turn.active = b.id;
  const f = foretell(g, a.id, 'Poison the Cup');
  assert.ok(f, "foretold for {1} on the opponent's turn");
});

test('Ultimate Magic: Holy: indestructible; cast from exile also prevents damage to you', () => {
  const { g, a } = playing();
  const bear = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 5);
  const f = foretell(g, a.id, 'Ultimate Magic: Holy');
  g.turn.number++;
  T.cast(g, a.id, 'Ultimate Magic: Holy', { uid: f });
  settle(g);
  assert.ok(obj(g, bear).temp.keywords.includes('indestructible'));
  assert.equal(g.turn.preventAllTo?.[a.id], g.turn.number, 'damage to you prevented');
});

test('Sage of the Beyond: spells cast from exile cost {2} less', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Sage of the Beyond');
  lands(g, a.id, 'Plains', 2);
  const f = foretell(g, a.id, 'Poison the Cup');
  const bear = put(g, b.id, 'Grizzly Bears');
  put(g, a.id, 'Swamp');
  g.turn.number++;
  try { T.cast(g, a.id, 'Poison the Cup', { uid: f, targets: [bear] }); } catch (e) { assert.fail(e.message); } // {1}{B} - {2}: just {B}
  answerAll(g);
  settle(g);
  assert.ok(!g.zones.battlefield.includes(bear));
});
