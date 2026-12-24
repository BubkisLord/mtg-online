// Round 53, second part: the Buckle Up precon's Vehicles. The Pilot token ("crews Vehicles as though its power were 2 greater":
// Shorikai, Prodigy's Prototype), Parhelion II (tokens "that are attacking"), Surgehacker Mech ("twice the number of"), Teshar
// ("Whenever you cast a historic spell"), Imperial Recovery Unit ("creature or Vehicle card"), Aerial Surveyor ("if defending
// player controls more lands than you") and Ironsoul Enforcer ("this creature or a commander you control attacks alone").
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [
  ['Shorikai, Genesis Engine', '{2}{W}{U}', 'Legendary Artifact — Vehicle', '{1}, {T}: Draw two cards, then discard a card. Create a 1/1 colorless Pilot creature token with "This token crews Vehicles as though its power were 2 greater."\nCrew 8', '8/8', ['Crew']],
  ['Parhelion II', '{6}{W}{W}', 'Legendary Artifact — Vehicle', 'Flying, first strike, vigilance\nWhenever Parhelion II attacks, create two 4/4 white Angel creature tokens with flying and vigilance that are attacking.\nCrew 4', '5/5', ['Flying', 'Vigilance', 'First strike', 'Crew']],
  ['Surgehacker Mech', '{4}', 'Artifact — Vehicle', 'Menace\nWhen this Vehicle enters, it deals damage equal to twice the number of Vehicles you control to target creature or planeswalker an opponent controls.\nCrew 4', '5/5', ['Crew', 'Menace']],
  ["Teshar, Ancestor's Apostle", '{3}{W}', 'Legendary Creature — Bird Cleric', 'Flying\nWhenever you cast a historic spell, return target creature card with mana value 3 or less from your graveyard to the battlefield.', '2/2', ['Flying']],
  ['Imperial Recovery Unit', '{2}{W}', 'Artifact — Vehicle', 'Whenever this Vehicle attacks, return target creature or Vehicle card with mana value 2 or less from your graveyard to your hand.\nCrew 2', '3/4', ['Crew']],
  ['Aerial Surveyor', '{2}{W}', 'Artifact — Vehicle', 'Flying\nWhenever this Vehicle attacks, if defending player controls more lands than you, search your library for a basic Plains card, put it onto the battlefield tapped, then shuffle.\nCrew 2', '3/4', ['Flying', 'Crew']],
  ['Ironsoul Enforcer', '{4}{W}', 'Artifact Creature — Human Samurai', 'Whenever this creature or a commander you control attacks alone, return target artifact card from your graveyard to the battlefield.', '4/4'],
  ["Prodigy's Prototype", '{1}{W}{U}', 'Artifact — Vehicle', 'Whenever one or more Vehicles you control attack, create a 1/1 colorless Pilot creature token with "This token crews Vehicles as though its power were 2 greater."\nCrew 2', '3/4', ['Crew']],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Giant Test', '{4}{G}', 'Creature — Giant', '', '5/5'],
  ['Relic Test', '{1}', 'Legendary Artifact', ''],
  ['Wagon Test', '{2}', 'Artifact — Vehicle', 'Crew 3', '3/3', ['Crew']],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Plains', 14], ['Island', 8], ['Forest', 8]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)).startsWith(n));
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
const toStep = (g, p, step) => { for (let i = 0; i < 12 && g.turn.step !== step; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g); } };
const crewIdx = (g, pid, uid) => g.stateFor(pid).mana.abilities[uid].find((v) => v.crew).index;
const attack = (g, p, uid, target, pick) => { toStep(g, p, 'attackers'); g.act(p.id, { type: 'attack', uid, target }); g.act(p.id, { type: 'declareAttackers' }); settle(g, pick); };

test('statuses', () => {
  for (const n of EXTRA.slice(0, 8).map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Shorikai: two cards, a discard and a Pilot that crews as a 3', () => {
  const { g, a } = playing(2);
  const s = put(g, a.id, 'Shorikai, Genesis Engine');
  const w = put(g, a.id, 'Wagon Test');
  lands(g, a.id, 'Plains');
  g.act(a.id, { type: 'activate', uid: s, index: 0 }); settle(g);
  const pilot = g.zones.battlefield.find((u) => obj(g, u).token && /Pilot/.test(g.cardName(obj(g, u))));
  assert.ok(pilot);
  g.act(a.id, { type: 'activate', uid: w, index: crewIdx(g, a.id, w), crew: [pilot] }); settle(g);
  assert.ok(obj(g, pilot).tapped, 'the 1/1 Pilot crewed Crew 3');
});

test('Parhelion II: two attacking Angels, untapped', () => {
  const { g, a, b } = playing(2);
  const p = put(g, a.id, 'Parhelion II');
  obj(g, p).summoningSick = false;
  const giant = put(g, a.id, 'Giant Test');
  g.act(a.id, { type: 'activate', uid: p, index: crewIdx(g, a.id, p), crew: [giant] }); settle(g);
  attack(g, a, p, b.id);
  const angels = g.zones.battlefield.filter((u) => obj(g, u).token && /Angel/.test(g.cardName(obj(g, u))));
  assert.equal(angels.length, 2);
  assert.ok(angels.every((u) => obj(g, u).attacking && !obj(g, u).tapped));
  void obj(g, giant);
});

test('Surgehacker Mech: twice the Vehicles you control in damage', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Wagon Test');
  const giant = put(g, b.id, 'Giant Test');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Surgehacker Mech'); settle(g, (o) => o.value === giant);
  assert.equal(obj(g, giant).damage, 4);
});

test('Teshar: a historic spell brings back a small creature card', () => {
  const { g, a } = playing(2);
  put(g, a.id, "Teshar, Ancestor's Apostle");
  const bear = toYard(g, a.id, 'Bear Test');
  lands(g, a.id, 'Plains');
  cast(g, a.id, 'Relic Test'); settle(g, (o) => o.value === bear);
  assert.equal(named(g, 'Bear Test').length, 1);
});

test('Imperial Recovery Unit: a creature or Vehicle card with mana value 2 or less back to hand', () => {
  const { g, a, b } = playing(2);
  const r = put(g, a.id, 'Imperial Recovery Unit');
  obj(g, r).summoningSick = false;
  const w = toYard(g, a.id, 'Wagon Test');
  const bear = put(g, a.id, 'Bear Test');
  g.act(a.id, { type: 'activate', uid: r, index: crewIdx(g, a.id, r), crew: [bear] }); settle(g);
  attack(g, a, r, b.id, (o) => o.value === w);
  assert.ok(zone(g, a.id, 'hand').some((u) => g.cardName(obj(g, u)) === 'Wagon Test'));
});

test('Aerial Surveyor: a Plains when the defending player has more lands', () => {
  const { g, a, b } = playing(2);
  const s = put(g, a.id, 'Aerial Surveyor');
  obj(g, s).summoningSick = false;
  const bear = put(g, a.id, 'Bear Test');
  lands(g, b.id, 'Forest', 'Forest');
  const before = g.zones.battlefield.filter((u) => obj(g, u).controller === a.id && g.cardName(obj(g, u)) === 'Plains').length;
  g.act(a.id, { type: 'activate', uid: s, index: crewIdx(g, a.id, s), crew: [bear] }); settle(g);
  attack(g, a, s, b.id);
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).controller === a.id && g.cardName(obj(g, u)) === 'Plains').length, before + 1);
});

test('Ironsoul Enforcer: attacking alone returns an artifact card', () => {
  const { g, a, b } = playing(2);
  const e = put(g, a.id, 'Ironsoul Enforcer');
  obj(g, e).summoningSick = false;
  const w = toYard(g, a.id, 'Wagon Test');
  attack(g, a, e, b.id, (o) => o.value === w);
  assert.equal(named(g, 'Wagon Test').length, 1);
});
