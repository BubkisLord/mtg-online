// Activated abilities and static effects, thirtieth round: dice results used after the roll. "{6}, Roll a d8: Monstrosity
// X" (Clay Golem), "Roll a d6. … become an X/X Insect artifact creature with flying" (Ebony Fly), "Roll a d10. Put target …
// just beneath the top X cards" (Underdark Rift), "Roll a d4 and create that many Treasures. The player to your right
// gains control of this artifact" (Bucknard's Everfull Purse).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Golem Test', '{6}', 'Artifact Creature — Golem', '{6}, Roll a d8: Monstrosity X, where X is the result.', '4/4'],
  ['Fly Test', '{3}', 'Artifact', '{4}: Roll a d6. Until end of turn, you may have this artifact become an X/X Insect artifact creature with flying, where X is the result.'],
  ['Rift Test', '', 'Land', "{5}, {T}, Exile this land: Roll a d10. Put target artifact, creature, or planeswalker into its owner's library just beneath the top X cards of that library, where X is the result. Activate only as a sorcery."],
  ['Purse Test', '{1}', 'Artifact', '{1}, {T}: Roll a d4 and create a number of Treasure tokens equal to the result. The player to your right gains control of this artifact.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Plains', 20]]), db);
const { playing, obj, lands, put, abilities, zone, tokens } = T;
function settle(g) {
  for (let i = 0; i < 40; i++) {
    const c = g.choices[0];
    if (c) { g.act(c.pid, { type: 'choose', id: c.id, values: c.options.slice(0, Math.max(1, c.min || 0)).map((o) => o.value) }); continue; }
    if (g.zones.stack.length) { for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const activate = (g, pid, uid, re, extra = {}) => g.act(pid, { type: 'activate', uid, index: abilities(g, pid, uid).find((x) => re.test(x.text)).index, ...extra });
const wastes = (g, pid, n) => lands(g, pid, ...Array(n).fill('Plains'));

test('every card here plays fully', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Clay Golem becomes monstrous by the roll; Ebony Fly becomes an X/X flyer', () => {
  const { g, a } = playing(2);
  const golem = put(g, a.id, 'Golem Test');
  wastes(g, a.id, 6);
  activate(g, a.id, golem, /Monstrosity/);
  settle(g);
  const roll = g.lastRoll.result;
  assert.ok(roll >= 1 && roll <= 8);
  assert.equal(obj(g, golem).counters['+1/+1'], roll);
  const fly = put(g, a.id, 'Fly Test');
  wastes(g, a.id, 4);
  activate(g, a.id, fly, /Roll/);
  settle(g);
  const c = characteristics(g, obj(g, fly));
  assert.equal(c.power, g.lastRoll.result);
  assert.ok(c.creature && c.keywords.has('flying'));
});

test('Underdark Rift tucks the target beneath the top X cards', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, b.id, 'Grizzly Bears');
  const rift = put(g, a.id, 'Rift Test');
  wastes(g, a.id, 5);
  activate(g, a.id, rift, /Roll/, { targets: [bears] });
  settle(g);
  const lib = zone(g, b.id, 'library');
  assert.equal(g.cardName(obj(g, lib[g.lastRoll.result])), 'Grizzly Bears');
});

test("the Purse makes Treasures, then goes to the player on your right", () => {
  const { g, a, b } = playing(2);
  const purse = put(g, a.id, 'Purse Test');
  wastes(g, a.id, 1);
  activate(g, a.id, purse, /Roll/);
  settle(g);
  assert.equal(tokens(g, 'Treasure').filter((o) => o.controller === a.id).length, g.lastRoll.result);
  assert.equal(obj(g, purse).controller, b.id);
});
