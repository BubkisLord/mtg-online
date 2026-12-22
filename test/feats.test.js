// The one-game feats (server/game/feats.js): each marked for the player who did it, when they did it, and not otherwise.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { Game } from '../server/game/engine.js';
import { finishFeats, noteBoard, outReason } from '../server/game/feats.js';
import { noteDamage, notePlay, noteLife } from '../server/game/tally.js';
import { outcomesOf } from '../server/profiles-store.js';
import { achievements } from '../public/achievements.js';

const EXTRA = [
  ['Wrath Test', '{W}', 'Sorcery', 'Destroy all creatures.'],
  ['No Test', '{U}', 'Instant', 'Counter target spell.'],
  ['Quake Test', '{R}', 'Sorcery', 'Quake Test deals 2 damage to each player.'],
  ['Blast Test', '{X}{R}', 'Sorcery', 'Blast Test deals X damage to any target.'],
  ['Bolt Test', '{R}', 'Instant', 'Bolt Test deals 3 damage to any target.'],
  ['Drain Test', '{B}', 'Sorcery', 'Each opponent loses 3 life and you gain 3 life.'],
  ['Huge Test', '{G}', 'Creature — Wurm', '', '20/20'],
  ['Walker Test', '{R}', 'Legendary Planeswalker — Test', '+1: Walker Test deals 2 damage to any target.', '3'],
];
const db = dbWith(EXTRA);
const deck = Object.fromEntries([...EXTRA.map(([n]) => [n, 4]), ['Grizzly Bears', 10], ['Island', 6], ['Mountain', 14], ['Swamp', 4], ['Plains', 4]]);
db.named('Huge Test').rarity = 'rare';
const T = table(deck, db), { playing, resolveAll, obj, ref } = T;
// setting up is by hand, which a strict table doesn't allow
const byHand = (f) => (g, ...a) => { const was = g.options.sandbox; g.options.sandbox = true; try { return f(g, ...a); } finally { g.options.sandbox = was; } };
const put = byHand(T.put), toHand = byHand(T.toHand);
const feats = (g, p) => Object.keys(g.tally[p.id]?.feats || {}).sort();
const has = (g, p, id) => feats(g, p).includes(id);
const run = (g, p, name, land, extra = {}) => { put(g, p.id, land); g.act(p.id, { type: 'cast', uid: toHand(g, p.id, name), ...extra }); resolveAll(g); };
const strict = (n) => { const t = playing(n); t.g.options.sandbox = false; return t; };
const seen = (g) => { for (const p of g.players) { noteLife(g, p); p.lastLife = p.life; } };

test('every id the game can mark is an achievement, and the other way round', async () => {
  const fs = await import('node:fs');
  const src = ['feats', 'tally'].map((f) => fs.readFileSync(new URL(`../server/game/${f}.js`, import.meta.url), 'utf8')).join('\n');
  const marked = new Set([...src.matchAll(/(?:mark\([^;]*?|won\()'([a-z-]+)'/g)].map((m) => m[1]));
  const listed = achievements({}).filter((x) => x.kind !== 'career' && x.id !== 'night-shift').map((x) => x.id);
  assert.deepEqual([...marked].sort(), listed.sort());
});

test('finishing blows: paper cut, overkill, tokens, a stolen card; losing life to a drain is none of them', () => {
  const end = (life, hits, sandbox = false) => {
    const { g, a, b } = playing(2);
    g.options.sandbox = sandbox;
    b.life = life + hits.reduce((s, h) => s + h.n, 0); seen(g);
    for (const h of hits) { noteDamage(g, a.id, b.id, h.o || obj(g, put(g, a.id, 'Grizzly Bears')), h.n); b.life -= h.n; }
    g.announceLosses();
    if (sandbox) g.act(b.id, { type: 'concede' });
    assert.equal(g.phase, 'ended');
    return [g, a, b];
  };
  const tok = { zone: 'battlefield', token: { name: 'Goblin' }, owner: 'x' };
  { const [g, a] = end(0, [{ n: 1 }]); assert.ok(has(g, a, 'paper-cut')); assert.ok(!has(g, a, 'token-gesture') && !has(g, a, 'overkill')); }
  { const [g, a] = end(0, [{ n: 1 }], true); assert.ok(has(g, a, 'paper-cut'), 'clicking Concede once the table says you lost is still being beaten'); }
  { const [g, a] = end(-20, [{ n: 25 }]); assert.ok(has(g, a, 'overkill') && !has(g, a, 'paper-cut')); }
  { const [g, a] = end(0, [{ n: 1, o: tok }, { n: 1, o: tok }]); assert.ok(has(g, a, 'token-gesture') && !has(g, a, 'paper-cut')); }
  { const [g, a] = end(0, [{ n: 1, o: tok }, { n: 1 }]); assert.ok(!has(g, a, 'token-gesture')); }
  { const [g, a, b] = playingStolen(); assert.ok(has(g, a, 'stolen-thunder')); assert.ok(!has(g, b, 'own-goal')); }
  const { g, a, b } = strict(2);
  b.life = 4; run(g, a, 'Bolt Test', 'Mountain', { targets: [b.id] }); // 1 left
  run(g, a, 'Drain Test', 'Swamp');
  assert.equal(g.phase, 'ended');
  assert.ok(!has(g, a, 'paper-cut') && !has(g, a, 'overkill'));
});
function playingStolen() {
  const { g, a, b } = strict(2);
  const bear = put(g, b.id, 'Grizzly Bears'); obj(g, bear).controller = a.id;
  b.life = 2; seen(g); noteDamage(g, a.id, b.id, obj(g, bear), 2); b.life = 0; g.announceLosses();
  return [g, a, b];
}

test('your own Quake: an own goal, or a draw when it takes everyone', () => {
  { const { g, a, b } = strict(2); a.life = 2; run(g, a, 'Quake Test', 'Mountain'); assert.equal(g.winner, b.id); assert.ok(has(g, a, 'own-goal')); assert.ok(!has(g, b, 'own-goal') && !has(g, b, 'paper-cut')); }
  { const { g, a, b } = strict(2); put(g, a.id, 'Island'); a.life = b.life = 2; run(g, a, 'Quake Test', 'Mountain'); assert.equal(g.winner, null); assert.ok(has(g, a, 'everybody-loses') && has(g, b, 'everybody-loses')); }
});

test('two players out in one turn; on different turns it is not a double kill', () => {
  const { g, a, b, c } = strict(3); b.life = c.life = 2; run(g, a, 'Quake Test', 'Mountain');
  assert.equal(g.winner, a.id); assert.ok(has(g, a, 'double-kill'));
  const t = strict(3); t.b.life = 2;
  run(t.g, t.a, 'Quake Test', 'Mountain'); t.g.turn.number++; t.c.life = 2; run(t.g, t.a, 'Quake Test', 'Mountain');
  assert.equal(t.g.winner, t.a.id); assert.ok(!has(t.g, t.a, 'double-kill'));
});

test('spells: a countered counterspell, X at 10, ten in a turn, eight removed by one card', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Mountain'); put(g, b.id, 'Island'); put(g, a.id, 'Island');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Bolt Test'), targets: [b.id] });
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'No Test'), targets: [g.zones.stack.at(-1)] });
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'No Test'), targets: [g.zones.stack.at(-1)] });
  resolveAll(g);
  assert.ok(has(g, a, 'no-you') && !has(g, b, 'no-you'));
  const spell = { card: ref('Blast Test'), zone: 'stack', controller: a.id };
  notePlay(g, a.id, { ...spell, x: 9 }); assert.ok(!has(g, a, 'to-the-moon'));
  notePlay(g, a.id, { ...spell, x: 10 }); assert.ok(has(g, a, 'to-the-moon'));
  for (let i = 0; i < 5; i++) notePlay(g, a.id, spell);
  g.turn.number++;
  for (let i = 0; i < 9; i++) notePlay(g, a.id, spell);
  assert.ok(!has(g, a, 'storm-warning'), 'nine on this turn');
  notePlay(g, a.id, spell); assert.ok(has(g, a, 'storm-warning'));
  for (const [n, want] of [[7, false], [8, true]]) {
    const t = playing(2); for (let i = 0; i < n; i++) put(t.g, t.b.id, 'Grizzly Bears');
    run(t.g, t.a, 'Wrath Test', 'Plains'); assert.equal(has(t.g, t.a, 'clean-sweep'), want, `${n} creatures`);
  }
});

test('boards worth seeing, and just short of it', () => {
  const { g, a, b } = playing(2);
  for (let i = 0; i < 7; i++) put(g, a.id, 'Grizzly Bears');
  for (let i = 0; i < 2; i++) put(g, a.id, 'Walker Test');
  for (let i = 0; i < 3; i++) obj(g, put(g, b.id, 'Mountain')).controller = a.id;
  noteBoard(g); assert.deepEqual(feats(g, a), []);
  put(g, a.id, 'Grizzly Bears'); put(g, a.id, 'Walker Test'); put(g, a.id, 'Huge Test');
  obj(g, put(g, b.id, 'Mountain')).controller = a.id;
  while (g.zones.byPlayer[a.id].hand.length < 15) g.act(a.id, { type: 'draw', n: 1 });
  noteBoard(g); assert.deepEqual(feats(g, a), ['absolute-unit', 'family-reunion', 'grand-heist', 'hoarder', 'war-council']);
  for (let i = 0; i < 8; i++) for (const u of g.zones.battlefield.filter((x) => obj(g, x).controller === a.id && obj(g, x).card === ref('Grizzly Bears')).slice(0, 3)) { const o = { ...obj(g, u), uid: `t${i}${u}` }; g.objects.set(o.uid, o); g.zones.battlefield.push(o.uid); }
  noteBoard(g); assert.ok(has(g, a, 'the-horde')); assert.deepEqual(feats(g, b), []);
});

test('how it was won: nothing for a concession; each condition alone', () => {
  const win = (set = () => {}, how = 'life') => { const t = playing(2); t.g.tally = {}; for (const p of t.g.players) p.lastLife = p.life; t.b.lost = true; t.b.lossReason = how; set(t); finishFeats(t.g, t.a.id); return feats(t.g, t.a); };
  assert.deepEqual(win(() => {}, 'concede'), []);
  assert.deepEqual(win(() => {}, 'left'), []);
  const plain = ({ g, a }) => { put(g, a.id, 'Grizzly Bears'); g.tally[a.id] = { cards: {}, colours: {}, lands: 9, attacks: 2, hurt: true, low: 9 }; };
  const only = (id, more, how) => assert.deepEqual(win((t) => { plain(t); more(t); }, how), id ? [id] : []);
  only(null, () => {});
  only('pacifist', ({ g, a }) => { g.tally[a.id].attacks = 0; });
  only('not-a-scratch', ({ g, a }) => { g.tally[a.id].hurt = false; });
  only('back-from-the-dead', ({ g, a }) => { g.tally[a.id].low = 3; });
  only(null, ({ g, a }) => { g.tally[a.id].low = 3; a.life = 19; });
  only('glass-half-full', ({ a }) => { a.mulligans = 2; });
  only('shoestring', ({ g, a }) => { g.tally[a.id].lands = 3; });
  only('full-spectrum', ({ g, a }) => { g.tally[a.id].colours = { W: 1, U: 1, B: 1, R: 1, G: 1 }; });
  only('nothing-left', ({ g, a }) => { g.zones.byPlayer[a.id].library = []; });
  only('groundhog-day', ({ g, a }) => { g.tally[a.id].cards = { x: { card: ref('Bolt Test'), played: 5 }, y: { card: ref('Mountain'), played: 9 } }; });
  only(null, ({ g, a }) => { g.tally[a.id].cards = { y: { card: ref('Mountain'), played: 9 } }; });
  assert.ok(win(({ g, a }) => { plain({ g, a }); for (const u of [...g.zones.battlefield]) if (obj(g, u).controller === a.id) g.act(a.id, { type: 'move', uid: u, to: 'graveyard' }); }).includes('empty-stage'));
});

test('three Hard bots; a deck of commons, of single cards, of no creatures', () => {
  const t = playing(4);
  t.g.players.slice(1).forEach((p, i) => Object.assign(p, { bot: true, lost: true, lossReason: 'life', botLevel: 'hard' }));
  finishFeats(t.g, t.a.id); assert.ok(has(t.g, t.a, 'machine-breaker'));
  const with60 = (names) => {
    const { g, a, b } = playing(2);
    const mine = [...g.objects.values()].filter((o) => o.owner === a.id);
    mine.forEach((o, i) => { o.card = ref(names[i] || 'Mountain'); });
    b.lost = true; b.lossReason = 'life'; finishFeats(g, a.id);
    return ['highlander', 'nobody-home', 'peasants-revolt'].filter((id) => has(g, a, id));
  };
  const rarity = (r, test = () => true) => db.cards.filter((c) => r.includes(c.rarity) && /^(Instant|Sorcery)/.test(c.type) && !c.token && test(c)).map((c) => c.name);
  const cheap = rarity(['common', 'uncommon']), dear = rarity(['rare', 'mythic']);
  assert.deepEqual(with60(cheap.slice(0, 5)), ['highlander', 'nobody-home', 'peasants-revolt']);
  assert.deepEqual(with60([cheap[0], cheap[0]]), ['nobody-home', 'peasants-revolt']);
  assert.deepEqual(with60([cheap[0], dear[0]]), ['highlander', 'nobody-home']);
  assert.ok(!with60(['Grizzly Bears']).includes('nobody-home'));
});

test('a real attack ends Pacifist and real damage ends Not a Scratch; they survive a save, and stay off the results', () => {
  const { g, a, b } = strict(2);
  const bear = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'nextStep', to: 'attackers' }); g.act(a.id, { type: 'attack', uid: bear, target: b.id }); g.act(a.id, { type: 'declareAttackers' });
  assert.equal(g.tally[a.id].attacks, 1);
  const { g: g2, a: a2, b: b2 } = strict(2);
  run(g2, a2, 'Quake Test', 'Mountain');
  assert.ok(g2.tally[a2.id].hurt && g2.tally[a2.id].low === a2.life);
  const g3 = Game.fromJSON(JSON.parse(JSON.stringify(g2)), { db });
  assert.ok(g3.tally[a2.id].hurt);
  b2.life = 2; run(g2, a2, 'Quake Test', 'Mountain');
  assert.ok(has(g2, a2, 'pacifist') && !has(g2, a2, 'not-a-scratch'));
  assert.equal(g2.results.totals[a2.id].feats, undefined);
  assert.ok(outcomesOf(g2).find((o) => o.pid === a2.id).tally.feats.pacifist);
  assert.equal(outReason({ lossReason: 'concede', lossHint: 'poison' }), 'poison');
});
