// Card automation, fifteenth round: "instant and sorcery spells cost {1} less", "three mana of any one
// color" and "two mana in any combination of colors", "Sacrifice two lands", Brainstorm's put-back,
// "You and target opponent each draw two cards".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Mentor Test', '{U}{R}', 'Creature — Human Wizard', 'Instant and sorcery spells you cast cost {1} less to cast.', '1/1'],
  ['Shock Test', '{1}{R}', 'Instant', 'Shock Test deals 2 damage to any target.'],
  ['Lotus Test', '{5}', 'Artifact', '{T}: Add three mana of any one color.'],
  ['Combo Test', '{2}', 'Artifact', '{T}: Add two mana in any combination of colors.'],
  ['Field Test', '', 'Land', 'This land enters tapped.\nWhen this land enters, sacrifice two lands.\n{T}: Add three mana of any one color.'],
  ['Storm Brain', '{U}', 'Instant', 'Draw three cards, then put two cards from your hand on top of your library in any order.'],
  ['Meeting Test', '{1}{U}{U}', 'Sorcery', 'You and target opponent each draw two cards.'],
  ['Triple Test', '{R}{R}{R}', 'Sorcery', 'Triple Test deals 3 damage to any target.'],
];
const db = dbWith(EXTRA);
const T = table({ 'Mentor Test': 2, 'Shock Test': 2, 'Lotus Test': 2, 'Combo Test': 2, 'Field Test': 2, 'Storm Brain': 2, 'Meeting Test': 2, 'Triple Test': 2, 'Grizzly Bears': 4, Mountain: 10, Island: 10, Forest: 10 }, db);
const { playing, obj, lands, put, toHand, zone, throwsGame } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }

test('drafts', () => {
  for (const n of EXTRA.map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('instant and sorcery spells cost {1} less', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Mentor Test');
  lands(g, a.id, 'Mountain');
  const shock = toHand(g, a.id, 'Shock Test');
  const life = b.life;
  g.act(a.id, { type: 'cast', uid: shock, targets: [b.id] });
  resolve(g);
  assert.equal(b.life, life - 2);
});

test('three mana of any one color pays {R}{R}{R}; two of any combination pays {U}{R}', () => {
  const { g, a, b } = playing();
  const lotus = put(g, a.id, 'Lotus Test');
  const triple = toHand(g, a.id, 'Triple Test');
  g.act(a.id, { type: 'cast', uid: triple, targets: [b.id] });
  assert.ok(obj(g, lotus).tapped);
  resolve(g);
  const combo = put(g, a.id, 'Combo Test');
  const mentor = toHand(g, a.id, 'Mentor Test');
  g.act(a.id, { type: 'cast', uid: mentor });
  assert.ok(obj(g, combo).tapped);
});

test('Lotus Field-style: enters, and you sacrifice two lands', () => {
  const { g, a } = playing();
  const [m1, m2, m3] = lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  const field = toHand(g, a.id, 'Field Test');
  g.act(a.id, { type: 'move', uid: field, to: 'battlefield' });
  resolve(g);
  if (g.choices?.length) g.act(a.id, { type: 'choose', id: g.choices[0].id, values: [m1, m2] });
  resolve(g);
  const left = [m1, m2, m3].filter((u) => obj(g, u)?.zone === 'battlefield' && g.zones.battlefield.includes(u));
  assert.equal(left.length, 1);
  assert.ok(g.zones.battlefield.some((u) => ch(g, u).name === 'Field Test'));
});

test('Brainstorm: draw three, then put two back; the first picked is on top', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Island');
  const bs = toHand(g, a.id, 'Storm Brain');
  const hand0 = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'cast', uid: bs });
  resolve(g);
  const c = g.choices.find((x) => x.pid === a.id);
  assert.ok(c, 'asks which two');
  const [first, second] = c.options.map((o) => o.value);
  const [n1, n2] = [ch(g, first).name, ch(g, second).name];
  g.act(a.id, { type: 'choose', id: c.id, values: [first, second] });
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, hand0 - 1 + 3 - 2);
  const lib = zone(g, a.id, 'library');
  assert.deepEqual([ch(g, lib[0]).name, ch(g, lib[1]).name], [n1, n2]);
});

test('you and target opponent each draw two', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Island', 'Island', 'Island');
  const m = toHand(g, a.id, 'Meeting Test');
  const [ha, hb] = [zone(g, a.id, 'hand').length, zone(g, b.id, 'hand').length];
  throwsGame(() => g.act(a.id, { type: 'cast', uid: m, targets: [a.id] }), /can't target/);
  g.act(a.id, { type: 'cast', uid: m, targets: [b.id] });
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, ha - 1 + 2);
  assert.equal(zone(g, b.id, 'hand').length, hb + 2);
});
