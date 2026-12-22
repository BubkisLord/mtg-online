// The per-game tally (server/game/tally.js): every way a card can deal damage, draw, remove, counter or be played counts
// once, for the card and player that did it, and nothing else does.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { Game } from '../server/game/engine.js';
import { moveObject } from '../server/game/zones.js';
import { runEffect } from '../server/game/effects.js';
import { noteDamage, notePlay, totals } from '../server/game/tally.js';

const EXTRA = [
  ['Wrath Test', '{W}', 'Sorcery', 'Destroy all creatures.'],
  ['Banish Test', '{W}', 'Sorcery', 'Exile all creatures.'],
  ['Edict Test', '{B}', 'Sorcery', 'Target player sacrifices a creature.'],
  ['Bounce Test', '{U}', 'Instant', "Return target creature to its owner's hand."],
  ['Later Test', '{W}', 'Instant', "Exile target creature. Return that card to the battlefield under its owner's control at the beginning of the next end step."],
  ['Shrink Test', '{B}', 'Instant', 'Target creature gets -3/-3 until end of turn.'],
  ['Wheel Test', '{U}', 'Sorcery', 'Each player draws two cards.'],
  ['Leak Test', '{U}', 'Instant', 'Counter target spell unless its controller pays {3}.'],
  ['Quake Test', '{R}', 'Sorcery', 'Quake Test deals 2 damage to each player.'],
  ['Drain Test', '{B}', 'Sorcery', 'Each opponent loses 3 life and you gain 3 life.'],
  ['Storm Test', '{R}', 'Instant', 'Storm Test deals 1 damage to any target.\nStorm', null, ['Storm']],
  ['Pinger Test', '{R}', 'Creature — Wizard', '{T}: Pinger Test deals 1 damage to any target.', '1/1'],
  ['Walker Test', '{R}', 'Legendary Planeswalker — Test', '+1: Walker Test deals 2 damage to any target.', '3'],
  ['Infect Test', '{B}', 'Creature — Rat', 'Infect\n{T}: Infect Test deals 1 damage to any target.', '2/2', ['Infect']],
  ['Link Test', '{W}', 'Creature — Cat', 'Lifelink', '25/25', ['Lifelink']],
  ['Token Test', '{R}', 'Sorcery', 'Create a 1/1 red Goblin creature token.'],
  ['Fight Test', '{G}', 'Sorcery', 'Target creature you control fights target creature you don\'t control.'],
];
const db = dbWith(EXTRA);
const deck = Object.fromEntries([...EXTRA.map(([n]) => [n, 2]), ['Lightning Bolt', 4], ['Grizzly Bears', 6], ['Bonecrusher Giant // Stomp', 2], ['Fire // Ice', 2], ['Delver of Secrets // Insectile Aberration', 2], ['Island', 6], ['Mountain', 8], ['Swamp', 6], ['Plains', 6], ['Forest', 4]]);
const { playing, put, toHand, resolveAll, choiceOf, obj, tokens } = table(deck, db);
const cast = (g, p, name, land, extra = {}) => { put(g, p.id, land); g.act(p.id, { type: 'cast', uid: toHand(g, p.id, name), ...extra }); };
const run = (g, p, name, land, extra) => { cast(g, p, name, land, extra); resolveAll(g); };
const card = (g, p, name) => g.tally[p.id]?.cards[name];
function hit(g, a, b, uid) {
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); resolveAll(g);
  if (g.turn.step === 'blockers' && !g.combat.blocksDone.includes(b.id)) g.act(b.id, { type: 'declareBlockers' });
  resolveAll(g);
  if (g.phase === 'playing' && !g.combat?.damage) g.act(a.id, { type: 'nextStep' });
}
const use = (g, p, uid, targets) => { g.act(p.id, { type: 'activate', uid, ability: g.stateFor(p.id).mana.abilities[uid][0].index ?? 0, targets }); resolveAll(g); };

test('removed: destroyed, exiled and sacrificed because of a card, theirs only; a bounce is not', () => {
  for (const [name, land] of [['Wrath Test', 'Plains'], ['Banish Test', 'Plains']]) {
    const { g, a, b } = playing(2);
    put(g, a.id, 'Grizzly Bears'); put(g, b.id, 'Grizzly Bears'); put(g, b.id, 'Grizzly Bears');
    run(g, a, name, land);
    assert.equal(card(g, a, name).removed, 2, name);
  }
  const { g, a, b } = playing(2);
  put(g, b.id, 'Grizzly Bears');
  run(g, a, 'Edict Test', 'Swamp', { targets: [b.id] });
  assert.equal(card(g, a, 'Edict Test').removed, 1);
  const bear = put(g, b.id, 'Grizzly Bears');
  run(g, a, 'Bounce Test', 'Island', { targets: [bear] });
  assert.equal(card(g, a, 'Bounce Test').removed, 0);
  assert.equal(g.tally[b.id]?.cards['Edict Test'], undefined);
});

test('removed: a creature that comes back by itself was not removed', () => {
  const { g, a, b } = playing(2);
  let bear = put(g, b.id, 'Grizzly Bears');
  run(g, a, 'Later Test', 'Plains', { targets: [bear] });
  assert.equal(obj(g, bear), undefined, 'it was exiled');
  assert.equal(card(g, a, 'Later Test')?.removed ?? 0, 0);
  bear = put(g, b.id, 'Grizzly Bears'); // and straight back, by the same effect
  const by = { controller: a.id, source: put(g, a.id, 'Pinger Test'), name: 'Pinger Test', targets: [bear] };
  runEffect(g, { blink: true }, by);
  assert.equal(obj(g, bear), undefined);
  assert.equal(card(g, a, 'Pinger Test').removed, 0);
  runEffect(g, { exile: true, to: 'target' }, { ...by, targets: [put(g, b.id, 'Grizzly Bears')] });
  assert.equal(card(g, a, 'Pinger Test').removed, 1);
});

test('removed: dying of its damage or -3/-3 counts, once; surviving it, combat and your own do not', () => {
  const { g, a, b } = playing(2);
  run(g, a, 'Lightning Bolt', 'Mountain', { targets: [put(g, b.id, 'Grizzly Bears')] });
  assert.deepEqual([card(g, a, 'Lightning Bolt').removed, card(g, a, 'Lightning Bolt').damage, g.tally[a.id].damage], [1, 0, 0]);
  run(g, a, 'Shrink Test', 'Swamp', { targets: [put(g, b.id, 'Grizzly Bears')] });
  assert.equal(card(g, a, 'Shrink Test').removed, 1);
  run(g, a, 'Lightning Bolt', 'Mountain', { targets: [put(g, a.id, 'Grizzly Bears')] });
  assert.equal(card(g, a, 'Lightning Bolt').removed, 1);
  const giant = put(g, b.id, 'Bonecrusher Giant // Stomp'); // 4/3
  use(g, a, put(g, a.id, 'Pinger Test'), [giant]);
  moveObject(g, obj(g, giant), 'graveyard', { sacrifice: true });
  assert.equal(card(g, a, 'Pinger Test')?.removed ?? 0, 0, 'hurt, then gone for another reason');
  const [mine, theirs] = [put(g, a.id, 'Grizzly Bears'), put(g, b.id, 'Grizzly Bears')];
  run(g, a, 'Fight Test', 'Forest', { targets: [mine, theirs] });
  assert.equal(card(g, a, 'Fight Test').removed, 1);
  assert.equal(card(g, b, 'Grizzly Bears')?.removed ?? 0, 0);
});

test('drawn: for the card whose controller drew', () => {
  const { g, a, b } = playing(2);
  const before = [g.tally[a.id]?.drawn || 0, g.tally[b.id]?.drawn || 0];
  run(g, a, 'Wheel Test', 'Island');
  assert.equal(card(g, a, 'Wheel Test').drawn, 2);
  assert.deepEqual([g.tally[a.id].drawn - before[0], g.tally[b.id].drawn - before[1]], [2, 2]);
  assert.equal(card(g, b, 'Wheel Test'), undefined);
  assert.ok(before[0] <= 1 && before[1] <= 1, 'opening hands are not draws');
});

test('damage: not to yourself, not life lost, from a permanent or its ability, infect too', () => {
  const { g, a, b } = playing(2);
  run(g, a, 'Quake Test', 'Mountain');
  assert.equal(card(g, a, 'Quake Test').damage, 2);
  run(g, a, 'Drain Test', 'Swamp');
  assert.deepEqual([card(g, a, 'Drain Test').damage, g.tally[a.id].damage, g.tally[a.id].gained], [0, 2, 3]);
  use(g, a, put(g, a.id, 'Pinger Test'), [b.id]);
  use(g, a, put(g, a.id, 'Walker Test'), [b.id]);
  const rat = put(g, a.id, 'Infect Test');
  use(g, a, rat, [b.id]);
  assert.deepEqual(['Pinger Test', 'Walker Test', 'Infect Test'].map((n) => card(g, a, n).damage), [1, 2, 1]);
  assert.equal(b.poison, 1);
  assert.equal(g.tally[a.id].damage, 6);
  assert.equal(g.tally[a.id].big.n, 2);
});

test('combat: infect counts, "Adjust damage" does not count again, and the last lifelink hit is gained', () => {
  let x = playing(2);
  hit(x.g, x.a, x.b, put(x.g, x.a.id, 'Infect Test'));
  assert.deepEqual([x.b.poison, card(x.g, x.a, 'Infect Test').damage], [2, 2]);
  x = playing(2);
  hit(x.g, x.a, x.b, put(x.g, x.a.id, 'Grizzly Bears'));
  x.g.act(x.a.id, { type: 'combatDamage', assign: { players: { [x.b.id]: 5 }, creatures: {} } });
  assert.deepEqual([x.b.life, x.g.tally[x.a.id].damage], [15, 2]);
  x = playing(2);
  hit(x.g, x.a, x.b, put(x.g, x.a.id, 'Link Test'));
  assert.equal(x.g.phase, 'ended');
  assert.deepEqual([x.g.tally[x.a.id].gained, x.g.results.totals[x.a.id].gained, x.g.tally[x.a.id].topLife], [25, 25, 45]);
  assert.equal(x.g.tallyHurt, undefined);
});

test('countered: "unless they pay" counts when they do not', () => {
  const { g, a, b } = playing(2);
  put(g, b.id, 'Island');
  cast(g, a, 'Drain Test', 'Swamp');
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Leak Test'), targets: [g.zones.stack.at(-1)] }); resolveAll(g);
  const c = choiceOf(g, a.id);
  if (c) { g.act(a.id, { type: 'choose', id: c.id, values: ['no'] }); resolveAll(g); }
  assert.deepEqual([g.tally[b.id].countersTried, g.tally[b.id].countersWon, g.tally[a.id].countersLost, card(g, b, 'Leak Test').countered], [1, 1, 1, 1]);
});

test('played: storm copies are not, lands are, and each half of a card is one line in its own colours', () => {
  const { g, a, b } = playing(2);
  run(g, a, 'Token Test', 'Mountain');
  run(g, a, 'Storm Test', 'Mountain', { targets: [b.id] });
  assert.deepEqual([card(g, a, 'Storm Test').played, card(g, a, 'Storm Test').damage, g.tally[a.id].spells], [1, 2, 2]);
  assert.equal(card(g, a, 'Storm Test token'), undefined);
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Island'), to: 'battlefield' });
  assert.deepEqual([g.tally[a.id].lands, card(g, a, 'Island').played], [1, 1]);
  put(g, a.id, 'Island');
  run(g, a, 'Fire // Ice', 'Island', { face: 1, targets: [put(g, b.id, 'Grizzly Bears')] });
  assert.deepEqual([card(g, a, 'Fire // Ice').played, card(g, a, 'Fire // Ice').drawn], [1, 1]);
  assert.deepEqual(g.tally[a.id].colours, { R: 2, U: 1 }, 'only the half that was cast');
  const delver = put(g, a.id, 'Delver of Secrets // Insectile Aberration'); obj(g, delver).face = 1;
  const gob = tokens(g, 'Goblin')[0]; gob.summoningSick = false;
  noteDamage(g, a.id, b.id, obj(g, delver), 3); noteDamage(g, a.id, b.id, gob, 1);
  assert.equal(card(g, a, 'Delver of Secrets // Insectile Aberration').damage, 3);
  assert.equal(card(g, a, 'Goblin token').damage, 1);
});

test('odd ones: face down stays nameless, "__proto__" is safe, and nobody outside the game counts', () => {
  const { g, a, b } = playing(2);
  const down = obj(g, put(g, a.id, 'Grizzly Bears')); down.faceDown = true;
  notePlay(g, a.id, down);
  noteDamage(g, a.id, b.id, down, 2);
  assert.deepEqual([g.tally[a.id].spells, g.tally[a.id].colours, g.tally[a.id].damage, card(g, a, 'Grizzly Bears')], [1, { C: 1 }, 2, undefined]);
  for (const name of ['__proto__', 'constructor']) noteDamage(g, a.id, b.id, { ability: { name } }, 1);
  assert.deepEqual(Object.keys(g.tally[a.id].cards), ['constructor']);
  assert.equal(card(g, a, 'constructor').damage, 1);
  noteDamage(g, 'nobody', b.id, null, 5);
  assert.equal(g.tally.nobody, undefined);
});

test('undo, a refused action, and save and load keep it; no player is sent it', () => {
  const { g, a, b } = playing(2);
  run(g, a, 'Lightning Bolt', 'Mountain', { targets: [b.id] });
  const was = structuredClone(g.tally);
  assert.throws(() => g.act(a.id, { type: 'cast', uid: 'nope' }));
  assert.deepEqual(g.tally, was);
  const land = toHand(g, a.id, 'Island');
  g.act(a.id, { type: 'move', uid: land, to: 'battlefield' });
  assert.equal(g.tally[a.id].lands, 1);
  g.act(a.id, { type: 'undo' });
  assert.deepEqual(g.tally, was);
  const giant = put(g, b.id, 'Bonecrusher Giant // Stomp');
  use(g, a, put(g, a.id, 'Pinger Test'), [giant]); // hurt, not dead: remembered for the turn
  const again = Game.fromJSON(JSON.parse(JSON.stringify(g)), { db });
  assert.deepEqual([again.tally, again.tallyHurt], [g.tally, g.tallyHurt]);
  assert.ok(Object.keys(g.tallyHurt.by).length === 1);
  for (const pid of [a.id, b.id, null]) assert.doesNotMatch(JSON.stringify(g.stateFor(pid)), /"tally|"countersTried/);
  g.act(b.id, { type: 'concede' });
  assert.equal(g.results.totals[a.id].damage, 3);
  assert.deepEqual(totals(g), g.results.totals, 'reading it twice adds nothing');
});

test('three players: someone who left keeps their numbers, and the game goes on counting', () => {
  const { g, a, b, c } = playing(3);
  run(g, a, 'Quake Test', 'Mountain');
  assert.equal(card(g, a, 'Quake Test').damage, 4);
  g.act(b.id, { type: 'concede' });
  run(g, a, 'Quake Test', 'Mountain');
  assert.equal(card(g, a, 'Quake Test').damage, 6);
  g.act(c.id, { type: 'concede' });
  assert.equal(g.results.totals[a.id].damage, 6);
  assert.ok(g.results.totals[b.id]);
});
