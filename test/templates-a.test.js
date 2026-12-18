// Card templates, round A (17 Dec 2026): Opal Palace's commander mana and the counters it gives,
// then the most common gaps across the decks. The cards are real (test/fixtures/templates-a.json).
import './seed.js';
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, FIXTURES, endTurn } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { scriptStatus } from '../server/cards/status.js';
import { manaSources } from '../server/game/mana.js';
import { characteristics } from '../server/game/layers.js';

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

// ── Granted abilities in quotes ("Enchanted land has "{T}: …"", "All Slivers have "…"") ──
test('Gemhide Sliver: every Sliver (its own too) taps for any colour', () => {
  const { g, a } = playing();
  const gem = put(g, a.id, 'Gemhide Sliver');
  const nec = put(g, a.id, 'Necrotic Sliver');
  for (const u of [gem, nec]) assert.deepEqual(manaSources(g, a.id).find((x) => x.uid === u)?.units, [['W', 'U', 'B', 'R', 'G']], g.cardName(obj(g, u)));
});

test("Abundant Growth: the enchanted land taps for any colour", () => {
  const { g, a } = playing();
  const land = put(g, a.id, 'Forest');
  const ag = put(g, a.id, 'Abundant Growth');
  obj(g, ag).attachedTo = land;
  assert.deepEqual([...manaSources(g, a.id).find((x) => x.uid === land).units[0]].sort(), ['B', 'G', 'R', 'U', 'W']);
});

test('Squirrel Nest: the enchanted land gains "{T}: Create a 1/1 Squirrel"', () => {
  const { g, a } = playing();
  const land = put(g, a.id, 'Forest');
  const nest = put(g, a.id, 'Squirrel Nest');
  obj(g, nest).attachedTo = land;
  const i = T.abilities(g, a.id, land).findIndex((x) => /Squirrel/.test(x.text));
  assert.ok(i >= 0, 'granted');
  g.act(a.id, { type: 'activate', uid: land, index: i });
  settle(g);
  assert.equal(T.tokens(g, 'Squirrel').length, 1);
});

test('Necrotic Sliver: any Sliver sacrifices itself to destroy a permanent', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Necrotic Sliver');
  const gem = put(g, a.id, 'Gemhide Sliver');
  const bear = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest', 3);
  const i = T.abilities(g, a.id, gem).findIndex((x) => /Destroy target permanent/.test(x.text));
  assert.ok(i >= 0);
  g.act(a.id, { type: 'activate', uid: gem, index: i, targets: [bear] });
  settle(g);
  assert.ok(!g.zones.battlefield.includes(bear), 'destroyed');
  assert.ok(!g.zones.battlefield.includes(gem), 'the Gemhide Sliver was sacrificed');
});

test('Taunting Sliver: another Sliver entering goads a creature an opponent controls', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Taunting Sliver');
  const bear = put(g, b.id, 'Grizzly Bears');
  put(g, a.id, 'Gemhide Sliver');
  settle(g);
  for (let i = 0; i < 4 && g.choices?.length; i++) { const c = g.choices[0]; g.act(c.pid, { type: 'choose', id: c.id, values: [bear] }); settle(g); }
  assert.ok(obj(g, bear).goadedBy || obj(g, bear).goad || JSON.stringify(obj(g, bear)).includes('goad'), 'goaded');
});

test('Viridian Longbow: the equipped creature taps to deal 1 damage', () => {
  const { g, a, b } = playing();
  const bear = put(g, a.id, 'Grizzly Bears');
  obj(g, bear).sick = false;
  const bow = put(g, a.id, 'Viridian Longbow');
  obj(g, bow).attachedTo = bear;
  const i = T.abilities(g, a.id, bear).findIndex((x) => /1 damage/.test(x.text));
  assert.ok(i >= 0);
  const life = g.playerById(b.id).life;
  g.act(a.id, { type: 'activate', uid: bear, index: i, targets: [b.id] });
  settle(g);
  assert.equal(g.playerById(b.id).life, life - 1);
});

test('Verdant Embrace: +3/+3 and a Saproling every upkeep', () => {
  const { g, a, b } = playing();
  const bear = put(g, a.id, 'Grizzly Bears');
  const ve = put(g, a.id, 'Verdant Embrace');
  obj(g, ve).attachedTo = bear;
  const c = characteristics(g, obj(g, bear));
  assert.deepEqual([c.power, c.toughness], [5, 5]);
  endTurn(g, a.id);
  settle(g);
  assert.equal(g.zones.battlefield.filter((u) => /Saproling/.test(named(g, u)) && obj(g, u).controller === a.id).length, 1, "on the opponent's upkeep too");
  void b;
});

// ── Raid ("if you attacked this turn") and Retrace ──
test('Raid: Fire Nation Raider makes a Clue only if you attacked this turn', () => {
  const { g, a } = playing();
  put(g, a.id, 'Fire Nation Raider');
  settle(g);
  assert.equal(T.tokens(g, 'Clue').length, 0, 'no attack yet');
  g.turn.attackedWith = 1; // combat.js counts the attackers you declared this turn
  put(g, a.id, 'Fire Nation Raider');
  settle(g);
  assert.equal(T.tokens(g, 'Clue').length, 1);
});

test('Retrace: Formless Genesis casts again from the graveyard by discarding a land card', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest', 3);
  const fg = T.toHand(g, a.id, 'Formless Genesis');
  g.act(a.id, { type: 'move', uid: fg, to: 'graveyard' });
  const inYard = g.zones.byPlayer[a.id].graveyard.find((u) => named(g, u) === 'Formless Genesis');
  const land = T.toHand(g, a.id, 'Forest');
  const face = g.stateFor(a.id).mana.castable[inYard]?.[0];
  assert.ok(face?.alts?.some((x) => x.alt === 'retrace'), 'offered from the graveyard');
  assert.ok(face.discard.includes(land), 'with the land cards in hand to discard');
  assert.throws(() => g.act(a.id, { type: 'cast', uid: inYard, alt: 'retrace' }), /land card/);
  g.act(a.id, { type: 'cast', uid: inYard, alt: 'retrace', discard: land });
  settle(g);
  const tok = T.tokens(g, 'Shapeshifter');
  assert.equal(tok.length, 1, 'cast from the graveyard');
  assert.ok(g.zones.byPlayer[a.id].graveyard.some((u) => named(g, u) === 'Forest'), 'the land was discarded');
  assert.ok(g.zones.byPlayer[a.id].graveyard.some((u) => named(g, u) === 'Formless Genesis'), 'back in the graveyard, ready to retrace again');
});
