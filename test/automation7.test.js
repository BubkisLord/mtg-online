// Card automation, seventh round: "look at the top N, you may take a card of a kind" (dig),
// Equipment that makes a creature and attaches to it (incl. living weapon and amass), and Encore.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { draftScript } from '../server/cards/drafter.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';

const EXTRA = [
  ['Wayfinder Test', '{G}', 'Creature — Satyr', 'When this creature enters, reveal the top four cards of your library. You may put a land card from among them into your hand. Put the rest into your graveyard.', '1/1'],
  ['Salvage Test', '{B}{G}', 'Instant', 'Reveal the top five cards of your library. You may put a creature or land card from among them into your hand. Put the rest into your graveyard.'],
  ['Scout Test', '{1}{G}', 'Sorcery', 'Look at the top four cards of your library. You may reveal a creature card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.'],
  ['Shortsword Test', '{2}', 'Artifact — Equipment', 'When this Equipment enters, create a 1/1 white Soldier creature token, then attach this Equipment to it.\nEquipped creature gets +1/+1.\nEquip {2}'],
  ['Germ Test', '{3}', 'Artifact — Equipment', 'Living weapon (When this Equipment enters, create a 0/0 black Phyrexian Germ creature token, then attach this to it.)\nEquipped creature gets +2/+2.\nEquip {2}', null, ['Living weapon']],
  ['Plate Test', '{1}{B}', 'Artifact — Equipment', 'When this Equipment enters, amass Goblins 1, then attach this Equipment to the amassed Army.\nEquipped creature gets +1/+0.\nEquip {2}'],
  ['Encore Test', '{2}{R}', 'Creature — Pirate', 'Trample\nEncore {3}{R} ({3}{R}, Exile this card from your graveyard: For each opponent, create a token copy that attacks that opponent this turn if able. They gain haste. Sacrifice them at the beginning of the next end step. Activate only as a sorcery.)', '3/2', ['Trample', 'Encore']],
];
const db = dbWith(EXTRA);
const NAMES = [...EXTRA.map((c) => c[0]), 'Grizzly Bears'];
const T = table(Object.fromEntries(NAMES.map((n) => [n, 3]).concat([['Forest', 10], ['Swamp', 8], ['Mountain', 10], ['Island', 6]])), db);
const { playing, obj, zone, lands, cast, resolveAll, choiceOf, choose } = T;
const field = (g, name) => g.zones.battlefield.filter((u) => characteristics(g, obj(g, u)).name === name);
const ch = (g, u) => characteristics(g, obj(g, u));

test('the drafts', () => {
  for (const n of EXTRA.map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
  const d = (name) => draftScript(db.named(name));
  assert.deepEqual(d('Salvage Test').spell[0].do, [{ dig: { n: 5, kinds: [['Creature'], ['Land']], to: 'hand', rest: 'graveyard' } }]);
  assert.equal(d('Scout Test').spell[0].do[0].dig.rest, 'bottom');
  assert.deepEqual(d('Germ Test').triggers[0].do.at(-1), { attachSelf: 'created' });
  assert.deepEqual(d('Plate Test').triggers[0].do.at(-1), { attachSelf: 'amassed' });
});

test('dig: only matching cards are offered; the pick goes to hand, the rest to the graveyard', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Swamp', 'Forest');
  const uid = T.toHand(g, a.id, 'Salvage Test'); // before reading the top five: it may come from the library
  const lib = zone(g, a.id, 'library');
  const top5 = lib.slice(0, 5).map((u) => obj(g, u).card);
  const gy = zone(g, a.id, 'graveyard').length;
  cast(g, a.id, 'Salvage Test', { uid });
  resolveAll(g);
  const c = choiceOf(g, a.id);
  const kinds = top5.filter((id) => /Creature|Land/.test(g.card(id).type)).length;
  if (!kinds) { assert.equal(c, undefined); assert.equal(zone(g, a.id, 'graveyard').length, gy + 5 + 1); return; }
  assert.equal(c.options.length, kinds);
  assert.ok(c.options.every((o) => /Creature|Land/.test(ch(g, o.value).type)));
  const hand = zone(g, a.id, 'hand').length;
  const pick = obj(g, c.options[0].value).card;
  choose(g, a.id, [c.options[0].value]);
  assert.equal(obj(g, zone(g, a.id, 'hand').at(-1)).card, pick);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
  assert.equal(zone(g, a.id, 'graveyard').length, gy + 4 + 1, 'four revealed cards and the spell');
});

test('dig: you may take nothing; the rest go to the bottom', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Scout Test');
  const top4 = zone(g, a.id, 'library').slice(0, 4).map((u) => obj(g, u).card);
  resolveAll(g);
  const c = choiceOf(g, a.id);
  if (c) choose(g, a.id, []);
  resolveAll(g);
  const bottom = zone(g, a.id, 'library').slice(-4).map((u) => obj(g, u).card);
  assert.deepEqual([...bottom].sort(), [...top4].sort());
});

test('an Equipment that makes a Soldier and attaches to it', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Mountain', 'Mountain');
  cast(g, a.id, 'Shortsword Test');
  resolveAll(g);
  const [sword] = field(g, 'Shortsword Test');
  const [soldier] = g.zones.battlefield.filter((u) => /Soldier/.test(ch(g, u).type));
  assert.equal(obj(g, sword).attachedTo, soldier);
  assert.deepEqual([ch(g, soldier).power, ch(g, soldier).toughness], [2, 2]);
});

test('living weapon: the 0/0 Germ lives because the Equipment is attached', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Germ Test');
  resolveAll(g);
  const [germ] = field(g, 'Phyrexian Germ');
  assert.ok(germ, 'the Germ survived');
  assert.equal(obj(g, field(g, 'Germ Test')[0]).attachedTo, germ);
  assert.deepEqual([ch(g, germ).power, ch(g, germ).toughness], [2, 2]);
});

test('amass, then attach to the amassed Army', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Swamp', 'Swamp');
  cast(g, a.id, 'Plate Test');
  resolveAll(g);
  const [army] = g.zones.battlefield.filter((u) => /Army/.test(ch(g, u).type));
  assert.equal(obj(g, field(g, 'Plate Test')[0]).attachedTo, army);
  assert.deepEqual([ch(g, army).power, ch(g, army).toughness], [2, 1]);
});

test('Encore: from the graveyard, a hasty token copy per opponent, sacrificed at the end step', () => {
  const { g, a, b, c } = playing(3);
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  const uid = T.toHand(g, a.id, 'Encore Test');
  g.act(a.id, { type: 'move', uid, to: 'graveyard', free: true });
  const gyUid = zone(g, a.id, 'graveyard').at(-1);
  const abs = T.abilities(g, a.id, gyUid);
  assert.ok(abs && abs.length, 'Encore shows as an ability from the graveyard');
  g.act(a.id, { type: 'activate', uid: gyUid, index: abs[0].index });
  assert.ok(!zone(g, a.id, 'graveyard').some((u) => obj(g, u)?.card === T.ref('Encore Test')), 'exiled as a cost');
  resolveAll(g);
  const copies = field(g, 'Encore Test');
  assert.equal(copies.length, 2, 'one per opponent');
  assert.deepEqual(copies.map((u) => obj(g, u).attacks).sort(), [b.id, c.id].sort());
  for (const u of copies) {
    assert.ok(obj(g, u).token);
    assert.ok(hasKeyword(g, obj(g, u), 'haste'));
    assert.ok(hasKeyword(g, obj(g, u), 'trample'));
  }
  g.act(a.id, { type: 'nextStep', to: 'end' });
  for (let i = 0; i < 12 && field(g, 'Encore Test').length; i++) { if (g.priority) g.tick(g.priority.endsAt); else if (g.combat && !g.combat.declared) g.act(a.id, { type: 'declareAttackers' }); else g.act(a.id, { type: 'nextStep' }); }
  assert.equal(field(g, 'Encore Test').length, 0, 'sacrificed at the end step');
});
