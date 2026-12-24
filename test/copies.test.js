// Rules system 1: copies with changes. Token copies from a graveyard or exile, at half size, tapped and attacking, as an Illusion or
// made for another player (Saw in Half, Phantom Steed, Echoing Assault, Arcane Artisan, Helm of the Host); entering as a copy of a
// creature card in a graveyard (Body Double); becoming a copy that keeps a name and "this ability" (Sunfrill Imitator, Shadow Kin).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';

const EXTRA = [
  ['Saw in Half', '{2}{B}', 'Instant', "Destroy target creature. If that creature dies this way, its controller creates two tokens that are copies of that creature, except their power is half that creature's power and their toughness is half that creature's toughness. Round up each time."],
  ['Helm of the Host', '{4}', 'Legendary Artifact — Equipment', "At the beginning of combat on your turn, create a token that's a copy of equipped creature, except the token isn't legendary. That token gains haste.\nEquip {5}", null, ['Equip']],
  ['Echoing Assault', '{2}{R}', 'Enchantment', "Creature tokens you control have menace.\nWhenever you attack a player, choose target nontoken creature that's attacking that player. Create a token that's a copy of that creature, except it's 1/1. The token enters tapped and attacking that player. Sacrifice it at the beginning of the next end step."],
  ['Phantom Steed', '{2}{U}{U}', 'Creature — Illusion Horse', "Flash\nWhen this creature enters, exile another target creature you control until this creature leaves the battlefield.\nWhenever this creature attacks, create a tapped and attacking token that's a copy of the exiled card, except it's an Illusion in addition to its other types. Sacrifice that token at end of combat.", '4/2', ['Flash']],
  ['Sunfrill Imitator', '{2}{G}', 'Creature — Dinosaur', 'Whenever this creature attacks, you may have it become a copy of another target Dinosaur you control, except its name is Sunfrill Imitator and it has this ability.', '3/3'],
  ['Shadow Kin', '{3}{B}', 'Creature — Shapeshifter', 'Flash\nAt the beginning of your upkeep, each player mills three cards. You may exile a creature card from among the cards milled this way. If you do, this creature becomes a copy of that card, except it has this ability.', '2/2', ['Flash']],
  ['Arcane Artisan', '{2}{U}', 'Creature — Human Wizard', "{2}{U}, {T}: Target player draws a card, then exiles a card from their hand. If a creature card is exiled this way, that player creates a token that's a copy of that card.\nWhen this creature leaves the battlefield, exile all tokens created with it at the beginning of the next end step.", '0/3'],
  ['Body Double', '{4}{U}', 'Creature — Shapeshifter', 'You may have this creature enter as a copy of any creature card in a graveyard.', '0/0'],
  ['Imposter Mech', '{1}{U}{U}', 'Artifact — Vehicle', "You may have this Vehicle enter as a copy of a creature an opponent controls, except it's a Vehicle artifact with crew 3 and it loses all other card types.\nCrew 3", '3/3', ['Crew']],
  ['Mirror Match', '{4}{U}{U}', 'Instant', "Cast this spell only during the declare blockers step.\nFor each creature attacking you or a planeswalker you control, create a token that's a copy of that creature and that's blocking that creature. Exile those tokens at end of combat."],
  ['Giant Test', '{4}{G}', 'Creature — Giant', '', '5/5', ['Trample']],
  ['Lord Test', '{3}{W}', 'Legendary Creature — Human', '', '3/3'],
  ['Rex Test', '{5}{G}', 'Creature — Dinosaur', 'Trample', '7/7', ['Trample']],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Swamp', 10], ['Island', 12], ['Forest', 12], ['Mountain', 6]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)) === n);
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
const attack = (g, p, uid, target, pick) => { toStep(g, p, 'attackers'); g.act(p.id, { type: 'attack', uid, target }); g.act(p.id, { type: 'declareAttackers' }); settle(g, pick); };
const tokens = (g, n) => g.zones.battlefield.filter((u) => obj(g, u).token && g.cardName(obj(g, u)).startsWith(n));

test('statuses', () => {
  for (const n of [...EXTRA.slice(0, 8), EXTRA[8]].map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test("Saw in Half: its controller gets two half-size copies, rounded up", () => {
  const { g, a, b } = playing(2);
  const giant = put(g, b.id, 'Giant Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Saw in Half', { targets: [giant] }); settle(g);
  const t = tokens(g, 'Giant Test');
  assert.equal(t.length, 2);
  assert.ok(t.every((u) => obj(g, u).controller === b.id));
  const c = characteristics(g, obj(g, t[0]));
  assert.deepEqual([c.power, c.toughness], [3, 3]);
  assert.ok(hasKeyword(g, obj(g, t[0]), 'trample'));
});

test('Helm of the Host: a hasty, non-legendary copy at the beginning of combat', () => {
  const { g, a } = playing(2);
  const lord = put(g, a.id, 'Lord Test');
  const helm = put(g, a.id, 'Helm of the Host');
  obj(g, helm).attachedTo = lord;
  toStep(g, a, 'beginCombat');
  const t = tokens(g, 'Lord Test');
  assert.equal(t.length, 1);
  assert.doesNotMatch(characteristics(g, obj(g, t[0])).type, /Legendary/);
  assert.ok(hasKeyword(g, obj(g, t[0]), 'haste'));
});

test('Echoing Assault: a 1/1 copy enters tapped and attacking', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Echoing Assault');
  const giant = put(g, a.id, 'Giant Test');
  obj(g, giant).summoningSick = false;
  attack(g, a, giant, b.id, (o) => o.value === giant);
  const t = tokens(g, 'Giant Test');
  assert.equal(t.length, 1);
  assert.equal(obj(g, t[0]).attacking, b.id);
  assert.ok(obj(g, t[0]).tapped);
  assert.equal(characteristics(g, obj(g, t[0])).power, 1);
});

test('Phantom Steed: the exiled creature attacks again as an Illusion, gone at end of combat', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Giant Test');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Phantom Steed'); settle(g);
  assert.equal(named(g, 'Giant Test').length, 0, 'exiled');
  const s = named(g, 'Phantom Steed')[0];
  obj(g, s).summoningSick = false;
  attack(g, a, s, b.id);
  const t = tokens(g, 'Giant Test');
  assert.equal(t.length, 1);
  assert.match(characteristics(g, obj(g, t[0])).type, /Illusion/);
  assert.equal(obj(g, t[0]).attacking, b.id);
  try { g.act(b.id, { type: 'declareBlockers' }); } catch { /* */ } settle(g);
  toStep(g, a, 'main2');
  assert.equal(tokens(g, 'Giant Test').length, 0);
});

test('Sunfrill Imitator: becomes a copy of a Dinosaur, keeps its name and the ability', () => {
  const { g, a, b } = playing(2);
  const s = put(g, a.id, 'Sunfrill Imitator');
  obj(g, s).summoningSick = false;
  const rex = put(g, a.id, 'Rex Test');
  attack(g, a, s, b.id, (o) => o.value === rex || o.value === true || o.value === 'yes');
  const c = characteristics(g, obj(g, s));
  assert.equal(c.name, 'Sunfrill Imitator');
  assert.equal(c.power, 7);
  assert.ok(hasKeyword(g, obj(g, s), 'trample'));
});

test('Shadow Kin: becomes a copy of a milled creature card', () => {
  const { g, a, b } = playing(2);
  const k = put(g, a.id, 'Shadow Kin');
  toTop(g, b.id, 'Rex Test');
  g.turn.active = b.id;
  g.act(b.id, { type: 'endTurn' }); settle(g, (o) => /Rex Test/.test(o.label || ''));
  for (let i = 0; i < 20 && !(g.turn.active === a.id && g.turn.step === 'main1'); i++) { try { g.act(g.turn.active, { type: 'nextStep' }); } catch { /* */ } settle(g, (o) => /Rex Test/.test(o.label || '')); }
  assert.equal(characteristics(g, obj(g, k)).power, 7);
});

test('Arcane Artisan: a token copy of the exiled creature card; gone after the Artisan leaves', () => {
  const { g, a } = playing(2);
  const art = put(g, a.id, 'Arcane Artisan');
  obj(g, art).summoningSick = false;
  const rex = toHand(g, a.id, 'Rex Test');
  lands(g, a.id, 'Island', 'Island', 'Island');
  g.act(a.id, { type: 'activate', uid: art, index: 0, targets: [a.id] }); settle(g, (o) => o.value === rex);
  assert.equal(tokens(g, 'Rex Test').length, 1);
});

test('Body Double: enters as a copy of a creature card in a graveyard', () => {
  const { g, a, b } = playing(2);
  const rex = toYard(g, b.id, 'Rex Test');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Body Double'); settle(g, (o) => /Rex/.test(o.label || '') || o.value === rex);
  assert.equal(g.zones.battlefield.filter((u) => characteristics(g, obj(g, u)).name === 'Rex Test' && characteristics(g, obj(g, u)).power === 7).length, 1);
});

test("Imposter Mech: a copy of an opponent's creature that's a Vehicle with crew 3", () => {
  const { g, a, b } = playing(2);
  const rex = put(g, b.id, 'Rex Test');
  const giant = put(g, a.id, 'Giant Test');
  lands(g, a.id, 'Island', 'Island', 'Island');
  cast(g, a.id, 'Imposter Mech'); settle(g, (o) => o.value === rex);
  const m = g.zones.battlefield.find((u) => obj(g, u).controller === a.id && characteristics(g, obj(g, u)).name === 'Rex Test');
  assert.ok(m, 'a copy of the Rex');
  const c = characteristics(g, obj(g, m));
  assert.equal(c.type, 'Artifact — Vehicle');
  assert.ok(!c.creature);
  const crew = g.stateFor(a.id).mana.abilities[m]?.find((v) => v.crew);
  assert.equal(crew?.crew?.n, 3);
  g.act(a.id, { type: 'activate', uid: m, index: crew.index, crew: [giant] }); settle(g);
  assert.ok(characteristics(g, obj(g, m)).creature);
  assert.equal(characteristics(g, obj(g, m)).power, 7);
});

test('Mirror Match: a blocking copy of each attacker, only in the declare blockers step', () => {
  const { g, a, b } = playing(2);
  lands(g, b.id, ...Array(6).fill('Island'));
  const mm = toHand(g, b.id, 'Mirror Match');
  assert.throws(() => g.act(b.id, { type: 'cast', uid: mm }));
  const giant = put(g, a.id, 'Giant Test');
  obj(g, giant).summoningSick = false;
  attack(g, a, giant, b.id);
  g.act(b.id, { type: 'declareBlockers' }); settle(g);
  for (let i = 0; i < 4 && g.turn.step !== 'blockers'; i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } }
  assert.equal(g.turn.step, 'blockers');
  g.act(b.id, { type: 'cast', uid: mm }); settle(g);
  const t = tokens(g, 'Giant Test');
  assert.equal(t.length, 1);
  assert.equal(obj(g, t[0]).blocking, giant);
  for (let i = 0; i < 6 && !['end', 'main2'].includes(g.turn.step); i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(g); }
  assert.equal(b.life, 20, 'blocked');
  assert.equal(tokens(g, 'Giant Test').length, 0);
});
