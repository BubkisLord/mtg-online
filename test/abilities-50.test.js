// Activated abilities and static effects, fiftieth round: the Arcane Wizardry precon's one-off cards. Kess (an instant or sorcery
// from the graveyard once a turn, exiled after), Vela ("~ or another creature you control leaves the battlefield"), Taigam
// ("Exile X cards from your graveyard" as a cost), Magus of the Abyss, Polymorphist's Jest, Memory Plunder, Puppeteer Clique and
// Marchesa, the Black Rose.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { castableFor } from '../server/game/mana.js';

const EXTRA = [
  ['Kess, Dissident Mage', '{1}{U}{B}{R}', 'Legendary Creature — Human Wizard', 'Flying\nOnce during each of your turns, you may cast an instant or sorcery spell from your graveyard. If a spell cast this way would be put into your graveyard, exile it instead.', '3/3', ['Flying']],
  ['Vela the Night-Clad', '{4}{U}{B}', 'Legendary Creature — Human Wizard', "Intimidate (This creature can't be blocked except by artifact creatures and/or creatures that share a color with it.)\nOther creatures you control have intimidate.\nWhenever Vela or another creature you control leaves the battlefield, each opponent loses 1 life.", '4/4', ['Intimidate']],
  ["Taigam, Sidisi's Hand", '{3}{U}{B}', 'Legendary Creature — Human Wizard', 'Skip your draw step.\nAt the beginning of your upkeep, look at the top three cards of your library. Put one of them into your hand and the rest into your graveyard.\n{B}, {T}, Exile X cards from your graveyard: Target creature gets -X/-X until end of turn.', '4/5'],
  ['Magus of the Abyss', '{3}{B}', 'Creature — Human Wizard', "At the beginning of each player's upkeep, destroy target nonartifact creature that player controls of their choice. It can't be regenerated.", '4/3'],
  ["Polymorphist's Jest", '{1}{U}{U}', 'Instant', 'Until end of turn, each creature target player controls loses all abilities and becomes a blue Frog with base power and toughness 1/1.'],
  ['Memory Plunder', '{U/B}{U/B}{U/B}{U/B}', 'Instant', "You may cast target instant or sorcery card from an opponent's graveyard without paying its mana cost."],
  ['Puppeteer Clique', '{3}{B}{B}', 'Creature — Faerie Wizard', "Flying\nWhen this creature enters, put target creature card from an opponent's graveyard onto the battlefield under your control. It gains haste. At the beginning of your next end step, exile it.\nPersist (When this creature dies, if it had no -1/-1 counters on it, return it to the battlefield under its owner's control with a -1/-1 counter on it.)", '3/2', ['Flying', 'Persist']],
  ['Marchesa, the Black Rose', '{1}{U}{B}{R}', 'Legendary Creature — Human Wizard', 'Dethrone (Whenever this creature attacks the player with the most life or tied for most life, put a +1/+1 counter on it.)\nOther creatures you control have dethrone.\nWhenever a creature you control with a +1/+1 counter on it dies, return that card to the battlefield under your control at the beginning of the next end step.', '3/3', ['Dethrone']],
  ['Bolt Test', '{R}', 'Instant', 'Bolt Test deals 3 damage to any target.'],
  ['Kill Test', '{B}', 'Instant', 'Destroy target creature.'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Giant Test', '{4}{G}', 'Creature — Giant', '', '5/5', ['Trample']],
  ['Golem Test', '{3}', 'Artifact Creature — Golem', '', '3/3'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Swamp', 12], ['Island', 8], ['Mountain', 8]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)) === n);
const toYard = (g, pid, name) => { const u = toHand(g, pid, name); const h = zone(g, pid, 'hand'); h.splice(h.indexOf(u), 1); zone(g, pid, 'graveyard').push(u); obj(g, u).zone = 'graveyard'; return u; };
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
const toEnd = (g, p, pick) => { for (let i = 0; i < 14 && g.turn.step !== 'end'; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g, pick); } settle(g, pick); };

test('statuses', () => {
  for (const n of EXTRA.slice(0, 8).map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Kess: an instant from the graveyard once a turn, exiled after', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Kess, Dissident Mage');
  const b1 = toYard(g, a.id, 'Bolt Test'), b2 = toYard(g, a.id, 'Bolt Test');
  const bear = toYard(g, a.id, 'Bear Test');
  lands(g, a.id, 'Mountain', 'Mountain');
  const can = castableFor(g, a.id);
  assert.ok(can[b1], 'an instant in the graveyard is castable');
  assert.ok(!can[bear], 'a creature is not');
  g.act(a.id, { type: 'cast', uid: b1, targets: [b.id] }); settle(g, (o) => o.value === b.id);
  assert.equal(b.life, 17);
  assert.ok(g.zones.exile.some((u) => g.cardName(obj(g, u)) === 'Bolt Test'), 'exiled instead of the graveyard');
  assert.ok(!castableFor(g, a.id)[b2], 'once each turn');
});

test('Vela: each opponent loses 1 life when Vela or another creature you control leaves', () => {
  const { g, a, b } = playing(2);
  const v = put(g, a.id, 'Vela the Night-Clad');
  const bear = put(g, a.id, 'Bear Test');
  assert.ok(hasKeyword(g, obj(g, bear), 'intimidate'));
  lands(g, a.id, 'Swamp', 'Swamp');
  cast(g, a.id, 'Kill Test', { targets: [bear] }); settle(g);
  assert.equal(b.life, 19);
  cast(g, a.id, 'Kill Test', { targets: [v] }); settle(g);
  assert.equal(b.life, 18);
});

test('Taigam: exile X cards from the graveyard for -X/-X', () => {
  const { g, a, b } = playing(2);
  const t = put(g, a.id, "Taigam, Sidisi's Hand");
  obj(g, t).summoningSick = false;
  for (let i = 0; i < 3; i++) toYard(g, a.id, 'Bear Test');
  const giant = put(g, b.id, 'Giant Test');
  lands(g, a.id, 'Swamp');
  assert.throws(() => g.act(a.id, { type: 'activate', uid: t, index: 0, x: 4, targets: [giant] }));
  g.act(a.id, { type: 'activate', uid: t, index: 0, x: 3, targets: [giant] }); settle(g);
  assert.equal(characteristics(g, obj(g, giant)).toughness, 2);
  assert.equal(zone(g, a.id, 'graveyard').length, 0);
});

test('Magus of the Abyss: the upkeep player destroys a nonartifact creature of their choice', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Magus of the Abyss');
  const bear = put(g, b.id, 'Bear Test'), giant = put(g, b.id, 'Giant Test'), golem = put(g, b.id, 'Golem Test');
  endTurn(g, a.id); settle(g, (o) => o.value === bear);
  assert.equal(g.turn.active, b.id);
  assert.equal(named(g, 'Bear Test').length, 0);
  assert.ok(obj(g, giant)?.zone === 'battlefield' && obj(g, golem)?.zone === 'battlefield');
});

test("Polymorphist's Jest: 1/1 blue Frogs with no abilities until end of turn", () => {
  const { g, a, b } = playing(2);
  const giant = put(g, b.id, 'Giant Test');
  lands(g, a.id, 'Island', 'Island', 'Island');
  cast(g, a.id, "Polymorphist's Jest", { targets: [b.id] }); settle(g, (o) => o.value === b.id);
  const c = characteristics(g, obj(g, giant));
  assert.equal(c.power, 1); assert.equal(c.toughness, 1);
  assert.match(c.type, /Frog/);
  assert.ok(!hasKeyword(g, obj(g, giant), 'trample'));
  endTurn(g, a.id); settle(g);
  assert.equal(characteristics(g, obj(g, giant)).power, 5);
});

test("Memory Plunder: an instant from an opponent's graveyard, free", () => {
  const { g, a, b } = playing(2);
  const bolt = toYard(g, b.id, 'Bolt Test');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Memory Plunder', { targets: [bolt] });
  settle(g, (o) => String(o.value).includes(b.id));
  assert.equal(b.life, 17);
});

test("Puppeteer Clique: an opponent's creature for a turn", () => {
  const { g, a, b } = playing(2);
  toYard(g, b.id, 'Giant Test');
  lands(g, a.id, ...Array(5).fill('Swamp'));
  cast(g, a.id, 'Puppeteer Clique'); settle(g);
  const giant = named(g, 'Giant Test')[0];
  assert.ok(giant, 'reanimated');
  assert.equal(obj(g, giant).controller, a.id);
  assert.ok(hasKeyword(g, obj(g, giant), 'haste'));
  toEnd(g, a);
  assert.equal(named(g, 'Giant Test').length, 0);
});

test('Marchesa: other creatures have dethrone; a creature with a +1/+1 counter returns at the end step', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Marchesa, the Black Rose');
  const bear = put(g, a.id, 'Bear Test');
  assert.ok(hasKeyword(g, obj(g, bear), 'dethrone'));
  obj(g, bear).counters['+1/+1'] = 1;
  lands(g, a.id, 'Swamp');
  cast(g, a.id, 'Kill Test', { targets: [bear] }); settle(g);
  assert.equal(named(g, 'Bear Test').length, 0);
  toEnd(g, a);
  assert.equal(named(g, 'Bear Test').length, 1);
});
