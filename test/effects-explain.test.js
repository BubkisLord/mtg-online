// What the table says is changing a permanent (layers.js explainEffects, view.js `effects`): pumps and
// keywords until end of turn with the card that gave them, anthems and granted keywords with their source,
// counters, stolen control, and emblems.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { explainEffects } from '../server/game/layers.js';

const EXTRA = [
  ['Growth Test', '{G}', 'Instant', 'Target creature gets +3/+3 until end of turn.'],
  ['Wings Test', '{U}', 'Instant', 'Target creature gains flying until end of turn.'],
  ['Anthem Test', '{2}{W}', 'Enchantment', 'Creatures you control get +1/+1.'],
  ['Banner Test', '{3}', 'Artifact', 'Creatures you control have vigilance.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 4]), ['Grizzly Bears', 6], ['Forest', 14], ['Island', 10], ['Plains', 6]]), db);
const { playing, obj, lands, put, cast, resolveAll } = T;
const settle = (g) => { for (let i = 0; i < 20 && (g.zones.stack.length || g.priority); i++) { if (g.choices[0]) break; resolveAll(g); } };

test('a pump and a keyword until end of turn say which card gave them', () => {
  const { g, a } = playing(2);
  const bear = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest', 'Island');
  cast(g, a.id, 'Growth Test', { targets: [bear] }); settle(g);
  cast(g, a.id, 'Wings Test', { targets: [bear] }); settle(g);
  const fx = explainEffects(g, obj(g, bear));
  // a spell that has gone to the graveyard is named but has nothing to light up
  assert.deepEqual(fx.find((e) => e.kind === 'pump'), { kind: 'pump', text: '+3/+3', from: 'Growth Test', until: 'end of turn' });
  const fly = fx.find((e) => e.kind === 'keyword');
  assert.equal(fly.text, 'flying'); assert.equal(fly.from, 'Growth Test'.replace('Growth', 'Wings')); assert.equal(fly.until, 'end of turn');
  // and the view sends it with the permanent, to everyone who can see it
  assert.deepEqual(g.stateFor(g.players[1].id).objects[bear].effects, fx);
});

test('anthems and granted keywords name their source; counters are listed; no effects, no field', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, a.id, 'Grizzly Bears');
  const theirs = put(g, b.id, 'Grizzly Bears');
  const anthem = put(g, a.id, 'Anthem Test'); put(g, a.id, 'Banner Test');
  obj(g, bear).counters['+1/+1'] = 2;
  const fx = explainEffects(g, obj(g, bear));
  // src: the permanent it comes from, so the table can light it up
  assert.ok(fx.some((e) => e.kind === 'anthem' && e.text === '+1/+1' && e.from === 'Anthem Test' && e.src === anthem));
  assert.ok(fx.some((e) => e.kind === 'keyword' && e.text === 'vigilance' && e.from === 'Banner Test' && !e.until));
  assert.ok(fx.some((e) => e.kind === 'counter' && e.text === '2 +1/+1 counters'));
  assert.equal(g.stateFor(a.id).objects[theirs].effects, undefined);
});

test('stolen control and an emblem anthem', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, b.id, 'Grizzly Bears');
  obj(g, bear).controller = a.id; obj(g, bear).stolen = { from: b.id, until: 'eot' };
  g.playerById(a.id).emblems = [{ from: 'Test Walker', text: 'Creatures you control get +1/+1.', static: [{ anthem: [1, 1], filter: 'creature.you' }] }];
  const fx = explainEffects(g, obj(g, bear));
  assert.deepEqual(fx.find((e) => e.kind === 'control'), { kind: 'control', text: `${a.name} controls it (owner: ${b.name})`, until: 'end of turn' });
  assert.equal(fx.find((e) => e.kind === 'anthem').from, `${a.name}'s emblem (Test Walker)`);
});

test('emblems reach the table with their source card and how long they last', () => {
  const { g, a } = playing(2);
  const p = g.playerById(a.id);
  p.emblems = [{ from: 'Test Walker', text: 'Creatures you control get +1/+1.', src: 'walker-ref', static: [{ anthem: [1, 1] }] }, { from: 'Test Spell', text: 'Your creatures have hexproof.', untilYourTurn: true }];
  assert.deepEqual(g.stateFor(a.id).players.find((x) => x.id === a.id).emblems, [
    { from: 'Test Walker', text: 'Creatures you control get +1/+1.', card: 'walker-ref' },
    { from: 'Test Spell', text: 'Your creatures have hexproof.', lasts: 'untilYourTurn' },
  ]);
});
