// Middle-earth, Rohan and Gondor second pass: activation conditions, "your second card each turn",
// "blocked or was blocked by a legendary creature this turn", exile until an opponent becomes the monarch,
// a dies trigger that may tuck the card, and the "this turn" trackers resetting each turn.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ["Denethor, Stone Seer","{1}{U}","Legendary Creature — Human Noble","When Denethor enters, scry 2.\n{3}{R}, {T}, Sacrifice Denethor: Target player becomes the monarch. Denethor deals 3 damage to any target.","1/3",["Scry"]],
  ["Weathered Wayfarer","{W}","Creature — Human Nomad Cleric","{W}, {T}: Search your library for a land card, reveal it, put it into your hand, then shuffle. Activate only if an opponent controls more lands than you.","1/1",[]],
  ["Prince Imrahil the Fair","{W}{U}","Legendary Creature — Human Noble","Whenever you draw your second card each turn, create a 1/1 white Human Soldier creature token.","2/2",[]],
  ["You Cannot Pass!","{W}","Instant","Destroy target creature that blocked or was blocked by a legendary creature this turn.",null,[]],
  ["Gandalf, White Rider","{3}{W}","Legendary Creature — Avatar Wizard","Vigilance\nWhenever you cast a spell, creatures you control get +1/+0 until end of turn. Scry 1.\nWhen Gandalf dies, you may put it into its owner's library fifth from the top.","3/3",["Vigilance","Scry"]],
  ["Palace Jailer","{2}{W}{W}","Creature — Human Soldier","When this creature enters, you become the monarch.\nWhen this creature enters, exile target creature an opponent controls until an opponent becomes the monarch.","2/2",[]],
  ["Visions of Glory","{4}{W}","Sorcery","Create a 1/1 white Human creature token for each creature you control.\nFlashback {8}{W}{W}. This spell costs {X} less to cast this way, where X is the greatest mana value of a commander you own on the battlefield or in the command zone. (You may cast this card from your graveyard for its flashback cost. Then exile it.)",null,["Flashback"]],
  ["Éowyn, Shieldmaiden","{2}{U}{R}{W}","Legendary Creature — Human Knight","First strike\nAt the beginning of combat on your turn, if another Human entered the battlefield under your control this turn, create two 2/2 red Human Knight creature tokens with trample and haste. Then if you control six or more Humans, draw a card.","5/4",["First strike"]],
  ['Human Test', '{W}', 'Creature — Human Soldier', '', '1/1'],
  ['Legend Test', '{B}', 'Legendary Creature — Human', '', '2/2'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Mountain', 10], ['Plains', 16], ['Island', 10]]), db);
const { playing, obj, put, lands, cast, resolveAll, zone, choiceOf, tokens } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
const attack = (g, p, uids, target) => {
  g.act(p.id, { type: 'nextStep', to: 'attackers' });
  for (const u of uids) g.act(p.id, { type: 'attack', uid: u, target: target.id });
  g.act(p.id, { type: 'declareAttackers' });
};

test('these cards are scripted', () => {
  for (const n of ['Denethor, Stone Seer', 'Weathered Wayfarer', 'Prince Imrahil the Fair', 'You Cannot Pass!', 'Gandalf, White Rider', 'Palace Jailer']) assert.equal(scriptStatus(db.named(n)), 'full', n);
  assert.equal(scriptStatus(db.named('Visions of Glory')), 'partial');
});

test('Denethor: sacrifice to make a player the monarch and deal 3 damage', () => {
  const { g, a, b } = playing();
  const d = put(g, a.id, 'Denethor, Stone Seer');
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  g.act(a.id, { type: 'activate', uid: d, index: 0, targets: [a.id, bears] });
  resolveAll(g);
  assert.equal(g.monarch, a.id);
  assert.ok(!g.zones.battlefield.includes(bears));
  assert.ok(!g.zones.battlefield.includes(d));
});

test('Weathered Wayfarer only when an opponent has more lands', () => {
  const { g, a, b } = playing();
  const w = put(g, a.id, 'Weathered Wayfarer');
  lands(g, a.id, 'Plains');
  T.throwsGame(() => g.act(a.id, { type: 'activate', uid: w, index: 0 }));
  lands(g, b.id, 'Mountain', 'Mountain');
  g.act(a.id, { type: 'activate', uid: w, index: 0 });
  resolveAll(g);
  assert.ok(choiceOf(g, a.id), 'searching');
});

test('Prince Imrahil: a Soldier on your second card each turn', () => {
  const { g, a } = playing();
  put(g, a.id, 'Prince Imrahil the Fair');
  const already = g.turn.drawn?.[a.id] || 0;
  g.act(a.id, { type: 'draw', n: 2 - already });
  resolveAll(g);
  assert.equal(tokens(g, 'Human Soldier').length, 1);
  g.act(a.id, { type: 'draw', n: 1 });
  resolveAll(g);
  assert.equal(tokens(g, 'Human Soldier').length, 1, 'only the second');
});

test('You Cannot Pass! destroys a creature that blocked a legendary creature this turn', () => {
  const { g, a, b } = playing();
  const legend = put(g, a.id, 'Legend Test');
  const bears = put(g, b.id, 'Grizzly Bears');
  const other = put(g, b.id, 'Grizzly Bears');
  attack(g, a, [legend], b);
  resolveAll(g);
  g.act(b.id, { type: 'block', uid: bears, attacker: legend });
  g.act(b.id, { type: 'declareBlockers' });
  lands(g, a.id, 'Plains');
  T.throwsGame(() => cast(g, a.id, "You Cannot Pass!", { targets: [other] }));
  cast(g, a.id, 'You Cannot Pass!', { targets: [bears] });
  resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(bears));
});

test('Gandalf, White Rider: +1/+0 and scry 1 for each spell you cast', () => {
  const { g, a } = playing();
  const gw = put(g, a.id, 'Gandalf, White Rider');
  lands(g, a.id, 'Plains');
  cast(g, a.id, 'Human Test');
  resolveAll(g);
  if (g.playerById(a.id).peek) g.act(a.id, { type: 'peekDone' });
  resolveAll(g);
  assert.equal(ch(g, gw).power, 4);
});

test('Palace Jailer exiles until an opponent becomes the monarch', () => {
  const { g, a, b } = playing();
  const bears = put(g, b.id, 'Grizzly Bears');
  put(g, a.id, 'Palace Jailer');
  resolveAll(g);
  for (let i = 0; i < 4 && choiceOf(g, a.id); i++) { g.act(a.id, { type: 'choose', id: choiceOf(g, a.id).id, values: [choiceOf(g, a.id).options.find((o) => o.value === bears)?.value ?? choiceOf(g, a.id).options[0].value] }); resolveAll(g); }
  assert.equal(g.monarch, a.id);
  assert.ok(!g.zones.battlefield.includes(bears));
  const ex = g.zones.exile.find((u) => obj(g, u).untilMonarchOpp);
  assert.ok(ex);
  const s = put(g, b.id, 'Denethor, Stone Seer');
  resolveAll(g);
  if (g.playerById(b.id).peek) g.act(b.id, { type: 'peekDone' });
  resolveAll(g);
  lands(g, b.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  g.act(b.id, { type: 'activate', uid: s, index: 0, targets: [b.id, a.id] });
  resolveAll(g);
  assert.equal(g.monarch, b.id);
  assert.ok(g.zones.battlefield.some((u) => g.cardName(obj(g, u)) === 'Grizzly Bears' && obj(g, u).controller === b.id));
});

test('Visions of Glory: a Human for each creature you control', () => {
  const { g, a } = playing();
  put(g, a.id, 'Grizzly Bears');
  put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Visions of Glory');
  resolveAll(g);
  assert.equal(tokens(g, 'Human').length, 2);
});

test('"this turn" trackers reset each turn', () => {
  const { g, a } = playing();
  put(g, a.id, 'Human Test');
  assert.equal(g.turn.humanEntered[a.id].length, 1);
  g.act(a.id, { type: 'endTurn' });
  resolveAll(g);
  assert.ok(!g.turn.humanEntered[a.id]?.length);
});

test('Éowyn entering alone is not "another Human"', () => {
  const { g, a } = playing();
  put(g, a.id, 'Éowyn, Shieldmaiden');
  g.act(a.id, { type: 'nextStep' });
  resolveAll(g);
  assert.equal(tokens(g, 'Human Knight').length, 0);
});
