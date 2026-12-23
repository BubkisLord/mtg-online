// Activated abilities and static effects, forty-third round: the Fireworks precon's one-off cards and what they need.
// "Counter target instant spell." (Bant Charm), "Equipped creature gets +10/+10 and loses flying." (Colossus Hammer), an
// instant's ability from the hand (Creative Outburst), "When you cast this spell, copy it if you control a … Wizard"
// (Mentor's Guidance), "8 damage divided among X targets" (Meteor Swarm), "the next instant or sorcery spell you cast this
// turn costs {X} less" (Kaza, Maelstrom Muse), and spells by X (Multiple Choice).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Charm Test', '{G}{W}{U}', 'Instant', "Choose one —\n• Destroy target artifact.\n• Put target creature on the bottom of its owner's library.\n• Counter target instant spell."],
  ['Hammer Test', '{1}', 'Artifact — Equipment', 'Equipped creature gets +10/+10 and loses flying.\nEquip {8}', null, ['Equip']],
  ['Outburst Test', '{3}{U}{R}', 'Instant', 'Outburst Test deals 5 damage to any target. Look at the top five cards of your library. Put one of them into your hand and the rest on the bottom of your library in a random order.\n{U/R}{U/R}, Discard this card: Create a Treasure token.'],
  ["Mentor's Guidance", '{2}{U}', 'Sorcery', 'When you cast this spell, copy it if you control a planeswalker, Cleric, Druid, Shaman, Warlock, or Wizard.\nScry 1, then draw a card.'],
  ['Swarm Test', '{X}{R}{R}{R}', 'Sorcery', 'Swarm Test deals 8 damage divided as you choose among X target creatures and/or planeswalkers.'],
  ['Kaza, Roil Chaser', '{U}{R}', 'Legendary Creature — Human Wizard', 'Flying, haste\n{T}: The next instant or sorcery spell you cast this turn costs {X} less to cast, where X is the number of Wizards you control as this ability resolves.', '1/1', ['Flying', 'Haste']],
  ['Multiple Choice', '{X}{U}', 'Sorcery', "If X is 1, scry 1, then draw a card.\nIf X is 2, you may choose a player. They return a creature they control to its owner's hand.\nIf X is 3, create a 4/4 blue and red Elemental creature token.\nIf X is 4 or more, do all of the above."],
  ['Wizard Test', '{U}', 'Creature — Human Wizard', '', '1/1'],
  ['Shock Test', '{R}', 'Instant', 'Shock Test deals 2 damage to any target.'],
  ['Divination Test', '{2}{U}', 'Sorcery', 'Draw two cards.'],
  ['Bird Test', '{U}', 'Creature — Bird', 'Flying', '1/1', ['Flying']],
  ['Ogre Test', '{2}{R}', 'Creature — Ogre', '', '3/3'],
  ['Roll Test', '{U}', 'Instant', 'Roll a d4.'],
];
EXTRA.push(
  ['Valiant Endeavor', '{4}{W}{W}', 'Sorcery', 'Roll two d6 and choose one result. Destroy each creature with power greater than or equal to that result. Then create a number of 2/2 white Knight creature tokens with vigilance equal to the other result.'],
  ['Grave Endeavor', '{4}{B}{B}', 'Sorcery', 'Roll two d10 and choose one result. Return a creature card from your graveyard to the battlefield with a number of +1/+1 counters on it equal to that result. Then each opponent loses X life and you gain X life, where X is the other result.'],
  ["Diviner's Portent", '{3}{U}{U}', 'Sorcery', 'Roll a d20 and add the number of cards in your hand.\n1—14 | Draw X cards.\n15+ | Scry X, then draw X cards.'],
  ['Song of Inspiration', '{3}{G}{G}', 'Sorcery', 'Choose up to two target permanent cards in your graveyard. Roll a d20 and add the total mana value of those cards.\n1—14 | Return those cards to your hand.\n15+ | Return those cards to your hand. You gain life equal to their total mana value.'],
  ['Netherese Puzzle-Ward', '{2}{U}', 'Enchantment', "Focus Beam — At the beginning of your upkeep, roll a d4. Scry X, where X is the result.\nPerfect Illumination — Whenever you roll a die's highest natural result, draw a card."],
);
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 4]), ['Island', 12], ['Mountain', 12], ['Plains', 12], ['Swamp', 12], ['Forest', 12]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)) === n);
// Resolve everything: choices by `pick` (first option otherwise), looks at the library put back as they are
function settle(g, pick = null) {
  for (let i = 0; i < 60; i++) {
    const c = g.choices[0];
    if (c) { const o = (pick && c.options.find(pick)) || null; g.act(c.pid, { type: 'choose', id: c.id, values: o ? [o.value] : c.options.slice(0, Math.max(1, c.min || 0)).map((x) => x.value) }); continue; }
    const pk = g.players.find((p) => g.stateFor(p.id).peek);
    if (pk) { const v = g.stateFor(pk.id).peek; try { g.act(pk.id, { type: 'peekDone', top: (v.cards || []).map((x) => x.uid ?? x) }); } catch { g.act(pk.id, { type: 'peekDone' }); } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    if (g.zones.stack.length) { let moved = false; for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); moved = true; } catch { /* not theirs */ } } if (moved) continue; }
    return;
  }
}

test('statuses', () => {
  for (const n of [...EXTRA.slice(0, 7), ...EXTRA.slice(12)].map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Bant Charm counters an instant', () => {
  const { g, a, b } = playing(2);
  lands(g, b.id, 'Mountain');
  const shock = cast(g, b.id, 'Shock Test', { targets: [a.id] });
  lands(g, a.id, 'Forest', 'Plains', 'Island');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Charm Test'), modes: [2], targets: [shock] });
  settle(g);
  assert.equal(a.life, 20);
});

test('Colossus Hammer: +10/+10 and no flying', () => {
  const { g, a } = playing(2);
  const bird = put(g, a.id, 'Bird Test');
  const h = put(g, a.id, 'Hammer Test');
  obj(g, h).attachedTo = bird;
  const c = characteristics(g, obj(g, bird));
  assert.equal(c.power, 11); assert.ok(!c.keywords.has('flying'));
});

test('Creative Outburst: discard it from the hand for a Treasure', () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Island', 'Mountain');
  const u = toHand(g, a.id, 'Outburst Test');
  const i = g.stateFor(a.id).mana.abilities[u]?.findIndex((x) => /Treasure/.test(x.text));
  assert.ok(i >= 0, 'offered from the hand');
  g.act(a.id, { type: 'activate', uid: u, index: i }); settle(g);
  assert.equal(T.tokens(g, 'Treasure').length, 1);
  assert.ok(zone(g, a.id, 'graveyard').some((x) => g.cardName(obj(g, x)) === 'Outburst Test'));
});

test("Mentor's Guidance is copied with a Wizard, not without", () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Island', 'Island');
  let u = toHand(g, a.id, "Mentor's Guidance");
  const h0 = zone(g, a.id, 'hand').length;
  cast(g, a.id, "Mentor's Guidance", { uid: u }); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, h0); // cast one, drew one
  put(g, a.id, 'Wizard Test');
  u = toHand(g, a.id, "Mentor's Guidance");
  const h1 = zone(g, a.id, 'hand').length;
  cast(g, a.id, "Mentor's Guidance", { uid: u }); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, h1 + 1); // cast one, drew two
});

test('Meteor Swarm: 8 damage among exactly X targets', () => {
  const { g, a, b } = playing(2);
  const o1 = put(g, b.id, 'Ogre Test'), o2 = put(g, b.id, 'Ogre Test');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  assert.throws(() => cast(g, a.id, 'Swarm Test', { x: 2, targets: [o1] }));
  cast(g, a.id, 'Swarm Test', { x: 2, targets: [o1, o2] });
  settle(g, (o) => o.value === '4');
  assert.equal(named(g, 'Ogre Test').length, 0);
});

test('Kaza makes the next instant or sorcery cheaper by the Wizards you control', () => {
  const { g, a } = playing(2);
  const k = put(g, a.id, 'Kaza, Roil Chaser');
  put(g, a.id, 'Wizard Test');
  lands(g, a.id, 'Island');
  g.act(a.id, { type: 'activate', uid: k, index: 0 }); settle(g);
  cast(g, a.id, 'Divination Test'); settle(g); // {2}{U} for {U}
  assert.ok(zone(g, a.id, 'graveyard').some((x) => g.cardName(obj(g, x)) === 'Divination Test'));
  assert.ok(!(a.emblems || []).some((e) => /next instant/.test(e.text)), 'only the next one');
});

test('Multiple Choice: X = 2 returns a creature, X = 4 does it all', () => {
  const { g, a, b } = playing(2);
  put(g, b.id, 'Ogre Test');
  lands(g, a.id, ...Array(5).fill('Island'));
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Multiple Choice'), x: 2 });
  settle(g, (o) => o.value === b.id);
  assert.equal(named(g, 'Ogre Test').length, 0);
  assert.equal(T.tokens(g, 'Elemental').length, 0);
  for (const u of g.zones.battlefield) obj(g, u).tapped = false;
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Multiple Choice'), x: 4 });
  settle(g, (o) => o.value === 'none');
  assert.equal(T.tokens(g, 'Elemental').length, 1);
});

test('Valiant Endeavor: wipes by the chosen die and makes Knights by the other', () => {
  const { g, a, b } = playing(2);
  put(g, b.id, 'Ogre Test'); put(g, a.id, 'Bird Test');
  lands(g, a.id, ...Array(6).fill('Plains'));
  cast(g, a.id, 'Valiant Endeavor'); settle(g);
  const { result, other } = g.lastRoll;
  assert.equal(named(g, 'Ogre Test').length, result <= 3 ? 0 : 1);
  assert.equal(named(g, 'Bird Test').length, result <= 1 ? 0 : 1);
  assert.equal(T.tokens(g, 'Knight').length, other);
});

test('Grave Endeavor: back with counters by one die, drain by the other', () => {
  const { g, a, b } = playing(2);
  const ogre = toHand(g, a.id, 'Ogre Test');
  g.act(a.id, { type: 'move', uid: ogre, to: 'graveyard' });
  lands(g, a.id, ...Array(6).fill('Swamp'));
  cast(g, a.id, 'Grave Endeavor'); settle(g);
  const { result, other } = g.lastRoll;
  const o = named(g, 'Ogre Test')[0];
  assert.ok(o, 'returned');
  assert.equal(obj(g, o).counters?.['+1/+1'] || 0, result);
  assert.equal(b.life, 20 - other); assert.equal(a.life, 20 + other);
});

test("Diviner's Portent draws X (the roll plus the hand)", () => {
  const { g, a } = playing(2);
  lands(g, a.id, ...Array(5).fill('Island'));
  const u = toHand(g, a.id, "Diviner's Portent");
  const lib = zone(g, a.id, 'library').length;
  cast(g, a.id, "Diviner's Portent", { uid: u }); settle(g);
  assert.equal(lib - zone(g, a.id, 'library').length, Math.min(lib, g.lastRoll.result));
});

test('Song of Inspiration returns two permanent cards; 15 or more also gains their mana value', () => {
  const { g, a } = playing(2);
  const o1 = toHand(g, a.id, 'Ogre Test'), o2 = toHand(g, a.id, 'Bird Test');
  g.act(a.id, { type: 'move', uid: o1, to: 'graveyard' }); g.act(a.id, { type: 'move', uid: o2, to: 'graveyard' });
  const ys = zone(g, a.id, 'graveyard').filter((u) => ['Ogre Test', 'Bird Test'].includes(g.cardName(obj(g, u))));
  lands(g, a.id, ...Array(5).fill('Forest'));
  cast(g, a.id, 'Song of Inspiration', { targets: ys }); settle(g);
  assert.equal(g.lastRoll.added, 4);
  assert.ok(['Ogre Test', 'Bird Test'].every((n) => zone(g, a.id, 'hand').some((u) => g.cardName(obj(g, u)) === n)));
  assert.equal(a.life, 20 + (g.lastRoll.result >= 15 ? 4 : 0));
});

test('Netherese Puzzle-Ward draws on a die’s highest natural result', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Netherese Puzzle-Ward');
  lands(g, a.id, 'Island');
  let max = 0, drawn = 0;
  for (let i = 0; i < 10; i++) {
    obj(g, named(g, 'Island')[0]).tapped = false;
    const u = toHand(g, a.id, 'Roll Test');
    const lib = zone(g, a.id, 'library').length;
    cast(g, a.id, 'Roll Test', { uid: u }); settle(g);
    if (g.lastRoll.result === 4) max++;
    drawn += lib - zone(g, a.id, 'library').length;
    g.act(a.id, { type: 'move', uid: zone(g, a.id, 'graveyard').find((x) => g.cardName(obj(g, x)) === 'Roll Test'), to: 'library' });
  }
  assert.equal(drawn, max);
});

// ---- Aura of Courage
const EXTRA2 = [
  ["Gryff's Boon", '{W}', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +1/+0 and has flying.\n{3}{W}: Return this card from your graveyard to the battlefield attached to target creature. Activate only as a sorcery.', null, ['Enchant']],
  ['Holy Avenger', '{3}{W}', 'Artifact — Equipment', 'Equipped creature has double strike.\nWhenever equipped creature deals combat damage, you may put an Aura card from your hand onto the battlefield attached to it.\nEquip {2}{W}', null, ['Equip']],
  ['Sword of Hours', '{2}', 'Artifact — Equipment', 'Whenever equipped creature attacks, put a +1/+1 counter on it.\nWhenever equipped creature deals combat damage, roll a d12. If the result is greater than the damage dealt or the result is 12, double the number of +1/+1 counters on that creature.\nEquip {2}', null, ['Equip']],
  ['Belt of Giant Strength', '{4}', 'Artifact — Equipment', 'Equipped creature has base power and toughness 10/10.\nEquip {10}. This ability costs {X} less to activate, where X is the power of the creature it targets.', null, ['Equip']],
  ['Catti-brie of Mithral Hall', '{2}{G}{W}', 'Legendary Creature — Human Archer', 'Reach, first strike\nWhenever Catti-brie attacks, put a +1/+1 counter on it for each Equipment attached to it.\n{1}, Remove all +1/+1 counters from Catti-brie: It deals X damage to target attacking or blocking creature an opponent controls, where X is the number of counters removed this way.', '2/2', ['Reach', 'First strike']],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Giant Test', '{4}{G}', 'Creature — Giant', '', '7/7'],
];
const db2 = dbWith(EXTRA2);
const T2 = table(Object.fromEntries([...EXTRA2.map((c) => [c[0], 3]), ['Plains', 12], ['Forest', 12]]), db2);
const toAttack = (g, p, uid, target) => { for (let i = 0; i < 12 && g.turn.step !== 'attackers'; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g); } g.act(p.id, { type: 'attack', uid, target }); g.act(p.id, { type: 'declareAttackers' }); settle(g); };
const throughDamage = (g, a, b) => { try { g.act(b.id, { type: 'declareBlockers' }); } catch { /* */ } settle(g); for (let i = 0; i < 6 && !['end', 'main2'].includes(g.turn.step); i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(g); } };

test('Aura of Courage statuses', () => {
  for (const n of EXTRA2.slice(0, 5).map((c) => c[0])) assert.equal(scriptStatus(db2.named(n)), 'full', n);
});

test("Gryff's Boon comes back from the graveyard onto a creature", () => {
  const { g, a } = T2.playing(2);
  const bear = T2.put(g, a.id, 'Bear Test');
  T2.lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains');
  const u = T2.toHand(g, a.id, "Gryff's Boon");
  g.act(a.id, { type: 'move', uid: u, to: 'graveyard' });
  const gu = T2.zone(g, a.id, 'graveyard').find((x) => g.cardName(T2.obj(g, x)) === "Gryff's Boon");
  g.act(a.id, { type: 'activate', uid: gu, index: 0, targets: [bear] }); settle(g);
  const c = characteristics(g, T2.obj(g, bear));
  assert.equal(c.power, 3); assert.ok(c.keywords.has('flying'));
});

test('Belt of Giant Strength: equip costs {10} less the power of its target', () => {
  const { g, a } = T2.playing(2);
  const giant = T2.put(g, a.id, 'Giant Test');
  const belt = T2.put(g, a.id, 'Belt of Giant Strength');
  T2.lands(g, a.id, 'Forest', 'Forest', 'Forest');
  const i = g.stateFor(a.id).mana.abilities[belt].findIndex((x) => /^Equip/.test(x.text));
  g.act(a.id, { type: 'activate', uid: belt, index: i, targets: [giant] }); settle(g);
  assert.equal(T2.obj(g, belt).attachedTo, giant);
  assert.equal(characteristics(g, T2.obj(g, giant)).power, 10);
});

test('Sword of Hours: a counter on attack, then a d12 that may double them; Catti-brie shoots her counters', () => {
  const { g, a, b } = T2.playing(2);
  const bear = T2.put(g, a.id, 'Bear Test');
  const sw = T2.put(g, a.id, 'Sword of Hours');
  T2.obj(g, sw).attachedTo = bear;
  toAttack(g, a, bear, b.id);
  assert.equal(T2.obj(g, bear).counters?.['+1/+1'], 1);
  throughDamage(g, a, b);
  const r = g.lastRoll?.result;
  assert.ok(r >= 1 && r <= 12, 'rolled a d12');
  assert.equal(T2.obj(g, bear).counters?.['+1/+1'], r > 3 || r === 12 ? 2 : 1);
});

test('Catti-brie: counters from her Equipment, then she removes them to shoot an attacker', () => {
  const { g, a, b } = T2.playing(2);
  const cb = T2.put(g, a.id, 'Catti-brie of Mithral Hall');
  const sw = T2.put(g, a.id, 'Sword of Hours'); T2.obj(g, sw).attachedTo = cb;
  toAttack(g, a, cb, b.id);
  assert.equal(T2.obj(g, cb).counters?.['+1/+1'], 2); // one from her, one from the Sword
  const giant = T2.put(g, b.id, 'Giant Test');
  T2.obj(g, giant).attacking = a.id;
  T2.lands(g, a.id, 'Forest');
  g.act(a.id, { type: 'activate', uid: cb, index: 0, targets: [giant] }); settle(g);
  assert.equal(T2.obj(g, cb).counters?.['+1/+1'] || 0, 0);
  assert.equal(T2.obj(g, giant).damage || 0, 2);
});

test('Holy Avenger puts an Aura from the hand onto its creature after combat damage', () => {
  const { g, a, b } = T2.playing(2);
  const bear = T2.put(g, a.id, 'Bear Test');
  const av = T2.put(g, a.id, 'Holy Avenger'); T2.obj(g, av).attachedTo = bear;
  T2.toHand(g, a.id, "Gryff's Boon");
  toAttack(g, a, bear, b.id);
  try { g.act(b.id, { type: 'declareBlockers' }); } catch { /* */ }
  settle(g, (o) => o.value !== 'none');
  for (let i = 0; i < 6 && !['end', 'main2'].includes(g.turn.step); i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(g, (o) => o.value !== 'none'); }
  const boon = g.zones.battlefield.find((u) => g.cardName(T2.obj(g, u)) === "Gryff's Boon");
  assert.ok(boon && T2.obj(g, boon).attachedTo === bear);
  assert.ok(b.life <= 20 - 4, 'double strike');
});
