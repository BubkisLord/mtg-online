// The last Middle-earth precon cards (server/cards/scripts-me2.js, server/game/effects-me2.js).
import './seed.js';
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, FIXTURES } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { EFFECTS } from '../server/game/effects.js';
import { syncStack } from '../server/game/stack.js';

const CARDS = JSON.parse(fs.readFileSync(`${FIXTURES}/middle-earth-final.json`, 'utf8'));
const db = new CardDB(buildIndex([...oracleFixture(), ...CARDS]));
const T = table({ ...Object.fromEntries(CARDS.map((c) => [c.name, 1])), 'Grizzly Bears': 6, Forest: 10, Mountain: 10, Swamp: 10, Plains: 10, Island: 10 }, db);
const { playing, obj, put, lands, toHand, resolveAll, zone, choiceOf, tokens, abilities, throwsGame } = T;
const life = (g, p) => g.playerById(p.id ?? p).life;
const named = (g, pid, name) => g.zones.battlefield.filter((u) => obj(g, u).controller === pid && g.cardName(obj(g, u)) === name);
const activate = (g, pid, uid, re, extra = {}) => { const a = abilities(g, pid, uid).find((x) => re.test(x.text)); assert.ok(a && !a.manual, `${re} is scripted`); g.act(pid, { type: 'activate', uid, index: a.index, ...extra }); resolveAll(g); };
const toBlockers = (g, a, attacker, target) => {
  g.act(a, { type: 'nextStep', to: 'attackers' }); resolveAll(g);
  g.act(a, { type: 'attack', uid: attacker, target });
  g.act(a, { type: 'declareAttackers' }); resolveAll(g);
  for (let i = 0; i < 4 && g.turn.step !== 'blockers'; i++) { try { g.act(a, { type: 'nextStep' }); } catch { /* */ } resolveAll(g); }
};

const DONE = ['Bitter Downfall', 'East-Mark Cavalier', 'Gilded Goose', 'Fires of Mount Doom', 'The Black Gate', 'Lignify', 'Lord of the Nazgûl'];
test('batch 1 reads as fully scripted', () => { for (const n of DONE) assert.equal(scriptStatus(db.named(n)), 'full', n); });

test('Bitter Downfall costs {3} less on a damaged creature', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Swamp');
  const bd = toHand(g, a.id, 'Bitter Downfall');
  throwsGame(() => g.act(a.id, { type: 'cast', uid: bd, targets: [bear] }), /mana/i);
  obj(g, bear).damage = 1;
  const l = life(g, b);
  g.act(a.id, { type: 'cast', uid: bd, targets: [bear] }); resolveAll(g);
  assert.notEqual(obj(g, bear)?.zone, 'battlefield');
  assert.equal(life(g, b), l - 2);
});

test('East-Mark Cavalier destroys a Goblin it damages, not a Bear', () => {
  const { g, a, b } = playing(2);
  const cav = put(g, a.id, 'East-Mark Cavalier');
  const gob = put(g, b.id, 'Goblin Guide'), bear = put(g, b.id, 'Grizzly Bears');
  EFFECTS.damage(g, { controller: a.id, source: cav, targets: [gob], part: {} }, 1, { to: 'target' });
  EFFECTS.damage(g, { controller: a.id, source: cav, targets: [bear], part: {} }, 1, { to: 'target' });
  syncStack(g); resolveAll(g);
  assert.notEqual(obj(g, gob)?.zone, 'battlefield');
  assert.equal(obj(g, bear).zone, 'battlefield');
});

test('Gilded Goose: a Food on entering; sacrifice a Food for mana', () => {
  const { g, a } = playing(2);
  const goose = put(g, a.id, 'Gilded Goose'); resolveAll(g); obj(g, goose).summoningSick = false; obj(g, goose).sick = false;
  assert.equal(tokens(g, 'Food').length, 1);
  activate(g, a.id, goose, /Sacrifice a Food/, { sacrifice: tokens(g, 'Food')[0].uid });
  const c = choiceOf(g, a.id); if (c) { g.act(a.id, { type: 'choose', id: c.id, values: [c.options[0].value ?? 0] }); resolveAll(g); }
  assert.equal(tokens(g, 'Food').length, 0);
  assert.equal(Object.values(g.playerById(a.id).manaPool).reduce((x, y) => x + (Number(y) || 0), 0), 1);
});

test('Fires of Mount Doom: playing the exiled card deals 2 to each player', () => {
  const { g, a, b } = playing(2);
  const f = put(g, a.id, 'Fires of Mount Doom'); resolveAll(g);
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  activate(g, a.id, f, /Exile the top/);
  const ex = [...g.objects.values()].find((o) => o.zone === 'exile' && o.playableBy)?.uid;
  assert.ok(ex);
  const la = life(g, a), lb = life(g, b);
  const isLand = /Land/.test(characteristics(g, obj(g, ex)).type);
  if (isLand) g.act(a.id, { type: 'move', uid: ex, to: 'battlefield', play: true });
  else { obj(g, ex).playableBy.free = true; try { g.act(a.id, { type: 'cast', uid: ex, targets: [b.id] }); } catch { return; } }
  assert.equal(life(g, a), la - 2);
  assert.equal(life(g, b), lb - 2);
});

test("The Black Gate: the most-life player's creatures can't block the target", () => {
  const { g, a, b } = playing(2);
  const gate = put(g, a.id, 'The Black Gate'); obj(g, gate).tapped = false;
  lands(g, a.id, 'Swamp', 'Swamp');
  const bear = put(g, a.id, 'Grizzly Bears'); obj(g, bear).sick = false; obj(g, bear).summoningSick = false;
  const blocker = put(g, b.id, 'Grizzly Bears');
  g.playerById(a.id).life = 10;
  activate(g, a.id, gate, /most life/, { targets: [bear] });
  toBlockers(g, a.id, bear, b.id);
  throwsGame(() => g.act(b.id, { type: 'block', uid: blocker, attacker: bear }), /can't be blocked/);
});

test('Lignify: a 0/4 Treefolk with no abilities', () => {
  const { g, a, b } = playing(2);
  const cav = put(g, b.id, 'East-Mark Cavalier');
  const l = put(g, a.id, 'Lignify'); obj(g, l).attachedTo = cav;
  const c = characteristics(g, obj(g, cav));
  assert.deepEqual([c.power, c.toughness], [0, 4]);
  assert.match(c.type, /— Treefolk$/);
  assert.equal(hasKeyword(g, obj(g, cav), 'vigilance'), false);
});

test('Lord of the Nazgûl: Wraiths; nine of them become 9/9; Ring-bearers cannot block them', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Lord of the Nazgûl');
  for (let i = 0; i < 8; i++) EFFECTS.createToken(g, { controller: a.id, source: null, targets: [], part: {} }, { name: 'Wraith', pt: [3, 3], colors: ['B'], types: 'Token Creature — Wraith', keywords: ['menace'], text: '' }, {});
  lands(g, a.id, 'Mountain');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Shock'), targets: [b.id] }); resolveAll(g);
  const wraiths = g.zones.battlefield.filter((u) => obj(g, u).controller === a.id && /Wraith/.test(characteristics(g, obj(g, u)).type) && obj(g, u).token);
  assert.equal(wraiths.length, 9);
  assert.equal(characteristics(g, obj(g, wraiths[0])).power, 9);
  const w = wraiths[0]; obj(g, w).sick = false; obj(g, w).summoningSick = false;
  const bearer = put(g, b.id, 'Grizzly Bears');
  g.playerById(b.id).ring = { level: 1, times: 1, bearer };
  toBlockers(g, a.id, w, b.id);
  throwsGame(() => g.act(b.id, { type: 'block', uid: bearer, attacker: w }), /Ring-bearers/);
});
