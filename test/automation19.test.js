// Card automation, twenty-first round: "counter target spell unless its controller pays {N}" (paid for
// them when they can), base power and toughness (until end of turn from a spell; from an Equipment while
// attached), and restricted equip ("Equip Hero {3}", "Equip legendary creature {3}").
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { draftScript } from '../server/cards/drafter.js';
import { scriptStatus } from '../server/cards/status.js';
import { matches } from '../server/game/targets-filter.js';

const EXTRA = [
  ['Tax Test', '{1}{U}', 'Instant', 'Counter target spell unless its controller pays {3}.'],
  ['Shrink Test', '{U}', 'Instant', 'Target creature has base power and toughness 1/1 until end of turn.'],
  ['Armor Test', '{4}', 'Artifact — Equipment', 'Equipped creature has base power and toughness 9/9 and has flying.\nEquip Hero {3}\nEquip {6}', null, ['Equip']],
  ['Arm Test', '{2}', 'Artifact — Equipment', 'Equipped creature gets +1/+0.\nEquip legendary creature {1}\nEquip {4}', null, ['Equip']],
  ['Hero Test', '{1}{W}', 'Creature — Human Hero', '', '1/2'],
  ['Legend Test', '{1}{G}', 'Legendary Creature — Elf', '', '2/2'],
  ['Bolt Test', '{R}', 'Instant', 'Bolt Test deals 3 damage to any target.'],
  ['Walker Test', '{X}{X}', 'Artifact Creature — Construct', 'This creature enters with X +1/+1 counters on it.\nWhen this creature dies, create a 1/1 colorless Thopter artifact creature token with flying for each +1/+1 counter on this creature.\n{1}, {T}: Put a +1/+1 counter on this creature.', '0/0'],
  ['Tome Test', '{2}', 'Artifact', 'This artifact enters with a page counter on it.\nWhenever your commander enters or attacks, put a page counter on this artifact.\n{1}, {T}, Remove a page counter from this artifact: Draw a card.'],
  ['Thirst Test', '{2}{U}', 'Instant', 'Draw three cards. Then discard two cards unless you discard an artifact card.'],
  ['Titan Test', '{4}{W}{W}', 'Creature — Giant', 'Vigilance\nWhenever this creature enters or attacks, you may return target permanent card with mana value 3 or less from your graveyard to the battlefield.', '6/6', ['Vigilance']],
  ['Ghosts Test', '{2}{W}', 'Enchantment — Aura', 'Enchant creature you control\nEnchanted creature gets +1/+0 and has lifelink and ward {2}.'],
  ['Leo Test', '{2}{W}', 'Legendary Creature — Mutant Ninja Turtle', 'Whenever a token you control enters, you may put a +1/+1 counter on each creature you control. Do this only once each turn.\nPartner—Character select (You can have two commanders if both have this ability.)', '2/2'],
  ['Rock Test', '{1}', 'Artifact', ''],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 4], ['Hill Giant', 2], ['Plains', 10], ['Island', 10], ['Mountain', 10], ['Forest', 6]]), db);
const { playing, obj, lands, put, toHand, zone } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const card = (name) => db.named(name);

test('the drafts: every card here is fully scripted', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(card(name)), 'full', name);
  assert.deepEqual(draftScript(card('Armor Test')).static.map((s) => Object.keys(s)[0]), ['basePt', 'grant']);
});

test('counter unless pays: countered when they can\'t pay; when they can, they choose to pay or not', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Mountain');
  lands(g, b.id, 'Island', 'Island');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Bolt Test'), targets: [b.id] });
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Tax Test'), targets: [g.zones.stack.at(-1)] });
  resolve(g);
  assert.equal(b.life, 20, 'no mana left to pay: countered');

  const s = playing(2);
  lands(s.g, s.a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  lands(s.g, s.b.id, 'Island', 'Island');
  s.g.act(s.a.id, { type: 'cast', uid: toHand(s.g, s.a.id, 'Bolt Test'), targets: [s.b.id] });
  s.g.act(s.b.id, { type: 'cast', uid: toHand(s.g, s.b.id, 'Tax Test'), targets: [s.g.zones.stack.at(-1)] });
  resolve(s.g);
  const ask = s.g.choices.find((c) => c.pid === s.a.id);
  assert.match(ask.prompt, /pay \{3\} so Bolt Test isn't countered/);
  s.g.act(s.a.id, { type: 'choose', id: ask.id, values: ['pay'] });
  resolve(s.g);
  assert.equal(s.b.life, 17, 'paid {3}, so it resolves');

  const n = playing(2);
  lands(n.g, n.a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  lands(n.g, n.b.id, 'Island', 'Island');
  n.g.act(n.a.id, { type: 'cast', uid: toHand(n.g, n.a.id, 'Bolt Test'), targets: [n.b.id] });
  n.g.act(n.b.id, { type: 'cast', uid: toHand(n.g, n.b.id, 'Tax Test'), targets: [n.g.zones.stack.at(-1)] });
  resolve(n.g);
  n.g.act(n.a.id, { type: 'choose', id: n.g.choices.find((c) => c.pid === n.a.id).id, values: ['no'] });
  resolve(n.g);
  assert.equal(n.b.life, 20, 'chose not to pay: countered');
  assert.ok(n.g.events.some((e) => /chose not to pay \{3\}/.test(e.text || '')));
});

test('base power and toughness until end of turn, counters still apply', () => {
  const { g, a, b } = playing(2);
  const giant = put(g, b.id, 'Hill Giant');
  obj(g, giant).counters['+1/+1'] = 1;
  lands(g, a.id, 'Island');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Shrink Test'), targets: [giant] });
  resolve(g);
  assert.deepEqual([ch(g, giant).power, ch(g, giant).toughness], [2, 2]);
  endTurn(g, a.id);
  assert.deepEqual([ch(g, giant).power, ch(g, giant).toughness], [4, 4]);
});

test('restricted equip: Equip Hero only onto a Hero; the general equip onto anything; base 9/9 flying', () => {
  const { g, a } = playing(2);
  const armor = put(g, a.id, 'Armor Test');
  const hero = put(g, a.id, 'Hero Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains');
  T.throwsGame(() => g.act(a.id, { type: 'activate', uid: armor, index: 0, targets: [bears] }));
  g.act(a.id, { type: 'activate', uid: armor, index: 0, targets: [hero] });
  resolve(g);
  assert.equal(obj(g, armor).attachedTo, hero);
  assert.deepEqual([ch(g, hero).power, ch(g, hero).toughness], [9, 9]);
  assert.ok(ch(g, hero).keywords.has('flying'));
  g.act(a.id, { type: 'activate', uid: armor, index: 1, targets: [bears] });
  resolve(g);
  assert.equal(obj(g, armor).attachedTo, bears);
  assert.deepEqual([ch(g, hero).power, ch(g, hero).toughness], [1, 2]);
});

test('Equip legendary creature only onto a legendary one', () => {
  const { g, a } = playing(2);
  const arm = put(g, a.id, 'Arm Test');
  const legend = put(g, a.id, 'Legend Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest');
  T.throwsGame(() => g.act(a.id, { type: 'activate', uid: arm, index: 0, targets: [bears] }));
  g.act(a.id, { type: 'activate', uid: arm, index: 0, targets: [legend] });
  resolve(g);
  assert.deepEqual([ch(g, legend).power, ch(g, legend).toughness], [3, 2]);
});

test('round 22 drafts are full', () => {
  for (const n of ['Walker Test', 'Tome Test', 'Thirst Test', 'Titan Test', 'Ghosts Test', 'Leo Test']) assert.equal(scriptStatus(card(n)), 'full', n);
  assert.equal(draftScript(card('Titan Test')).triggers[0].target, 'card.permanentCard.yourGraveyard.mvLe3');
});

test('Hangarback-style: a Thopter for each +1/+1 counter it had when it died', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Walker Test'), x: 2 });
  resolve(g);
  const w = g.zones.battlefield.find((u) => ch(g, u).name === 'Walker Test');
  assert.equal(obj(g, w).counters['+1/+1'], 2, 'enters with X = 2');
  lands(g, b.id, 'Mountain');
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Bolt Test'), targets: [w] });
  resolve(g);
  const thopters = g.zones.battlefield.map((u) => obj(g, u)).filter((o) => o.token?.name === 'Thopter' && o.controller === a.id);
  assert.equal(thopters.length, 2);
});

test('Tome-style: enters with a page counter; removing one is a cost', () => {
  const { g, a } = playing(2);
  const tome = put(g, a.id, 'Tome Test');
  assert.equal(obj(g, tome).counters.page, 1, 'enters with one');
  lands(g, a.id, 'Plains', 'Plains');
  const h = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'activate', uid: tome, index: 0 });
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, h + 1);
  assert.ok(!obj(g, tome).counters.page, 'the page counter was removed: ' + JSON.stringify(obj(g, tome).counters));
  obj(g, tome).tapped = false;
  T.throwsGame(() => g.act(a.id, { type: 'activate', uid: tome, index: 0 }));
});

test('Thirst-style: discard one artifact card, or two cards', () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Island', 'Island', 'Island');
  const rock = toHand(g, a.id, 'Rock Test');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Thirst Test') });
  const h0 = zone(g, a.id, 'hand').length;
  resolve(g);
  let c = g.choices.find((x) => x.pid === a.id);
  assert.ok(c, 'asked for an artifact');
  g.act(a.id, { type: 'choose', id: c.id, values: [rock] });
  resolve(g);
  assert.ok(zone(g, a.id, 'graveyard').some((u) => ch(g, u).name === 'Rock Test'), 'the artifact was discarded');
  assert.ok(!zone(g, a.id, 'hand').includes(rock));
  assert.equal(zone(g, a.id, 'hand').length, h0 + 3 - 1);

  const s = playing(2);
  lands(s.g, s.a.id, 'Island', 'Island', 'Island');
  toHand(s.g, s.a.id, 'Rock Test');
  s.g.act(s.a.id, { type: 'cast', uid: toHand(s.g, s.a.id, 'Thirst Test') });
  const h1 = zone(s.g, s.a.id, 'hand').length;
  resolve(s.g);
  c = s.g.choices.find((x) => x.pid === s.a.id);
  s.g.act(s.a.id, { type: 'choose', id: c.id, values: [] });
  c = s.g.choices.find((x) => x.pid === s.a.id);
  assert.ok(c && c.min === 2, 'then two cards');
  s.g.act(s.a.id, { type: 'choose', id: c.id, values: c.options.slice(0, 2).map((o) => o.value) });
  resolve(s.g);
  assert.equal(zone(s.g, s.a.id, 'hand').length, h1 + 3 - 2);
});

test('Sun Titan-style: only a permanent card with mana value 3 or less from your graveyard', () => {
  const { g, a } = playing(2);
  const f = draftScript(card('Titan Test')).triggers[0].target;
  const inYard = (name) => { const u = toHand(g, a.id, name); const h = zone(g, a.id, 'hand'); h.splice(h.indexOf(u), 1); zone(g, a.id, 'graveyard').push(u); obj(g, u).zone = 'graveyard'; return obj(g, u); };
  const ctx = { controller: a.id };
  assert.ok(matches(g, f, inYard('Grizzly Bears'), ctx));
  assert.ok(matches(g, f, inYard('Rock Test'), ctx));
  assert.ok(!matches(g, f, inYard('Hill Giant'), ctx), 'mana value 4');
  assert.ok(!matches(g, f, inYard('Bolt Test'), ctx), 'not a permanent card');
});

test('granted ward {2}: an opponent spell is countered unless they pay {2}', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, a.id, 'Grizzly Bears');
  const aura = put(g, a.id, 'Ghosts Test');
  obj(g, aura).attachedTo = bears;
  assert.ok(ch(g, bears).keywords.has('lifelink'));
  lands(g, b.id, 'Mountain');
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Bolt Test'), targets: [bears] });
  resolve(g);
  assert.ok(g.zones.battlefield.includes(bears), 'no mana for ward: the Bolt is countered');
});

test('a token entering: +1/+1 counters on each creature, once each turn', () => {
  const { g, a, b } = playing(2);
  const leo = put(g, a.id, 'Leo Test');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Walker Test'), x: 2 });
  resolve(g);
  const w = g.zones.battlefield.find((u) => ch(g, u).name === 'Walker Test');
  lands(g, b.id, 'Mountain');
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Bolt Test'), targets: [w] });
  for (let i = 0; i < 6; i++) {
    resolve(g);
    const c = g.choices.find((x) => x.pid === a.id);
    if (c) g.act(a.id, { type: 'choose', id: c.id, values: [c.options.find((o) => /yes|use|ok/i.test(String(o.value)))?.value ?? c.options[0].value] });
  }
  resolve(g);
  assert.equal(obj(g, leo).counters['+1/+1'], 1, 'two Thopters entered, but only once each turn');
});
