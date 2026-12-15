// Playing cards from another player's graveyard or exile when a card lets you (Gonti, Hostage Taker,
// Ghoulcaller-style text): cast, play a land, or put it onto the battlefield under your control; the
// table's menu for such a card (public/table/actions.js objectActions).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { moveObject } from '../server/game/zones.js';
import { objectActions } from '../public/table/actions.js';

const T = table({ 'Grizzly Bears': 10, 'Lightning Bolt': 5, Mountain: 10, Forest: 10 });
const { playing, lands, toHand, resolveAll, obj } = T;
const into = (g, pid, name, zone) => moveObject(g, g.objects.get(toHand(g, pid, name)), zone, { by: pid }).obj.uid;

test("cast a creature from an opponent's graveyard: it is mine on the battlefield", () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest', 'Forest');
  const u = into(g, b.id, 'Grizzly Bears', 'graveyard');
  g.act(a.id, { type: 'cast', uid: u });
  resolveAll(g);
  const bears = g.zones.battlefield.map((x) => obj(g, x)).find((o) => o.owner === b.id && /Bears/.test(g.cardName(o)));
  assert.ok(bears);
  assert.equal(bears.controller, a.id);
});

test("cast a spell from an opponent's exile", () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain');
  const u = into(g, b.id, 'Lightning Bolt', 'exile');
  g.act(a.id, { type: 'cast', uid: u, targets: [b.id] });
  resolveAll(g);
  assert.equal(g.playerById(b.id).life, 17);
});

test("play a land from their graveyard as mine, and reanimate under my control", () => {
  const { g, a, b } = playing();
  const land = into(g, b.id, 'Forest', 'graveyard');
  g.act(a.id, { type: 'move', uid: land, to: 'battlefield', play: true, anyway: true, controller: a.id });
  const f = g.zones.battlefield.map((x) => obj(g, x)).find((o) => o.owner === b.id && /Forest/.test(g.cardName(o)));
  assert.equal(f.controller, a.id);
  assert.equal(g.playerById(a.id).landsPlayed, 1);
  const bear = into(g, b.id, 'Grizzly Bears', 'exile');
  g.act(a.id, { type: 'move', uid: bear, to: 'battlefield', controller: a.id, free: true });
  assert.ok(g.zones.battlefield.map((x) => obj(g, x)).some((o) => o.owner === b.id && o.controller === a.id && /Bears/.test(g.cardName(o))));
});

test("the menu for an opponent's graveyard and exile cards", async () => {
  const { g, a, b } = playing();
  const u = into(g, b.id, 'Grizzly Bears', 'graveyard');
  const l = into(g, b.id, 'Forest', 'exile');
  const state = g.stateFor(a.id);
  const sent = [];
  const ctx = { state, me: a.id, send: (x) => sent.push(x), ui: {} };
  const labels = (uid) => objectActions(ctx, uid).map((x) => x.label);
  assert.deepEqual(labels(u).filter((x) => /^Cast/.test(x)), ['Cast (a card lets me)', 'Cast, choosing the mana…']);
  assert.ok(labels(u).includes('To battlefield under my control'));
  assert.ok(labels(u).includes('Exile'), 'graveyard hate');
  assert.ok(labels(l).includes('Play land (a card lets me)'));
  assert.ok(!labels(l).includes('Exile'), 'already in exile');
  await objectActions(ctx, l).find((x) => x.label === 'Play land (a card lets me)').run();
  assert.deepEqual(sent.at(-1), { type: 'move', uid: l, to: 'battlefield', play: true, anyway: true, controller: a.id });
  assert.deepEqual(objectActions({ ...ctx, me: null }, u), [], 'a spectator: nothing');
});
