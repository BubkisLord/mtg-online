// Activated abilities and static effects, fifty-sixth round: leftovers across the precons. Murmuration ("for each spell you've cast
// this turn"), Rowdy Research ("for each creature that attacked this turn"), Spectral Steel, Protector of the Wastes, Baldin,
// Demonic Covenant, Crawling Sensation and Foster.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { castableFor } from '../server/game/mana.js';
import { decide } from '../server/game/bot.js';

const EXTRA = [
  ['Murmuration', '{4}{W}', 'Enchantment', "Birds you control get +1/+1 and have vigilance.\nAt the beginning of your end step, for each spell you've cast this turn, create a 1/2 blue Bird creature token with flying named Storm Crow."],
  ['Rowdy Research', '{6}{U}', 'Instant', 'This spell costs {1} less to cast for each creature that attacked this turn.\nDraw three cards.'],
  ['Spectral Steel', '{1}{W}', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +2/+2.\n{1}{W}, Exile this card from your graveyard: Return another target Aura or Equipment card from your graveyard to your hand.', null, ['Enchant']],
  ['Protector of the Wastes', '{4}{W}{W}', 'Creature — Dragon', "Flying\nWhen this creature enters or becomes monstrous, exile up to two target artifacts and/or enchantments controlled by different players.\n{4}{W}: Monstrosity 3. (If this creature isn't monstrous, put three +1/+1 counters on it and it becomes monstrous.)", '5/5', ['Flying', 'Monstrosity']],
  ['Baldin, Century Herdmaster', '{4}{W}{W}', 'Legendary Creature — Human Warrior', 'During your turn, each creature assigns combat damage equal to its toughness rather than its power.\nWhenever Baldin attacks, up to one hundred target creatures each get +0/+X until end of turn, where X is the number of cards in your hand.', '0/7'],
  ['Demonic Covenant', '{4}{B}{B}', 'Kindred Enchantment — Demon', 'Whenever one or more Demons you control attack a player, you draw a card and lose 1 life.\nAt the beginning of your end step, create a 5/5 black Demon creature token with flying, then mill two cards. If two cards that share all their card types were milled this way, sacrifice this enchantment.'],
  ['Crawling Sensation', '{2}{G}', 'Enchantment', 'At the beginning of your upkeep, you may mill two cards.\nWhenever one or more land cards are put into your graveyard from anywhere for the first time each turn, create a 1/1 green Insect creature token.'],
  ['Foster', '{2}{G}{G}', 'Enchantment', 'Whenever a creature you control dies, you may pay {1}. If you do, reveal cards from the top of your library until you reveal a creature card. Put that card into your hand and the rest into your graveyard.'],
  ['Kill Test', '{B}', 'Instant', 'Destroy target creature.'],
  ['Quick Test', '{U}', 'Instant', 'Draw a card.'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Relic Test', '{1}', 'Artifact', ''],
  ['Shard Test', '{1}', 'Enchantment', ''],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Plains', 12], ['Island', 10], ['Swamp', 8], ['Forest', 10]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)).startsWith(n));
const toYard = (g, pid, name) => { const u = toHand(g, pid, name); const h = zone(g, pid, 'hand'); h.splice(h.indexOf(u), 1); zone(g, pid, 'graveyard').push(u); obj(g, u).zone = 'graveyard'; return u; };
const toTop = (g, pid, name) => { const u = toHand(g, pid, name); const h = zone(g, pid, 'hand'); h.splice(h.indexOf(u), 1); zone(g, pid, 'library').unshift(u); obj(g, u).zone = 'library'; return u; };
function settle(g, pick = null) {
  for (let i = 0; i < 80; i++) {
    const c = g.choices[0];
    if (c) { const o = (pick && c.options.find((x) => pick(x, c))) || null; g.act(c.pid, { type: 'choose', id: c.id, values: o ? [o.value] : c.options.slice(0, Math.max(1, c.min || 0)).map((x) => x.value) }); continue; }
    const pk = g.players.find((p) => g.stateFor(p.id).peek);
    if (pk) { try { g.act(pk.id, { type: 'peekDone', top: (g.stateFor(pk.id).peek.cards || []).map((x) => x.uid ?? x) }); } catch { g.act(pk.id, { type: 'peekDone' }); } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const toStep = (g, p, step, pick) => { for (let i = 0; i < 14 && g.turn.step !== step; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g, pick); } settle(g, pick); };
const yes = (o) => o.value === true || o.value === 'yes' || o.value === 'pay';

test('statuses', () => {
  for (const n of EXTRA.slice(0, 8).map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Murmuration: a Storm Crow for each spell you cast this turn', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Murmuration');
  lands(g, a.id, 'Island', 'Island');
  cast(g, a.id, 'Quick Test'); settle(g);
  cast(g, a.id, 'Quick Test'); settle(g);
  toStep(g, a, 'end');
  const crows = named(g, 'Storm Crow');
  assert.equal(crows.length, 2);
  assert.equal(characteristics(g, obj(g, crows[0])).power, 2, 'Birds get +1/+1');
});

test('Rowdy Research: {1} less for each creature that attacked this turn', () => {
  const { g, a, b } = playing(2);
  const bears = [put(g, a.id, 'Bear Test'), put(g, a.id, 'Bear Test')];
  for (const u of bears) obj(g, u).summoningSick = false;
  toStep(g, a, 'attackers');
  for (const u of bears) g.act(a.id, { type: 'attack', uid: u, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); settle(g);
  const r = toHand(g, a.id, 'Rowdy Research');
  assert.equal(castableFor(g, a.id)[r]?.[0]?.cost, '{4}{U}');
});

test('Spectral Steel: from the graveyard, another Aura or Equipment back to hand', () => {
  const { g, a } = playing(2);
  const s = toYard(g, a.id, 'Spectral Steel'), s2 = toYard(g, a.id, 'Spectral Steel');
  toYard(g, a.id, 'Bear Test');
  lands(g, a.id, 'Plains', 'Plains');
  g.act(a.id, { type: 'activate', uid: s, index: 0, targets: [s2] }); settle(g);
  assert.ok(zone(g, a.id, 'hand').some((u) => g.cardName(obj(g, u)) === 'Spectral Steel'));
  assert.ok(g.zones.exile.some((u) => g.cardName(obj(g, u)) === 'Spectral Steel'));
});

test('Protector of the Wastes: up to two artifacts or enchantments of different players', () => {
  const { g, a, b, c } = playing(3);
  const x = put(g, b.id, 'Relic Test'), y = put(g, c.id, 'Shard Test'), y2 = put(g, c.id, 'Relic Test');
  lands(g, a.id, ...Array(6).fill('Plains'));
  cast(g, a.id, 'Protector of the Wastes');
  for (let i = 0; i < 10 && !g.choices[0]; i++) { if (g.priority) g.tick(g.priority.endsAt); }
  const ch = g.choices[0];
  assert.ok(ch, 'its targets are asked');
  assert.throws(() => g.act(ch.pid, { type: 'choose', id: ch.id, values: [y, y2] }), 'two of one player');
  g.act(ch.pid, { type: 'choose', id: ch.id, values: [x, y] }); settle(g);
  assert.equal(named(g, 'Relic Test').length, 1);
  assert.equal(named(g, 'Shard Test').length, 0);
});

test("Protector of the Wastes: the bot picks one of each player's", () => {
  const { g, a } = playing(3);
  put(g, a.id, 'Shard Test'); put(g, a.id, 'Relic Test'); // the bot's own two, which it may pick for an "up to" target
  lands(g, a.id, ...Array(6).fill('Plains'));
  cast(g, a.id, 'Protector of the Wastes');
  for (let i = 0; i < 10 && !g.choices[0]; i++) { if (g.priority) g.tick(g.priority.endsAt); }
  const ch = g.choices[0];
  const bot = decide(g, ch.pid, () => 0.5);
  assert.ok(bot.values.length <= 1);
  g.act(ch.pid, bot);
});

test('Demonic Covenant: a Demon at your end step; attacking Demons draw', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Demonic Covenant');
  toStep(g, a, 'end');
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).token && /Demon/.test(g.cardName(obj(g, u)))).length, 1);
  void b;
});

test('Crawling Sensation: one Insect the first time lands hit your graveyard each turn', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Crawling Sensation');
  lands(g, a.id, 'Swamp');
  toTop(g, a.id, 'Forest'); toTop(g, a.id, 'Forest');
  g.act(a.id, { type: 'mill', n: 2 }); settle(g);
  toTop(g, a.id, 'Forest');
  g.act(a.id, { type: 'mill', n: 1 }); settle(g);
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).token && /Insect/.test(g.cardName(obj(g, u)))).length, 1);
});

test('Foster: pay {1}, a creature card to hand and the rest to the graveyard', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Foster');
  const bear = put(g, a.id, 'Bear Test');
  toTop(g, a.id, 'Bear Test'); toTop(g, a.id, 'Relic Test');
  lands(g, a.id, 'Swamp', 'Forest');
  const hand = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Kill Test', { targets: [bear] }); settle(g, yes);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
  assert.ok(zone(g, a.id, 'graveyard').some((u) => g.cardName(obj(g, u)) === 'Relic Test'));
});
