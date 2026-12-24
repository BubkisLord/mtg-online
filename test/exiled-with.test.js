// Rules system 2: cards exiled with a permanent. Exiling with a permanent's ability links the card to it (`exiledWith`), and the
// permanent may borrow those cards' abilities (Dark Impostor, Mairsil, Koh, Hazel's Brewmaster), return them (Prowling Geistcatcher,
// Colfenor's Urn), put them into a graveyard (Bronzebeak Foragers) or let its controller play them (Kheru Mind-Eater).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { moveObject } from '../server/game/zones.js';
import { EFFECTS } from '../server/game/effects.js';
import { syncStack } from '../server/game/stack.js';
const kill = (g, uid, pid) => { EFFECTS.destroy(g, { controller: pid, targets: [uid], part: {}, source: null }, true, { to: 'target' }); syncStack(g); };

const EXTRA = [
  ['Dark Impostor', '{2}{B}', 'Creature — Vampire Assassin', '{4}{B}{B}: Exile target creature and put a +1/+1 counter on this creature.\nThis creature has all activated abilities of all creature cards exiled with it.', '2/2'],
  ["Hazel's Brewmaster", '{3}{B}{G}', 'Legendary Creature — Squirrel Warlock', 'Menace\nWhenever this creature enters or attacks, exile up to one target card from a graveyard and create a Food token.\nFoods you control have all activated abilities of all creature cards exiled with this creature.', '3/4', ['Menace']],
  ['Koh, the Face Stealer', '{4}{B}{B}', 'Legendary Creature — Shapeshifter Spirit', 'When Koh enters, exile up to one other target creature.\nWhenever another nontoken creature dies, you may exile it.\nPay 1 life: Choose a creature card exiled with Koh.\nKoh has all activated and triggered abilities of the last chosen card.', '6/6'],
  ['Mairsil, the Pretender', '{1}{U}{B}{R}', 'Legendary Creature — Human Wizard', 'When Mairsil enters, you may exile an artifact or creature card from your hand or graveyard and put a cage counter on it.\nMairsil has all activated abilities of all cards you own in exile with cage counters on them. You may activate each of those abilities only once each turn.', '4/4'],
  ['Prowling Geistcatcher', '{3}{B}', 'Creature — Spirit', 'Whenever you sacrifice another creature, exile it. If that creature was a token, put a +1/+1 counter on this creature.\nWhen this creature leaves the battlefield, return each card exiled with it to the battlefield under your control.', '2/4'],
  ['Bronzebeak Foragers', '{2}{W}{W}', 'Creature — Dwarf', 'When this creature enters, for each opponent, exile up to one target nonland permanent that player controls until this creature leaves the battlefield.\n{X}{W}: Put target card with mana value X exiled with this creature into its owner\'s graveyard. You gain X life.', '3/4'],
  ["Colfenor's Urn", '{3}', 'Artifact', "Whenever a creature with toughness 4 or greater is put into your graveyard from the battlefield, you may exile it.\nAt the beginning of the end step, if three or more cards have been exiled with this artifact, sacrifice it. If you do, return those cards to the battlefield under their owner's control."],
  ['Kheru Mind-Eater', '{2}{B}', 'Creature — Human Wizard', 'Menace\nWhenever this creature deals combat damage to a player, that player exiles a card from their hand face down.\nYou may look at cards exiled with this creature, and you may play lands and cast spells from among those cards.', '1/3', ['Menace']],
  ['Pinger Test', '{1}{R}', 'Creature — Goblin', '{T}: This creature deals 1 damage to any target.', '1/1'],
  ['Upkeep Test', '{1}{W}', 'Creature — Cleric', 'At the beginning of your upkeep, you gain 2 life.', '1/1'],
  ['Wall Test', '{2}{G}', 'Creature — Wall', '', '0/4'],
  ['Fodder Test', '{1}', 'Artifact', '{1}, Sacrifice a creature: Draw a card.'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Swamp', 12], ['Plains', 10], ['Forest', 10], ['Mountain', 6], ['Island', 6]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
const toYard = (g, pid, name) => { const u = toHand(g, pid, name); const h = zone(g, pid, 'hand'); h.splice(h.indexOf(u), 1); zone(g, pid, 'graveyard').push(u); obj(g, u).zone = 'graveyard'; return u; };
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
const abilities = (g, pid, uid) => g.stateFor(pid).mana.abilities[uid] || [];
const exiled = (g, n) => [...g.objects.values()].filter((o) => o.zone === 'exile' && g.card(o.card)?.name === n);

test('statuses', () => {
  for (const [n] of EXTRA.slice(0, 8)) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test("Dark Impostor: exiles a creature and has its activated abilities", () => {
  const { g, a, b } = playing(2);
  const imp = put(g, a.id, 'Dark Impostor'); obj(g, imp).summoningSick = false;
  const pinger = put(g, b.id, 'Pinger Test');
  lands(g, a.id, ...Array(6).fill('Swamp'));
  g.act(a.id, { type: 'activate', uid: imp, index: 0, targets: [pinger] }); settle(g);
  assert.equal(exiled(g, 'Pinger Test').length, 1);
  assert.equal(characteristics(g, obj(g, imp)).power, 3);
  const ping = abilities(g, a.id, imp).find((v) => /Pinger Test/.test(v.text || ''));
  assert.ok(ping, 'borrowed');
  g.act(a.id, { type: 'activate', uid: imp, index: ping.index, targets: [b.id] }); settle(g);
  assert.equal(b.life, 19);
});

test("Mairsil: a caged card's abilities, once each turn", () => {
  const { g, a, b } = playing(2);
  toYard(g, a.id, 'Pinger Test');
  lands(g, a.id, 'Island', 'Swamp', 'Mountain', 'Swamp');
  cast(g, a.id, 'Mairsil, the Pretender'); settle(g, (o) => /Pinger/.test(o.label || ''));
  const m = named(g, 'Mairsil, the Pretender')[0]; obj(g, m).summoningSick = false;
  assert.equal(exiled(g, 'Pinger Test')[0]?.counters?.cage, 1);
  const ping = abilities(g, a.id, m).find((v) => /Pinger Test/.test(v.text || ''));
  g.act(a.id, { type: 'activate', uid: m, index: ping.index, targets: [b.id] }); settle(g);
  assert.equal(b.life, 19);
  obj(g, m).tapped = false;
  assert.throws(() => g.act(a.id, { type: 'activate', uid: m, index: ping.index, targets: [b.id] }), /once each turn/);
});

test('Koh: exiles a dying creature, then borrows its triggered ability once chosen', () => {
  const { g, a, b } = playing(2);
  const up = put(g, b.id, 'Upkeep Test');
  lands(g, a.id, ...Array(6).fill('Swamp'));
  cast(g, a.id, 'Koh, the Face Stealer'); settle(g, (o) => o.value === up);
  const koh = named(g, 'Koh, the Face Stealer')[0];
  assert.equal(exiled(g, 'Upkeep Test').length, 1);
  g.act(a.id, { type: 'activate', uid: koh, index: 0 }); settle(g);
  assert.equal(a.life, 19);
  assert.ok(obj(g, koh).borrowChosen);
  const life = a.life;
  for (let i = 0; i < 3 && !(g.turn.active === a.id && g.turn.number > 1 && ['upkeep', 'draw'].includes(g.turn.step)); i++) { endTurn(g, g.turn.active); settle(g); }
  toStep(g, a, 'draw');
  assert.equal(g.turn.active, a.id);
  assert.equal(a.life, life + 2, 'the upkeep trigger is Koh\'s now');
});

test("Prowling Geistcatcher: exiles what you sacrifice, returns it when it leaves", () => {
  const { g, a } = playing(2);
  const pc = put(g, a.id, 'Prowling Geistcatcher');
  const fod = put(g, a.id, 'Fodder Test');
  const bear = put(g, a.id, 'Bear Test');
  lands(g, a.id, 'Swamp');
  g.act(a.id, { type: 'activate', uid: fod, index: 0, sacrifice: bear }); settle(g, (o) => o.value === bear);
  assert.equal(exiled(g, 'Bear Test').length, 1);
  kill(g, pc, a.id); settle(g);
  assert.equal(named(g, 'Bear Test').length, 1);
  assert.equal(obj(g, named(g, 'Bear Test')[0]).controller, a.id);
});

test('Bronzebeak Foragers: one permanent per opponent until it leaves; {X}{W} puts one into a graveyard', () => {
  const { g, a, b, c } = playing(3);
  const bb = put(g, b.id, 'Bear Test'), cw = put(g, c.id, 'Wall Test');
  lands(g, a.id, ...Array(4).fill('Plains'));
  cast(g, a.id, 'Bronzebeak Foragers');
  for (let i = 0; i < 20 && !g.choices[0] && g.priority; i++) g.tick(g.priority.endsAt);
  const ch = g.choices[0];
  g.act(ch.pid, { type: 'choose', id: ch.id, values: [bb, cw] }); settle(g);
  assert.equal(exiled(g, 'Bear Test').length + exiled(g, 'Wall Test').length, 2);
  const f = named(g, 'Bronzebeak Foragers')[0];
  lands(g, a.id, ...Array(3).fill('Plains'));
  g.act(a.id, { type: 'activate', uid: f, index: 0, x: 2 }); settle(g, (o) => /Bear/.test(o.label || ''));
  assert.equal(zone(g, b.id, 'graveyard').map((u) => g.cardName(obj(g, u))).includes('Bear Test'), true);
  assert.equal(a.life, 22);
  kill(g, f, a.id); settle(g);
  assert.equal(named(g, 'Wall Test').length, 1, 'the Wall returns');
});

test("Colfenor's Urn: three exiled toughness-4 creatures come back when it's sacrificed", () => {
  const { g, a } = playing(2);
  put(g, a.id, "Colfenor's Urn");
  for (let i = 0; i < 3; i++) { const w = put(g, a.id, 'Wall Test'); kill(g, w, a.id); settle(g, (o) => o.value !== 'no' && o.value !== false); }
  assert.equal(exiled(g, 'Wall Test').length, 3);
  for (let i = 0; i < 20 && g.turn.step !== 'cleanup' && g.turn.active === a.id; i++) { try { g.act(a.id, { type: 'nextStep' }); } catch (e) { console.log('NS', String(e.message)); } settle(g); }
  assert.equal(named(g, 'Wall Test').length, 3);
  assert.equal(named(g, "Colfenor's Urn").length, 0);
});

test('Kheru Mind-Eater: the damaged player exiles a card face down that you may play', () => {
  const { g, a, b } = playing(2);
  const k = put(g, a.id, 'Kheru Mind-Eater'); obj(g, k).summoningSick = false;
  const card = toHand(g, b.id, 'Bear Test');
  for (const u of [...zone(g, b.id, 'hand')]) if (u !== card) { zone(g, b.id, 'hand').splice(zone(g, b.id, 'hand').indexOf(u), 1); zone(g, b.id, 'library').push(u); obj(g, u).zone = 'library'; }
  toStep(g, a, 'attackers');
  g.act(a.id, { type: 'attack', uid: k, target: b.id }); g.act(a.id, { type: 'declareAttackers' }); settle(g);
  try { g.act(b.id, { type: 'declareBlockers' }); } catch { /* */ } settle(g);
  toStep(g, a, 'main2');
  const x = exiled(g, 'Bear Test')[0];
  assert.ok(x?.faceDown);
  lands(g, a.id, 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: x.uid }); settle(g);
  assert.equal(named(g, 'Bear Test').length, 1);
  assert.equal(obj(g, named(g, 'Bear Test')[0]).controller, a.id);
});

test("Hazel's Brewmaster: Foods have the exiled creature card's abilities", () => {
  const { g, a, b } = playing(2);
  const pinger = toYard(g, b.id, 'Pinger Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Forest', 'Forest');
  cast(g, a.id, "Hazel's Brewmaster"); settle(g, (o) => o.value === pinger);
  assert.equal(exiled(g, 'Pinger Test').length, 1);
  const food = g.zones.battlefield.find((u) => /Food/.test(characteristics(g, obj(g, u)).type));
  const ping = abilities(g, a.id, food).find((v) => /Pinger Test/.test(v.text || ''));
  assert.ok(ping);
  g.act(a.id, { type: 'activate', uid: food, index: ping.index, targets: [b.id] }); settle(g);
  assert.equal(b.life, 19);
});
