// The M3 check: the three baseline decks (decks/baseline) are fully scripted, so two rules-only
// players (test/driver.js) play whole games with them, every pairing, with nothing left to the table:
// targets chosen, triggers on the stack, choices answered, scry and search carried out by the engine.
import './seed.js';
import { SEED } from './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Game } from '../server/game/engine.js';
import { mulberry } from '../server/game/util.js';
import { fixtureDb, deckOf, oracleFixture, FIXTURES } from './helpers.js';
import { playGame } from './driver.js';
import { parseDeckText } from '../server/decks/text.js';
import { CardDB } from '../server/scryfall/cards.js';
import { buildIndex } from '../server/scryfall/index.js';
import { scriptStatus } from '../server/cards/status.js';

const db = fixtureDb();
const GAMES = Number(process.env.BASELINE_GAMES || 4); // per pairing
const DECKS = Object.fromEntries(fs.readdirSync('decks/baseline').filter((f) => f.endsWith('.txt')).map((f) => {
  const d = parseDeckText(fs.readFileSync(`decks/baseline/${f}`, 'utf8'));
  return [f.replace(/\.txt$/, ''), Object.fromEntries(d.main.map((c) => [c.name, c.qty]))];
}));
const CORE = ['red-aggro', 'wu-control', 'bg-midrange']; // the original three, playable on the fixture card index
const names = CORE;
const PAIRS = names.flatMap((x, i) => names.slice(i + 1).map((y) => [x, y]));

function newGame(a, b) {
  const g = new Game('BASE', { db });
  const byPid = {};
  [a, b].forEach((name, i) => {
    const p = g.addPlayer(`P${i}`, { account: `p${i}` });
    const d = deckOf(db, name, DECKS[name]);
    g.chooseDeck(p.id, d); g.setReady(p.id, true);
    byPid[p.id] = d;
  });
  g.start(byPid);
  return g;
}

test(`baselines: ${GAMES} whole games per pairing, scripted cards only`, () => {
  assert.equal(names.length, 3);
  let state = SEED ^ 0xba5e;
  const rng = () => { const [v, s] = mulberry(state); state = s; return v; };
  const seen = { trigger: 0, dies: 0, choose: 0, games: 0 };
  const cast = new Set();
  for (const [x, y] of PAIRS) {
    for (let i = 0; i < GAMES; i++) {
      const g = newGame(...(i % 2 ? [y, x] : [x, y]));
      playGame(g, { rng, onAction: (p, a) => { if (a.type === 'choose') seen.choose++; if (a.type === 'cast') cast.add(g.cardNameByRef(g.objects.get(g.zones.stack.at(-1))?.card)); } });
      assert.equal(g.phase, 'ended', `${x} v ${y}`);
      const texts = g.events.map((e) => e.text || '');
      assert.deepEqual(texts.filter((t) => /by hand|without paying|without playing|outside (its timing|the usual)/.test(t)), [], `${x} v ${y}, game ${i}`);
      seen.trigger += g.events.filter((e) => e.type === 'trigger').length;
      seen.dies += g.events.filter((e) => e.type === 'dies').length;
      seen.games++;
    }
  }
  console.log(`# baselines: ${JSON.stringify(seen)} · cast: ${[...cast].filter(Boolean).sort().join(', ')}`);
  assert.ok(seen.trigger > 0, 'triggers went on the stack');
  assert.ok(seen.choose > 0, 'choices were answered');
  assert.ok(['Lightning Bolt', 'Shock', 'Searing Spear', 'Skewer the Critics'].some((n) => cast.has(n)), 'burn was aimed and cast');
});

// The other baselines: every card in them is fully scripted, and each plays a whole game against the next one with
// nothing done by hand. On the real card index where there is one (data/, from `npm run scryfall`), else on the
// fixture and test/fixtures/baseline-cards.json, the other cards' real text (Scryfall, 22 Dec 2026).
const index = CardDB.load(process.env.MTG_DATA || 'data');
const real = index.size ? index : new CardDB(buildIndex([...oracleFixture(), ...JSON.parse(fs.readFileSync(path.join(FIXTURES, 'baseline-cards.json'), 'utf8'))]));
const EXTRA = Object.keys(DECKS).filter((n) => !CORE.includes(n));
test('baselines: every card in every baseline deck is fully scripted', () => {
  for (const [deck, counts] of Object.entries(DECKS)) {
    for (const name of Object.keys(counts)) assert.equal(scriptStatus(real.named(name)), 'full', `${deck}: ${name}`);
  }
});
test('baselines: the extra decks each play a whole game', () => {
  let state = SEED ^ 0xdec5;
  const rng = () => { const [v, s] = mulberry(state); state = s; return v; };
  EXTRA.forEach((x, i) => {
    const y = EXTRA[(i + 1) % EXTRA.length];
    const g = new Game('BASE', { db: real });
    const byPid = {};
    [x, y].forEach((name, j) => {
      const p = g.addPlayer(`P${j}`, { account: `p${j}` });
      const d = deckOf(real, name, DECKS[name]);
      g.chooseDeck(p.id, d); g.setReady(p.id, true); byPid[p.id] = d;
    });
    g.start(byPid);
    playGame(g, { rng });
    assert.equal(g.phase, 'ended', `${x} v ${y}`);
    const texts = g.events.map((e) => e.text || '');
    assert.deepEqual(texts.filter((t) => /by hand|without paying|without playing|outside (its timing|the usual)/.test(t)), [], `${x} v ${y}`);
  });
});
