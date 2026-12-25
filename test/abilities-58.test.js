// Batch 8 of the hand-played deck cards: counters that scale (Boss's Chauffeur), counters removed as a cost (Jar of Eyeballs),
// counters moved (Forgotten Ancient), granted afflict (Lazotep Sliver), a hit on several opponents at once (Hordewing Skaab),
// defender against players who attacked you (Weathered Sentinels), Day of the Dragons and Synthetic Destiny.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { EFFECTS } from '../server/game/effects.js';
import { syncStack } from '../server/game/stack.js';
import { cantAttack } from '../server/game/combat.js';

const EXTRA = [
  ["Boss's Chauffeur", '{2}{G}', 'Creature — Human Rogue', 'This creature enters with a number of +1/+1 counters on it equal to one plus the number of other creatures you control.\nAlliance — Whenever another creature you control enters, put a +1/+1 counter on this creature.\nWhen this creature dies, create a 1/1 green and white Citizen creature token for each +1/+1 counter on it.', '0/0'],
  ['Jar of Eyeballs', '{3}', 'Artifact', 'Whenever a creature you control dies, put two eyeball counters on this artifact.\n{3}, {T}, Remove all eyeball counters from this artifact: Look at the top X cards of your library, where X is the number of eyeball counters removed this way. Put one of them into your hand and the rest on the bottom of your library in any order.'],
  ['Forgotten Ancient', '{3}{G}', 'Creature — Elemental', 'Whenever a player casts a spell, you may put a +1/+1 counter on this creature.\nAt the beginning of your upkeep, you may move any number of +1/+1 counters from this creature onto other creatures.', '0/3'],
  ['Lazotep Sliver', '{3}{B}', 'Creature — Zombie Sliver', 'Sliver creatures you control have afflict 2. (Whenever a creature with afflict 2 becomes blocked, defending player loses 2 life.)\nWhenever a nontoken Sliver you control dies, amass Slivers 2.', '2/2'],
  ['Hordewing Skaab', '{3}{U}{B}', 'Creature — Zombie Bat', 'Flying\nOther Zombies you control have flying.\nWhenever one or more Zombies you control deal combat damage to one or more of your opponents, you may draw cards equal to the number of opponents dealt damage this way. If you do, discard that many cards.', '2/3', ['Flying']],
  ['Weathered Sentinels', '{3}', 'Artifact Creature — Wall', "Defender, reach, vigilance, trample\nThis creature can attack players who attacked you during their last turn as though it didn't have defender.\nWhenever this creature attacks, it gets +3/+3 and gains indestructible until end of turn.", '2/5', ['Defender', 'Reach', 'Vigilance', 'Trample']],
  ['Day of the Dragons', '{4}{U}{U}{U}', 'Enchantment', 'When this enchantment enters, exile all creatures you control. Then create that many 5/5 red Dragon creature tokens with flying.\nWhen this enchantment leaves the battlefield, sacrifice all Dragons you control. Then return the exiled cards to the battlefield under your control.'],
  ['Synthetic Destiny', '{4}{U}{U}', 'Instant', 'Exile all creatures you control. At the beginning of the next end step, reveal cards from the top of your library until you reveal that many creature cards, put all creature cards revealed this way onto the battlefield, then shuffle the rest of the revealed cards into your library.'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Zombie Test', '{1}{B}', 'Creature — Zombie', '', '2/2'],
  ['Sliver Test', '{1}{G}', 'Creature — Sliver', '', '2/2'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Bear Test', 10], ['Forest', 10], ['Island', 10], ['Swamp', 10]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
function settle(g, pick = null) {
  for (let i = 0; i < 80; i++) {
    const c = g.choices[0];
    if (c) { const o = (pick && c.options.find((x) => pick(x, c))) || null; g.act(c.pid, { type: 'choose', id: c.id, values: o ? [o.value] : c.options.slice(0, Math.max(1, c.min || 0)).map((x) => x.value) }); continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)).startsWith(n));
const kill = (g, uid, pid) => { EFFECTS.destroy(g, { controller: pid, targets: [uid], part: {}, source: null }, true, { to: 'target' }); syncStack(g); };
const P = (g, u) => characteristics(g, obj(g, u));

test('statuses', () => {
  for (const [n] of EXTRA.slice(0, 8)) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test("Boss's Chauffeur: enters with one plus the others, grows, and leaves Citizens", () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Bear Test'); put(g, a.id, 'Bear Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  cast(g, a.id, "Boss's Chauffeur"); settle(g);
  const c = named(g, "Boss's Chauffeur")[0];
  assert.equal(obj(g, c).counters['+1/+1'], 3);
  put(g, a.id, 'Bear Test'); settle(g);
  assert.equal(obj(g, c).counters['+1/+1'], 4);
  kill(g, c, a.id); settle(g);
  assert.equal(named(g, 'Citizen').length, 4);
});

test('Jar of Eyeballs: two counters per death; X is all of them, removed as the cost', () => {
  const { g, a } = playing(2);
  const jar = put(g, a.id, 'Jar of Eyeballs');
  kill(g, put(g, a.id, 'Bear Test'), a.id); settle(g);
  kill(g, put(g, a.id, 'Bear Test'), a.id); settle(g);
  assert.equal(obj(g, jar).counters.eyeball, 4);
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  const h = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'activate', uid: jar, index: 0 });
  for (let i = 0; i < 20 && !g.choices[0] && g.priority; i++) g.tick(g.priority.endsAt);
  const ch = g.choices[0];
  assert.equal(ch.options.length >= 4 && ch.options.length <= 5, true, 'four cards to look at');
  settle(g);
  assert.ok(!obj(g, jar).counters?.eyeball);
  assert.equal(zone(g, a.id, 'hand').length, h + 1);
});

test('Forgotten Ancient: a counter per spell, moved at upkeep', () => {
  const { g, a, b } = playing(2);
  const fa = put(g, a.id, 'Forgotten Ancient'), bear = put(g, a.id, 'Bear Test');
  lands(g, a.id, 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Bear Test') }); settle(g, (o) => o.value === true || o.value === 'yes');
  assert.equal(obj(g, fa).counters['+1/+1'], 1);
  obj(g, fa).counters['+1/+1'] = 2;
  const ask = EFFECTS.ancientMove(g, { controller: a.id, source: fa, name: 'Forgotten Ancient' });
  assert.ok(ask.wait.options.some((o) => o.value === bear));
  let w = EFFECTS.ancientMove(g, { controller: a.id, source: fa, answer: bear, resolving: {} });
  assert.equal(obj(g, bear).counters['+1/+1'], 1);
  assert.equal(obj(g, fa).counters['+1/+1'], 1);
  w = EFFECTS.ancientMove(g, { controller: a.id, source: fa, answer: 'done', resolving: {} });
  assert.match(String(w), /moved no counters|moved/);
  assert.equal(obj(g, fa).counters['+1/+1'], 1);
});

test('Lazotep Sliver: Slivers have afflict 2; a nontoken Sliver dying amasses', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Lazotep Sliver'); const s = put(g, a.id, 'Sliver Test');
  assert.ok([...P(g, s).keywords].some((k) => /^afflict 2$/i.test(k)));
  kill(g, s, a.id); settle(g);
  const army = named(g, 'Sliver Army')[0] || g.zones.battlefield.find((u) => /Army/.test(P(g, u).type));
  assert.ok(army, 'an Army token');
  assert.equal(obj(g, army).counters['+1/+1'], 2);
});

test('Hordewing Skaab: other Zombies fly; a hit on the opponent loots one', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Hordewing Skaab'); const z = put(g, a.id, 'Zombie Test');
  assert.ok(hasKeyword(g, obj(g, z), 'flying'));
  const h = zone(g, a.id, 'hand').length, y = zone(g, a.id, 'graveyard').length;
  g.events.length = 0;
  (g.trig ||= []).push({ type: 'combatDamageHits', hits: [{ controller: a.id, player: b.id, n: 2, snap: obj(g, z) }] });
  syncStack(g); settle(g, (o) => o.value === true || o.value === 'yes');
  assert.equal(zone(g, a.id, 'hand').length, h);
  assert.equal(zone(g, a.id, 'graveyard').length, y + 1);
});

test('Weathered Sentinels: attacks only a player who attacked you last turn', () => {
  const { g, a, b } = playing(2);
  const ws = put(g, a.id, 'Weathered Sentinels'); obj(g, ws).summoningSick = false;
  assert.match(String(cantAttack(g, obj(g, ws), b.id)), /defender/);
  (g.turn.attackedLast ||= {})[b.id] = [a.id];
  assert.equal(cantAttack(g, obj(g, ws), b.id), null);
});

test('Day of the Dragons: creatures become Dragons, and come back when it leaves', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Bear Test'); put(g, a.id, 'Bear Test');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Day of the Dragons'); settle(g);
  assert.equal(named(g, 'Bear Test').length, 0);
  assert.equal(named(g, 'Dragon').length, 2);
  const d = named(g, 'Day of the Dragons')[0];
  kill(g, d, a.id); settle(g);
  assert.equal(named(g, 'Dragon').length, 0);
  assert.equal(named(g, 'Bear Test').length, 2);
});

test('Synthetic Destiny: exiles your creatures, then that many creature cards come at the end step', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Bear Test'); put(g, a.id, 'Bear Test');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Synthetic Destiny'); settle(g);
  assert.equal(named(g, 'Bear Test').length, 0);
  for (let i = 0; i < 14 && g.turn.step !== 'end'; i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(g); }
  settle(g);
  const n = g.zones.battlefield.filter((u) => obj(g, u).controller === a.id && P(g, u).creature).length;
  assert.equal(n, 2);
});
