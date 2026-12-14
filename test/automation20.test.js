// Card automation, twenty-third round: life as an activated ability's cost ("Pay 2 life", War Room's
// "Pay life equal to the number of colors in your commanders' color identity"), "Whenever an opponent
// casts an instant or sorcery spell", rituals and "Add {R} for each tapped land your opponents control",
// "Its controller may search their library for a basic land card" (Path to Exile, Assassin's Trophy),
// and "You may sacrifice a land / discard a card. If you do, …".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [
  ['Room Test', '', 'Land', "{T}: Add {C}.\n{3}, {T}, Pay life equal to the number of colors in your commanders' color identity: Draw a card."],
  ['Pact Test', '{1}', 'Artifact', '{T}, Pay 2 life: Draw a card.'],
  ['Arasta Test', '{3}{G}', 'Legendary Creature — Spider', 'Reach\nWhenever an opponent casts an instant or sorcery spell, create a 1/2 green Spider creature token with reach.', '3/5', ['Reach']],
  ['Geyser Test', '{3}{R}', 'Sorcery', 'Add {R} for each tapped land your opponents control.'],
  ['Ritual Test', '{1}{R}', 'Instant', 'Add {R}{R}{R}.'],
  ['Path Test', '{W}', 'Instant', 'Exile target creature. Its controller may search their library for a basic land card, put that card onto the battlefield tapped, then shuffle.'],
  ['Druid Test', '{2}{G}', 'Creature — Elf Druid', 'When this creature enters, you may sacrifice a land. If you do, search your library for up to two basic land cards, put them onto the battlefield tapped, then shuffle.', '1/1'],
  ['Bolt Test', '{R}', 'Instant', 'Bolt Test deals 3 damage to any target.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 4], ['Plains', 10], ['Island', 6], ['Mountain', 10], ['Forest', 10]]), db);
const { playing, obj, lands, put, toHand, zone } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const yes = (g, pid) => { const c = g.choices.find((x) => x.pid === pid); if (c) g.act(pid, { type: 'choose', id: c.id, values: [c.options.find((o) => /^(yes|use|ok|true)$/i.test(String(o.value)))?.value ?? c.options[0].value] }); return c; };

test('the drafts: every card here is fully scripted', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Pay 2 life as a cost; not when you have less', () => {
  const { g, a } = playing(2);
  const pact = put(g, a.id, 'Pact Test');
  const h = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'activate', uid: pact, index: 0 });
  assert.equal(a.life, 18);
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, h + 1);
  obj(g, pact).tapped = false;
  a.life = 1;
  T.throwsGame(() => g.act(a.id, { type: 'activate', uid: pact, index: 0 }));
});

test("War Room: life equal to the colors in your commanders' color identity", () => {
  const { g, a } = playing(2);
  const room = put(g, a.id, 'Room Test');
  const cmd = put(g, a.id, 'Grizzly Bears');
  obj(g, cmd).isCommander = true;
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  g.act(a.id, { type: 'activate', uid: room, index: 0 });
  assert.equal(a.life, 19, 'one color: green');
});

test('an opponent casting an instant makes a Spider; your own does not', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Arasta Test');
  lands(g, b.id, 'Mountain');
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Bolt Test'), targets: [a.id] });
  resolve(g);
  const spiders = () => g.zones.battlefield.map((u) => obj(g, u)).filter((o) => o.token?.name === 'Spider').length;
  assert.equal(spiders(), 1);
  lands(g, a.id, 'Mountain');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Bolt Test'), targets: [b.id] });
  resolve(g);
  assert.equal(spiders(), 1);
});

test('rituals: Add {R}{R}{R}; Add {R} for each tapped land your opponents control', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Mountain', 'Mountain');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Ritual Test') });
  resolve(g);
  assert.equal(a.manaPool.R, 3);
  const theirs = lands(g, b.id, 'Forest', 'Forest', 'Forest');
  for (const u of theirs.slice(0, 2)) obj(g, u).tapped = true;
  a.manaPool.R = 0;
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Geyser Test') });
  resolve(g);
  assert.equal(a.manaPool.R, 2);
});

test('Path to Exile: the creature\'s controller may fetch a basic land, tapped', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains');
  const before = g.zones.battlefield.filter((u) => obj(g, u).controller === b.id).length;
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Path Test'), targets: [bears] });
  resolve(g);
  const c = g.choices.find((x) => x.pid === b.id);
  assert.ok(c, 'their controller searches');
  g.act(b.id, { type: 'choose', id: c.id, values: [c.options[0].value] });
  resolve(g);
  const mine = g.zones.battlefield.filter((u) => obj(g, u).controller === b.id);
  assert.equal(mine.length, before, 'the creature left, a land came');
  assert.ok(mine.some((u) => /Land/.test(ch(g, u).type) && obj(g, u).tapped));
});

test('You may sacrifice a land. If you do, search for two basics', () => {
  const { g, a } = playing(2);
  const forest = put(g, a.id, 'Forest');
  lands(g, a.id, 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Druid Test') });
  for (let i = 0; i < 6; i++) {
    resolve(g);
    const c = g.choices.find((x) => x.pid === a.id);
    if (!c) continue;
    if (c.options.some((o) => o.value === forest)) g.act(a.id, { type: 'choose', id: c.id, values: [forest] });
    else if (c.max >= 2 && c.options.length >= 2 && c.options[0].card) g.act(a.id, { type: 'choose', id: c.id, values: c.options.slice(0, 2).map((o) => o.value) });
    else yes(g, a.id);
  }
  const myLands = g.zones.battlefield.filter((u) => obj(g, u).controller === a.id && /Land/.test(ch(g, u).type));
  assert.ok(!g.zones.battlefield.includes(forest), 'sacrificed');
  assert.equal(myLands.length, 4, 'three, minus one, plus two');
});

test('If you do: with nothing sacrificed, nothing is searched', () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Druid Test') });
  for (let i = 0; i < 6; i++) {
    resolve(g);
    const c = g.choices.find((x) => x.pid === a.id);
    if (!c) continue;
    const no = c.options.find((o) => /^(no|false|skip|decline)$/i.test(String(o.value)));
    g.act(a.id, { type: 'choose', id: c.id, values: no ? [no.value] : [] });
  }
  const myLands = g.zones.battlefield.filter((u) => obj(g, u).controller === a.id && /Land/.test(ch(g, u).type));
  assert.equal(myLands.length, 3);
});
