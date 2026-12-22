// Activated abilities and static effects, ninth round: conditions drafter.js now also reads from
// drafter-abilities.js (an opponent controls more lands, N or more snow permanents), a spell sentence with its own
// "If …," (Gift of Estates), and spells met in the decks: Commune with Lava (exile X, play until the end of your
// next turn), Eyeblight Massacre, Fateful Absence, Boomerang Basics, Flunk, Blizzard Brawl, Second Harvest, Clone
// Legion.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';

const EXTRA = [
  ['Lava Test', '{X}{R}{R}', 'Instant', 'Exile the top X cards of your library. Until the end of your next turn, you may play those cards.'],
  ['Massacre Test', '{2}{B}{B}', 'Sorcery', 'Non-Elf creatures get -2/-2 until end of turn.'],
  ['Absence Test', '{1}{W}', 'Instant', 'Destroy target creature or planeswalker. Its controller investigates.'],
  ['Boomerang Test', '{U}', 'Sorcery', "Return target nonland permanent to its owner's hand. If you controlled that permanent, draw a card."],
  ['Flunk Test', '{1}{B}', 'Instant', "Target creature gets -X/-X until end of turn, where X is 7 minus the number of cards in that creature's controller's hand."],
  ['Brawl Test', '{G}', 'Instant', "Choose target creature you control and target creature you don't control. If you control three or more snow permanents, the creature you control gets +1/+0 and gains indestructible until end of turn. Then those creatures fight each other."],
  ['Snow Test', '', 'Snow Land', '{T}: Add {C}.'],
  ['Gift Test', '{1}{W}', 'Sorcery', 'If an opponent controls more lands than you, search your library for up to three Plains cards, reveal them, put them into your hand, then shuffle.'],
  ['Harvest Test', '{2}{G}', 'Instant', "For each token you control, create a token that's a copy of that permanent."],
  ['Legion Test', '{5}{U}{U}', 'Sorcery', "For each creature target player controls, create a token that's a copy of that creature."],
  ['Elf Test', '{G}', 'Creature — Elf', '', '1/1'],
  ['Knight Test', '{W}', 'Creature — Human Knight', 'First strike\nWhen this creature enters, if an opponent controls more lands than you, you may search your library for a Plains card, put it onto the battlefield, then shuffle.', '2/2', ['First strike']],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Snow Test', 4], ['Grizzly Bears', 6], ['Forest', 10], ['Island', 8], ['Plains', 10], ['Swamp', 8], ['Mountain', 8]]), db);
const { playing, obj, lands, put, toHand, zone, cast, choiceOf, tokens } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const on = (g, u) => g.zones.battlefield.includes(u);
const pt = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };

test('every card here plays fully', () => {
  for (const [name, , , text] of EXTRA) if (text) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Commune with Lava exiles X to play through your next turn; Eyeblight Massacre spares Elves', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  const uid = toHand(g, a.id, 'Lava Test'); // it may already be in the opening hand
  const lib = zone(g, a.id, 'library').length;
  cast(g, a.id, 'Lava Test', { uid, x: 2 });
  resolve(g);
  assert.equal(zone(g, a.id, 'library').length, lib - 2);
  assert.equal(g.zones.exile.filter((u) => obj(g, u).playableBy?.untilNext).length, 2);
  const elf = put(g, a.id, 'Elf Test');
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Massacre Test');
  resolve(g);
  assert.ok(on(g, elf) && !on(g, bears));
});

test('Fateful Absence gives its controller a Clue; Boomerang Basics draws only for your own permanent', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains');
  cast(g, a.id, 'Absence Test', { targets: [bears] });
  resolve(g);
  assert.ok(!on(g, bears));
  const clue = tokens(g, 'Clue')[0];
  assert.equal(clue?.controller, b.id);
  const mine = put(g, a.id, 'Elf Test');
  lands(g, a.id, 'Island');
  const bu = toHand(g, a.id, 'Boomerang Test');
  const h = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Boomerang Test', { uid: bu, targets: [mine] });
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, h - 1 + 2, 'the Elf back and a card');
  const theirs = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Island');
  const bu2 = toHand(g, a.id, 'Boomerang Test');
  const h2 = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Boomerang Test', { uid: bu2, targets: [theirs] });
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, h2 - 1, 'no card');
});

test('Flunk counts the controller\'s empty hand; Blizzard Brawl needs three snow permanents for its bonus', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, b.id, 'Grizzly Bears');
  for (const u of [...zone(g, b.id, 'hand')].slice(3)) g.act(b.id, { type: 'move', uid: u, to: 'graveyard' });
  lands(g, a.id, 'Swamp', 'Swamp');
  const left = zone(g, b.id, 'hand').length;
  cast(g, a.id, 'Flunk Test', { targets: [bears] });
  resolve(g);
  assert.ok(left <= 5 ? !on(g, bears) : on(g, bears), `-${7 - left}/-${7 - left}`);
  const mine = put(g, a.id, 'Grizzly Bears');
  const theirs = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Snow Test', 'Snow Test', 'Snow Test');
  lands(g, a.id, 'Forest');
  cast(g, a.id, 'Brawl Test', { targets: [mine, theirs] });
  resolve(g);
  assert.ok(on(g, mine), 'indestructible');
  assert.ok(!on(g, theirs));
});

test('Gift of Estates only when an opponent has more lands', () => {
  const { g, a, b } = playing(2);
  const plainsIn = () => zone(g, a.id, 'library').filter((u) => g.cardName(obj(g, u)) === 'Plains').length;
  lands(g, a.id, 'Plains', 'Plains');
  let gu = toHand(g, a.id, 'Gift Test');
  const h = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Gift Test', { uid: gu });
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, h - 1, 'not behind: nothing found');
  lands(g, b.id, 'Island', 'Island', 'Island', 'Island', 'Island', 'Island');
  lands(g, a.id, 'Plains', 'Plains');
  gu = toHand(g, a.id, 'Gift Test');
  const h2 = zone(g, a.id, 'hand').length, there = plainsIn();
  cast(g, a.id, 'Gift Test', { uid: gu });
  resolve(g);
  const c = choiceOf(g, a.id);
  if (c) g.act(a.id, { type: 'choose', id: c.id, values: c.options.slice(0, 3).map((o) => o.value) });
  assert.equal(zone(g, a.id, 'hand').length, h2 - 1 + Math.min(3, there), 'up to three Plains found');
});

test('Second Harvest doubles your tokens; Clone Legion copies a player\'s creatures for you', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, b.id, 'Grizzly Bears');
  put(g, b.id, 'Elf Test');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Legion Test', { targets: [b.id] });
  resolve(g);
  const mineTokens = g.zones.battlefield.filter((u) => obj(g, u).token && obj(g, u).controller === a.id);
  assert.equal(mineTokens.length, 2);
  assert.ok(on(g, bears));
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Harvest Test');
  resolve(g);
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).token && obj(g, u).controller === a.id).length, 4);
  void pt;
});
