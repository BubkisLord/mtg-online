// The cards that finish the library Commander decks (Edgar, Prossh, Krenko, Tatyova, the Wanderer, Samut,
// Saruman): transforming Vampires, mana spent and half X on cast, Field of the Dead, Dryad's land types,
// Goblin Rabblemaster, Den of the Bugbear, Etali, Shadowspear, and the keywords morph, escape, echo and
// devotion (scripts-decks.js, effects-decks.js). The cards are real (test/fixtures/decks-commander.json).
import './seed.js';
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, FIXTURES, endTurn as endTurnH } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { characteristics } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';

const CARDS = JSON.parse(fs.readFileSync(`${FIXTURES}/decks-commander.json`, 'utf8'));
const db = new CardDB(buildIndex([...oracleFixture(), ...CARDS]));
const T = table({ ...Object.fromEntries(CARDS.map((c) => [c.name, 4])), 'Grizzly Bears': 6, Forest: 8, Mountain: 8, Swamp: 8, Island: 4, Plains: 4 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, tokens, toHand, abilities, throwsGame } = T;
const pass = (g) => { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* */ } } };
const settle = (g) => { for (let i = 0; i < 4; i++) { resolveAll(g); pass(g); } resolveAll(g); };
const endTurn = (g) => { const p = g.turn.active; settle(g); endTurnH(g, p); settle(g); };
const named = (g, uid) => g.cardName(obj(g, uid));
const C = (g, u) => characteristics(g, obj(g, u));
const lands = (g, pid, ...ns) => ns.map((n) => put(g, pid, n));
const toYard = (g, pid, name) => { const u = toHand(g, pid, name); g.act(pid, { type: 'move', uid: u, to: 'graveyard' }); return zone(g, pid, 'graveyard').at(-1); };
const kill = (g, pid, uid) => { g.act(pid, { type: 'move', uid, to: 'graveyard' }); settle(g); };
const activate = (g, pid, uid, text, extra = {}) => { const ab = abilities(g, pid, uid); const i = ab.findIndex((x) => x.text.includes(text)); assert.ok(i >= 0, `${text} is an ability`); g.act(pid, { type: 'activate', uid, index: ab[i].index, ...extra }); settle(g); };
const toCombat = (g, p) => { g.act(p.id, { type: 'nextStep', to: 'attackers' }); settle(g); };
const attack = (g, p, uids, target) => { toCombat(g, p); if (g.turn.step !== 'attackers') g.act(p.id, { type: 'nextStep', to: 'attackers' }); for (const u of uids) g.act(p.id, { type: 'attack', uid: u, target }); g.act(p.id, { type: 'declareAttackers' }); settle(g); };
const answer = (g, pid, pickFn) => { const c = choiceOf(g, pid); assert.ok(c, 'a choice is open'); g.act(pid, { type: 'choose', id: c.id, values: pickFn(c.options) }); settle(g); };
const EDGAR = "Edgar, Charmed Groom // Edgar Markov's Coffin";

test('every card in the batch is fully scripted', () => {
  for (const c of CARDS) assert.equal(scriptStatus(db.named(c.name)), 'full', c.name);
});

test('Edgar pumps other Vampires, returns transformed when it dies, and the Coffin makes Vampires until it turns back', () => {
  const { g, a, b } = playing();
  const keeper = put(g, a.id, 'Bloodline Keeper // Lord of Lineage');
  const e = put(g, a.id, EDGAR);
  assert.deepEqual([C(g, keeper).power, C(g, keeper).toughness], [4, 4]); // 3/3 + 1
  kill(g, a.id, e);
  const coffin = g.zones.battlefield.find((u) => named(g, u) === "Edgar Markov's Coffin");
  assert.ok(coffin, 'Edgar came back as the Coffin');
  for (let i = 0; i < 6 && named(g, coffin) !== 'Edgar, Charmed Groom'; i++) { endTurn(g); if (g.turn.active !== a.id) endTurn(g); }
  assert.equal(named(g, coffin), 'Edgar, Charmed Groom');
  assert.equal(tokens(g, 'Vampire').filter((o) => o.controller === a.id && o.token.keywords.includes('lifelink')).length, 3);
  assert.equal(obj(g, coffin).counters.bloodline || 0, 0);
  void b;
});

test('Bloodline Keeper transforms only with five Vampires; Lord of Lineage gives other Vampires +2/+2', () => {
  const { g, a } = playing();
  const k = put(g, a.id, 'Bloodline Keeper // Lord of Lineage');
  lands(g, a.id, 'Swamp', 'Swamp');
  assert.equal(abilities(g, a.id, k).find((x) => x.text.startsWith('{B}')).ok, false);
  activate(g, a.id, k, '{T}: Create');
  for (let i = 0; i < 3; i++) put(g, a.id, 'Voldaren Bloodcaster // Bloodbat Summoner');
  assert.equal(abilities(g, a.id, k).find((x) => x.text.startsWith('{B}')).ok, true);
  activate(g, a.id, k, '{B}: Transform');
  assert.equal(named(g, k), 'Lord of Lineage');
  const vamp = tokens(g, 'Vampire')[0];
  assert.deepEqual([C(g, vamp.uid).power, C(g, vamp.uid).toughness], [4, 4]);
});

test('Voldaren Bloodcaster makes Blood when it or a nontoken creature dies, transforms at five Blood, and the Summoner animates one', () => {
  const { g, a } = playing();
  const v = put(g, a.id, 'Voldaren Bloodcaster // Bloodbat Summoner');
  for (let i = 0; i < 5; i++) kill(g, a.id, put(g, a.id, 'Grizzly Bears'));
  assert.equal(tokens(g, 'Blood').length, 5);
  assert.equal(named(g, v), 'Bloodbat Summoner');
  endTurn(g); endTurn(g); // a's next turn: beginning of combat
  toCombat(g, a);
  const c = choiceOf(g, a.id);
  if (c) answer(g, a.id, (opts) => [opts[0].value]);
  const bats = tokens(g, 'Blood').filter((o) => C(g, o.uid).creature);
  assert.equal(bats.length, 1);
  assert.ok(C(g, bats[0].uid).keywords.has('flying') && C(g, bats[0].uid).keywords.has('haste'));
  assert.match(C(g, bats[0].uid).type, /Bat/);
});

test('Shadowspear: for {1}, permanents your opponents control lose indestructible until end of turn', () => {
  const { g, a, b } = playing();
  const etali = put(g, b.id, 'Etali, Primal Conqueror // Etali, Primal Sickness');
  g.act(b.id, { type: 'transform', uid: etali });
  assert.ok(C(g, etali).keywords.has('indestructible'));
  while (g.turn.active !== a.id) endTurn(g);
  const s = put(g, a.id, 'Shadowspear');
  lands(g, a.id, 'Mountain');
  activate(g, a.id, s, '{1}: Permanents');
  assert.ok(!C(g, etali).keywords.has('indestructible'));
  endTurn(g);
  assert.ok(C(g, etali).keywords.has('indestructible'));
});

test('a two-faced card has only its own face’s keywords: Etali’s front has trample but not indestructible', () => {
  const { g, a } = playing();
  const e = put(g, a.id, 'Etali, Primal Conqueror // Etali, Primal Sickness');
  assert.ok(C(g, e).keywords.has('trample'));
  assert.ok(!C(g, e).keywords.has('indestructible'));
});

test('Purphoros is not a creature until your devotion to red is five', () => {
  const { g, a } = playing();
  const p = put(g, a.id, 'Purphoros, God of the Forge');
  assert.equal(C(g, p).creature, false);
  assert.ok(!/Creature/.test(C(g, p).type));
  put(g, a.id, 'Goblin Rabblemaster'); // {2}{R}: devotion 2
  put(g, a.id, 'Etali, Primal Conqueror // Etali, Primal Sickness'); // {5}{R}{R}: 4
  assert.equal(C(g, p).creature, false);
  put(g, a.id, 'Mogg War Marshal'); // {1}{R}: 5
  assert.equal(C(g, p).creature, true);
  assert.deepEqual([C(g, p).power, C(g, p).toughness], [6, 5]);
});

test('Prossh makes a Kobold for each mana spent to cast it', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Swamp', 'Mountain', 'Forest', 'Forest', 'Mountain', 'Swamp');
  T.cast(g, a.id, 'Prossh, Skyraider of Kher');
  settle(g);
  assert.equal(tokens(g, 'Kobolds of Kher Keep').length, 6);
});

test('Hydroid Krasis gains half X life and draws half X cards, rounded down, and enters with X counters', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest', 'Island', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  const life = a.life;
  const hand = zone(g, a.id, 'hand').length;
  T.cast(g, a.id, 'Hydroid Krasis', { x: 5 });
  settle(g);
  assert.equal(a.life, life + 2);
  assert.equal(zone(g, a.id, 'hand').length, hand + 2); // the Krasis came from the library
  const k = g.zones.battlefield.find((u) => named(g, u) === 'Hydroid Krasis');
  assert.equal(obj(g, k).counters['+1/+1'], 5);
});

test('Field of the Dead makes a Zombie once you control seven lands with different names', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Plains', 'Island', 'Swamp', 'Mountain', 'Forest');
  settle(g);
  put(g, a.id, 'Den of the Bugbear'); settle(g); // six names
  assert.equal(tokens(g, 'Zombie').length, 0);
  put(g, a.id, 'Field of the Dead'); settle(g); // seven
  assert.equal(tokens(g, 'Zombie').length, 1);
  put(g, a.id, 'Forest'); settle(g); // another land enters, still seven names
  assert.equal(tokens(g, 'Zombie').length, 2);
});

test('Dryad of the Ilysian Grove: your lands are every basic land type and tap for any colour', () => {
  const { g, a } = playing();
  const f = put(g, a.id, 'Forest');
  put(g, a.id, 'Dryad of the Ilysian Grove');
  for (const t of ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']) assert.match(C(g, f).type, new RegExp(t));
  g.act(a.id, { type: 'tap', uid: f, mana: 'U' });
  assert.equal(a.manaPool.U, 1);
});

test('Goblin Rabblemaster: other Goblins attack each combat, a hasty Goblin each combat, +1/+0 per other attacking Goblin', () => {
  const { g, a, b } = playing();
  const r = put(g, a.id, 'Goblin Rabblemaster');
  const m = put(g, a.id, 'Mogg War Marshal');
  settle(g);
  assert.ok(C(g, m).keywords.has('attacksEachCombat'));
  assert.ok(!C(g, r).keywords.has('attacksEachCombat'));
  toCombat(g, a);
  const gob = tokens(g, 'Goblin').filter((o) => o.token.keywords.includes('haste'));
  assert.equal(gob.length, 1);
  attack(g, a, [r, m, gob[0].uid], b.id);
  assert.equal(C(g, r).power, 2 + 2); // two other attacking Goblins
});

test('Den of the Bugbear becomes a 3/2 Goblin and makes an attacking Goblin when it attacks', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  const d = put(g, a.id, 'Den of the Bugbear');
  obj(g, d).tapped = false;
  activate(g, a.id, d, '{3}{R}');
  assert.equal(C(g, d).creature, true);
  assert.deepEqual([C(g, d).power, C(g, d).toughness], [3, 2]);
  attack(g, a, [d], b.id);
  const gob = tokens(g, 'Goblin');
  assert.equal(gob.length, 1);
  assert.ok(gob[0].tapped && gob[0].attacking);
});

test('Etali exiles from each library to a nonland card its controller may cast free; its back face poisons', () => {
  const { g, a, b } = playing();
  const e = put(g, a.id, 'Etali, Primal Conqueror // Etali, Primal Sickness');
  settle(g);
  const free = (g.zones.exile || []).map((u) => obj(g, u)).filter((o) => o.playableBy?.free && o.playableBy.pid === a.id);
  assert.equal(free.length, 2);
  assert.ok(free.every((o) => !/Land/.test(g.card(o.card).type)));
  g.act(a.id, { type: 'transform', uid: e });
  obj(g, e).summoningSick = false;
  attack(g, a, [e], b.id);
  g.act(b.id, { type: 'declareBlockers' }); settle(g);
  for (let i = 0; i < 6 && g.turn.step !== 'main2'; i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(g); }
  assert.equal(b.poison, 11); // an 11/11
});

test('morph: cast face down for {3} as a hidden 2/2, then turned face up for its morph cost', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Forest');
  const u = toHand(g, a.id, 'Grim Haruspex');
  g.act(a.id, { type: 'cast', uid: u, alt: 'morph' });
  settle(g);
  const fd = g.zones.battlefield.find((x) => obj(g, x).faceDown);
  assert.ok(fd, 'a face-down creature');
  assert.deepEqual([C(g, fd).power, C(g, fd).toughness], [2, 2]);
  const view = g.stateFor(b.id); // b's own hand may hold a copy, so look at the object and the log only
  assert.ok(view.objects[fd], 'b sees a face-down object');
  assert.ok(!JSON.stringify([view.objects[fd], view.log]).includes('Grim Haruspex'), 'the opponent can’t see what it is');
  put(g, a.id, 'Swamp'); // fresh {B} for the morph cost
  activate(g, a.id, fd, 'Turn it face up');
  assert.equal(obj(g, fd).faceDown, false);
  assert.equal(named(g, fd), 'Grim Haruspex');
  assert.equal(g.zones.stack.length, 0);
});

test('escape: cast from the graveyard, exiling four other cards, and it escapes with two +1/+1 counters', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Mountain', 'Forest');
  const w = toYard(g, a.id, 'Woe Strider');
  for (let i = 0; i < 3; i++) toYard(g, a.id, 'Grizzly Bears');
  throwsGame(() => g.act(a.id, { type: 'cast', uid: w }), /Escape/);
  toYard(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'cast', uid: w });
  settle(g);
  const s = g.zones.battlefield.find((u) => named(g, u) === 'Woe Strider');
  assert.equal(obj(g, s).counters['+1/+1'], 2);
  assert.equal(zone(g, a.id, 'graveyard').length, 0);
  assert.equal(tokens(g, 'Goat').length, 1);
});

test('echo: pay it in your next upkeep or sacrifice it (Mogg War Marshal still makes its Goblin)', () => {
  const { g, a } = playing();
  const m = put(g, a.id, 'Mogg War Marshal');
  settle(g);
  assert.equal(tokens(g, 'Goblin').length, 1);
  assert.ok(obj(g, m).echoDue);
  endTurn(g); // b's turn: not due
  assert.ok(g.zones.battlefield.includes(m));
  endTurn(g); // a's upkeep, no mana to pay: sacrificed
  assert.ok(!g.zones.battlefield.includes(m), 'sacrificed');
  assert.equal(tokens(g, 'Goblin').length, 2, 'its dies trigger made a Goblin');
});

test('echo, paid: it stays and echo is no longer due', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Mountain', 'Mountain');
  const m = put(g, a.id, 'Mogg War Marshal');
  settle(g);
  endTurn(g); g.act(g.turn.active, { type: 'nextStep', to: 'end' }); settle(g); endTurnH(g, g.turn.active);
  for (let i = 0; i < 6 && !choiceOf(g, a.id); i++) resolveAll(g);
  answer(g, a.id, (opts) => [opts[0].value]);
  assert.ok(g.zones.battlefield.includes(m), 'kept');
  assert.ok(!obj(g, m).echoDue);
});
