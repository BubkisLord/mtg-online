// Regeneration (rule 701.19): "{G}: Regenerate this creature." gives a shield until end of turn. The next
// time the creature would be destroyed (a destroy effect, or lethal damage) it's tapped, its damage is
// removed and it leaves combat instead. "They can't be regenerated" (Wrath) skips the shield. A card the
// engine can't run gets a by-hand button.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { handActions } from '../server/cards/hand-actions.js';
import { scriptInfo } from '../server/cards/status.js';
import { scriptByName } from '../server/cards/registry.js';
import { runEffect } from '../server/game/effects.js';
import { clearEndOfTurn } from '../server/game/zones.js';
import { settle } from '../server/game/triggers.js';
import { leaveDamageStep } from '../server/game/combat.js';

const EXTRA = [
  ['Troll Test', '{1}{G}', 'Creature — Troll', '{G}: Regenerate this creature.', '2/2'],
  ['Ezuri Test', '{1}{G}{G}', 'Creature — Elf', '{G}: Regenerate another target Elf. Then the moon sings.', '2/2'],
  ['Elf Test', '{G}', 'Creature — Elf', '', '1/1'],
  ['Murder Test', '{1}{B}{B}', 'Instant', 'Destroy target creature.'],
  ['Wrath Test', '{2}{W}{W}', 'Sorcery', "Destroy all creatures. They can't be regenerated."],
];
const db = dbWith(EXTRA);
const T = table({ 'Troll Test': 2, 'Ezuri Test': 1, 'Elf Test': 2, 'Murder Test': 2, 'Wrath Test': 1, Forest: 30 }, db);
const { playing, obj, put, zone, resolveAll, lands } = T;
const alive = (g, uid) => g.zones.battlefield.includes(uid);
const destroy = (g, pid, uid, name = 'Murder Test') => runEffect(g, { ...scriptByName(name, db.named(name)).spell[0].do[0], to: 'target' }, { controller: pid, name, targets: [uid] });

test('the drafter reads regeneration, and the troll runs in full', () => {
  assert.deepEqual(scriptByName('Troll Test', db.named('Troll Test')).activated[0].do, [{ regenerate: true, to: 'self' }]);
  assert.equal(scriptInfo(db.named('Troll Test')).status, 'full');
  const h = handActions(db.named('Ezuri Test'), scriptInfo(db.named('Ezuri Test'))).find((x) => x.kind === 'regenerate');
  assert.deepEqual([h.on, h.filter, h.label], ['pick', 'creature.Elf.other', 'Regenerate another Elf…']);
});

test('a regenerated creature survives one destroy, tapped and out of combat; the shield goes at end of turn', () => {
  const { g, a } = playing();
  const troll = put(g, a.id, 'Troll Test');
  lands(g, a.id, 'Forest', 'Forest');
  g.act(a.id, { type: 'activate', uid: troll, index: T.abilities(g, a.id, troll)[0].index });
  resolveAll(g);
  obj(g, troll).damage = 1;
  destroy(g, a.id, troll);
  assert.ok(alive(g, troll));
  assert.deepEqual([obj(g, troll).tapped, obj(g, troll).damage], [true, 0]);
  destroy(g, a.id, troll);
  assert.ok(!alive(g, troll), 'one shield, one regeneration');

  const troll2 = put(g, a.id, 'Troll Test');
  g.act(a.id, { type: 'activate', uid: troll2, index: T.abilities(g, a.id, troll2)[0].index });
  resolveAll(g);
  clearEndOfTurn(g);
  destroy(g, a.id, troll2);
  assert.ok(!alive(g, troll2), 'the shield lasts only this turn');
});

test('lethal damage is regenerated; "can\'t be regenerated" is not', () => {
  const { g, a } = playing();
  const troll = put(g, a.id, 'Troll Test');
  lands(g, a.id, 'Forest', 'Forest');
  g.act(a.id, { type: 'activate', uid: troll, index: T.abilities(g, a.id, troll)[0].index });
  resolveAll(g);
  obj(g, troll).damage = 5;
  settle(g); // the state-based checks
  assert.ok(alive(g, troll));
  assert.deepEqual([obj(g, troll).damage, obj(g, troll).tapped], [0, true]);
  assert.ok(g.events.some((e) => e.type === 'regenerate'));

  g.act(a.id, { type: 'activate', uid: troll, index: T.abilities(g, a.id, troll)[0].index });
  resolveAll(g);
  const wrath = scriptByName('Wrath Test', db.named('Wrath Test')).spell[0].do;
  const w = { controller: a.id, name: 'Wrath Test', targets: [] };
  g.objects.set('wrath-src', { uid: 'wrath-src', card: db.named('Wrath Test').id, zone: 'stack' });
  for (const e of wrath) runEffect(g, e, { ...w, stackUid: 'wrath-src' });
  g.objects.delete('wrath-src');
  assert.ok(!alive(g, troll), 'Wrath: they can\'t be regenerated');
});

test('by hand: regenerate another Elf you click', () => {
  const { g, a } = playing();
  const ezuri = put(g, a.id, 'Ezuri Test');
  const elf = put(g, a.id, 'Elf Test');
  const i = handActions(db.named('Ezuri Test'), scriptInfo(db.named('Ezuri Test'))).findIndex((x) => x.kind === 'regenerate');
  assert.throws(() => g.act(a.id, { type: 'byHand', uid: ezuri, i, kind: 'regenerate', targets: [ezuri] }));
  g.act(a.id, { type: 'byHand', uid: ezuri, i, kind: 'regenerate', targets: [elf] });
  destroy(g, a.id, elf);
  assert.ok(alive(g, elf) && obj(g, elf).tapped);
});

test('combat damage is regenerated when the damage step ends', () => {
  const { g, a } = playing();
  const troll = put(g, a.id, 'Troll Test');
  lands(g, a.id, 'Forest');
  g.act(a.id, { type: 'activate', uid: troll, index: T.abilities(g, a.id, troll)[0].index });
  resolveAll(g);
  obj(g, troll).damage = 4;
  g.combat = { ...(g.combat || {}), damage: { creatures: { [troll]: true }, deathtouch: [], final: false } };
  leaveDamageStep(g);
  assert.ok(alive(g, troll));
  assert.deepEqual([obj(g, troll).damage, obj(g, troll).tapped], [0, true]);
});
