// Card automation, sixteenth round: modes that were the one gap on modal cards. "Target player gains
// 5 life", "Exile target player's graveyard", "Discard your hand, then draw four cards", "twice X",
// "Return all creature tokens", "Destroy all battles", "for each attacking creature", shield counters
// (rule 122.1c) and keyword counters (a flying counter gives flying).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { draftScript } from '../server/cards/drafter.js';
import { endTurn } from './helpers.js';
import { decide } from '../server/game/bot.js';

const EXTRA = [
  ['Gift Test', '{W}', 'Instant', 'Target player gains 5 life.'],
  ['Bog Test', '{B}', 'Instant', "Exile target player's graveyard."],
  ['Wheel Test', '{1}{R}', 'Sorcery', 'Discard your hand, then draw four cards.'],
  ['Dream Test', '{X}{U}', 'Sorcery', 'Target player mills twice X cards.'],
  ['Shield Test', '{W}', 'Instant', 'Put a shield counter on target creature. You gain 3 life.'],
  ['Wing Test', '{U}', 'Instant', 'Put a flying counter on target creature.'],
  ['Shock Test', '{R}', 'Instant', 'Shock Test deals 2 damage to any target.'],
  ['Murder Test', '{B}', 'Instant', 'Destroy target creature.'],
  ['Tide Test', '{U}', 'Sorcery', "Return all creature tokens to their owners' hands."],
  ['Impetus Test', '{2}{R}', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +2/+2 and is goaded.\nWhenever enchanted creature attacks, you create a Treasure token.'],
  ['Destiny Test', '{2}{W}{W}', 'Enchantment — Aura', "Enchant creature\nEnchanted creature gets +4/+4, has flying and first strike, and is an Angel in addition to its other types.\nWhen enchanted creature dies, return this card to its owner's hand."],
  ['Armor Test', '{W}', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +1/+1 for each enchantment you control and has first strike.'],
  ['Improv Test', '{4}{U}', 'Sorcery', "Improvise (Your artifacts can help cast this spell. Each artifact you tap after you're done activating mana abilities pays for {1}.)\nDraw two cards.", null, ['Improvise']],
  ['Rock Test', '{1}', 'Artifact', ''],
  ['Cannon Test', '{5}{U}', 'Artifact Creature — Turtle Warrior', "Whenever this creature or another artifact you control enters, put a +1/+1 counter on this creature. It can't be blocked this turn.", '4/4'],
  ['Embalm Test', '{1}{W}', 'Creature — Human Cleric', 'When this creature enters, you gain 2 life.\nEmbalm {3}{W} ({3}{W}, Exile this card from your graveyard: Create a token that\'s a copy of it, except it\'s a white Zombie Human Cleric with no mana cost. Embalm only as a sorcery.)', '2/2', ['Embalm']],
  ['Eternal Test', '{2}{U}', 'Creature — Human Wizard', 'When this creature enters, draw a card.\nEternalize {5}{U}{U} ({5}{U}{U}, Exile this card from your graveyard: Create a token that\'s a copy of it, except it\'s a 4/4 black Zombie Human Wizard with no mana cost. Eternalize only as a sorcery.)', '1/1', ['Eternalize']],
  ['Mode Test', '{1}{W}{U}', 'Instant', 'Choose one —\n• Target player gains 5 life.\n• Draw a card for each attacking creature.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 4], ['Rock Test', 6], ['Embalm Test', 2], ['Plains', 10], ['Island', 10], ['Swamp', 10], ['Mountain', 10]]), db);
const { playing, obj, lands, put, toHand, zone, throwsGame } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const cast = (g, pid, name, extra = {}) => { g.act(pid, { type: 'cast', uid: toHand(g, pid, name), ...extra }); resolve(g); };

test('drafts', () => {
  for (const n of EXTRA.map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
  const battles = draftScript({ name: 'B', layout: 'normal', cost: '{2}', type: 'Sorcery', text: 'Destroy all battles.' });
  assert.deepEqual(battles.spell[0].do, [{ destroyAll: { filter: 'battle' } }]);
});

test('target player gains life; exile target player\'s graveyard', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Plains', 'Swamp');
  const life = b.life;
  cast(g, a.id, 'Gift Test', { targets: [b.id] });
  assert.equal(b.life, life + 5);
  const yard = zone(g, b.id, 'graveyard').length;
  g.act(b.id, { type: 'move', uid: zone(g, b.id, 'hand')[0], to: 'graveyard' });
  assert.equal(zone(g, b.id, 'graveyard').length, yard + 1);
  cast(g, a.id, 'Bog Test', { targets: [b.id] });
  assert.equal(zone(g, b.id, 'graveyard').length, 0);
});

test('discard your hand, then draw four', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Mountain', 'Mountain');
  const wheel = toHand(g, a.id, 'Wheel Test');
  const hand = zone(g, a.id, 'hand').length - 1;
  const yard = zone(g, a.id, 'graveyard').length;
  g.act(a.id, { type: 'cast', uid: wheel });
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, 4);
  assert.equal(zone(g, a.id, 'graveyard').length, yard + hand + 1);
});

test('twice X: target player mills four with X = 2', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Island', 'Island', 'Island');
  const yard = zone(g, b.id, 'graveyard').length;
  cast(g, a.id, 'Dream Test', { x: 2, targets: [b.id] });
  assert.equal(zone(g, b.id, 'graveyard').length, yard + 4);
});

test('a shield counter stops damage once and a destroy once', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Plains', 'Plains', 'Mountain', 'Swamp', 'Swamp');
  const bear = put(g, a.id, 'Grizzly Bears');
  const life = g.players.find((p) => p.id === a.id).life;
  cast(g, a.id, 'Shield Test', { targets: [bear] });
  assert.equal(obj(g, bear).counters.shield, 1);
  assert.equal(g.players.find((p) => p.id === a.id).life, life + 3);
  cast(g, a.id, 'Shock Test', { targets: [bear] });
  assert.equal(obj(g, bear).damage || 0, 0);
  assert.ok(!obj(g, bear).counters.shield);
  assert.equal(obj(g, bear).zone, 'battlefield');
  cast(g, a.id, 'Shield Test', { targets: [bear] });
  cast(g, a.id, 'Murder Test', { targets: [bear] });
  assert.equal(obj(g, bear).zone, 'battlefield');
  assert.ok(!obj(g, bear).counters.shield);
  cast(g, a.id, 'Murder Test', { targets: [bear] });
  assert.ok(!g.zones.battlefield.includes(bear));
});

test('a flying counter gives flying', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Island');
  const bear = put(g, a.id, 'Grizzly Bears');
  assert.ok(!ch(g, bear).keywords.has('flying'));
  cast(g, a.id, 'Wing Test', { targets: [bear] });
  assert.ok(ch(g, bear).keywords.has('flying'));
});

test('a modal spell whose other mode counts attacking creatures', () => {
  const s = db.named('Mode Test');
  assert.equal(scriptStatus(s), 'full');
  const { g, a, b } = playing();
  lands(g, a.id, 'Plains', 'Island', 'Island');
  const life = b.life;
  cast(g, a.id, 'Mode Test', { modes: [0], targets: [b.id] });
  assert.equal(b.life, life + 5);
});

test('an Aura that goads: the creature must attack someone else, and its attack makes a Treasure for the Aura\'s controller', () => {
  const { g, a, b, c } = playing(3);
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  const bears = put(g, b.id, 'Grizzly Bears');
  cast(g, a.id, 'Impetus Test', { targets: [bears] });
  assert.equal(ch(g, bears).power, 4);
  assert.deepEqual(g.stateFor(c.id).objects[bears].goadedBy, [a.id]);
  endTurn(g, a.id);
  if (g.turn.active !== b.id) endTurn(g, g.turn.active);
  assert.equal(g.turn.active, b.id);
  obj(g, bears).summoningSick = false;
  g.act(b.id, { type: 'nextStep', to: 'attackers' });
  throwsGame(() => g.act(b.id, { type: 'declareAttackers' }), /goaded/);
  assert.deepEqual(decide(g, b.id, () => 0.5), { type: 'attack', uid: bears, target: c.id });
  g.act(b.id, { type: 'attack', uid: bears, target: c.id });
  g.act(b.id, { type: 'declareAttackers' });
  resolve(g);
  const treasures = g.zones.battlefield.map((u) => obj(g, u)).filter((o) => o.controller === a.id && /Treasure/.test(ch(g, o.uid).type));
  assert.equal(treasures.length, 1);
});

test('Angelic Destiny-style: +4/+4, flying, first strike, an Angel; back to hand when the creature dies', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains');
  const bear = put(g, a.id, 'Grizzly Bears');
  cast(g, a.id, 'Destiny Test', { targets: [bear] });
  lands(g, a.id, 'Swamp');
  const c = ch(g, bear);
  assert.deepEqual([c.power, c.toughness], [6, 6]);
  assert.ok(c.keywords.has('flying') && c.keywords.has('first strike'));
  assert.match(c.type, /Bear Angel$/);
  cast(g, a.id, 'Murder Test', { targets: [bear] });
  resolve(g);
  assert.ok(zone(g, a.id, 'hand').some((u) => obj(g, u).card && ch(g, u).name === 'Destiny Test'));
});

test('Ethereal Armor-style: +1/+1 for each enchantment you control, and first strike', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Plains', 'Plains');
  const bear = put(g, a.id, 'Grizzly Bears');
  cast(g, a.id, 'Armor Test', { targets: [bear] });
  assert.deepEqual([ch(g, bear).power, ch(g, bear).toughness], [3, 3]);
  cast(g, a.id, 'Armor Test', { targets: [bear] });
  assert.deepEqual([ch(g, bear).power, ch(g, bear).toughness], [6, 6]);
  assert.ok(ch(g, bear).keywords.has('first strike'));
});

test('improvise: tapped artifacts pay {1} each', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Island', 'Island');
  const rocks = [put(g, a.id, 'Rock Test'), put(g, a.id, 'Rock Test'), put(g, a.id, 'Rock Test')];
  const spell = toHand(g, a.id, 'Improv Test');
  const hand = zone(g, a.id, 'hand').length; // counted with the spell in hand (it may have been drawn already)
  throwsGame(() => g.act(a.id, { type: 'cast', uid: spell, convoke: [lands(g, a.id, 'Island')[0]] }), /Improvise/);
  g.act(a.id, { type: 'cast', uid: spell, convoke: rocks });
  resolve(g);
  assert.ok(rocks.every((u) => obj(g, u).tapped));
  assert.equal(zone(g, a.id, 'hand').length, hand - 1 + 2);
});

test('"this creature or another artifact you control enters": a counter on it, and "it" is this creature', () => {
  const { g, a } = playing();
  const cannon = put(g, a.id, 'Cannon Test');
  resolve(g);
  assert.equal(obj(g, cannon).counters['+1/+1'], 1);
  put(g, a.id, 'Rock Test');
  resolve(g);
  assert.equal(obj(g, cannon).counters['+1/+1'], 2);
  assert.ok(ch(g, cannon).keywords.has('unblockable'));
});

test('Embalm and eternalize: a Zombie token copy from the graveyard, with its enter trigger', () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island');
  for (const [name, gain] of [['Embalm Test', true], ['Eternal Test', false]]) {
    const uid = toHand(g, a.id, name);
    g.act(a.id, { type: 'move', uid, to: 'graveyard', free: true });
    const gy = zone(g, a.id, 'graveyard').at(-1);
    const abs = T.abilities(g, a.id, gy);
    assert.ok(abs?.length, `${name} shows an ability from the graveyard`);
    const life = a.life, hand = zone(g, a.id, 'hand').length;
    g.act(a.id, { type: 'activate', uid: gy, index: abs[0].index });
    assert.ok(!zone(g, a.id, 'graveyard').includes(gy), 'exiled as a cost');
    resolve(g);
    const tok = g.zones.battlefield.map((u) => obj(g, u)).find((o) => o.token && o.card === T.ref(name));
    assert.ok(tok, `${name} made a token copy`);
    const c = characteristics(g, tok);
    assert.match(c.type, /Zombie/);
    if (gain) { assert.deepEqual(c.colors, ['W']); assert.equal(a.life, life + 2); assert.deepEqual([c.power, c.toughness], [2, 2]); }
    else { assert.deepEqual(c.colors, ['B']); assert.deepEqual([c.power, c.toughness], [4, 4]); assert.equal(zone(g, a.id, 'hand').length, hand + 1); }
  }
});
