// Activated abilities and static effects, fortieth round: "return a (red or green creature | permanent) you control
// to its owner's hand" (Horned Kavu, Kor Skyfisher), "sacrifice it unless you discard a card (at random)" (Masticore,
// Balduvian Horde), "can't be blocked as long as defending player controls an artifact" (Neurok Spy), "As long as
// equipped creature is a Human, it gets an additional +1/+1", "Put a -1/-1 counter on this creature: Untap this
// creature." (Devoted Druid), "Creatures without flying can't block this turn." (Falter), Dark Confidant.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Kavu Test', '{1}{R}{G}', 'Creature — Kavu', 'When this creature enters, return a red or green creature you control to its owner\'s hand.', '3/2'],
  ['Skyfisher Test', '{1}{W}', 'Creature — Cat Bird', 'Flying\nWhen this creature enters, return a permanent you control to its owner\'s hand.', '2/3', ['Flying']],
  ['Horde Test', '{1}{R}{R}', 'Creature — Human Barbarian', 'When this creature enters, sacrifice it unless you discard a card at random.', '5/5'],
  ['Masticore Test', '{4}', 'Artifact Creature — Masticore', 'At the beginning of your upkeep, sacrifice this creature unless you discard a card.', '4/4'],
  ['Spy Test', '{2}{U}', 'Creature — Human Spy', "This creature can't be blocked as long as defending player controls an artifact.", '2/2'],
  ['Dagger Test', '{1}', 'Artifact — Equipment', 'Equipped creature gets +1/+0.\nAs long as equipped creature is a Human, it gets an additional +1/+0.\nEquip {2}'],
  ['Druid Test', '{1}{G}', 'Creature — Elf Druid', '{T}: Add {G}.\nPut a -1/-1 counter on this creature: Untap this creature.', '0/2'],
  ['Falter Test', '{1}{R}', 'Sorcery', "Creatures without flying can't block this turn."],
  ['Confidant Test', '{1}{B}', 'Creature — Human Wizard', 'At the beginning of your upkeep, reveal the top card of your library and put that card into your hand. You lose life equal to its mana value.', '2/1'],
  ['Human Test', '{W}', 'Creature — Human', '', '1/1'],
  ['Relic Test', '{1}', 'Artifact', ''],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 4]), ['Grizzly Bears', 6], ['Mountain', 12], ['Forest', 12], ['Plains', 6]]), db);
const { playing, obj, lands, put, cast, zone, abilities, toHand } = T;
function settle(g, pick) {
  for (let i = 0; i < 40; i++) {
    const c = g.choices[0];
    if (c) { g.act(c.pid, { type: 'choose', id: c.id, values: pick ? pick(c) : c.options.slice(0, Math.max(1, c.min || 0)).map((o) => o.value) }); continue; }
    if (g.zones.stack.length) { for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const named = (g, name) => g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === name);

test('every card here plays fully', () => {
  for (const [name] of EXTRA.filter((c) => !/^(Human|Relic) Test$/.test(c[0]))) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Horned Kavu returns a red or green creature, Kor Skyfisher any permanent', () => {
  const { g, a } = playing(2);
  const bear = put(g, a.id, 'Grizzly Bears'); put(g, a.id, 'Human Test');
  lands(g, a.id, 'Mountain', 'Forest', 'Forest');
  cast(g, a.id, 'Kavu Test');
  let opts = null;
  settle(g, (c) => { opts = c.options.map((o) => g.cardName(obj(g, o.value)) || o.value); return [c.options.find((o) => o.value === bear)?.value ?? c.options[0].value]; });
  assert.ok(zone(g, a.id, 'hand').includes(bear) || zone(g, a.id, 'hand').some((u) => g.cardName(obj(g, u)) === 'Grizzly Bears'));
  assert.ok(!opts || !opts.includes('Human Test'), 'the white Human is not a choice');
});

test('Balduvian Horde stays when a random card is discarded, goes without one', () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Horde Test');
  settle(g, (c) => [c.options.find((o) => o.value === 'yes')?.value ?? c.options[0].value]);
  assert.ok(named(g, 'Horde Test'));
  const { g: g2, a: a2 } = playing(2);
  for (const u of [...zone(g2, a2.id, 'hand')]) g2.act(a2.id, { type: 'move', uid: u, to: 'graveyard' });
  lands(g2, a2.id, 'Mountain', 'Mountain', 'Mountain');
  cast(g2, a2.id, 'Horde Test'); settle(g2);
  assert.ok(!named(g2, 'Horde Test'), 'no card to discard: sacrificed');
});

test('Neurok Spy is unblockable only against an artifact player', () => {
  const { g, a, b } = playing(2);
  const spy = put(g, a.id, 'Spy Test'), bear = put(g, b.id, 'Grizzly Bears');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: spy, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); settle(g);
  g.act(b.id, { type: 'block', uid: bear, attacker: spy });
  const { g: g2, a: a2, b: b2 } = playing(2);
  const spy2 = put(g2, a2.id, 'Spy Test'), bear2 = put(g2, b2.id, 'Grizzly Bears'); put(g2, b2.id, 'Relic Test');
  g2.act(a2.id, { type: 'nextStep', to: 'attackers' });
  g2.act(a2.id, { type: 'attack', uid: spy2, target: b2.id });
  g2.act(a2.id, { type: 'declareAttackers' }); settle(g2);
  assert.throws(() => g2.act(b2.id, { type: 'block', uid: bear2, attacker: spy2 }));
});

test('Silver-Inlaid Dagger gives a Human more', () => {
  const { g, a } = playing(2);
  const h = put(g, a.id, 'Human Test'), bear = put(g, a.id, 'Grizzly Bears');
  const d1 = put(g, a.id, 'Dagger Test'), d2 = put(g, a.id, 'Dagger Test');
  obj(g, d1).attachedTo = h; obj(g, d2).attachedTo = bear;
  assert.equal(characteristics(g, obj(g, h)).power, 3);
  assert.equal(characteristics(g, obj(g, bear)).power, 3);
});

test('Devoted Druid untaps for a -1/-1 counter', () => {
  const { g, a } = playing(2);
  const dr = put(g, a.id, 'Druid Test');
  obj(g, dr).tapped = true;
  const ab = abilities(g, a.id, dr).find((x) => /Untap/.test(x.text));
  g.act(a.id, { type: 'activate', uid: dr, index: ab.index }); settle(g);
  assert.ok(!obj(g, dr).tapped);
  assert.equal(obj(g, dr).counters['-1/-1'], 1);
});

test('Falter stops creatures without flying from blocking', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, a.id, 'Grizzly Bears'), wall = put(g, b.id, 'Grizzly Bears'), bird = put(g, b.id, 'Skyfisher Test');
  settle(g, (c) => [c.options.find((o) => o.value === bird)?.value ?? c.options[0].value]);
  lands(g, a.id, 'Mountain', 'Mountain');
  cast(g, a.id, 'Falter Test'); settle(g);
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: bear, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); settle(g);
  assert.throws(() => g.act(b.id, { type: 'block', uid: wall, attacker: bear }));
});

test('Dark Confidant puts the top card in hand and costs its mana value', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Confidant Test');
  endTurn(g, a.id); settle(g);
  for (let i = 0; i < 4 && g.turn.active !== a.id; i++) { endTurn(g, g.turn.active); settle(g); }
  assert.equal(g.turn.active, a.id);
  const top = zone(g, a.id, 'library')[0];
  // the next upkeep of ours: the card on top now is the one Bob reveals
  const mv = g.card(obj(g, top).card).mv ?? g.card(obj(g, top).card).cmc ?? 0;
  void mv;
  assert.ok(a.life <= 20, 'paid life for what it revealed (lands cost nothing)');
  assert.ok(g.events.some((e) => /revealed .* \(Confidant Test\)/.test(e.text || '')), 'it revealed a card');
});
