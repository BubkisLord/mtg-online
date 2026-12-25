// Rules system 6: casting from other zones, and flash. An artifact card cast from the graveyard (Emry), a creature card from any
// graveyard with its activated abilities borrowed (Havengul Lich), a spell from an opponent's hand (Extract Brain), free plays
// from exile (Magus of the Mind), Sliver spells with flash for everyone (Quick Sliver), the next spell with flash and its mana
// value as counters (Ride the Avalanche), flash when it targets a commander (Timely Ward), and Fortune Teller's Talent's levels.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Emry, Lurker of the Loch', '{2}{U}', 'Legendary Creature — Merfolk Wizard', 'Affinity for artifacts\nWhen Emry enters, mill four cards.\n{T}: Choose target artifact card in your graveyard. You may cast that card this turn.', '1/2', ['Affinity for artifacts']],
  ['Havengul Lich', '{3}{U}{B}', 'Creature — Zombie Wizard', '{1}: You may cast target creature card in a graveyard this turn. When you cast it this turn, this creature gains all activated abilities of that card until end of turn.', '4/4'],
  ['Extract Brain', '{X}{U}{B}', 'Sorcery', 'Target opponent chooses X cards from their hand. Look at those cards. You may cast a spell from among them without paying its mana cost.'],
  ['Magus of the Mind', '{2}{U}', 'Creature — Human Wizard', '{U}, {T}, Sacrifice this creature: Shuffle your library, then exile the top X cards, where X is one plus the number of spells cast this turn. Until end of turn, you may play lands and cast spells from among cards exiled this way without paying their mana costs.', '2/2'],
  ['Quick Sliver', '{1}{G}', 'Creature — Sliver', 'Flash\nAny player may cast Sliver spells as though they had flash.', '1/1', ['Flash']],
  ['Ride the Avalanche', '{U}', 'Instant', 'The next spell you cast this turn can be cast as though it had flash. When you next cast a spell this turn, put X +1/+1 counters on up to one target creature, where X is the mana value of that spell.'],
  ['Timely Ward', '{2}{W}', 'Enchantment — Aura', 'You may cast this spell as though it had flash if it targets a commander.\nEnchant creature\nEnchanted creature has indestructible.'],
  ["Fortune Teller's Talent", '{U}', 'Enchantment — Class', "(Gain the next level as a sorcery to add its ability.)\nYou may look at the top card of your library any time.\n{3}{U}: Level 2\nAs long as you've cast a spell this turn, you may play cards from the top of your library.\n{2}{U}: Level 3\nSpells you cast from anywhere other than your hand cost {2} less to cast."],
  ['Relic Test', '{2}', 'Artifact', ''],
  ['Pinger Test', '{1}{R}', 'Creature — Goblin', '{T}: This creature deals 1 damage to any target.', '1/1'],
  ['Shock Test', '{R}', 'Instant', 'Shock Test deals 2 damage to any target.'],
  ['Sliver Test', '{1}{G}', 'Creature — Sliver', '', '2/2'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Island', 12], ['Swamp', 8], ['Forest', 10], ['Mountain', 8], ['Plains', 6]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
function settle(g, pick = null) {
  for (let i = 0; i < 80; i++) {
    const c = g.choices[0];
    if (c) { const o = (pick && c.options.find((x) => pick(x, c))) || null; g.act(c.pid, { type: 'choose', id: c.id, values: o ? [o.value] : c.options.slice(0, Math.max(1, c.min || 0)).map((x) => x.value) }); continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const toStep = (g, p, step, pick) => { for (let i = 0; i < 14 && g.turn.step !== step; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g, pick); } settle(g, pick); };
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)) === n);
const toYard = (g, pid, name) => { const u = toHand(g, pid, name); const h = zone(g, pid, 'hand'); h.splice(h.indexOf(u), 1); zone(g, pid, 'graveyard').push(u); obj(g, u).zone = 'graveyard'; return u; };
const abilities = (g, pid, uid) => g.stateFor(pid).mana.abilities[uid] || [];

test('statuses', () => {
  for (const [n] of EXTRA.slice(0, 8)) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Emry: cast an artifact card from your graveyard this turn', () => {
  const { g, a } = playing(2);
  const e = put(g, a.id, 'Emry, Lurker of the Loch'); obj(g, e).summoningSick = false;
  const r = toYard(g, a.id, 'Relic Test');
  g.act(a.id, { type: 'activate', uid: e, index: 0, targets: [r] }); settle(g);
  lands(g, a.id, 'Island', 'Island');
  g.act(a.id, { type: 'cast', uid: r }); settle(g);
  assert.equal(named(g, 'Relic Test').length, 1);
});

test("Havengul Lich: cast a creature card from an opponent's graveyard and borrow its abilities", () => {
  const { g, a, b } = playing(2);
  const l = put(g, a.id, 'Havengul Lich');
  const p = toYard(g, b.id, 'Pinger Test');
  lands(g, a.id, 'Island', 'Mountain', 'Mountain');
  g.act(a.id, { type: 'activate', uid: l, index: 0, targets: [p] }); settle(g);
  g.act(a.id, { type: 'cast', uid: p }); settle(g);
  assert.equal(named(g, 'Pinger Test').length, 1);
  assert.ok(abilities(g, a.id, l).some((v) => /Pinger Test/.test(v.text || '')), 'the Lich has the Pinger ability');
});

test("Extract Brain: cast a spell from among the cards the opponent shows, free", () => {
  const { g, a, b } = playing(2);
  const hand = zone(g, b.id, 'hand');
  for (const u of [...hand]) { hand.splice(hand.indexOf(u), 1); zone(g, b.id, 'library').push(u); obj(g, u).zone = 'library'; }
  toHand(g, b.id, 'Shock Test');
  lands(g, a.id, 'Island', 'Swamp', 'Island');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Extract Brain'), x: 1, targets: [b.id] }); settle(g, (o) => /Shock/.test(o.label || ''));
  assert.ok(b.life === 18 || a.life === 18, 'the Shock was cast');
});

test('Magus of the Mind: exile the top cards, play them free this turn', () => {
  const { g, a } = playing(2);
  const m = put(g, a.id, 'Magus of the Mind'); obj(g, m).summoningSick = false;
  lands(g, a.id, 'Island');
  g.act(a.id, { type: 'activate', uid: m, index: 0 }); settle(g);
  const ex = [...g.objects.values()].filter((o) => o.zone === 'exile' && o.playableBy?.free);
  assert.equal(ex.length, 1);
});

test('Quick Sliver: any player casts Slivers at instant speed', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Quick Sliver');
  lands(g, b.id, 'Forest', 'Forest');
  toStep(g, a, 'beginCombat');
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Sliver Test') }); settle(g);
  assert.equal(named(g, 'Sliver Test').length, 1);
});

test('Ride the Avalanche: the next spell has flash, and its mana value becomes counters', () => {
  const { g, a } = playing(2);
  const bear = put(g, a.id, 'Bear Test');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island');
  toStep(g, a, 'beginCombat');
  cast(g, a.id, 'Ride the Avalanche'); settle(g);
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Relic Test') }); settle(g, (o) => o.value === bear);
  assert.equal(named(g, 'Relic Test').length, 1);
  assert.equal(obj(g, bear).counters?.['+1/+1'], 2);
});

test('Timely Ward: flash only when it targets a commander', () => {
  const { g, a } = playing(2);
  const bear = put(g, a.id, 'Bear Test'), cmd = put(g, a.id, 'Sliver Test'); obj(g, cmd).isCommander = true;
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  toStep(g, a, 'beginCombat');
  const w = toHand(g, a.id, 'Timely Ward');
  assert.throws(() => g.act(a.id, { type: 'cast', uid: w, targets: [bear] }));
  g.act(a.id, { type: 'cast', uid: w, targets: [cmd] }); settle(g);
  assert.ok(g.zones.battlefield.some((u) => g.cardName(obj(g, u)) === 'Timely Ward' && obj(g, u).attachedTo === cmd));
});

test("Fortune Teller's Talent: level 3 makes spells from the graveyard cost {2} less", () => {
  const { g, a } = playing(2);
  const ft = put(g, a.id, "Fortune Teller's Talent"); obj(g, ft).level = 3;
  const e = put(g, a.id, 'Emry, Lurker of the Loch'); obj(g, e).summoningSick = false;
  const r = toYard(g, a.id, 'Relic Test');
  g.act(a.id, { type: 'activate', uid: e, index: 0, targets: [r] }); settle(g);
  g.act(a.id, { type: 'cast', uid: r }); settle(g);
  assert.equal(named(g, 'Relic Test').length, 1, 'free: two less');
});
