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
  for (const n of ['Cosmic Spider-Man', 'Aunt May', 'Morlun, Devourer of Spiders', 'Peter Parker', 'Miles Morales', 'Eddie Brock', 'Spider-Man India', 'Spider-Man Noir']) assert.equal(scriptStatus(db.named(n)), 'full', n);
  for (const n of ['Mysterio, Master of Illusion', 'Behold the Sinister Six!', 'Doom Reigns Supreme', 'Doctor Doom, Unrivaled']) assert.equal(scriptStatus(db.named(n)), 'full', n); // the rest of these: played.test.js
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

test('Carnage returns a creature from the graveyard; Anti-Venom only if he was cast', () => {
  for (const [who, dead, back] of [['Anti-Venom, Horrifying Healer', 'Villain Test', false], ['Carnage, Crimson Chaos', 'Grizzly Bears', true]]) {
    const { g, a } = T2.playing(2);
    const u = T2.toHand(g, a.id, dead); g.act(a.id, { type: 'move', uid: u, to: 'graveyard' });
    const card = T2.zone(g, a.id, 'graveyard').at(-1);
    g.act(a.id, { type: 'move', uid: T2.toHand(g, a.id, who), to: 'battlefield', free: true, targets: [card] });
    resolve(g); T2.resolveAll(g);
    assert.equal(g.zones.battlefield.some((x) => T2.obj(g, x).card === T2.ref(dead)), back, who); // cast: played.test.js
  }
});

test('Dark Fortress: {B} or {R} only the turn it entered or with a basic land', () => {
  const db3 = dbWith([['Dark Fortress', '', 'Land', '{T}: Add {C}.\n{T}: Add {B} or {R}. Activate only if this land entered this turn or if you control a basic land.']]);
  const T3 = table({ 'Dark Fortress': 2, Swamp: 20 }, db3);
  const { g, a } = T3.playing(2);
  const f = T3.put(g, a.id, 'Dark Fortress');
  const colours = () => JSON.stringify(T3.sources(g, a.id)[f] ?? Object.values(T3.sources(g, a.id)).find((s) => s.uid === f));
  assert.match(colours(), /"B"/, 'entered this turn');
  T3.obj(g, f).enteredTurn = -1;
  assert.doesNotMatch(colours(), /"B"/, 'later, without a basic');
  T3.put(g, a.id, 'Swamp');
  assert.match(colours(), /"B"/, 'with a basic land');
});

const NEW = [
  ['Thanos, the Mad Titan', '{R}{W}{B}', 'Legendary Creature — Titan Villain', 'Deathtouch, lifelink\nPower-up — {C}{W}{U}{B}{R}{G}: Put two +1/+1 counters on Thanos. Choose odd or even. Destroy each other creature with mana value of the chosen quality.', '4/4', ['Deathtouch', 'Lifelink', 'Power-up']],
  ['Scarlet Spider, Ben Reilly', '{3}{R}{G}', 'Legendary Creature — Spider Human Hero', 'Web-slinging {R}{G}\nTrample\nSensational Save — If Scarlet Spider was cast using web-slinging, he enters with X +1/+1 counters on him, where X is the mana value of the returned creature.', '4/3', ['Web-slinging', 'Trample']],
  ['Spiders-Man, Heroic Horde', '{5}{G}{G}', 'Legendary Creature — Spider Human Hero', 'Web-slinging {4}{G}{G}\nWhen Spiders-Man enters, if they were cast using web-slinging, you gain 3 life and create two 2/1 green Spider creature tokens with reach.', '4/5', ['Web-slinging']],
  ['Three Drop Test', '{2}{G}', 'Creature — Bear', '', '3/3'],
  ['Mountain', '', 'Basic Land — Mountain', '({T}: Add {R}.)'],
];
const ALL = [...EXTRA, ...ADD, ...NEW.filter((c) => c[0] !== 'Mountain')];
const db4 = dbWith(ALL);
const T4 = table(Object.fromEntries(ALL.map((c) => [c[0], 2]).concat([['Grizzly Bears', 4], ['Plains', 10], ['Swamp', 10], ['Forest', 10], ['Island', 10], ['Mountain', 10]])), db4);
const go = (g) => { resolve(g); T4.resolveAll(g); resolve(g); };

test('transform: Peter Parker becomes Amazing Spider-Man as a sorcery', () => {
  const { g, a } = T4.playing(2);
  const card = db4.named('Peter Parker');
  card.faces = [{ name: 'Peter Parker', cost: card.cost, type: card.type, text: card.text, pt: card.pt }, { name: 'Amazing Spider-Man', cost: '', type: 'Legendary Creature — Spider Human Hero', text: 'Vigilance, reach', pt: ['4', '4'] }];
  const peter = T4.put(g, a.id, 'Peter Parker'); go(g);
  T4.lands(g, a.id, 'Forest', 'Plains', 'Island', 'Swamp');
  const ab = T4.abilities(g, a.id, peter).find((x) => /Transform/.test(x.text));
  g.act(a.id, { type: 'activate', uid: peter, index: ab.index }); go(g);
  assert.equal(T4.obj(g, peter).face, 1);
});

test('power-up: Thanos once per game, cheaper the turn he entered; odd wipe spares even', () => {
  const { g, a, b } = T4.playing(2);
  const bears = T4.put(g, b.id, 'Grizzly Bears'); // mv 2
  const drop = T4.put(g, b.id, 'Three Drop Test'); // mv 3
  const th = T4.put(g, a.id, 'Thanos, the Mad Titan');
  T4.obj(g, th).enteredTurn = g.turn.number;
  T4.lands(g, a.id, 'Island', 'Forest'); // {C}{U}{G} remain after his {R}{W}{B}
  g.playerById(a.id).manaPool.C = 1;
  const ab = () => T4.abilities(g, a.id, th).find((x) => /Power-up/.test(x.text));
  g.act(a.id, { type: 'activate', uid: th, index: ab().index }); resolve(g); T4.resolveAll(g);
  T4.pick(g, a.id, 'Odd'); go(g);
  assert.equal(T4.obj(g, th).counters?.['+1/+1'], 2);
  assert.ok(!g.zones.battlefield.includes(drop), 'mana value 3 destroyed');
  assert.ok(g.zones.battlefield.includes(bears), 'mana value 2 stays');
  assert.equal(ab().ok, false, 'only once');
});

test('web-slinging: Scarlet Spider returns a tapped creature and enters with its mana value in counters', () => {
  const { g, a } = T4.playing(2);
  const drop = T4.put(g, a.id, 'Three Drop Test'); T4.obj(g, drop).tapped = true;
  T4.lands(g, a.id, 'Mountain', 'Forest');
  g.act(a.id, { type: 'cast', uid: T4.toHand(g, a.id, 'Scarlet Spider, Ben Reilly'), alt: 'web-slinging' }); go(g);
  const ss = g.zones.battlefield.find((u) => T4.obj(g, u).card === T4.ref('Scarlet Spider, Ben Reilly'));
  assert.ok(ss, 'on the battlefield');
  assert.equal(T4.obj(g, ss).counters?.['+1/+1'], 3);
  assert.ok(!g.zones.battlefield.includes(drop), 'the tapped creature went back to hand');
});

test('web-slinging needs a tapped creature; Spiders-Man makes Spiders only when web-slung', () => {
  const { g, a } = T4.playing(2);
  T4.lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  const sm = T4.toHand(g, a.id, 'Spiders-Man, Heroic Horde');
  T4.throwsGame(() => g.act(a.id, { type: 'cast', uid: sm, alt: 'web-slinging' }));
  const bears = T4.put(g, a.id, 'Grizzly Bears'); T4.obj(g, bears).tapped = true;
  const l = T4.life(g, a);
  g.act(a.id, { type: 'cast', uid: sm, alt: 'web-slinging' }); go(g);
  assert.equal(T4.tokens(g, 'Spider').length, 2);
  assert.equal(T4.life(g, a), l + 3);
});

import { runEffect } from '../server/game/effects.js';
import { characteristics } from '../server/game/layers.js';
import { handLimit } from '../server/game/turns.js';
import { withAmounts } from '../server/game/targets-filter.js';

const B5 = [
  ['Spider-Ham, Peter Porker', '{1}{G}', 'Legendary Creature — Spider Boar Hero', 'When Spider-Ham enters, create a Food token.\nAnimal May-Ham — Other Spiders, Boars, Bats, Bears, Birds, Cats, Dogs, Frogs, Jackals, Lizards, Mice, Otters, Rabbits, Raccoons, Rats, Squirrels, Turtles, and Wolves you control get +1/+1.', '2/2'],
  ['Doctor Octopus, Master Planner', '{5}{U}{B}', 'Legendary Creature — Human Scientist Villain', 'Other Villains you control get +2/+2.\nYour maximum hand size is eight.\nAt the beginning of your end step, if you have fewer than eight cards in hand, draw cards equal to the difference.', '4/8'],
  ['Doctor Doom', '{3}{B}{B}', 'Legendary Creature — Human Scientist Villain', 'When Doctor Doom enters, create two 3/3 colorless Robot Villain artifact creature tokens named Doombot.\nAs long as you control an artifact creature or a Plan, Doctor Doom has indestructible.\nAt the beginning of your end step, you draw a card and lose 1 life.', '4/4'],
  ['Ultimate Spider-Man', '', 'Legendary Creature — Spider Human Hero', 'First strike, haste\nCamouflage — {2}: Put a +1/+1 counter on Ultimate Spider-Man. He gains hexproof and becomes colorless until end of turn.\nWhenever you attack, double the number of each kind of counter on each Spider and legendary creature you control.', '3/3', ['First strike', 'Haste']],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
];
const ALL5 = [...ALL, ...B5];
const T5 = table(Object.fromEntries(ALL5.map((c) => [c[0], 2]).concat([['Grizzly Bears', 4], ['Plains', 10], ['Swamp', 10], ['Forest', 10], ['Island', 10], ['Mountain', 10]])), dbWith(ALL5));
const pt = (g, u) => { const c = characteristics(g, T5.obj(g, u)); return [c.power, c.toughness]; };

test('Spider-Ham: a Food, and +1/+1 to his animal friends only', () => {
  const { g, a } = T5.playing(2);
  const ham = T5.put(g, a.id, 'Spider-Ham, Peter Porker'); resolve(g); T5.resolveAll(g);
  assert.equal(T5.tokens(g, 'Food').length, 1);
  const bear = T5.put(g, a.id, 'Bear Test'), villain = T5.put(g, a.id, 'Villain Test');
  assert.deepEqual(pt(g, bear), [3, 3]);
  assert.deepEqual(pt(g, villain), [2, 2]);
  assert.deepEqual(pt(g, ham), [2, 2], 'not himself');
});

test('Doctor Octopus: Villains +2/+2, hand size eight, draws up to eight', () => {
  const { g, a } = T5.playing(2);
  const ock = T5.put(g, a.id, 'Doctor Octopus, Master Planner');
  const v = T5.put(g, a.id, 'Villain Test');
  assert.deepEqual(pt(g, v), [4, 4]);
  assert.equal(handLimit(g, a.id), 8);
  const n = withAmounts(g, { forEach: 'handShortOf:8' }, { controller: a.id, source: ock });
  assert.equal(n, 8 - T5.zone(g, a.id, 'hand').length);
});

test('Doctor Doom: two Doombots, indestructible while he has an artifact creature', () => {
  const { g, a } = T5.playing(2);
  const doom = T5.put(g, a.id, 'Doctor Doom'); resolve(g); T5.resolveAll(g);
  const bots = T5.tokens(g, 'Doombot');
  assert.equal(bots.length, 2);
  assert.ok(characteristics(g, T5.obj(g, doom)).keywords.has('indestructible'));
  for (const b of bots) g.act(a.id, { type: 'move', uid: b.uid, to: 'graveyard' });
  assert.ok(!characteristics(g, T5.obj(g, doom)).keywords.has('indestructible'));
});

test('Ultimate Spider-Man doubles counters on Spiders and legendary creatures', () => {
  const { g, a } = T5.playing(2);
  const spider = T5.put(g, a.id, 'Spider Test'), bear = T5.put(g, a.id, 'Bear Test'), legend = T5.put(g, a.id, 'Aunt May');
  for (const u of [spider, bear, legend]) T5.obj(g, u).counters = { '+1/+1': 2 };
  runEffect(g, { doubleCounters: 'creature.you.Spider/Legendary' }, { controller: a.id, source: spider });
  assert.equal(T5.obj(g, spider).counters['+1/+1'], 4);
  assert.equal(T5.obj(g, legend).counters['+1/+1'], 4);
  assert.equal(T5.obj(g, bear).counters['+1/+1'], 2);
});
