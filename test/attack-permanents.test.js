// Attacking planeswalkers and battles (rule 506.1): who may attack which, blocking by the defending
// player, combat damage taken off loyalty or defence, adjusting it, and what goes when it runs out.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';

const EXTRA = [
  ['Walker Test', '{2}{G}', 'Legendary Planeswalker — Test', '+1: You gain 1 life.', '4'],
  ['Siege Test', '{2}{R}', 'Battle — Siege', '(As a Siege enters, choose an opponent to protect it. You and others can attack it. When it\'s defeated, exile it, then cast it transformed.)', '5'],
];
const db = dbWith(EXTRA);
const T = table({ 'Walker Test': 2, 'Siege Test': 2, 'Grizzly Bears': 10, 'Serra Angel': 6, Forest: 40 }, db);
const { playing, obj, put, throwsGame } = T;

function bear(g, pid, name = 'Grizzly Bears') { const u = put(g, pid, name); obj(g, u).summoningSick = false; return u; }
const toAttackers = (g, p) => g.act(p.id, { type: 'nextStep', to: 'attackers' });
const declare = (g, p) => g.act(p.id, { type: 'declareAttackers' });
const loyalty = (g, u) => obj(g, u).counters.loyalty;
// gone from the battlefield (a card that changes zones is a new object there)
const gone = (g, u) => !g.zones.battlefield.includes(u);

test('a creature attacks an opponent\'s planeswalker; unblocked damage comes off its loyalty, and it dies at 0', () => {
  const { g, a, b } = playing();
  const pw = put(g, b.id, 'Walker Test');
  assert.equal(loyalty(g, pw), 4);
  const x = bear(g, a.id), y = bear(g, a.id);
  toAttackers(g, a);
  g.act(a.id, { type: 'attack', uid: x, at: pw });
  assert.equal(obj(g, x).attacking, b.id);
  assert.equal(obj(g, x).attackPerm, pw);
  assert.match(g.events.at(-1).text, /attacks Walker Test \(.*planeswalker\)/);
  g.act(a.id, { type: 'attack', uid: y, target: b.id });
  declare(g, a);
  assert.deepEqual(g.combat.defenders, [b.id]);
  assert.match(g.events.findLast((e) => e.type === 'declareAttackers').text, /Grizzly Bears at Walker Test; Grizzly Bears at/);
  g.act(b.id, { type: 'declareBlockers' });
  const life = b.life;
  g.act(a.id, { type: 'combatDamage' });
  assert.equal(g.combat.damage.permanents[pw], 2);
  assert.equal(loyalty(g, pw), 2);
  assert.equal(b.life, life - 2, 'only the bear at the player hurts the player');
  // adjusting: the planeswalker's share moves with it, and leaving it out keeps it
  g.act(b.id, { type: 'combatDamage', assign: { players: { [b.id]: 2 }, creatures: {}, permanents: { [pw]: 1 } } });
  assert.equal(loyalty(g, pw), 3);
  g.act(b.id, { type: 'combatDamage', assign: { players: { [b.id]: 2 }, creatures: {} } });
  assert.equal(loyalty(g, pw), 3);
  g.act(b.id, { type: 'combatDamage', assign: { players: { [b.id]: 2 }, creatures: {}, permanents: { [pw]: 4 } } });
  assert.ok(gone(g, pw), 'no loyalty left');
  assert.match(g.events.map((e) => e.text).join('\n'), /Walker Test .*no loyalty left/);
});

test('only the planeswalker\'s controller blocks its attackers, and a blocked attacker deals it nothing', () => {
  const { g, a, b, c } = playing(3);
  const pw = put(g, b.id, 'Walker Test');
  const x = bear(g, a.id);
  const cBear = bear(g, c.id), bBear = bear(g, b.id);
  toAttackers(g, a);
  throwsGame(() => g.act(a.id, { type: 'attack', uid: x, at: pw, target: c.id }), /side/);
  g.act(a.id, { type: 'attack', uid: x, at: pw });
  declare(g, a);
  throwsGame(() => g.act(c.id, { type: 'block', uid: cBear, attacker: x }), /Nothing is attacking you/);
  g.act(b.id, { type: 'block', uid: bBear, attacker: x });
  g.act(b.id, { type: 'declareBlockers' });
  g.act(a.id, { type: 'combatDamage' });
  assert.equal(loyalty(g, pw), 4);
  assert.equal(g.combat.damage.creatures[bBear], 2);
});

test('you can\'t attack your own planeswalker or a non-planeswalker; trample carries over onto it', () => {
  const { g, a, b } = playing();
  const mine = put(g, a.id, 'Walker Test');
  const pw = put(g, b.id, 'Walker Test');
  const x = bear(g, a.id), angel = bear(g, a.id, 'Serra Angel');
  toAttackers(g, a);
  throwsGame(() => g.act(a.id, { type: 'attack', uid: x, at: mine }), /its controller's planeswalker/);
  throwsGame(() => g.act(a.id, { type: 'attack', uid: x, at: x }), /can't be attacked/);
  g.act(a.id, { type: 'attack', uid: x, at: pw });
  g.act(a.id, { type: 'pt', uid: angel, pt: [4, 4], keywords: ['Flying', 'Vigilance', 'Trample'] });
  g.act(a.id, { type: 'attack', uid: angel, at: pw });
  declare(g, a);
  const chump = bear(g, b.id);
  throwsGame(() => g.act(b.id, { type: 'block', uid: chump, attacker: angel }), /flying/);
  g.act(b.id, { type: 'block', uid: chump, attacker: angel, force: true }); // by hand
  g.act(b.id, { type: 'declareBlockers' });
  g.act(a.id, { type: 'combatDamage' });
  assert.equal(g.combat.damage.permanents[pw], 2 + 2, 'the bear and the trample past the blocker');
});

test('an attacker whose planeswalker has left the battlefield deals no combat damage', () => {
  const { g, a, b } = playing();
  const pw = put(g, b.id, 'Walker Test');
  const x = bear(g, a.id);
  toAttackers(g, a);
  g.act(a.id, { type: 'attack', uid: x, at: pw });
  declare(g, a);
  g.act(b.id, { type: 'move', uid: pw, to: 'graveyard' });
  g.act(b.id, { type: 'declareBlockers' });
  const life = b.life;
  g.act(a.id, { type: 'combatDamage' });
  assert.equal(b.life, life);
  assert.deepEqual(g.combat.damage.permanents, {});
});

test('a battle enters with its defence, protected by the next opponent; others attack it, the protector blocks', () => {
  const { g, a, b, c } = playing(3);
  const siege = put(g, a.id, 'Siege Test');
  assert.equal(obj(g, siege).counters.defense, 5);
  assert.equal(obj(g, siege).protector, b.id);
  assert.match(g.events.findLast((e) => e.type === 'protector').text, /protects Siege Test/);
  const x = bear(g, a.id), y = bear(g, a.id);
  toAttackers(g, a);
  g.act(a.id, { type: 'attack', uid: x, at: siege }); // its controller attacks it
  assert.equal(obj(g, x).attacking, b.id);
  g.act(a.id, { type: 'attack', uid: y, at: siege });
  declare(g, a);
  g.act(b.id, { type: 'declareBlockers' });
  g.act(a.id, { type: 'combatDamage' });
  assert.equal(obj(g, siege).counters.defense, 1);
  g.act(c.id, { type: 'combatDamage', assign: { players: {}, creatures: {}, permanents: { [siege]: 5 } } });
  assert.ok(gone(g, siege));
  assert.match(g.events.map((e) => e.text).join('\n'), /Siege Test .*defeated/);
});

test('the protector can\'t attack its battle; a battle with no protector left goes', () => {
  const { g, a, b, c } = playing(3);
  const siege = put(g, c.id, 'Siege Test');
  assert.equal(obj(g, siege).protector, a.id); // the next seat after the last one
  const x = bear(g, a.id);
  toAttackers(g, a);
  throwsGame(() => g.act(a.id, { type: 'attack', uid: x, at: siege }), /You protect/);
  g.act(a.id, { type: 'concede' });
  assert.ok(gone(g, siege));
  assert.match(g.events.map((e) => e.text).join('\n'), /Siege Test .*no protector/);
});

test('goaded: attacking a planeswalker is not attacking a player', () => {
  const { g, a, b } = playing();
  const pw = put(g, b.id, 'Walker Test');
  const x = bear(g, a.id);
  obj(g, x).goadedBy = [b.id];
  toAttackers(g, a);
  g.act(a.id, { type: 'attack', uid: x, at: pw });
  throwsGame(() => declare(g, a), /goaded/);
  g.act(a.id, { type: 'attack', uid: x, target: b.id });
  declare(g, a);
});
