// Activated abilities and static effects, seventeenth round: d20 tables. "Roll a d20." followed by "1—9 | …" rows
// drafts as the roll and each row's effects run only when the result is in its range, in a spell, a triggered ability
// or an activated ability, with a target chosen before the roll ("Choose target creature, then roll a d20") and "Create
// two of those tokens" reading the row above. Also "~ deals 2 damage to each player".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { draftScript } from '../server/cards/drafter.js';

const EXTRA = [
  ['Contact Test', '{2}{U}', 'Instant', 'Roll a d20.\n1—9 | Draw two cards.\n10—19 | Scry 2, then draw two cards.\n20 | Scry 3, then draw three cards.'],
  ['Goblins Test', '{3}{R}', 'Creature — Goblin', 'When this creature enters, roll a d20.\n1—9 | Create a 1/1 red Goblin creature token.\n10—19 | Create two of those tokens.\n20 | Create three of those tokens.', '1/1'],
  ['Trap Test', '{2}', 'Artifact', '{5}, {T}, Sacrifice this artifact: Choose target creature, then roll a d20.\n1—9 | This artifact deals 5 damage to that creature.\n10—20 | This artifact deals 5 damage to that creature. Create a Treasure token.'],
  ['Fireball Test', '{3}{R}', 'Sorcery', 'Fireball Test deals 5 damage to target creature or planeswalker. Roll a d20.\n1—9 | Fireball Test deals 2 damage to each player.\n10—20 | Fireball Test deals 2 damage to each opponent.'],
  ['Ogre Test', '{4}{R}', 'Creature — Ogre', '', '5/5'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Island', 12], ['Mountain', 12], ['Plains', 8]]), db);
const { playing, obj, lands, put, toHand, zone, cast, choiceOf, tokens } = T;
function resolve(g) {
  for (let i = 0; i < 30 && (g.zones.stack.length || g.choices?.length || g.players.some((p) => p.peek)); i++) {
    for (const c of [...(g.choices || [])]) { try { g.act(c.pid, { type: 'choose', id: c.id, values: [] }); } catch { /* */ } }
    for (const p of g.players) { const pk = g.playerById(p.id).peek; if (pk) { try { g.act(p.id, { type: 'peekDone', top: pk.uids }); } catch { /* */ } } }
    for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } }
  }
}
const row = (r, ...rows) => rows.findIndex(([lo, hi]) => r >= lo && r <= hi);

test('every card here plays fully, and the text reads as printed', () => {
  for (const [name] of EXTRA.slice(0, 4)) assert.equal(scriptStatus(db.named(name)), 'full', name);
  const s = draftScript({ ...db.named('Goblins Test') });
  assert.match(s.triggers[0].text, /^Roll a d20\. 1—9 \| Create a 1\/1 red Goblin creature token\. 10—19 \| Create two of those tokens\. 20 \| /);
});

test('a d20 spell runs only its row', () => {
  for (let n = 0; n < 4; n++) {
    const { g, a } = playing(2);
    lands(g, a.id, 'Island', 'Island', 'Island');
    const cu = toHand(g, a.id, 'Contact Test');
    const h = zone(g, a.id, 'hand').length;
    cast(g, a.id, 'Contact Test', { uid: cu });
    resolve(g);
    const r = g.lastRoll.result;
    const drew = [2, 2, 3][row(r, [1, 9], [10, 19], [20, 20])];
    assert.equal(zone(g, a.id, 'hand').length, h - 1 + drew, `rolled ${r}`);
  }
});

test('a d20 trigger: "two of those tokens" copies the row above', () => {
  for (let n = 0; n < 4; n++) {
    const { g, a } = playing(2);
    lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
    cast(g, a.id, 'Goblins Test');
    resolve(g);
    const r = g.lastRoll.result;
    assert.equal(tokens(g, 'Goblin').length, [1, 2, 3][row(r, [1, 9], [10, 19], [20, 20])], `rolled ${r}`);
  }
});

test('a d20 activated ability with a target chosen first; "deals 2 damage to each player"', () => {
  const { g, a, b } = playing(2);
  const trap = put(g, a.id, 'Trap Test'), ogre = put(g, b.id, 'Ogre Test');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  g.act(a.id, { type: 'activate', uid: trap, index: 0, targets: [ogre] });
  resolve(g);
  assert.ok(!g.zones.battlefield.includes(ogre), 'five damage either way');
  assert.equal(tokens(g, 'Treasure').length, g.lastRoll.result >= 10 ? 1 : 0);
  const ogre2 = put(g, b.id, 'Ogre Test');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  const [la, lb] = [a.life, b.life];
  cast(g, a.id, 'Fireball Test', { targets: [ogre2] });
  resolve(g);
  assert.ok(!g.zones.battlefield.includes(ogre2));
  assert.equal(b.life, lb - 2);
  assert.equal(a.life, g.lastRoll.result <= 9 ? la - 2 : la);
});
