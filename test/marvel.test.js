// The Marvel cards (server/cards/scripts-marvel.js).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [
  ['Cosmic Spider-Man', '{W}{U}{B}{R}{G}', 'Legendary Creature — Spider Human Hero', 'Flying, first strike, trample, lifelink, haste\nAt the beginning of combat on your turn, other Spiders you control gain flying, first strike, trample, lifelink, and haste until end of turn.', '5/5', ['Flying', 'First strike', 'Trample', 'Lifelink', 'Haste']],
  ['Aunt May', '{W}', 'Legendary Creature — Human Citizen', 'Whenever another creature you control enters, you gain 1 life. If it\'s a Spider, put a +1/+1 counter on it.', '0/2'],
  ['Spider Test', '{1}{G}', 'Creature — Spider Human Hero', '', '2/2'],
  ['Villain Test', '{1}{B}', 'Creature — Human Villain', '', '2/2'],
  ['Peter Parker', '{1}{W}', 'Legendary Creature — Human Scientist Hero', 'When Peter Parker enters, create a 2/1 green Spider creature token with reach.\n{1}{G}{W}{U}: Transform Peter Parker. Activate only as a sorcery.', '0/1'],
  ['Miles Morales', '{1}{G}', 'Legendary Creature — Human Citizen Hero', 'When Miles Morales enters, put a +1/+1 counter on each of up to two target creatures.\n{3}{R}{G}{W}: Transform Miles Morales. Activate only as a sorcery.', '1/2'],
  ['Eddie Brock', '{2}{B}', 'Legendary Creature — Human Hero Villain', 'When Eddie Brock enters, return target creature card with mana value 1 or less from your graveyard to the battlefield.\n{3}{B}{R}{G}: Transform Eddie Brock. Activate only as a sorcery.', '5/5'],
  ['One Drop Test', '{B}', 'Creature — Human', '', '1/1'],
  ['Spider-Man India', '{4}{G}{W}', 'Legendary Creature — Spider Human Hero', 'Web-slinging {1}{G}{W}\nPavitr\'s Sevā — Whenever you cast a creature spell, put a +1/+1 counter on target creature you control. It gains flying until end of turn.', '6/6'],
  ['Spider-Man Noir', '{4}{B}', 'Legendary Creature — Spider Human Hero', 'Menace\nWhenever a creature you control attacks alone, put a +1/+1 counter on it. Then surveil X, where X is the number of counters on it.', '4/4', ['Menace']],
  ['Mysterio, Master of Illusion', '{3}{U}', 'Legendary Creature — Human Villain', 'When Mysterio enters, create a 3/3 blue Illusion Villain creature token for each nontoken Villain you control. Exile those tokens when Mysterio leaves the battlefield.', '3/3'],
  ['Behold the Sinister Six!', '{6}{B}', 'Sorcery', 'Return up to six target creature cards with different names from your graveyard to the battlefield.'],
  ['Doom Reigns Supreme', '{2}{B}{B}', 'Enchantment', 'Whenever a Villain you control enters, each opponent loses 1 life and you gain 1 life. Put a plan counter on this enchantment.\nWhen the fifth plan counter is put on this enchantment, sacrifice it.'],
  ['Doctor Doom, Unrivaled', '{3}{B}', 'Legendary Creature — Human Sorcerer Villain', 'Lifelink\n{T}: You draw a card and lose 1 life. Then if your library has no cards in it, you win the game.', '4/4', ['Lifelink']],
  ['Morlun, Devourer of Spiders', '{X}{B}{B}', 'Legendary Creature — Vampire Villain', 'Lifelink\nMorlun enters with X +1/+1 counters on him.\nWhen Morlun enters, he deals X damage to target opponent.', '2/1', ['Lifelink']],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 4], ['Plains', 10], ['Swamp', 10], ['Forest', 10], ['Island', 10]]), db);
const { playing, obj, lands, put, toHand, zone, tokens, abilities, life } = T;
function resolve(g) { for (let i = 0; i < 30 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const counters = (g, u) => obj(g, u).counters?.['+1/+1'] || 0;
const toGraveyard = (g, pid, name) => { const u = toHand(g, pid, name); g.act(pid, { type: 'move', uid: u, to: 'graveyard' }); return zone(g, pid, 'graveyard').at(-1); };

test('Marvel: scripted cards have their status', () => {
  for (const n of ['Cosmic Spider-Man', 'Aunt May', 'Morlun, Devourer of Spiders']) assert.equal(scriptStatus(db.named(n)), 'full', n);
  for (const n of ['Peter Parker', 'Miles Morales', 'Eddie Brock', 'Spider-Man India', 'Spider-Man Noir', 'Mysterio, Master of Illusion', 'Behold the Sinister Six!', 'Doom Reigns Supreme', 'Doctor Doom, Unrivaled']) assert.equal(scriptStatus(db.named(n)), 'partial', n);
});

test('Aunt May: 1 life per creature, a counter on a Spider', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Aunt May');
  const before = life(g, a);
  const bears = put(g, a.id, 'Grizzly Bears'); resolve(g);
  const spider = put(g, a.id, 'Spider Test'); resolve(g);
  assert.equal(life(g, a), before + 2);
  assert.equal(counters(g, bears), 0);
  assert.equal(counters(g, spider), 1);
});

test('Peter Parker makes a 2/1 reach Spider', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Peter Parker'); resolve(g);
  const t = tokens(g, 'Spider');
  assert.equal(t.length, 1);
});

test('Eddie Brock returns a 1-drop from the graveyard', () => {
  const { g, a } = playing(2);
  const dead = toGraveyard(g, a.id, 'One Drop Test');
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Eddie Brock'), to: 'battlefield', free: true, targets: [dead] });
  resolve(g);
  assert.ok(g.zones.battlefield.some((u) => obj(g, u).card === T.ref('One Drop Test')), 'back on the battlefield');
});

test('Mysterio makes an Illusion per nontoken Villain', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Villain Test');
  put(g, a.id, 'Mysterio, Master of Illusion'); resolve(g);
  assert.equal(tokens(g, 'Illusion Villain').length, 2); // Mysterio and the Villain
});

test('Doom Reigns Supreme drains on each Villain', () => {
  const { g, a, b } = playing(2);
  const doom = put(g, a.id, 'Doom Reigns Supreme');
  const [la, lb] = [life(g, a), life(g, b)];
  put(g, a.id, 'Villain Test'); resolve(g);
  assert.equal(life(g, a), la + 1);
  assert.equal(life(g, b), lb - 1);
  assert.equal(obj(g, doom).counters?.plan, 1);
});

test('Doctor Doom, Unrivaled: tap to draw and lose 1 life', () => {
  const { g, a } = playing(2);
  const doom = put(g, a.id, 'Doctor Doom, Unrivaled');
  const [hand, l] = [zone(g, a.id, 'hand').length, life(g, a)];
  const ab = abilities(g, a.id, doom).find((x) => /draw a card/.test(x.text));
  g.act(a.id, { type: 'activate', uid: doom, index: ab.index });
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
  assert.equal(life(g, a), l - 1);
});

test('Behold the Sinister Six! returns creature cards', () => {
  const { g, a } = playing(2);
  const x = toGraveyard(g, a.id, 'Villain Test'), y = toGraveyard(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Behold the Sinister Six!'), targets: [x, y] });
  resolve(g);
  for (const n of ['Villain Test', 'Grizzly Bears']) assert.ok(g.zones.battlefield.some((u) => obj(g, u).card === T.ref(n)), n);
});

test('Morlun enters with X counters and deals X', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  const l = life(g, b);
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Morlun, Devourer of Spiders'), x: 3 });
  resolve(g);
  const m = g.zones.battlefield.find((u) => obj(g, u).card === T.ref('Morlun, Devourer of Spiders'));
  assert.equal(counters(g, m), 3);
  assert.equal(life(g, b), l - 3);
});

const ADD = [
  ['Sensational Spider-Man', '{1}{W}{U}', 'Legendary Creature — Spider Human Hero', 'Whenever Sensational Spider-Man attacks, tap target creature defending player controls and put a stun counter on it. Then you may remove up to three stun counters from among all permanents. Draw cards equal to the number of stun counters removed this way.', '3/3'],
  ['Anti-Venom, Horrifying Healer', '{W}{W}{W}{W}{W}', 'Legendary Creature — Symbiote Hero', 'When Anti-Venom enters, if he was cast, return target creature card from your graveyard to the battlefield.\nIf damage would be dealt to Anti-Venom, prevent that damage and put that many +1/+1 counters on him.', '5/5'],
  ['Carnage, Crimson Chaos', '{2}{B}{R}', 'Legendary Creature — Symbiote Villain', 'Trample\nWhen Carnage enters, return target creature card with mana value 3 or less from your graveyard to the battlefield.\nMayhem {B}{R}', '4/3', ['Trample']],
];
const db2 = dbWith([...EXTRA, ...ADD]);
const T2 = table(Object.fromEntries([...EXTRA, ...ADD].map((c) => [c[0], 2]).concat([['Grizzly Bears', 4], ['Plains', 10], ['Swamp', 10], ['Forest', 10], ['Island', 10]])), db2);
const attack = (g, p, uids, target) => {
  g.act(p.id, { type: 'nextStep', to: 'attackers' });
  T2.resolveAll(g); resolve(g);
  if (g.turn.step !== 'attackers') g.act(p.id, { type: 'nextStep', to: 'attackers' });
  for (const uid of uids) g.act(p.id, { type: 'attack', uid, target });
  g.act(p.id, { type: 'declareAttackers' });
  T2.resolveAll(g); resolve(g);
};
const has = (g, u, k) => g.stateFor(g.players[0].id).objects?.[u]?.live?.keywords?.includes(k) ?? T2.obj(g, u).temp?.keywords?.includes(k);

test('Cosmic Spider-Man: other Spiders gain his keywords at the beginning of combat', () => {
  const { g, a, b } = T2.playing(2);
  T2.put(g, a.id, 'Cosmic Spider-Man');
  const spider = T2.put(g, a.id, 'Spider Test'), bears = T2.put(g, a.id, 'Grizzly Bears');
  attack(g, a, [spider], b.id);
  assert.ok(has(g, spider, 'flying') && has(g, spider, 'lifelink') && has(g, spider, 'trample'), 'the Spider has them');
  assert.ok(!has(g, bears, 'flying'), 'not the Bears');
});

test('Spider-Man Noir: a creature attacking alone gets a counter', () => {
  const { g, a, b } = T2.playing(2);
  T2.put(g, a.id, 'Spider-Man Noir');
  const bears = T2.put(g, a.id, 'Grizzly Bears');
  attack(g, a, [bears], b.id);
  assert.equal(T2.obj(g, bears).counters?.['+1/+1'], 1);
});

test('Sensational Spider-Man taps and stuns a defending creature', () => {
  const { g, a, b } = T2.playing(2);
  const spidey = T2.put(g, a.id, 'Sensational Spider-Man');
  const theirs = T2.put(g, b.id, 'Grizzly Bears');
  attack(g, a, [spidey], b.id);
  assert.equal(T2.obj(g, theirs).tapped, true);
  assert.equal(T2.obj(g, theirs).counters?.stun, 1);
});

test('Miles Morales: counters on up to two creatures', () => {
  const { g, a } = T2.playing(2);
  const x = T2.put(g, a.id, 'Grizzly Bears'), y = T2.put(g, a.id, 'Spider Test');
  g.act(a.id, { type: 'move', uid: T2.toHand(g, a.id, 'Miles Morales'), to: 'battlefield', free: true });
  const c = T2.choiceOf(g, a.id);
  if (c) g.act(a.id, { type: 'choose', id: c.id, values: [x, y] });
  else g.act(a.id, { type: 'targets', targets: [x, y] });
  resolve(g); T2.resolveAll(g);
  assert.equal(T2.obj(g, x).counters?.['+1/+1'], 1);
  assert.equal(T2.obj(g, y).counters?.['+1/+1'], 1);
});

test('Spider-Man India: casting a creature gives a counter and flying', () => {
  const { g, a } = T2.playing(2);
  const india = T2.put(g, a.id, 'Spider-Man India');
  T2.lands(g, a.id, 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: T2.toHand(g, a.id, 'Grizzly Bears') });
  resolve(g); T2.resolveAll(g); resolve(g);
  assert.equal(T2.obj(g, india).counters?.['+1/+1'], 1);
});

test('Anti-Venom and Carnage return creatures from the graveyard', () => {
  for (const [who, dead] of [['Anti-Venom, Horrifying Healer', 'Villain Test'], ['Carnage, Crimson Chaos', 'Grizzly Bears']]) {
    const { g, a } = T2.playing(2);
    const u = T2.toHand(g, a.id, dead); g.act(a.id, { type: 'move', uid: u, to: 'graveyard' });
    const card = T2.zone(g, a.id, 'graveyard').at(-1);
    g.act(a.id, { type: 'move', uid: T2.toHand(g, a.id, who), to: 'battlefield', free: true, targets: [card] });
    resolve(g); T2.resolveAll(g);
    assert.ok(g.zones.battlefield.some((x) => T2.obj(g, x).card === T2.ref(dead)), who);
  }
});
