// Activated abilities and static effects, fifteenth round: "target permanent you own" (Staff of Compleation), "target
// Vehicle you control" becoming a creature (Peacewalker Colossus), defenders attacking this turn (Wakestone Gargoyle),
// "Activate only during the end of combat step" (Desert), damage equal to the discarded card's mana value (Mercurial
// Chemister), mill then return a creature card to the battlefield tapped (Port of Karfell), and mana equal to the
// greatest toughness among your other creatures (Arbor Adherent).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { cantAttack } from '../server/game/combat.js';
import { manaAbilitiesOf } from '../server/game/mana.js';
import { abilityIf } from '../server/game/abilities.js';

const EXTRA = [
  ['Staff Test', '{5}', 'Artifact', '{T}: Destroy target permanent you own.'],
  ['Colossus Test', '{2}{W}', 'Artifact Creature — Golem', '{1}{W}: Another target Vehicle you control becomes an artifact creature until end of turn.', '4/4'],
  ['Gargoyle Test', '{3}{W}', 'Creature — Gargoyle', 'Defender, flying\n{1}{W}: Creatures you control with defender can attack this turn as though they didn\'t have defender.', '3/4', ['Defender', 'Flying']],
  ['Desert Test', '', 'Land — Desert', '{T}: Add {C}.\n{T}: This land deals 1 damage to target attacking creature. Activate only during the end of combat step.'],
  ['Chemister Test', '{3}{U}{R}', 'Creature — Human Wizard', '{U}, {T}: Draw two cards.\n{R}, {T}, Discard a card: This creature deals damage to target creature equal to the discarded card\'s mana value.', '2/3'],
  ['Port Test', '', 'Land', '{T}: Add {U}.\n{3}{U}{B}{B}, {T}, Sacrifice this land: Mill four cards, then return a creature card from your graveyard to the battlefield tapped.'],
  ['Adherent Test', '{3}{G}', 'Creature — Elf Druid', '{T}: Add one mana of any color.\n{T}: Add X mana of any one color, where X is the greatest toughness among other creatures you control.', '1/1'],
  ['Cart Test', '{2}', 'Artifact — Vehicle', 'Crew 2', '3/3'],
  ['Wall Test', '{1}{W}', 'Creature — Wall', 'Defender', '0/5', ['Defender']],
  ['Ogre Test', '{4}{R}', 'Creature — Ogre', '', '5/5'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Wall Test', 6], ['Grizzly Bears', 6], ['Forest', 8], ['Island', 10], ['Plains', 10], ['Swamp', 10], ['Mountain', 8]]), db);
const { playing, obj, lands, put, toHand, zone, choiceOf } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const on = (g, u) => g.zones.battlefield.includes(u);
const act = (g, pid, uid, extra = {}) => { g.act(pid, { type: 'activate', uid, index: extra.index ?? 0, ...extra }); resolve(g); };

test('every card here plays fully', () => {
  for (const [name] of EXTRA.slice(0, 7)) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Staff of Compleation destroys only a permanent you own', () => {
  const { g, a, b } = playing(2);
  const staff = put(g, a.id, 'Staff Test');
  const mine = put(g, a.id, 'Grizzly Bears'), theirs = put(g, b.id, 'Grizzly Bears');
  assert.throws(() => g.act(a.id, { type: 'activate', uid: staff, index: 0, targets: [theirs] }));
  act(g, a.id, staff, { targets: [mine] });
  assert.ok(!on(g, mine) && on(g, theirs));
});

test('Peacewalker Colossus animates another Vehicle; Wakestone Gargoyle lets defenders attack', () => {
  const { g, a } = playing(2);
  const col = put(g, a.id, 'Colossus Test'), cart = put(g, a.id, 'Cart Test');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains');
  assert.ok(!characteristics(g, obj(g, cart)).creature);
  act(g, a.id, col, { targets: [cart] });
  assert.ok(characteristics(g, obj(g, cart)).creature);
  const garg = put(g, a.id, 'Gargoyle Test'), wall = put(g, a.id, 'Wall Test');
  obj(g, wall).summoningSick = false;
  assert.match(cantAttack(g, obj(g, wall)) || '', /defender/);
  act(g, a.id, garg);
  assert.ok(!/defender/.test(cantAttack(g, obj(g, wall)) || ''));
});

test('Desert works only in the end of combat step', () => {
  const { g, a } = playing(2);
  const d = put(g, a.id, 'Desert Test');
  const ctx = { controller: a.id, source: d };
  g.turn.step = 'main1';
  assert.ok(!abilityIf(g, { step: 'endCombat' }, ctx));
  g.turn.step = 'endCombat';
  assert.ok(abilityIf(g, { step: 'endCombat' }, ctx));
});

test('Mercurial Chemister deals the discarded card\'s mana value', () => {
  const { g, a, b } = playing(2);
  const chem = put(g, a.id, 'Chemister Test');
  obj(g, chem).summoningSick = false;
  const ogre = put(g, b.id, 'Ogre Test');
  const card = toHand(g, a.id, 'Ogre Test');
  lands(g, a.id, 'Mountain');
  act(g, a.id, chem, { index: 1, targets: [ogre], discard: card });
  assert.ok(!on(g, ogre), 'five damage');
});

test('Port of Karfell mills four and returns a creature card tapped; Arbor Adherent taps for the biggest toughness', () => {
  const { g, a } = playing(2);
  for (const n of ['Adherent Test', 'Wall Test']) toHand(g, a.id, n); // one of each held, so the mill can't take them all
  const port = put(g, a.id, 'Port Test');
  const bear = toHand(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'move', uid: bear, to: 'graveyard' });
  lands(g, a.id, 'Island', 'Island', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  act(g, a.id, port, { index: 0 });
  const ch = choiceOf(g, a.id);
  assert.ok(ch && ch.min === 1);
  g.act(a.id, { type: 'choose', id: ch.id, values: [ch.options.find((o) => /Grizzly/.test(o.label))?.value ?? ch.options[0].value] });
  resolve(g);
  const back = g.zones.battlefield.map((u) => obj(g, u)).find((o) => o.controller === a.id && characteristics(g, o).creature);
  assert.ok(back?.tapped);
  const adh = put(g, a.id, 'Adherent Test');
  put(g, a.id, 'Wall Test');
  const abs = manaAbilitiesOf(g, obj(g, adh));
  assert.ok(abs.some((x) => x.choices.length === 5 && x.choices[0].length === 5), 'five of one colour');
});
