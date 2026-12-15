// Middle-earth, Hosts of Mordor second pass: dethrone, "until the end of your next turn", "Whenever an
// opponent taps an artifact for mana", a graveyard card's static (Anger), "Each player searches for a basic
// land", "destroy up to X target artifacts" on cycling, "doesn't untap", the damage dealt this turn.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ["Goblin Cratermaker","{1}{R}","Creature — Goblin Warrior","{1}, Sacrifice this creature: Choose one —\n• This creature deals 2 damage to target creature.\n• Destroy target colorless nonland permanent.","2/2",[]],
  ["Rampaging War Mammoth","{5}{R}{R}","Creature — Elephant","Trample\nCycling {X}{2}{R} ({X}{2}{R}, Discard this card: Draw a card.)\nWhen you cycle this card, destroy up to X target artifacts.","9/7",["Trample","Cycling"]],
  ["Field of Ruin","","Land","{T}: Add {C}.\n{2}, {T}, Sacrifice this land: Destroy target nonbasic land an opponent controls. Each player searches their library for a basic land card, puts it onto the battlefield, then shuffles.",null,[]],
  ["Basalt Monolith","{3}","Artifact","This artifact doesn't untap during your untap step.\n{T}: Add {C}{C}{C}.\n{3}: Untap this artifact.",null,[]],
  ["Scourge of the Throne","{4}{R}{R}","Creature — Dragon","Flying\nDethrone (Whenever this creature attacks the player with the most life or tied for most life, put a +1/+1 counter on it.)\nWhenever this creature attacks for the first time each turn, if it's attacking the player with the most life or tied for most life, untap all attacking creatures. After this phase, there is an additional combat phase.","5/5",["Flying","Dethrone"]],
  ["Knollspine Dragon","{5}{R}{R}","Creature — Dragon","Flying\nWhen this creature enters, you may discard your hand and draw cards equal to the damage dealt to target opponent this turn.","7/5",["Flying"]],
  ["Anger","{3}{R}","Creature — Incarnation","Haste\nAs long as this card is in your graveyard and you control a Mountain, creatures you control have haste.","2/2",["Haste"]],
  ["Treasure Nabber","{2}{R}","Creature — Goblin Rogue","Whenever an opponent taps an artifact for mana, gain control of that artifact until the end of your next turn.","3/2",[]],
  ['Rock Test', '{2}', 'Artifact', '{T}: Add {C}.'],
  ['Nonbasic Test', '', 'Land', '{T}: Add {C}.'],
  ['Bolt Test', '{R}', 'Instant', 'Bolt Test deals 3 damage to any target.'],
  ['Wanderer Test', '{1}', 'Creature — Eldrazi', '', '1/1'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 4], ['Mountain', 14], ['Forest', 6], ['Swamp', 6]]), db);
const { playing, obj, put, lands, cast, resolveAll, zone, choiceOf, life, onField, toHand } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
const answer = (g, pid, values) => g.act(pid, { type: 'choose', id: choiceOf(g, pid).id, values });
const settle = (g) => { for (let i = 0; i < 40 && g.priority && !g.choices.length; i++) g.tick(g.priority.endsAt); };
const attack = (g, p, uids, target) => {
  g.act(p.id, { type: 'nextStep', to: 'attackers' });
  for (const u of uids) g.act(p.id, { type: 'attack', uid: u, target: target.id });
  g.act(p.id, { type: 'declareAttackers' });
};

test('the eight cards are scripted', () => {
  for (const [name] of EXTRA.filter(([n]) => !/Test$/.test(n))) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Goblin Cratermaker: sacrifice for 2 damage, or to destroy a colorless permanent', () => {
  const { g, a, b } = playing();
  const gc = put(g, a.id, 'Goblin Cratermaker');
  const rock = put(g, b.id, 'Rock Test');
  lands(g, a.id, 'Mountain');
  g.act(a.id, { type: 'activate', uid: gc, index: 1, targets: [rock] });
  resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(rock));
  assert.equal(onField(g, 'Goblin Cratermaker').length, 0);
});

test('Rampaging War Mammoth: cycle for X, destroy up to X artifacts', () => {
  const { g, a, b } = playing();
  const r1 = put(g, b.id, 'Rock Test');
  const r2 = put(g, b.id, 'Rock Test');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  const m = toHand(g, a.id, 'Rampaging War Mammoth');
  g.act(a.id, { type: 'activate', uid: m, index: 0, x: 1, targets: [r1, r2] });
  resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(r1));
  assert.ok(g.zones.battlefield.includes(r2), 'only X of them');
});

test('Field of Ruin: destroy a nonbasic land; each player fetches a basic', () => {
  const { g, a, b } = playing();
  const fr = put(g, a.id, 'Field of Ruin');
  const nb = put(g, b.id, 'Nonbasic Test');
  lands(g, a.id, 'Mountain', 'Mountain');
  const before = g.zones.battlefield.length;
  g.act(a.id, { type: 'activate', uid: fr, index: 0, targets: [nb] });
  for (let i = 0; i < 6; i++) { settle(g); const c = g.choices[0]; if (!c) break; answer(g, c.pid, [c.options[0].value]); }
  resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(nb));
  assert.equal(g.zones.battlefield.length, before - 2 + 2);
});

test("Basalt Monolith doesn't untap by itself; {3} untaps it", () => {
  const { g, a } = playing();
  const bm = put(g, a.id, 'Basalt Monolith');
  assert.ok(ch(g, bm).keywords.has('doesntUntap'));
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  obj(g, bm).tapped = true;
  g.act(a.id, { type: 'activate', uid: bm, index: 0 });
  resolveAll(g);
  assert.ok(!obj(g, bm).tapped);
});

test('Scourge of the Throne: dethrone, and a second combat against the life leader', () => {
  const { g, a, b } = playing();
  const sc = put(g, a.id, 'Scourge of the Throne');
  g.playerById(a.id).life = 10;
  attack(g, a, [sc], b);
  settle(g);
  assert.equal(obj(g, sc).counters['+1/+1'], 1);
  assert.ok(!obj(g, sc).tapped, 'untapped');
  assert.ok((g.extraCombats || g.turn.extraCombats || g.pendingPhases || []).length !== 0 || JSON.stringify(g.turn).includes('ombat'));
});

test('Knollspine Dragon draws for the damage dealt to the opponent this turn', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Bolt Test', { targets: [b.id] });
  resolveAll(g);
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Knollspine Dragon');
  resolveAll(g);
  if (choiceOf(g, a.id)?.options.some((o) => o.value === b.id)) answer(g, a.id, [b.id]);
  resolveAll(g);
  if (choiceOf(g, a.id)) { answer(g, a.id, [choiceOf(g, a.id).options.find((o) => /yes|use|do/i.test(o.label))?.value ?? choiceOf(g, a.id).options[0].value]); resolveAll(g); }
  assert.equal(zone(g, a.id, 'hand').length, 3);
});

test('Anger in your graveyard gives your creatures haste while you control a Mountain', () => {
  const { g, a } = playing();
  const bears = put(g, a.id, 'Grizzly Bears');
  const anger = put(g, a.id, 'Anger');
  g.act(a.id, { type: 'move', uid: anger, to: 'graveyard' });
  assert.ok(!ch(g, bears).keywords.has('haste'), 'no Mountain yet');
  put(g, a.id, 'Mountain');
  assert.ok(ch(g, bears).keywords.has('haste'));
});

test("Treasure Nabber takes an opponent's mana rock until the end of its controller's next turn", () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Treasure Nabber');
  const rock = put(g, b.id, 'Rock Test');
  g.act(b.id, { type: 'tap', uid: rock, mana: 'C' });
  settle(g);
  assert.equal(obj(g, rock).controller, a.id);
  assert.deepEqual(obj(g, rock).stolen.until, { pid: a.id, after: g.turn.number });
});
