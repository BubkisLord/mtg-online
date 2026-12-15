// Bot difficulty (easy / medium / hard) and personalities (server/game/bot.js).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../server/game/engine.js';
import { fixtureDb, deckOf } from './helpers.js';
import { table } from './table.js';
import { decide, profileOf, flavour, BOT_LEVELS, BOT_STYLES } from '../server/game/bot.js';

const T = table({ 'Grizzly Bears': 6, 'Hill Giant': 6, 'Lightning Bolt': 4, Mountain: 44 });
const set = (g, pid, level, style) => Object.assign(g.playerById(pid), { bot: true, botLevel: level, botStyle: style });
const emptyHand = (g, pid) => { for (const u of [...T.zone(g, pid, 'hand')]) g.act(pid, { type: 'move', uid: u, to: 'library' }); };

function dealt(list) { // a game stopped at mulligans, every hand drawn from `list`
  const db = fixtureDb(), g = new Game('TEST', { db }), by = {};
  for (let i = 0; i < 2; i++) { const p = g.addPlayer(`P${i}`, { account: `p${i}` }); const d = deckOf(db, `d${i}`, list); g.chooseDeck(p.id, d); g.setReady(p.id, true); by[p.id] = d; }
  g.start(by);
  return g;
}

test('levels and styles: every style is complete; profileOf defaults to medium balanced', () => {
  assert.deepEqual(Object.keys(BOT_LEVELS), ['easy', 'medium', 'hard']);
  for (const s of Object.values(BOT_STYLES)) for (const k of ['name', 'label', 'aggression', 'keepHome', 'trade', 'grudge', 'low', 'board', 'removalMin', 'chaos']) assert.ok(k in s, k);
  const { g, a } = T.playing(2);
  assert.equal(profileOf(g, a.id).level, 'medium');
  assert.equal(profileOf(g, a.id).styleKey, 'balanced');
  set(g, a.id, 'hard', 'nonsense');
  assert.equal(profileOf(g, a.id).styleKey, 'balanced');
});

test('hard mulligans a hand of all lands; easy keeps it', () => {
  const g = dealt({ Mountain: 60 });
  const [a, b] = g.players;
  set(g, a.id, 'hard', 'balanced'); set(g, b.id, 'easy', 'balanced');
  assert.equal(decide(g, a.id, () => 0.5).type, 'mulligan');
  assert.equal(decide(g, b.id, () => 0.5).type, 'keep');
});

test('a controlling bot will not attack into a blocker that kills it; an aggressive one does', () => {
  for (const [style, attacks] of [['control', false], ['aggro', true]]) {
    const { g, a, b } = T.playing(2);
    emptyHand(g, a.id);
    T.put(g, a.id, 'Grizzly Bears'); T.put(g, a.id, 'Grizzly Bears');
    T.put(g, b.id, 'Grizzly Bears');
    set(g, a.id, 'medium', style);
    g.act(a.id, { type: 'nextStep', to: 'attackers' });
    assert.equal(decide(g, a.id, () => 0.5).type === 'attack', attacks, style);
  }
});

test('an opportunist goes after the player closest to dying', () => {
  const { g, a, b, c } = T.playing(3);
  emptyHand(g, a.id);
  T.put(g, a.id, 'Grizzly Bears');
  T.put(g, b.id, 'Hill Giant'); // b has the bigger board
  g.playerById(c.id).life = 9;
  set(g, a.id, 'medium', 'opportunist');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  const act = decide(g, a.id, () => 0.5);
  assert.equal(act.type, 'attack');
  assert.equal(act.target, c.id);
});

test('hard burns the face when the burn in hand is lethal; medium shoots the creature', () => {
  for (const [level, face] of [['hard', true], ['medium', false]]) {
    const { g, a, b } = T.playing(2);
    emptyHand(g, a.id);
    T.lands(g, a.id, 'Mountain', 'Mountain');
    T.toHand(g, a.id, 'Lightning Bolt'); T.toHand(g, a.id, 'Lightning Bolt');
    T.put(g, b.id, 'Hill Giant');
    g.playerById(b.id).life = 6;
    set(g, a.id, level, 'balanced');
    const act = decide(g, a.id, () => 0.5);
    assert.equal(act.type, 'cast', level);
    assert.equal(act.targets[0] === b.id, face, level);
  }
});

test('flavour: a personality speaks at most once a turn, and only for bots', () => {
  const { g, a, b } = T.playing(2);
  set(g, a.id, 'medium', 'aggro');
  let said = 0;
  for (let i = 0; i < 20; i++) if (flavour(g, a.id, { type: 'attack', uid: 'x', target: b.id })) said++;
  assert.ok(said <= 1);
  assert.equal(flavour(g, b.id, { type: 'attack' }), null);
  assert.match(flavour(g, a.id, { type: 'concede' }) || '', /Rematch/);
});
