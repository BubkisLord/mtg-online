// Activated abilities and static effects, forty-fifth round: the Dungeons of Death precon's one-off cards. "target
// nonartifact, nonblack creature" (Shriekmaw), draw cards equal to its power then discard, "Whenever you cycle or discard
// another card", a clone with an added ability (Phantasmal Image), a token named for its own creature type (Minn), an
// Equipment's attacks-or-blocks trigger (Wand of Orcus), exile-and-return at your next upkeep (Vanish into Memory), a d20
// plus creatures that died this turn (Revivify), keep one of each type (Cataclysmic Gearhulk), room abilities twice (Hama
// Pashar), Nihiloor, and a lock for as long as an artifact stays tapped (Immovable Rod).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { cantAttack } from '../server/game/combat.js';
import { untapOne, settle as runTriggers } from '../server/game/triggers.js';

const EXTRA = [
  ['Shriekmaw', '{4}{B}', 'Creature — Elemental', 'Fear\nWhen this creature enters, destroy target nonartifact, nonblack creature.\nEvoke {1}{B}', '3/2', ['Fear', 'Evoke']],
  ['Champion of Wits', '{2}{U}', 'Creature — Naga Wizard', 'When this creature enters, you may draw cards equal to its power. If you do, discard two cards.\nEternalize {5}{U}{U}', '2/1', ['Eternalize']],
  ['Curator of Mysteries', '{2}{U}{U}', 'Creature — Sphinx', 'Flying\nWhenever you cycle or discard another card, scry 1.\nCycling {U}', '4/4', ['Flying', 'Cycling']],
  ['Phantasmal Image', '{1}{U}', 'Creature — Illusion', 'You may have this creature enter as a copy of any creature on the battlefield, except it\'s an Illusion in addition to its other types and it has "When this creature becomes the target of a spell or ability, sacrifice it."', '0/0'],
  ['Minn, Wily Illusionist', '{1}{U}{U}', 'Legendary Creature — Gnome Wizard', 'Whenever you draw your second card each turn, create a 1/1 blue Illusion creature token with "This token gets +1/+0 for each other Illusion you control."\nWhenever an Illusion you control dies, you may put a permanent card with mana value less than or equal to that creature\'s power from your hand onto the battlefield.', '1/3'],
  ['Wand of Orcus', '{2}{B}', 'Legendary Artifact — Equipment', 'Whenever equipped creature attacks or blocks, it and Zombies you control gain deathtouch until end of turn.\nWhenever equipped creature deals combat damage to a player, create that many 2/2 black Zombie creature tokens.\nEquip {3}', null, ['Equip']],
  ['Vanish into Memory', '{2}{W}{U}', 'Instant', "Exile target creature. You draw cards equal to that creature's power. At the beginning of your next upkeep, return that card to the battlefield under its owner's control. If you do, discard cards equal to that creature's toughness."],
  ['Revivify', '{2}{W}', 'Instant', 'Roll a d20 and add the number of creature cards in your graveyard that were put there from the battlefield this turn.\n1—14 | Return all creature cards in your graveyard that were put there from the battlefield this turn to your hand.\n15+ | Return those cards from your graveyard to the battlefield.'],
  ['Cataclysmic Gearhulk', '{3}{W}{W}', 'Artifact Creature — Construct', 'Vigilance\nWhen this creature enters, each player chooses an artifact, a creature, an enchantment, and a planeswalker from among the nonland permanents they control, then sacrifices the rest.', '4/5', ['Vigilance']],
  ['Hama Pashar, Ruin Seeker', '{1}{W}{U}', 'Legendary Creature — Human Wizard', 'Room abilities of dungeons you own trigger an additional time.', '2/3'],
  ['Nihiloor', '{2}{W}{U}{B}', 'Legendary Creature — Horror', "When Nihiloor enters, for each opponent, tap up to one untapped creature you control. When you do, gain control of target creature that player controls with power less than or equal to the tapped creature's power for as long as you control Nihiloor.\nWhenever you attack with a creature an opponent owns, you gain 2 life and that player loses 2 life.", '3/5'],
  ['Immovable Rod', '{W}', 'Artifact', "You may choose not to untap this artifact during your untap step.\nWhenever this artifact becomes untapped, venture into the dungeon.\n{3}{W}, {T}: For as long as this artifact remains tapped, another target permanent loses all abilities and can't attack or block."],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Giant Test', '{4}{G}', 'Creature — Giant', '', '5/5'],
  ['Zombie Test', '{1}{B}', 'Creature — Zombie', '', '2/2'],
  ['Totem Test', '{2}', 'Artifact', ''],
  ['Charm Test', '{1}{W}', 'Enchantment', ''],
  ['Idol Test', '{2}', 'Artifact', ''],
  ['Trinket Test', '{1}', 'Artifact', ''],
  ['Ping Test', '{R}', 'Instant', 'Ping Test deals 1 damage to any target.'],
  ['Wrath Test', '{2}{W}', 'Sorcery', 'Destroy all creatures.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Island', 12], ['Plains', 12], ['Swamp', 12], ['Mountain', 6]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)) === n);
function settle(g, pick = null) {
  for (let i = 0; i < 60; i++) {
    const c = g.choices[0];
    if (c) { const o = (pick && c.options.find(pick)) || null; g.act(c.pid, { type: 'choose', id: c.id, values: o ? [o.value] : c.options.slice(0, Math.max(1, c.min || 0)).map((x) => x.value) }); continue; }
    const pk = g.players.find((p) => g.stateFor(p.id).peek);
    if (pk) { try { g.act(pk.id, { type: 'peekDone', top: (g.stateFor(pk.id).peek.cards || []).map((x) => x.uid ?? x) }); } catch { g.act(pk.id, { type: 'peekDone' }); } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const toAttack = (g, p, uid, target) => { for (let i = 0; i < 12 && g.turn.step !== 'attackers'; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g); } g.act(p.id, { type: 'attack', uid, target }); g.act(p.id, { type: 'declareAttackers' }); settle(g); };
const throughDamage = (g, a, b) => { try { g.act(b.id, { type: 'declareBlockers' }); } catch { /* */ } settle(g); for (let i = 0; i < 6 && !['end', 'main2'].includes(g.turn.step); i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(g); } };

test('statuses', () => {
  for (const n of EXTRA.slice(0, 12).map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Shriekmaw destroys a nonartifact, nonblack creature', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, b.id, 'Bear Test');
  const z = put(g, b.id, 'Zombie Test');
  lands(g, a.id, ...Array(5).fill('Swamp'));
  cast(g, a.id, 'Shriekmaw'); settle(g, (o) => o.value === z);
  assert.equal(named(g, 'Bear Test').length, 0, 'the Zombie (black) was never a choice');
  assert.equal(obj(g, z).zone, 'battlefield');
});

test('Champion of Wits draws its power, then discards two', () => {
  const { g, a } = playing(2);
  lands(g, a.id, ...Array(3).fill('Island'));
  const u = toHand(g, a.id, 'Champion of Wits');
  const h = zone(g, a.id, 'hand').length, lib = zone(g, a.id, 'library').length;
  cast(g, a.id, 'Champion of Wits', { uid: u }); settle(g, (o) => o.value === 'yes');
  assert.equal(zone(g, a.id, 'library').length, lib - 2);
  assert.equal(zone(g, a.id, 'hand').length, h - 1 + 2 - 2);
});

test('Curator of Mysteries scries when you discard another card', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Curator of Mysteries');
  lands(g, a.id, ...Array(3).fill('Island'));
  toHand(g, a.id, 'Bear Test');
  cast(g, a.id, 'Champion of Wits'); settle(g, (o) => o.value === 'yes');
  assert.ok(g.events.filter((e) => /scrie/.test(e.text || '')).length >= 1, 'scried');
});

test('Phantasmal Image copies, is an Illusion, and dies when targeted', () => {
  const { g, a, b } = playing(2);
  put(g, b.id, 'Giant Test');
  lands(g, a.id, ...Array(2).fill('Island'));
  cast(g, a.id, 'Phantasmal Image'); settle(g);
  const img = g.zones.battlefield.find((u) => obj(g, u).controller === a.id && characteristics(g, obj(g, u)).power === 5);
  assert.ok(img, 'a 5/5 copy');
  assert.match(characteristics(g, obj(g, img)).type, /Illusion/);
  lands(g, b.id, 'Mountain');
  cast(g, b.id, 'Ping Test', { targets: [img] }); settle(g);
  assert.equal(obj(g, img)?.zone === 'battlefield', false);
});

test('Minn: the second draw makes an Illusion that counts the others; a dying Illusion puts a card in', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Minn, Wily Illusionist');
  lands(g, a.id, ...Array(3).fill('Island'));
  cast(g, a.id, 'Champion of Wits'); settle(g, (o) => o.value === 'yes');
  const ill = named(g, "Illusion token");
  assert.ok(ill.length >= 1, 'an Illusion token');
  const t = ill[0];
  toHand(g, a.id, 'Trinket Test');
  // two Illusions: each gets +1/+0
  if (ill.length >= 2) assert.equal(characteristics(g, obj(g, t)).power, 2);
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Ping Test', { targets: [t] }); settle(g, (o) => /Trinket/.test(o.label || ''));
  assert.ok(named(g, 'Trinket Test').length >= 1, 'put the Trinket (mana value 1) onto the battlefield');
});

test('Wand of Orcus: deathtouch on attack, Zombies for the damage', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, a.id, 'Bear Test');
  const z = put(g, a.id, 'Zombie Test');
  const w = put(g, a.id, 'Wand of Orcus');
  obj(g, w).attachedTo = bear;
  for (const u of [bear, z]) obj(g, u).summoningSick = false;
  toAttack(g, a, bear, b.id);
  assert.ok(hasKeyword(g, obj(g, bear), 'deathtouch'));
  assert.ok(hasKeyword(g, obj(g, z), 'deathtouch'));
  throughDamage(g, a, b);
  assert.equal(b.life, 18);
  assert.equal(named(g, "Zombie token").length, 2);
});

test('Vanish into Memory: draw its power, back at your next upkeep, discard its toughness', () => {
  const { g, a, b } = playing(2);
  const giant = put(g, b.id, 'Giant Test');
  lands(g, a.id, 'Plains', 'Plains', 'Island', 'Island');
  const u = toHand(g, a.id, 'Vanish into Memory');
  const lib = zone(g, a.id, 'library').length;
  cast(g, a.id, 'Vanish into Memory', { uid: u, targets: [giant] }); settle(g);
  assert.equal(named(g, 'Giant Test').length, 0);
  assert.equal(zone(g, a.id, 'library').length, lib - 5);
  endTurn(g, a.id); settle(g);
  for (let i = 0; i < 4 && named(g, 'Giant Test').length === 0; i++) { endTurn(g, g.turn.active); settle(g); }
  const back = named(g, 'Giant Test')[0];
  assert.ok(back, 'returned');
  assert.equal(obj(g, back).controller, b.id);
  assert.ok(g.events.some((e) => /discard/i.test(e.text || '') && /P0|discarded/.test(e.text || '')));
});

test('Revivify returns the creatures that died this turn', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Bear Test'); put(g, a.id, 'Zombie Test');
  lands(g, a.id, ...Array(6).fill('Plains'));
  cast(g, a.id, 'Wrath Test'); settle(g);
  cast(g, a.id, 'Revivify'); settle(g);
  const r = g.lastRoll.result;
  if (r >= 15) assert.equal(named(g, 'Bear Test').length + named(g, 'Zombie Test').length, 2);
  else assert.equal(zone(g, a.id, 'graveyard').filter((u) => /Test$/.test(g.cardName(obj(g, u))) && /Bear|Zombie/.test(g.cardName(obj(g, u)))).length, 0);
});

test('Cataclysmic Gearhulk: each player keeps one of each type', () => {
  const { g, a, b } = playing(2);
  put(g, b.id, 'Bear Test'); const keep = put(g, b.id, 'Giant Test');
  put(g, b.id, 'Totem Test'); put(g, b.id, 'Charm Test');
  put(g, b.id, 'Idol Test');
  lands(g, a.id, ...Array(5).fill('Plains'));
  cast(g, a.id, 'Cataclysmic Gearhulk'); settle(g, (o) => o.value === keep || /Totem/.test(o.label || ''));
  assert.deepEqual(['Bear Test', 'Giant Test', 'Totem Test', 'Idol Test', 'Charm Test'].map((n) => named(g, n).length), [0, 1, 1, 0, 1]);
  assert.equal(named(g, 'Cataclysmic Gearhulk').length, 1);
});

test('Hama Pashar: a room ability triggers twice', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Hama Pashar, Ruin Seeker');
  const rod = put(g, a.id, 'Immovable Rod');
  obj(g, rod).tapped = true;
  for (let i = 0; i < 4 && !a.dungeon; i++) { endTurn(g, g.turn.active); settle(g, (o) => /Lost Mine/.test(o.label || '')); }
  assert.equal(a.dungeon?.name, 'Lost Mine of Phandelver');
  assert.equal(g.events.filter((e) => /Cave Entrance/.test(e.text || '') && /stack/.test(e.text || '')).length, 2, 'the room ability triggered twice');
});

test('Nihiloor takes a smaller creature and drains when it attacks', () => {
  const { g, a, b } = playing(2);
  const giant = put(g, a.id, 'Giant Test');
  const bear = put(g, b.id, 'Bear Test');
  lands(g, a.id, 'Plains', 'Island', 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Nihiloor'); settle(g, (o) => o.value === giant || o.value === bear);
  assert.equal(obj(g, bear).controller, a.id);
  assert.equal(obj(g, giant).tapped, true);
  obj(g, bear).summoningSick = false;
  toAttack(g, a, bear, b.id);
  assert.equal(a.life, 22); assert.equal(b.life, 18);
});

test('Immovable Rod: a lock for as long as it stays tapped', () => {
  const { g, a, b } = playing(2);
  const rod = put(g, a.id, 'Immovable Rod');
  const giant = put(g, b.id, 'Giant Test');
  lands(g, a.id, ...Array(4).fill('Plains'));
  g.act(a.id, { type: 'activate', uid: rod, index: 0, targets: [giant] }); settle(g);
  obj(g, giant).summoningSick = false;
  assert.match(String(cantAttack(g, obj(g, giant), a.id)), /can't attack or block/);
  assert.equal([...characteristics(g, obj(g, giant)).keywords].length, 0);
  endTurn(g, a.id); settle(g);
  endTurn(g, b.id); settle(g);
  assert.equal(obj(g, rod).tapped, true, 'stays tapped while the lock holds');
  untapOne(g, obj(g, rod)); runTriggers(g); settle(g);
  assert.doesNotMatch(String(cantAttack(g, obj(g, giant), a.id)), /can't attack or block/, 'the lock ended');
  assert.equal(obj(g, giant).lockedBy, undefined);
});
