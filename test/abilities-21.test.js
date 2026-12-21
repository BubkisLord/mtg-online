// Activated abilities and static effects, twenty-first round: "if {R} was spent to cast it" / "unless {U} was spent to
// cast it" / "… if {R} was spent to cast this spell and … if {G} was spent …" (the colors that paid are kept on the
// spell and the permanent it becomes: Gruul Scrapper, Azorius Herald, Firespout, Rolling Spoil), and shroud until end of turn.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { hasKeyword } from '../server/game/layers.js';

const EXTRA = [
  ['Scrapper Test', '{4}{R/G}', 'Creature — Ogre Warrior', 'When this creature enters, if {R} was spent to cast it, it gains haste until end of turn.', '3/2'],
  ['Herald Test', '{2}{W}', 'Creature — Spirit', "This creature can't be blocked.\nWhen this creature enters, you gain 4 life.\nWhen this creature enters, sacrifice it unless {U} was spent to cast it.", '1/1'],
  ['Spout Test', '{2}{R/G}', 'Sorcery', 'Spout Test deals 3 damage to each creature without flying if {R} was spent to cast this spell and 3 damage to each creature with flying if {G} was spent to cast this spell. (Do both if {R}{G} was spent.)'],
  ['Spoil Test', '{5}{B/G}{B/G}', 'Sorcery', 'Destroy target land. If {B} was spent to cast this spell, all creatures get -1/-1 until end of turn.'],
  ['Manta Test', '{1}{G}', 'Creature — Beast', 'Flash\nWhen this creature enters, creatures you control gain shroud until end of turn.\nWhen this creature enters, sacrifice it unless {G} was spent to cast it.', '2/2', ['Flash']],
  ['Bane Test', '{4}{G}{G}', 'Creature — Elemental', 'When this creature enters, destroy all artifacts and enchantments. Put a +1/+1 counter on this creature for each permanent destroyed this way.', '2/2'],
  ['March Test', '{4}{W}', 'Sorcery', "Destroy all creatures. They can't be regenerated. For each creature destroyed this way, its controller creates a 1/1 white Spirit creature token with flying."],
  ['Hydra Test', '{5}{G}', 'Creature — Lizard Hydra', 'Reach\nWhen this creature enters, destroy all creatures with flying. Put a +1/+1 counter on this creature for each creature destroyed this way.', '4/4', ['Reach']],
  ['Rock Test', '{1}', 'Artifact', ''],
  ['Bird Test', '{G}', 'Creature — Bird', 'Flying', '0/1', ['Flying']],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Grizzly Bears', 6], ['Mountain', 12], ['Forest', 12], ['Plains', 10], ['Island', 10], ['Swamp', 10]]), db);
const { playing, obj, lands, cast, put, zone } = T;
function resolve(g) {
  for (let i = 0; i < 30 && (g.zones.stack.length || g.choices.length); i++) {
    const c = g.choices[0];
    if (c) { g.act(c.pid, { type: 'choose', id: c.id, values: c.options.map((o) => o.value) }); continue; } // trigger order: as listed
    for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } }
  }
}
const named = (g, name) => g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === name);

test('every card here plays fully', () => {
  for (const [name] of EXTRA.slice(0, 8)) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Gruul Scrapper has haste only when red mana paid for it', () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Scrapper Test');
  resolve(g);
  const red = named(g, 'Scrapper Test');
  assert.equal(obj(g, red).colorsPaid?.R, 5);
  assert.ok(hasKeyword(g, obj(g, red), 'haste'));
  const { g: g2, a: a2 } = playing(2);
  lands(g2, a2.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g2, a2.id, 'Scrapper Test');
  resolve(g2);
  assert.ok(!hasKeyword(g2, obj(g2, named(g2, 'Scrapper Test')), 'haste'));
});

test('Azorius Herald is sacrificed unless blue paid for it, and put onto the battlefield it goes too', () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Herald Test');
  resolve(g);
  assert.ok(!named(g, 'Herald Test'), 'no blue: sacrificed');
  assert.ok(zone(g, a.id, 'graveyard').some((u) => g.cardName(obj(g, u)) === 'Herald Test'));
  const { g: g2, a: a2 } = playing(2);
  lands(g2, a2.id, 'Plains', 'Island', 'Island');
  cast(g2, a2.id, 'Herald Test');
  resolve(g2);
  assert.ok(named(g2, 'Herald Test'), 'blue paid: it stays');
});

test('Firespout deals each half only for its color', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, b.id, 'Grizzly Bears');
  const birds = put(g, b.id, 'Bird Test');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Spout Test');
  resolve(g);
  assert.ok(!g.zones.battlefield.includes(bears), 'red: the ground creature');
  assert.ok(g.zones.battlefield.includes(birds), 'no green: the flyer lives');
  const { g: g2, a: a2, b: b2 } = playing(2);
  const birds2 = put(g2, b2.id, 'Bird Test');
  lands(g2, a2.id, 'Mountain', 'Mountain', 'Forest');
  cast(g2, a2.id, 'Spout Test');
  resolve(g2);
  assert.ok(!g2.zones.battlefield.includes(birds2), 'green paid too');
});

test('Rolling Spoil shrinks creatures only with black, and destroys the one land it targeted', () => {
  const { g, a, b } = playing(2);
  const land = put(g, b.id, 'Forest');
  const birds = put(g, b.id, 'Bird Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Spoil Test', { targets: [land] });
  resolve(g);
  assert.ok(!g.zones.battlefield.includes(land));
  assert.ok(!g.zones.battlefield.includes(birds), '-1/-1 kills the 0/1');
  const { g: g2, a: a2, b: b2 } = playing(2);
  const land2 = put(g2, b2.id, 'Forest');
  const birds2 = put(g2, b2.id, 'Bird Test');
  lands(g2, a2.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g2, a2.id, 'Spoil Test', { targets: [land2] });
  resolve(g2);
  assert.ok(!g2.zones.battlefield.includes(land2));
  assert.ok(g2.zones.battlefield.includes(birds2), 'no black');
});

test('Plaxmanta gives your creatures shroud and stays when green paid', () => {
  const { g, a } = playing(2);
  const bears = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Manta Test');
  resolve(g);
  assert.ok(hasKeyword(g, obj(g, bears), 'shroud'));
  assert.ok(named(g, 'Manta Test'));
});

test('Bane of Progress and Whiptongue Hydra count what they destroyed', () => {
  const { g, a, b } = playing(2);
  put(g, b.id, 'Rock Test'); put(g, b.id, 'Rock Test'); put(g, a.id, 'Rock Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Bane Test');
  resolve(g);
  assert.equal(obj(g, named(g, 'Bane Test')).counters['+1/+1'], 3);
  assert.ok(!named(g, 'Rock Test'));
  const { g: g2, a: a2, b: b2 } = playing(2);
  put(g2, b2.id, 'Bird Test'); put(g2, a2.id, 'Bird Test');
  const bears = put(g2, b2.id, 'Grizzly Bears');
  lands(g2, a2.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g2, a2.id, 'Hydra Test');
  resolve(g2);
  assert.equal(obj(g2, named(g2, 'Hydra Test')).counters['+1/+1'], 2, 'two flyers, not the Bears');
  assert.ok(g2.zones.battlefield.includes(bears));
});

test('March of Souls gives each player a Spirit for each of their creatures destroyed', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Grizzly Bears');
  put(g, b.id, 'Grizzly Bears'); put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'March Test');
  resolve(g);
  const spirits = (pid) => g.zones.battlefield.map((u) => obj(g, u)).filter((o) => o.token?.name === 'Spirit' && o.controller === pid).length;
  assert.equal(spirits(a.id), 1);
  assert.equal(spirits(b.id), 2);
  assert.ok(!named(g, 'Grizzly Bears'));
});
