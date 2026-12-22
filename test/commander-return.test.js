// A commander that dies, is exiled, or goes to its owner's hand or library may go to the command zone instead (rule 903.9).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../server/game/engine.js';
import { decide } from '../server/game/bot.js';
import { taxFor } from '../server/game/mana.js';
import { dbWith, deckOf } from './helpers.js';

const L = 'Legendary Creature — Human Warrior';
const db = dbWith([
  ['Ash Test', '{R}', L, 'Partner (You can have two commanders if both have partner.)', '2/2', ['Partner']],
  ['Fern Test', '{G}', L, 'When Fern Test dies, you gain 3 life.\nPartner (You can have two commanders if both have partner.)', '2/2', ['Partner']],
  ['Wrath Test', '{1}', 'Sorcery', 'Destroy all creatures.'],
  ['Path Test', '{R}', 'Instant', 'Exile target creature.'],
  ['Boomerang Test', '{G}', 'Instant', "Return target creature to its owner's hand."],
  ['Flicker Test', '{R}', 'Instant', "Exile target creature you control, then return that card to the battlefield under its owner's control."],
]);
function playing() {
  const g = new Game('HOME', { db }), by = {};
  g.setOption('mode', 'commander');
  for (let i = 0; i < 2; i++) {
    const p = g.addPlayer(`P${i}`, { account: `p${i}` });
    by[p.id] = { ...deckOf(db, `d${i}`, { 'Wrath Test': 1, 'Path Test': 1, 'Boomerang Test': 1, 'Flicker Test': 1, Mountain: 47, Forest: 47 }, { commander: 'Ash Test' }), partner: db.named('Fern Test').id };
    g.chooseDeck(p.id, by[p.id]); g.setReady(p.id, true);
  }
  g.start(by);
  for (const p of g.players) g.act(p.id, { type: 'keep' });
  return { g, a: g.players[0], b: g.players[1] };
}
const name = (g, u) => g.cardName(g.objects.get(u));
const settle = (g) => { for (let i = 0; i < 20 && g.priority && !g.choices.length; i++) g.tick(g.priority.endsAt); };
const inZone = (g, pid, z, n) => (z === 'battlefield' || z === 'exile' ? g.zones[z].filter((u) => g.objects.get(u).owner === pid) : g.zones.byPlayer[pid][z]).find((u) => name(g, u) === n);
const field = (g, p, n) => { g.act(p.id, { type: 'move', uid: inZone(g, p.id, 'command', n), to: 'battlefield', free: true }); settle(g); return inZone(g, p.id, 'battlefield', n); };
function cast(g, p, n, targets) {
  if (!inZone(g, p.id, 'hand', n)) { g.act(p.id, { type: 'peek', n: 999, reason: 'search' }); g.act(p.id, { type: 'peekDone', hand: [inZone(g, p.id, 'library', n)] }); }
  p.manaPool.R = p.manaPool.G = 5;
  g.act(p.id, { type: 'cast', uid: inZone(g, p.id, 'hand', n), ...(targets && { targets }) });
  settle(g);
}
const choice = (g, p) => g.stateFor(p.id).choice;
const answer = (g, p, v) => { const c = choice(g, p); assert.ok(c?.mine, 'asked'); assert.equal(c.kind, 'commander'); g.act(p.id, { type: 'choose', id: c.id, values: [v] }); settle(g); };

test('two commanders and an opponent’s dying together: each is asked for by its owner, and dies triggers still happen', () => {
  const { g, a, b } = playing();
  field(g, a, 'Ash Test'); field(g, a, 'Fern Test'); field(g, b, 'Ash Test');
  cast(g, a, 'Wrath Test');
  assert.equal(g.choices.length, 3);
  assert.throws(() => g.act(a.id, { type: 'endTurn' }), /Choose first|Waiting/);
  answer(g, a, 'command'); answer(g, a, 'command'); answer(g, b, 'stay');
  assert.ok(inZone(g, a.id, 'command', 'Ash Test')); assert.ok(inZone(g, a.id, 'command', 'Fern Test'));
  assert.ok(inZone(g, b.id, 'graveyard', 'Ash Test'));
  assert.equal(a.life, 43, 'Fern died, so its trigger went off');
  assert.equal(g.choices.length, 0, 'asked once');
});

test('exile and hand ask too; the tax is still what was cast', () => {
  const { g, a, b } = playing();
  a.manaPool.R = 1;
  g.act(a.id, { type: 'cast', uid: inZone(g, a.id, 'command', 'Ash Test') }); settle(g);
  cast(g, a, 'Path Test', [inZone(g, a.id, 'battlefield', 'Ash Test')]);
  answer(g, a, 'command');
  assert.equal(taxFor(g, g.objects.get(inZone(g, a.id, 'command', 'Ash Test'))), 2);
  cast(g, a, 'Boomerang Test', [field(g, b, 'Fern Test')]);
  assert.match(choice(g, b).prompt, /Send Fern Test/);
  answer(g, b, 'stay');
  assert.ok(inZone(g, b.id, 'hand', 'Fern Test'));
});

test('a flicker doesn’t ask: it is back before anyone could', () => {
  const { g, a } = playing();
  cast(g, a, 'Flicker Test', [field(g, a, 'Ash Test')]);
  assert.equal(g.choices.length, 0);
  assert.ok(inZone(g, a.id, 'battlefield', 'Ash Test'));
});

test('moving your own by hand isn’t asked again; someone else moving it is', () => {
  const { g, a, b } = playing();
  g.act(a.id, { type: 'move', uid: field(g, a, 'Ash Test'), to: 'graveyard' });
  assert.equal(g.choices.length, 0);
  g.act(a.id, { type: 'move', uid: field(g, b, 'Ash Test'), to: 'graveyard' });
  assert.ok(choice(g, b).mine);
});

test('drawing it from the library tells nobody', () => {
  const { g, a, b } = playing();
  g.act(a.id, { type: 'move', uid: field(g, a, 'Ash Test'), to: 'library', index: 0 });
  g.act(a.id, { type: 'draw', n: 1 });
  assert.equal(g.choices.length, 0);
  assert.doesNotMatch(JSON.stringify(g.eventsFor(b.id, g.eventSeq - 1)), /Ash Test/);
});

test('a bot takes it back', () => {
  const { g, a, b } = playing();
  b.bot = true;
  field(g, b, 'Ash Test');
  cast(g, a, 'Wrath Test');
  g.act(b.id, decide(g, b.id));
  assert.ok(inZone(g, b.id, 'command', 'Ash Test'));
});
