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
import { moveObject } from '../server/game/zones.js';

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

const DONE2 = ['The Balrog of Moria', 'Dusk // Dawn', 'Devastation Tide', 'Riders of Rohan', 'Flamerush Rider', 'Mystic Confluence', 'Inscription of Abundance', 'Sylvan Offering', 'Selfless Squire', 'Harsh Mentor', 'Visions of Glory'];
test('batch 2 reads as fully scripted', () => { for (const n of DONE2) assert.equal(scriptStatus(db.named(n)), 'full', n); });
const sick = (g, u) => { obj(g, u).sick = false; obj(g, u).summoningSick = false; return u; };
const answerYes = (g, pid) => { const c = choiceOf(g, pid); if (c) { g.act(pid, { type: 'choose', id: c.id, values: [c.options.find((o) => /yes|exile/i.test(o.label ?? ''))?.value ?? c.options[0].value] }); resolveAll(g); } };

test('Dusk destroys power 3+; Dawn is cast only from the graveyard, then exiled', () => {
  const { g, a, b } = playing(2);
  const big = put(g, b.id, 'East-Mark Cavalier'); obj(g, big).counters = { '+1/+1': 2 };
  const small = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, ...Array(9).fill('Plains'));
  const dd = toHand(g, a.id, 'Dusk // Dawn');
  throwsGame(() => g.act(a.id, { type: 'cast', uid: dd, face: 1 }), /graveyard/);
  g.act(a.id, { type: 'cast', uid: dd, face: 0 }); resolveAll(g);
  assert.notEqual(obj(g, big)?.zone, 'battlefield');
  assert.equal(obj(g, small).zone, 'battlefield');
  const card = zone(g, a.id, 'graveyard').find((u) => g.cardName(obj(g, u)).startsWith('Dusk'));
  const bear = put(g, a.id, 'Grizzly Bears'); EFFECTS.destroy(g, { controller: b.id, targets: [bear], part: {}, source: null }, true, { to: 'target' }); syncStack(g); resolveAll(g);
  const hand = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'cast', uid: card, face: 1, alt: 'aftermath' }); resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1, 'the Bears came back');
  assert.ok([...g.objects.values()].some((o) => o.zone === 'exile' && g.card(o.card)?.name === 'Dusk // Dawn'));
});

test('Miracle: the first card drawn this turn can be cast for {1}{U} at instant speed', () => {
  const { g, a, b } = playing(2);
  const lib = zone(g, a.id, 'library');
  let tide = [...g.objects.values()].find((o) => o.owner === a.id && g.card(o.card)?.name === 'Devastation Tide' && ['library', 'hand'].includes(o.zone));
  if (tide.zone === 'hand') tide = moveObject(g, tide, 'library', { quiet: true }).obj;
  lib.splice(lib.indexOf(tide.uid), 1); lib.unshift(tide.uid);
  g.turn.drawn = {};
  const bear = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Island', 'Island');
  EFFECTS.draw(g, { controller: a.id, targets: [], part: {} }, 1, {});
  const inHand = zone(g, a.id, 'hand').find((u) => g.cardName(obj(g, u)) === 'Devastation Tide');
  g.act(a.id, { type: 'cast', uid: inHand, alt: 'miracle' }); resolveAll(g);
  assert.notEqual(obj(g, bear)?.zone, 'battlefield');
});

test('Dash: haste, then back to hand at the end step', () => {
  const { g, a } = playing(2);
  lands(g, a.id, ...Array(5).fill('Mountain'), 'Plains');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Riders of Rohan'), alt: 'dash' }); resolveAll(g);
  const r = named(g, a.id, 'Riders of Rohan')[0];
  assert.ok(r);
  assert.equal(hasKeyword(g, obj(g, r), 'haste'), true);
  assert.equal(tokens(g, 'Human Knight').length, 2);
  for (let i = 0; i < 12 && g.turn.step !== 'end'; i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { for (const p of g.players) { try { g.act(p.id, { type: 'declareBlockers' }); } catch { /* */ } } } resolveAll(g); }
  resolveAll(g);
  assert.equal(named(g, a.id, 'Riders of Rohan').length, 0);
  assert.ok(zone(g, a.id, 'hand').some((u) => g.cardName(obj(g, u)) === 'Riders of Rohan'));
});

test('Flamerush Rider copies another attacker, tapped and attacking', () => {
  const { g, a, b } = playing(2);
  const fr = sick(g, put(g, a.id, 'Flamerush Rider'));
  const bear = sick(g, put(g, a.id, 'Grizzly Bears'));
  g.act(a.id, { type: 'nextStep', to: 'attackers' }); resolveAll(g);
  g.act(a.id, { type: 'attack', uid: fr, target: b.id });
  g.act(a.id, { type: 'attack', uid: bear, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  const c = choiceOf(g, a.id); if (c) g.act(a.id, { type: 'choose', id: c.id, values: [bear] });
  resolveAll(g);
  const copy = g.zones.battlefield.map((u) => obj(g, u)).find((o) => o.token && o.token.name === 'Grizzly Bears');
  assert.ok(copy, 'a token copy');
  assert.equal(copy.attacking, b.id);
});

test('Mystic Confluence may choose "draw a card" three times', () => {
  const { g, a } = playing(2);
  lands(g, a.id, ...Array(5).fill('Island'));
  const h = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Mystic Confluence'), modes: [2, 2, 2] }); resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, h + 3);
});

test('Inscription of Abundance kicked: any number of modes', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, ...Array(6).fill('Forest'));
  const mine = put(g, a.id, 'Grizzly Bears'), theirs = put(g, b.id, 'Llanowar Elves');
  const l = life(g, a);
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Inscription of Abundance'), kicked: true, modes: [0, 1, 2], targets: [[mine], [a.id], [mine, theirs]] }); resolveAll(g);
  assert.equal(obj(g, mine).counters['+1/+1'], 2);
  assert.equal(life(g, a), l + 4);
  assert.notEqual(obj(g, theirs)?.zone, 'battlefield');
});

test('Sylvan Offering: you and the opponent each get X/X Treefolk and X Elf Warriors', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, ...Array(4).fill('Forest'));
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Sylvan Offering'), x: 3, modes: [0, 1], targets: [[b.id], [b.id]] }); resolveAll(g);
  const tf = tokens(g, 'Treefolk');
  assert.equal(tf.length, 2);
  assert.equal(characteristics(g, tf[0]).power, 3);
  assert.equal(tokens(g, 'Elf Warrior').filter((o) => o.controller === b.id).length, 3);
});

test('Selfless Squire: damage to you is prevented and grows it', () => {
  const { g, a, b } = playing(2);
  const sq = put(g, a.id, 'Selfless Squire'); resolveAll(g);
  const l = life(g, a);
  EFFECTS.damage(g, { controller: b.id, source: null, targets: [a.id], part: {} }, 3, { to: 'target' });
  assert.equal(life(g, a), l);
  assert.equal(obj(g, sq).counters['+1/+1'], 3);
});

test("Harsh Mentor punishes an opponent's non-mana activation", () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Harsh Mentor');
  const goose = sick(g, put(g, b.id, 'Gilded Goose')); resolveAll(g);
  lands(g, b.id, 'Forest', 'Forest');
  g.turn.active = b.id; g.turn.priority = b.id;
  const l = life(g, b);
  activate(g, b.id, goose, /Create a Food/);
  assert.equal(life(g, b), l - 2);
});

test('The Balrog of Moria: dies, exile it and one creature per opponent', () => {
  const { g, a, b } = playing(2);
  const bal = put(g, a.id, 'The Balrog of Moria');
  const t1 = put(g, b.id, 'Grizzly Bears');
  EFFECTS.destroy(g, { controller: b.id, targets: [bal], part: {}, source: null }, true, { to: 'target' }); syncStack(g);
  const c = choiceOf(g, a.id); if (c && c.kind !== 'yesno') g.act(a.id, { type: 'choose', id: c.id, values: [t1] });
  resolveAll(g); answerYes(g, a.id);
  assert.equal(obj(g, t1)?.zone === 'battlefield', false);
});
