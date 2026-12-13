// Card automation, ninth round: Station (Spacecraft) and Job select, the most common gaps across our decks.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { draftScript } from '../server/cards/drafter.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { castableFor } from '../server/game/mana.js';

const EXTRA = [
  ['Ship Test', '{3}{G}', 'Artifact — Spacecraft', "Station (Tap another creature you control: Put charge counters equal to its power on this Spacecraft. Station only as a sorcery. It's an artifact creature at 8+.)\n3+ | You may play an additional land on each of your turns.\n8+ | Flying", '4/4', ['Station']],
  ['Saga Test', '{1}{G}', 'Enchantment — Saga', '(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.)\nI — Draw a card.\nII, III — You gain 3 life.'],
  ['Summon Test', '{2}{R}', 'Enchantment Creature — Saga Ox', '(As this Saga enters and after your draw step, add a lore counter. Sacrifice after II.)\nI — Lightning — This creature deals 2 damage to any target.\nII — Create a 1/1 red Goblin creature token.\nTrample, haste', '3/3', ['Trample', 'Haste']],
  ['Rebound Test', '{1}{G}', 'Sorcery', 'You gain 2 life.\nRebound (If you cast this spell from your hand, exile it as it resolves. At the beginning of your next upkeep, you may cast this card from exile without paying its mana cost.)', null, ['Rebound']],
  ['Field Test', '{G}', 'Instant', 'Up to four target permanents you control gain indestructible until end of turn.'],
  ['Recall Test', '{G}', 'Sorcery', 'Return target instant or sorcery card from your graveyard to your hand.'],
  ['Misalign Test', '{G}', 'Sorcery', "Create a token that's a copy of target creature you control, except it isn't legendary."],
  ['Legend Test', '{G}', 'Legendary Creature — Human', '', '2/2'],
  ['Dragonfire Test', '{1}{R}', 'Instant', 'Dragonfire Test deals 3 damage to target creature. If that creature would die this turn, exile it instead.'],
  ['Effort Test', '{G}', 'Sorcery', 'Put a +1/+1 counter on each creature target player controls.'],
  ['Insight Test', '{G}', 'Sorcery', 'Target player draws a card and loses 1 life.'],
  ['Shatter Test', '{R}', 'Instant', 'Destroy target artifact token.'],
  ['Staff Test', '{2}', 'Artifact — Equipment', 'Job select (When this Equipment enters, create a 1/1 colorless Hero creature token, then attach this to it.)\nEquipped creature gets +1/+1.\nMagic Staff — Equip {3}', null, ['Job select', 'Equip']],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Grizzly Bears', 6], ['Hill Giant', 4], ['Forest', 20], ['Mountain', 10]]), db);
const { playing, obj, put, lands, cast, resolveAll, throwsGame } = T;
const ch = (g, u) => characteristics(g, obj(g, u));

test('the drafts', () => {
  assert.equal(scriptStatus(db.named('Ship Test')), 'full');
  assert.equal(scriptStatus(db.named('Staff Test')), 'full');
  const s = draftScript(db.named('Ship Test'));
  assert.deepEqual(s.station, { creatureAt: 8 });
  assert.ok(s.static.some((x) => x.extraLands === 1 && x.if?.selfCounters?.n === 3));
  assert.ok(s.static.some((x) => x.grant?.includes('flying') && x.filter === 'permanent.self' && x.if?.selfCounters?.n === 8));
});

test('station: tap another creature, charge counters equal to its power, a creature with flying at 8+', () => {
  const { g, a } = playing();
  const ship = put(g, a.id, 'Ship Test');
  const ab = () => g.stateFor(a.id).mana.abilities[ship]?.find((x) => x.crew);
  assert.equal(ch(g, ship).creature, false);
  assert.equal(ab().ok, false, 'no other creature to tap');
  const giant = put(g, a.id, 'Hill Giant');
  const bears = put(g, a.id, 'Grizzly Bears');
  assert.equal(ab().ok, true);
  assert.equal(ab().crew.one, true);
  throwsGame(() => g.act(a.id, { type: 'activate', uid: ship, index: ab().index, crew: [giant, bears] }));
  g.act(a.id, { type: 'activate', uid: ship, index: ab().index, crew: [giant] });
  resolveAll(g);
  assert.equal(obj(g, giant).tapped, true);
  assert.equal(obj(g, ship).counters.charge, 3);
  assert.equal(ch(g, ship).creature, false, 'not yet at 8');
  assert.equal(hasKeyword(g, obj(g, ship), 'flying'), false);
  g.act(a.id, { type: 'activate', uid: ship, index: ab().index, crew: [bears] });
  resolveAll(g);
  assert.equal(obj(g, ship).counters.charge, 5);
  obj(g, ship).counters.charge = 8;
  assert.equal(ch(g, ship).creature, true, 'an artifact creature at 8+');
  assert.match(ch(g, ship).type, /Artifact Creature/);
  assert.equal(hasKeyword(g, obj(g, ship), 'flying'), true);
});

test('station is sorcery speed', () => {
  const { g, a, b } = playing();
  const ship = put(g, a.id, 'Ship Test');
  put(g, a.id, 'Grizzly Bears');
  endTurn(g, a.id);
  assert.equal(g.turn.active, b.id);
  const ab = g.stateFor(a.id).mana.abilities[ship]?.find((x) => x.crew);
  assert.ok(!ab || ab.ok === false, 'not on an opponent\'s turn');
});

test('3+: you may play an additional land on each of your turns', () => {
  const { g, a } = playing();
  const ship = put(g, a.id, 'Ship Test');
  const allowed = () => g.stateFor(a.id).players.find((p) => p.id === a.id).landsAllowed;
  assert.equal(allowed(), 1);
  obj(g, ship).counters.charge = 3;
  assert.equal(allowed(), 2);
});

test('job select: a 1/1 Hero arrives wearing the Equipment, and the named equip line works', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Staff Test');
  resolveAll(g);
  resolveAll(g);
  const staff = g.zones.battlefield.find((u) => ch(g, u).name === 'Staff Test');
  const hero = obj(g, staff).attachedTo;
  assert.ok(hero, 'attached');
  assert.equal(ch(g, hero).name, 'Hero');
  assert.deepEqual([ch(g, hero).power, ch(g, hero).toughness], [2, 2]);
  const abs = g.stateFor(a.id).mana.abilities[staff] || [];
  assert.ok(abs.some((x) => /Equip/.test(x.text)), 'equip {3} is there');
});

test('saga drafts: chapters as triggers, the last chapter, keywords on a Saga creature', () => {
  assert.equal(scriptStatus(db.named('Saga Test')), 'full');
  assert.equal(scriptStatus(db.named('Summon Test')), 'full');
  const s = draftScript(db.named('Saga Test'));
  assert.deepEqual(s.saga, { last: 3 });
  assert.deepEqual(s.entersWith, { lore: 1 });
  assert.deepEqual(s.triggers.map((t) => t.chapter), [1, 2, 3]);
  assert.equal(draftScript(db.named('Summon Test')).triggers[0].target, 'any');
});

test('a Saga: chapter I as it enters, a lore counter each precombat main phase, sacrificed after its last chapter', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest', 'Forest');
  const hand = () => g.zones.byPlayer[a.id].hand.length;
  const life = () => g.playerById(a.id).life;
  cast(g, a.id, 'Saga Test');
  const before = hand();
  resolveAll(g);
  resolveAll(g);
  const saga = g.zones.battlefield.find((u) => ch(g, u).name === 'Saga Test');
  assert.equal(obj(g, saga).counters.lore, 1);
  assert.equal(hand(), before + 1, 'chapter I: draw a card');
  const l0 = life();
  endTurn(g, a.id);
  assert.equal(obj(g, saga).counters.lore, 1, 'not on the opponent\'s turn');
  endTurn(g, b.id);
  assert.equal(g.turn.active, a.id);
  if (g.turn.step !== 'main1') g.act(a.id, { type: 'nextStep', to: 'main1' });
  resolveAll(g);
  assert.equal(obj(g, saga).counters.lore, 2);
  assert.equal(life(), l0 + 3, 'chapter II');
  assert.ok(g.zones.battlefield.includes(saga));
  endTurn(g, a.id);
  endTurn(g, b.id);
  if (g.turn.step !== 'main1') g.act(a.id, { type: 'nextStep', to: 'main1' });
  assert.ok(g.zones.battlefield.includes(saga), 'stays while chapter III is on the stack');
  resolveAll(g);
  assert.equal(life(), l0 + 6, 'chapter III');
  assert.ok(!g.zones.battlefield.includes(saga), 'sacrificed after III');
  assert.ok(g.zones.byPlayer[a.id].graveyard.some((u) => ch(g, u).name === 'Saga Test'));
});

test('a Saga creature: chapter I deals damage, it has its keywords', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Summon Test');
  resolveAll(g);
  const ox = g.zones.battlefield.find((u) => ch(g, u).name === 'Summon Test');
  assert.equal(hasKeyword(g, obj(g, ox), 'haste'), true);
  const c = T.choiceOf(g, a.id);
  if (c) T.choose(g, a.id, [b.id]);
  resolveAll(g);
  assert.equal(g.playerById(b.id).life, 18);
});

test('rebound: exiled as it resolves, then cast free from exile in the next upkeep, then the graveyard', () => {
  assert.equal(scriptStatus(db.named('Rebound Test')), 'full');
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest', 'Forest');
  const life = () => g.playerById(a.id).life;
  const l0 = life();
  cast(g, a.id, 'Rebound Test');
  resolveAll(g);
  assert.equal(life(), l0 + 2);
  const ex = g.zones.exile.find((u) => ch(g, u).name === 'Rebound Test');
  assert.ok(ex, 'in exile');
  assert.ok(!castableFor(g, a.id)[ex], 'not castable before the upkeep');
  endTurn(g, a.id);
  endTurn(g, b.id);
  assert.equal(g.turn.active, a.id);
  assert.equal(g.turn.step, 'upkeep', 'the upkeep waits for it');
  assert.equal(castableFor(g, a.id)[ex]?.[0].free, true);
  g.act(a.id, { type: 'cast', uid: ex });
  resolveAll(g);
  assert.equal(life(), l0 + 4, 'free, and it resolves again');
  assert.ok(g.zones.byPlayer[a.id].graveyard.some((u) => ch(g, u).name === 'Rebound Test'), 'then to the graveyard');
});

test('rebound: not cast in the upkeep, it stays in exile', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Rebound Test');
  resolveAll(g);
  const ex = g.zones.exile.find((u) => ch(g, u).name === 'Rebound Test');
  endTurn(g, a.id);
  endTurn(g, b.id);
  assert.equal(g.turn.step, 'upkeep');
  g.act(a.id, { type: 'nextStep' });
  assert.notEqual(g.turn.step, 'upkeep');
  assert.ok(!castableFor(g, a.id)[ex], 'no longer free to cast');
  assert.ok(g.zones.exile.includes(ex));
});

test('up to four target permanents; an instant or sorcery card back; a copy that is not legendary', () => {
  const { g, a } = playing();
  const bears = put(g, a.id, 'Grizzly Bears');
  const legend = put(g, a.id, 'Legend Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Field Test', { targets: [bears, legend] });
  resolveAll(g);
  assert.equal(hasKeyword(g, obj(g, bears), 'indestructible'), true);
  assert.equal(hasKeyword(g, obj(g, legend), 'indestructible'), true);
  const field = g.zones.byPlayer[a.id].graveyard.find((u) => ch(g, u).name === 'Field Test');
  cast(g, a.id, 'Recall Test', { targets: [field] });
  resolveAll(g);
  assert.equal(obj(g, field)?.zone === 'graveyard', false, 'Field Test went back to hand');
  assert.ok(g.zones.byPlayer[a.id].hand.some((u) => ch(g, u).name === 'Field Test'));
  cast(g, a.id, 'Misalign Test', { targets: [legend] });
  resolveAll(g);
  const legends = g.zones.battlefield.filter((u) => ch(g, u).name === 'Legend Test');
  assert.equal(legends.length, 2, 'no legend rule: the copy is not legendary');
  assert.ok(legends.some((u) => !/Legendary/.test(ch(g, u).type)));
});

test('exile instead of dying; counters on each creature a target player controls; draws and loses life; artifact token', () => {
  for (const n of ['Dragonfire Test', 'Effort Test', 'Insight Test', 'Shatter Test']) assert.equal(scriptStatus(db.named(n)), 'full', n);
  assert.equal(draftScript(db.named('Shatter Test')).spell[0].target, 'artifact.token');
  const { g, a, b } = playing();
  const theirs = put(g, b.id, 'Grizzly Bears');
  const mine = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Mountain', 'Mountain', 'Forest', 'Forest');
  cast(g, a.id, 'Effort Test', { targets: [b.id] });
  resolveAll(g);
  assert.equal(obj(g, theirs).counters['+1/+1'], 1);
  assert.ok(!obj(g, mine).counters['+1/+1'], 'only the target player\'s creatures');
  const hand = g.zones.byPlayer[b.id].hand.length, life = g.playerById(b.id).life;
  cast(g, a.id, 'Insight Test', { targets: [b.id] });
  resolveAll(g);
  assert.equal(g.zones.byPlayer[b.id].hand.length, hand + 1);
  assert.equal(g.playerById(b.id).life, life - 1);
  cast(g, a.id, 'Dragonfire Test', { targets: [mine] });
  resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(mine));
  assert.ok(g.zones.exile.some((u) => ch(g, u).name === 'Grizzly Bears'), 'exiled, not put into the graveyard');
  assert.ok(!g.zones.byPlayer[a.id].graveyard.some((u) => ch(g, u).name === 'Grizzly Bears'));
});
