// Two commanders (rule 702.124): which cards pair up, the deck checker, a tax for each commander,
// commander damage kept apart, and whole Commander games with partner decks.
import './seed.js';
import { SEED } from './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, MODES } from '../server/game/engine.js';
import { taxFor } from '../server/game/mana.js';
import { mulberry } from '../server/game/util.js';
import { checkDeck, cleanDeck } from '../server/decks/format.js';
import { parseDeckText, resolveDeck, exportDeckText } from '../server/decks/text.js';
import { canPair, canCommand } from '../public/partners.js';
import { restartGame } from '../server/game/restart.js';
import { dbWith, deckOf } from './helpers.js';
import { playGame } from './driver.js';

const L = 'Legendary Creature — Human Warrior';
const db = dbWith([
  ['Ash Test', '{R}', L, 'Partner (You can have two commanders if both have partner.)', '2/2', ['Partner']],
  ['Fern Test', '{G}', L, 'Vigilance\nPartner (You can have two commanders if both have partner.)', '2/2', ['Vigilance', 'Partner']],
  ['Pir Test', '{G}', L, 'Partner with Toothy Test, Friend (When this creature enters, target player may put Toothy into their hand from their library, then shuffle.)', '1/1', ['Partner with', 'Partner']],
  ['Toothy Test, Friend', '{U}', L, 'Partner with Pir Test', '1/1', ['Partner with', 'Partner']],
  ['Will Test', '{W}', L, 'Partner—Friends forever (You can have two commanders if both have friends forever.)', '1/1'],
  ['Max Test', '{R}', L, 'Friends forever (You can have two commanders if both have friends forever.)', '1/1', ['Friends forever']],
  ['Leo Test', '{G}', L, 'Partner—Character select (You can have two commanders if both have this ability.)', '1/1'],
  ['Bard Test', '{B}', L, 'Choose a Background (You can have a Background as a second commander.)', '2/2', ['Choose a Background']],
  ['Hermit Test', '{G}', 'Legendary Enchantment — Background', 'Commander creatures you own have vigilance.'],
  ['Clara Test', '{W}', L, "Doctor's companion (You can have two commanders if the other is the Doctor.)", '1/1', ["Doctor's companion"]],
  ['Tenth Test', '{U}{R}', 'Legendary Creature — Time Lord Doctor', 'Haste', '3/3', ['Haste']],
  ['Lone Test', '{R}', L, 'Haste', '2/2', ['Haste']],
]);
const c = (n) => db.named(n);

test('which commanders pair up', () => {
  const yes = [['Ash Test', 'Fern Test'], ['Pir Test', 'Toothy Test, Friend'], ['Will Test', 'Max Test'], ['Bard Test', 'Hermit Test'], ['Clara Test', 'Tenth Test']];
  const no = [['Ash Test', 'Lone Test'], ['Ash Test', 'Pir Test'], ['Ash Test', 'Will Test'], ['Will Test', 'Leo Test'], ['Bard Test', 'Ash Test'], ['Ash Test', 'Hermit Test'], ['Clara Test', 'Lone Test'], ['Ash Test', 'Ash Test']];
  for (const [a, b] of yes) { assert.ok(canPair(c(a), c(b)), `${a} + ${b}`); assert.ok(canPair(c(b), c(a)), `${b} + ${a}`); }
  for (const [a, b] of no) { assert.ok(!canPair(c(a), c(b)), `${a} + ${b}`); assert.ok(!canPair(c(b), c(a)), `${b} + ${a}`); }
  assert.ok(!canCommand(c('Hermit Test')), 'a Background alone is no commander');
});

function pairDeck(id, one, two, lands) {
  const d = deckOf(db, id, lands, { commander: one });
  return { ...d, partner: two && c(two).id };
}
const RG = { Mountain: 49, Forest: 49 };

test('the deck checker: both colour identities count, a bad pair is an error', () => {
  const check = (d) => checkDeck(cleanDeck(d), MODES.commander, db);
  const good = check(pairDeck('d', 'Ash Test', 'Fern Test', RG));
  assert.deepEqual(good, { ok: true, errors: [], warnings: [] });
  assert.match(check(pairDeck('d', 'Ash Test', 'Lone Test', { Mountain: 98 })).errors[0], /can't be commanders together/);
  assert.match(check(pairDeck('d', 'Ash Test', null, { Mountain: 49, Forest: 50 })).errors[0], /outside the commander's colour identity/);
  assert.ok(check(pairDeck('d', 'Hermit Test', 'Bard Test', { Forest: 49, Swamp: 49 })).ok, 'either order');
  assert.match(check(pairDeck('d', 'Hermit Test', null, { Forest: 99 })).errors[0], /can't be a commander/);
});

test('a list with two commanders goes in and comes out whole', () => {
  const r = resolveDeck(parseDeckText('Commander\n1 Ash Test\n1 Fern Test\n\nDeck\n49 Mountain\n49 Forest'), db);
  assert.equal(r.commander, c('Ash Test').id);
  assert.equal(r.partner, c('Fern Test').id);
  assert.match(exportDeckText(r, (ref) => db.get(ref).name), /Commander\n1 Ash Test\n1 Fern Test/);
});

function game(decks) {
  const g = new Game('PAIR', { db });
  g.setOption('mode', 'commander');
  const by = {};
  decks.forEach((d, i) => { const p = g.addPlayer(`P${i}`, { account: `p${i}` }); g.chooseDeck(p.id, d); g.setReady(p.id, true); by[p.id] = d; });
  g.start(by);
  return g;
}
const inCommand = (g, pid, name) => g.zones.byPlayer[pid].command.find((u) => g.cardName(g.objects.get(u)) === name);

test('each commander has its own tax, and its own damage', () => {
  const g = game([pairDeck('a', 'Ash Test', 'Fern Test', RG), pairDeck('b', 'Ash Test', 'Fern Test', RG)]);
  for (const p of g.players) g.act(p.id, { type: 'keep' });
  const a = g.players[0], b = g.players[1];
  const settle = () => { for (let i = 0; i < 20 && g.zones.stack.length; i++) g.tick(g.priority.endsAt); };
  const tax = (n) => taxFor(g, g.objects.get(inCommand(g, a.id, n)));
  const cast = (n) => { a.manaPool.R = a.manaPool.G = 9; const uid = inCommand(g, a.id, n); g.act(a.id, { type: 'cast', uid }); settle(); return g.zones.battlefield.find((u) => g.cardName(g.objects.get(u)) === n); };
  const ash = cast('Ash Test');
  g.act(a.id, { type: 'move', uid: ash, to: 'command' });
  assert.equal(tax('Ash Test'), 2);
  assert.equal(tax('Fern Test'), 0, 'not cast yet, so no tax');
  const faces = g.stateFor(a.id).mana.castable[inCommand(g, a.id, 'Fern Test')];
  assert.equal([].concat(faces.faces || faces)[0].cost, '{G}', 'the table shows its own price');
  assert.match(g.events.findLast((e) => e.type === 'commanderCast').text, /cast Ash Test once \(tax now \{2\}\)/);
  g.act(a.id, { type: 'move', uid: cast('Fern Test'), to: 'command' });
  g.act(a.id, { type: 'move', uid: cast('Ash Test'), to: 'command' });
  assert.equal(tax('Ash Test'), 4);
  assert.equal(tax('Fern Test'), 2);
  assert.equal(a.commanderCasts, 3, 'cards that count every commander cast still see them all');
  // saved and loaded, the counts hold
  const again = Game.fromJSON(JSON.parse(JSON.stringify(g)), { db });
  assert.equal(taxFor(again, again.objects.get(inCommand(again, a.id, 'Ash Test'))), 4);
  // 20 from one and 20 from the other is not 21 from one
  for (const n of ['Ash Test', 'Fern Test']) b.commanderDamage[g.objects.get(inCommand(g, a.id, n)).commanderId] = 20;
  assert.ok(!g.stateFor(b.id).players.find((p) => p.id === b.id).lossHint);
  g.restartPending = { pid: a.id };
  restartGame(g);
  assert.equal(tax('Ash Test'), 0); assert.deepEqual(a.commanderTax, {});
});

test('one commander: the tax is as before, and an old save without the new field still has it', () => {
  const g = game([pairDeck('a', 'Lone Test', null, { Mountain: 99 }), pairDeck('b', 'Lone Test', null, { Mountain: 99 })]);
  const a = g.players[0];
  a.commanderCasts = 2; delete a.commanderTax;
  assert.equal(taxFor(g, g.objects.get(inCommand(g, a.id, 'Lone Test'))), 4);
});

test('whole Commander games between partner decks', () => {
  let state = SEED ^ 0x9a17;
  const rng = () => { const [v, s] = mulberry(state); state = s; return v; };
  // a third lands, so the games end in combat: with 93 lands they ran for two minutes, until someone had no cards left
  const body = { 'Grizzly Bears': 15, 'Hill Giant': 15, 'Gray Ogre': 15, 'Lightning Bolt': 8, 'Giant Growth': 8, Mountain: 18, Forest: 19 };
  for (let i = 0; i < 3; i++) {
    const g = game(['a', 'b', 'c'].map((id) => pairDeck(id, 'Ash Test', 'Fern Test', body)));
    playGame(g, { rng });
    assert.equal(g.phase, 'ended');
    assert.ok(g.players.some((p) => Object.keys(p.commanderTax).length === 2), 'someone cast both commanders');
  }
});
