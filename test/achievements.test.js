import { test } from 'node:test';
import assert from 'node:assert/strict';
import { achievements, earned, isBasic } from '../public/achievements.js';
import { blankStats, applyStats } from '../server/stats.js';
import { colourVerdict, rankCards } from '../public/stats-parts.js';

const card = (o) => ({ card: 'x', played: 0, games: 1, wins: 0, damage: 0, drawn: 0, removed: 0, countered: 0, ...o });
const best = (k, n) => ({ stats: { best: { [k]: { n } } } });
const wins = (n) => ({ games: n, wins: n });
// For each achievement: a record just short of it, and one that has it
const CASES = {
  'first-blood': [{ wins: 0 }, { wins: 1 }],
  'ten-down': [{ wins: 9 }, { wins: 10 }],
  'fifty-up': [{ wins: 49 }, { wins: 50 }],
  regular: [{ games: 24 }, { games: 25 }],
  veteran: [{ games: 99 }, { games: 100 }],
  'game-night': [{ stats: { days: { a: { games: 4 }, b: { games: 4 } } } }, { stats: { days: { a: { games: 5 } } } }],
  'hot-hand': [{ stats: { streak: { best: 2 } } }, { stats: { streak: { best: 3 } } }],
  unstoppable: [{ stats: { streak: { best: 6 } } }, { stats: { streak: { best: 7 } } }],
  'bounce-back': [{ stats: { streak: { now: -5, worst: -5, best: 2 } } }, { stats: { streak: { now: 1, worst: -5, best: 2 } } }],
  'by-a-thread': [best('close', 2), best('close', 1)],
  blitz: [best('quick', 9), best('quick', 8)],
  marathon: [best('long', 29), best('long', 30)],
  'big-swing': [best('hit', 9), best('hit', 10)],
  colossal: [best('hit', 19), best('hit', 20)],
  'wrecking-ball': [best('damage', 59), best('damage', 60)],
  'high-life': [best('life', 59), best('life', 60)],
  no: [{ stats: { countersWon: 9 } }, { stats: { countersWon: 10 } }],
  'absolutely-not': [{ stats: { countersWon: 49 } }, { stats: { countersWon: 50 } }],
  'chain-reaction': [best('spells', 19), best('spells', 20)],
  spellslinger: [{ stats: { spells: 499 } }, { stats: { spells: 500 } }],
  'card-shark': [best('drawn', 24), best('drawn', 25)],
  'old-faithful': [{ stats: { cards: { Forest: card({ played: 90 }), Bolt: card({ played: 49 }) } } }, { stats: { cards: { Bolt: card({ played: 50 }) } } }],
  'clean-up': [{ stats: { cards: { Bolt: card({ removed: 24 }) } } }, { stats: { cards: { Bolt: card({ removed: 25 }) } } }],
  'all-five': [{ stats: { colours: { W: 20, U: 20, B: 20, R: 20, G: 19, C: 90 } } }, { stats: { colours: { W: 20, U: 20, B: 20, R: 20, G: 20 } } }],
  toxic: [{ stats: { ends: { won: { life: 5 } } } }, { stats: { ends: { won: { poison: 1 } } } }],
  commanding: [{ stats: { ends: { lost: { commanderDamage: 5 } } } }, { stats: { ends: { won: { commanderDamage: 1 } } } }],
  librarian: [{}, { stats: { ends: { won: { emptyLibrary: 1 } } } }],
  'old-rivals': [{ stats: { vs: { bots: { games: 80 }, ann: { games: 19 } } } }, { stats: { vs: { ann: { games: 20 } } } }],
  toolbox: [{ byDeck: { a: wins(3), b: wins(1), c: wins(1), d: wins(1), e: { games: 4, wins: 0 } } }, { byDeck: { a: wins(3), b: wins(1), c: wins(1), d: wins(1), e: wins(1) } }],
  'every-table': [{ byMode: { '1v1': wins(5), ffa: wins(1) } }, { byMode: { '1v1': wins(1), ffa: wins(1), commander: wins(1) } }],
};
for (const x of achievements({})) if (x.kind !== 'career') CASES[x.id] = [{ stats: { feats: { other: {} } } }, { stats: { feats: { [x.id]: { at: 'x' } } } }];
const get = (prof, id) => achievements(prof).find((x) => x.id === id);

test('a new player has earned nothing, and odd records do not throw', () => {
  for (const prof of [undefined, null, {}, { stats: null }, { stats: {} }, { games: 0, wins: 0, byDeck: {}, byMode: {}, stats: blankStats('2026-01-01') },
    { stats: { cards: { Bolt: {} }, days: { a: {} }, best: { hit: null }, streak: {}, ends: {} }, byDeck: { a: null } }]) assert.deepEqual(earned(prof), []);
});
test('ids and titles are unique and every achievement is complete', () => {
  const all = achievements({});
  for (const k of ['id', 'title']) assert.equal(new Set(all.map((x) => x[k])).size, all.length);
  for (const x of all) { assert.ok(x.text && x.need >= 1, x.id); assert.ok([1, 2, 3].includes(x.tier), x.id); assert.ok(x.kind !== 'secret' || x.hint, x.id); }
  assert.deepEqual(all.map((x) => x.id).sort(), Object.keys(CASES).sort(), 'each one has a case in this test');
});
for (const [id, [short, got]] of Object.entries(CASES)) test(`${id}: earned only when it is reached`, () => {
  assert.equal(get(short, id).done, false);
  assert.ok(get(short, id).at < get(short, id).need);
  assert.equal(get(got, id).done, true);
});
test('progress never passes what is needed', () => {
  const n = 1e6, prof = { games: n, wins: n, stats: { spells: n, countersWon: n, streak: { best: n, now: 1, worst: -n }, best: Object.fromEntries(['hit', 'damage', 'spells', 'drawn', 'life', 'long'].map((k) => [k, { n }])), cards: { Bolt: card({ played: n, removed: n }) }, ends: { won: { poison: n } } } };
  for (const x of achievements(prof)) assert.ok(x.at >= 0 && x.at <= x.need, x.id);
});
test('bounce back stays earned through a later, shorter losing run', () => {
  const prof = {}, play = (won) => applyStats(prof, { won, others: [] }, '2026-01-01T00:00:00Z');
  for (let i = 0; i < 5; i++) play(false);
  assert.equal(get(prof, 'bounce-back').done, false);
  play(true); assert.equal(get(prof, 'bounce-back').done, true);
  play(false); play(false); assert.equal(get(prof, 'bounce-back').done, true);
});
test('a near miss says how close it came, and stops once earned', () => {
  assert.match(get(best('quick', 11), 'blitz').note, /turn 11/);
  assert.equal(get(best('quick', 7), 'blitz').note, null);
});
test('basic lands', () => { assert.ok(isBasic('Forest') && isBasic('Snow-Covered Island')); assert.ok(!isBasic('Steam Vents')); });
test('the card gallery ranks by the chosen number, leaves out basics, and needs 5 games for a win rate', () => {
  const cs = { Forest: card({ played: 99, games: 20, wins: 20 }), Bolt: card({ played: 9, games: 9, wins: 6, damage: 27 }), Bear: card({ played: 12, games: 4, wins: 4 }), Rock: card({ played: 3, games: 5, wins: 1 }) };
  const names = (...a) => rankCards(cs, ...a).map((x) => x.name);
  assert.deepEqual(names('played'), ['Bear', 'Bolt', 'Rock']);
  assert.deepEqual(names('played', true), ['Forest', 'Bear', 'Bolt', 'Rock']);
  assert.deepEqual(names('damage'), ['Bolt']);
  assert.deepEqual(names('rate'), ['Bolt', 'Rock']);
  assert.deepEqual(rankCards(undefined, 'played'), []);
});
test('the colour verdict', () => {
  for (const [c, want] of [[{ U: 50, B: 40, R: 5 }, 'Mostly blue-black'], [{ G: 40, W: 40 }, 'All green-white'], [{ R: 95, G: 5 }, 'Almost all red'], [{ R: 10 }, 'All red'], [{ C: 60, R: 10 }, 'Mostly colourless'],
    [{ W: 20, U: 20, B: 20, R: 20, G: 20 }, 'A bit of everything'], [{ R: 60, G: 15, W: 13, U: 12 }, 'Mostly red, with some green'], [{}, null], [undefined, null]]) assert.equal(colourVerdict(c), want);
});
test('feats are kept the first time only, and Night Shift goes by the host’s clock', () => {
  const prof = {}, o = (feats) => ({ won: false, others: [], deckName: 'D', turns: 9, tally: { cards: {}, colours: {}, feats } });
  const at = (h) => new Date(2026, 11, 22, h, 30).toISOString();
  applyStats(prof, o({ overkill: 7 }), at(20));
  applyStats(prof, o({ overkill: 3, 'no-you': 4 }), at(21));
  assert.deepEqual(prof.stats.feats.overkill, { at: at(20), deck: 'D', turn: 7 });
  assert.deepEqual(earned(prof).map((x) => x.id).sort(), ['no-you', 'overkill']);
  applyStats(prof, o({}), at(5)); assert.equal(get(prof, 'night-shift').done, false);
  applyStats(prof, o({}), at(3)); assert.equal(get(prof, 'night-shift').done, true);
});
