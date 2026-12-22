// Mana: cost parsing, mana abilities, auto-pay, and the rule that a spell is cast only if it is paid for.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, GameError } from '../server/game/engine.js';
import { parseCost, parseManaAbilities, solve, costText } from '../server/game/mana.js';
import { fixtureDb, deckOf, endTurn } from './helpers.js';

const db = fixtureDb();
const ref = (name) => db.named(name).id;
const DECK = { Mountain: 10, Forest: 10, Island: 10, 'Lightning Bolt': 10, 'Llanowar Elves': 10, Counterspell: 5, 'Fire // Ice': 5 };

function playing({ mode = '1v1', commander = null, decks = [DECK, DECK] } = {}) {
  const g = new Game('TEST', { db });
  g.setOption('mode', mode);
  const byPid = {};
  decks.forEach((counts, i) => {
    const p = g.addPlayer(`P${i}`, { account: `p${i}` });
    const d = deckOf(db, `deck-${i}`, counts, { commander });
    g.chooseDeck(p.id, d); g.setReady(p.id, true);
    byPid[p.id] = d;
  });
  g.start(byPid);
  for (const p of g.players) if (!p.kept) g.act(p.id, { type: 'keep' });
  return { g, a: g.players[0], b: g.players[1] };
}
const zone = (g, pid, z) => g.zones.byPlayer[pid][z];
const obj = (g, uid) => g.objects.get(uid);
const throwsGame = (fn, re) => assert.throws(fn, (e) => e instanceof GameError && (!re || re.test(e.message)));
// A card by name into my hand (fetched from the library the sandbox way if needed): its uid.
function toHand(g, pid, name) {
  const has = zone(g, pid, 'hand').find((u) => obj(g, u).card === ref(name));
  if (has) return has;
  const lib = zone(g, pid, 'library');
  g.act(pid, { type: 'peek', n: lib.length });
  g.act(pid, { type: 'peekDone', hand: [lib.find((u) => obj(g, u).card === ref(name))] });
  return zone(g, pid, 'hand').at(-1);
}
// Lands onto my battlefield, untapped: their uids.
const lands = (g, pid, ...names) => names.map((n) => { g.act(pid, { type: 'move', uid: toHand(g, pid, n), to: 'battlefield', free: true }); return g.zones.battlefield.at(-1); });
const emptyPool = (p) => { for (const k of Object.keys(p.manaPool)) p.manaPool[k] = 0; };

test('costs: generic, coloured, hybrid, twobrid, Phyrexian, snow and X', () => {
  const c = parseCost('{X}{2}{W}{W/U}{2/B}{G/P}{S}{C}');
  assert.equal(c.generic, 2); assert.equal(c.x, 1);
  assert.deepEqual(c.pips.map((p) => [p.kind, p.colors.join('')]), [['mana', 'W'], ['mana', 'WU'], ['twobrid', 'B'], ['phyrexian', 'G'], ['snow', ''], ['mana', 'C']]);
  assert.equal(costText(parseCost('{1}{R}'), 0, 4), '{5}{R}');
  assert.equal(costText(parseCost('{X}{R}'), 3), '{3}{R}');
  assert.equal(costText(parseCost('')), '{0}');
});

test('mana abilities: plain {T}: Add lines, choices, any colour, extra text; other costs stay manual', () => {
  assert.deepEqual(parseManaAbilities('({T}: Add {G}.)'), [{ choices: [['G']], extra: '' }]);
  assert.deepEqual(parseManaAbilities('{T}: Add {C}{C}.')[0].choices, [['C', 'C']]);
  assert.deepEqual(parseManaAbilities('{T}: Add {W}, {U}, or {B}.')[0].choices, [['W'], ['U'], ['B']]);
  assert.equal(parseManaAbilities('{T}: Add one mana of any color.')[0].choices.length, 5);
  const pain = parseManaAbilities('{T}: Add {C}.\n{T}: Add {R} or {W}. This land deals 1 damage to you.');
  assert.equal(pain[1].extra, 'This land deals 1 damage to you.');
  assert.deepEqual(parseManaAbilities('{T}, Sacrifice Black Lotus: Add three mana of any one color.'), []);
  assert.deepEqual(parseManaAbilities('{1}, {T}: Add {B}{B}.'), []);
});

test('auto-pay leaves options open: pool first, then the source whose colour nothing else wants', () => {
  const src = (uid, ...colors) => ({ uid, name: uid, units: [colors], creature: false, snow: false, extra: '' });
  const sources = [src('forest', 'G'), src('mountain', 'R'), src('dual', 'R', 'G')];
  const pool = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
  // {1} with green wanted elsewhere: the Mountain
  assert.deepEqual(solve(parseCost('{1}'), { pool, sources, demand: { G: 2 } }).tap.map((t) => t.uid), ['mountain']);
  // {R}{G}: the basics, not the dual
  assert.deepEqual(solve(parseCost('{R}{G}'), { pool, sources }).tap.map((t) => t.uid).sort(), ['forest', 'mountain']);
  // {R}{R}{G}: needs the dual for an R
  assert.ok(solve(parseCost('{R}{R}{G}'), { pool, sources }));
  assert.equal(solve(parseCost('{R}{R}{R}'), { pool, sources }), null);
  // floating mana is used before anything is tapped
  const r = solve(parseCost('{1}'), { pool: { ...pool, U: 1 }, sources });
  assert.deepEqual([r.tap, r.fromPool], [[], { U: 1 }]);
  // Phyrexian: mana if possible, else 2 life (only with the life to pay)
  assert.equal(solve(parseCost('{B/P}'), { pool, sources, life: 20 }).life, 2);
  assert.equal(solve(parseCost('{B/P}'), { pool, sources, life: 1 }), null);
  assert.equal(solve(parseCost('{R/P}'), { pool, sources, life: 20 }).life, 0);
  // twobrid {2/W}: two generic instead of W
  assert.equal(solve(parseCost('{2/W}'), { pool, sources }).tap.length, 2);
  // snow needs a snow source
  assert.equal(solve(parseCost('{S}'), { pool, sources }), null);
  assert.ok(solve(parseCost('{S}'), { pool, sources: [{ ...src('snowy', 'G'), snow: true }] }));
  // Sol Ring for {1}: the other {C} floats
  assert.deepEqual(solve(parseCost('{1}'), { pool, sources: [{ uid: 'ring', name: 'Sol Ring', units: [['C'], ['C']], creature: false, snow: false, extra: '' }] }).float, { C: 1 });
});

test('a spell is cast only when it can be paid for: no lands, no Lightning Bolt', () => {
  const { g, a } = playing();
  const bolt = toHand(g, a.id, 'Lightning Bolt');
  throwsGame(() => g.act(a.id, { type: 'cast', targets: [g.players.find((x) => x.id !== a.id).id], uid: bolt }), /Not enough mana to cast Lightning Bolt \(\{R\}\)/);
  assert.equal(obj(g, bolt).zone, 'hand');
  // and a plain move doesn't get round it
  throwsGame(() => g.act(a.id, { type: 'move', uid: bolt, to: 'stack' }), /Cast Lightning Bolt to pay for it/);
  throwsGame(() => g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Llanowar Elves'), to: 'battlefield' }), /Cast/);
  throwsGame(() => g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Mountain') }), /Lands are played/);
});

test('casting taps the right land and puts the spell on the stack', () => {
  const { g, a } = playing();
  const [forest, mountain] = lands(g, a.id, 'Forest', 'Mountain');
  toHand(g, a.id, 'Llanowar Elves'); // green is wanted: keep the Forest
  const bolt = toHand(g, a.id, 'Lightning Bolt');
  g.act(a.id, { type: 'cast', uid: bolt, targets: [g.players.find((x) => x.id !== a.id).id] });
  assert.equal(obj(g, mountain).tapped, true);
  assert.equal(obj(g, forest).tapped, false);
  assert.equal(obj(g, g.zones.stack.at(-1)).card, ref('Lightning Bolt'));
  assert.match(g.events.findLast((e) => e.type === 'cast').text, /P\d cast Lightning Bolt targeting P\d: paid \{R\} \(tapped Mountain\)\./);
  // the next Bolt has nothing left to pay with
  throwsGame(() => g.act(a.id, { type: 'cast', targets: [g.players.find((x) => x.id !== a.id).id], uid: toHand(g, a.id, 'Lightning Bolt') }), /Not enough mana/);
  // the wrong colours don't pay for Counterspell
  throwsGame(() => g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Counterspell') }), /\{U\}\{U\}/);
});

test('a permanent spell may go straight onto the battlefield, paid; an instant may not', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest', 'Mountain');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Llanowar Elves'), to: 'battlefield' });
  assert.equal(obj(g, g.zones.battlefield.at(-1)).card, ref('Llanowar Elves'));
  throwsGame(() => g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Lightning Bolt'), to: 'battlefield' }), /permanent/);
});

test('tapping a land adds its mana; untapping in the same step takes it back; casting spends the pool first', () => {
  const { g, a } = playing();
  const [mountain, forest] = lands(g, a.id, 'Mountain', 'Forest');
  g.act(a.id, { type: 'tap', uid: mountain });
  assert.equal(a.manaPool.R, 1);
  assert.match(g.events.at(-1).text, /tapped Mountain for \{R\}\./);
  g.act(a.id, { type: 'tap', uid: mountain });
  assert.equal(a.manaPool.R, 0, 'a misclick gives nothing for free');
  g.act(a.id, { type: 'tap', uid: mountain });
  g.act(a.id, { type: 'cast', targets: [g.players.find((x) => x.id !== a.id).id], uid: toHand(g, a.id, 'Lightning Bolt') });
  assert.equal(a.manaPool.R, 0);
  assert.equal(obj(g, forest).tapped, false);
  assert.match(g.events.findLast((e) => e.type === 'cast').text, /\{R\} from the pool/);
  // `mana: false` taps without mana (an effect tapped it)
  g.act(a.id, { type: 'tap', uid: forest, mana: false });
  assert.equal(a.manaPool.G, 0);
});

test('a creature with summoning sickness is not a mana source; next turn it is', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Llanowar Elves'), to: 'battlefield' });
  emptyPool(a);
  endTurn(g, a.id);
  endTurn(g, b.id);
  // turn 3: Forest + Elves = {G}{G}, enough for nothing red but two green pips' worth of generic
  const fire = toHand(g, a.id, 'Fire // Ice'); // (Fire: 2 damage divided among one or two targets)
  throwsGame(() => g.act(a.id, { type: 'cast', uid: fire, targets: [b.id] }), /\{1\}\{R\}/);
  const s = g.stateFor(a.id).mana;
  assert.equal(Object.keys(s.sources).length, 2);
  assert.ok(Object.values(s.sources).some((x) => x.creature));
});

test('split cards: each half has its own cost', () => {
  const { g, a } = playing();
  const [island] = lands(g, a.id, 'Island', 'Forest');
  const fire = toHand(g, a.id, 'Fire // Ice');
  throwsGame(() => g.act(a.id, { type: 'cast', uid: fire, face: 0, targets: [g.players.find((x) => x.id !== a.id).id] }), /Not enough mana to cast Fire \(\{1\}\{R\}\)/);
  const view = g.stateFor(a.id).mana.castable[fire];
  assert.deepEqual(view.map((f) => [f.name, f.ok]), [['Fire', false], ['Ice', true]]);
  g.act(a.id, { type: 'cast', uid: fire, face: 1, targets: [island] }); // Ice is scripted: tap target permanent
  assert.match(g.events.findLast((e) => e.type === 'cast').text, /cast Ice/);
});

test('manual payment uses only the sources picked', () => {
  const { g, a } = playing();
  const [m1, m2] = lands(g, a.id, 'Mountain', 'Mountain');
  const bolt = toHand(g, a.id, 'Lightning Bolt');
  g.act(a.id, { type: 'cast', uid: bolt, pay: [m2], targets: [g.players.find((x) => x.id !== a.id).id] });
  assert.deepEqual([obj(g, m1).tapped, obj(g, m2).tapped], [false, true]);
  const [forest] = lands(g, a.id, 'Forest');
  throwsGame(() => g.act(a.id, { type: 'cast', targets: [g.players.find((x) => x.id !== a.id).id], uid: toHand(g, a.id, 'Lightning Bolt'), pay: [forest] }), /from the sources you picked/);
  throwsGame(() => g.act(a.id, { type: 'cast', targets: [g.players.find((x) => x.id !== a.id).id], uid: toHand(g, a.id, 'Lightning Bolt'), pay: [m2] }), /untapped mana sources/);
});

test('a free move is allowed for effects, and the log says so', () => {
  const { g, a } = playing();
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Lightning Bolt'), to: 'stack', free: true });
  assert.match(g.events.at(-1).text, /put Lightning Bolt on the stack without paying its mana cost/);
});

test('commander: the tax is added to the cost; casting is what raises it', () => {
  const big = { Forest: 99 };
  const { g, a } = playing({ mode: 'commander', decks: [big, big], commander: "Atraxa, Praetors' Voice" });
  const cmd = () => zone(g, a.id, 'command')[0];
  throwsGame(() => g.act(a.id, { type: 'cast', uid: cmd() }), /\{G\}\{W\}\{U\}\{B\}/);
  for (const c of 'GWUB') g.act(a.id, { type: 'mana', color: c, delta: 1 });
  g.act(a.id, { type: 'cast', uid: cmd() });
  assert.equal(a.commanderCasts, 1);
  g.act(a.id, { type: 'move', uid: g.zones.stack.at(-1), to: 'command' });
  for (const c of 'GWUB') g.act(a.id, { type: 'mana', color: c, delta: 1 });
  assert.equal(g.stateFor(a.id).mana.castable[cmd()][0].cost, '{2}{G}{W}{U}{B}');
  throwsGame(() => g.act(a.id, { type: 'cast', uid: cmd() }), /\{2\}\{G\}\{W\}\{U\}\{B\}/);
  lands(g, a.id, 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: cmd() });
  assert.equal(a.commanderCasts, 2);
});

test('what I can cast is sent to me only', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain');
  const bolt = toHand(g, a.id, 'Lightning Bolt');
  assert.equal(g.stateFor(a.id).mana.castable[bolt][0].ok, true);
  assert.equal(g.stateFor(b.id).mana.castable[bolt], undefined);
  assert.equal(g.stateFor(null, { spectator: true }).mana, null);
});
