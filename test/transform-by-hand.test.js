// Transforming by hand: your own card, someone else's, a flip card, a planeswalker side, and a card put onto the battlefield
// already transformed; and the table's menu for each (public/table/actions.js objectActions).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, scryCard } from './helpers.js';
import { CardDB } from '../server/scryfall/cards.js';
import { buildIndex } from '../server/scryfall/index.js';
import { moveObject } from '../server/game/zones.js';
import { characteristics } from '../server/game/layers.js';
import { objectActions } from '../public/table/actions.js';
import { faceOf } from '../public/card-frame.js';

const face = ([name, mana_cost, type_line, oracle_text, pt], extra = {}) => ({ name, mana_cost, type_line, oracle_text, ...(pt && { power: pt.split('/')[0], toughness: pt.split('/')[1] }), ...extra });
let n = 700;
const two = (layout, a, b) => { const c = scryCard([`${a.name} // ${b.name}`, a.mana_cost, `${a.type_line} // ${b.type_line}`, '', null], n++); return { ...c, layout, mana_cost: '', oracle_text: undefined, card_faces: [a, b] }; };
const db = new CardDB(buildIndex([...oracleFixture(),
  two('transform', face(['Young Mage', '{U}', 'Creature — Wizard', 'Riddles are asked.', '0/2'], { colors: ['U'] }), face(['Old Mage', '', 'Legendary Planeswalker — Mage', '+1: Draw a card.'], { colors: ['U'], loyalty: '5' })),
  two('flip', face(['Rat Digger', '{B}', 'Creature — Rat', 'Riddles are asked.', '2/1']), face(['Rat King', '', 'Legendary Creature — Rat', 'Riddles are answered.', '4/2'])),
]));
const T = table({ 'Young Mage': 6, 'Rat Digger': 6, 'Delver of Secrets': 6, 'Grizzly Bears': 6, Island: 16 }, db);
const { playing, toHand, put, obj } = T;
const into = (g, pid, name, zone) => moveObject(g, obj(g, toHand(g, pid, name)), zone, { by: pid }).obj.uid;
const menu = (g, p, uid, sent = []) => objectActions({ state: g.stateFor(p.id), me: p.id, send: (x) => sent.push(x), ui: {}, settings: {} }, uid);

test('your own: the button is in the first row, there and back', async () => {
  const { g, a, b } = playing(), u = put(g, a.id, 'Delver of Secrets'), sent = [];
  const act = menu(g, a, u, sent).find((x) => x.label === 'Transform into Insectile Aberration');
  assert.equal(act.group, 'primary');
  assert.ok(menu(g, a, u).filter((x) => ['primary', 'card'].includes(x.group || 'primary')).findIndex((x) => /^Transform/.test(x.label)) < 4);
  await act.run(); g.act(a.id, sent[0]);
  assert.deepEqual([characteristics(g, obj(g, u)).power, g.cardName(obj(g, u))], [3, 'Insectile Aberration']);
  assert.ok(menu(g, a, u).some((x) => x.label === 'Transform into Delver of Secrets'));
  // a permanent of theirs, for an effect of yours
  assert.equal(menu(g, b, u).find((x) => /^Transform into/.test(x.label)).group, 'other');
  g.act(b.id, { type: 'transform', uid: u });
  assert.equal(obj(g, u).face, 0);
  assert.ok(!menu(g, a, put(g, a.id, 'Grizzly Bears')).some((x) => /^(Transform|Flip|Turn over)/.test(x.label)));
});

test('into a planeswalker: with its loyalty, once', () => {
  const { g, a } = playing(), u = put(g, a.id, 'Young Mage');
  g.act(a.id, { type: 'transform', uid: u });
  assert.equal(obj(g, u).counters.loyalty, 5);
  g.act(a.id, { type: 'counter', uid: u, kind: 'loyalty', delta: -2 });
  g.act(a.id, { type: 'transform', uid: u }); g.act(a.id, { type: 'transform', uid: u });
  assert.equal(obj(g, u).counters.loyalty, 3);
  assert.ok(g.zones.battlefield.includes(u));
});

test('a flip card flips, and is drawn as its other half', () => {
  const { g, a } = playing(), u = put(g, a.id, 'Rat Digger');
  assert.ok(menu(g, a, u).some((x) => x.label === 'Flip to Rat King'));
  g.act(a.id, { type: 'transform', uid: u });
  assert.equal(characteristics(g, obj(g, u)).power, 4);
  const card = g.stateFor(a.id).cards[obj(g, u).card];
  assert.deepEqual([faceOf(card, 1).name, faceOf(card, 1).pt], ['Rat King', ['4', '2']]);
  assert.match(faceOf(card, 0).name, /^Rat Digger/);
});

test('onto the battlefield transformed, from any zone you may take it from', async () => {
  const { g, a, b } = playing(), top = () => obj(g, g.zones.battlefield.at(-1));
  for (const zone of ['exile', 'graveyard', 'hand']) {
    const u = zone === 'hand' ? toHand(g, a.id, 'Young Mage') : into(g, a.id, 'Young Mage', zone), sent = [];
    await menu(g, a, u, sent).find((x) => x.label === 'To battlefield transformed (Old Mage)').run();
    g.act(a.id, sent[0]);
    assert.deepEqual([top().face, top().counters.loyalty], [1, 5], zone);
  }
  const theirs = into(g, b.id, 'Delver of Secrets', 'exile'), sent = [];
  await menu(g, a, theirs, sent).find((x) => /^To battlefield transformed .*under my control/.test(x.label)).run();
  g.act(a.id, sent[0]);
  assert.deepEqual([top().face, top().controller, top().owner], [1, a.id, b.id]);
  for (const name of ['Grizzly Bears', 'Rat Digger']) assert.throws(() => g.act(a.id, { type: 'move', uid: toHand(g, a.id, name), to: 'battlefield', free: true, transformed: true }), /transforms/);
});

test('not face down, and not at a table where nothing is done by hand', () => {
  const { g, a } = playing(), u = put(g, a.id, 'Delver of Secrets'), h = toHand(g, a.id, 'Young Mage');
  g.act(a.id, { type: 'flip', uid: u });
  assert.throws(() => g.act(a.id, { type: 'transform', uid: u }), /face up/);
  assert.ok(!menu(g, a, u).some((x) => /^Transform/.test(x.label)));
  g.act(a.id, { type: 'flip', uid: u });
  g.options.sandbox = false;
  assert.ok(!menu(g, a, u).some((x) => /^Transform/.test(x.label)));
  assert.throws(() => g.act(a.id, { type: 'transform', uid: u }), /by hand/);
  assert.throws(() => g.act(a.id, { type: 'move', uid: h, to: 'battlefield', transformed: true }), /by hand/);
});
