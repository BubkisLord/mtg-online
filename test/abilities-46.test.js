// Activated abilities and static effects, forty-sixth round: the Undead Unleashed precon's one-off cards. Decayed tokens,
// "Once during each of your turns, you may cast a Zombie creature spell from your graveyard" (Gisa and Geralf, Karador,
// Lurrus), {0} for Zombie spells (Rooftop Storm), mill-and-exile into an X/X (Stitcher Geralf), Dread Summons, Endless Ranks,
// Aetherspouts, Curse of Unbinding, Dark Salvation, Ghouls' Night Out, Tomb Tyrant, Hour of Eternity, Cleaver Skaab and
// Ravenous Rotbelly.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { cantBlock } from '../server/game/combat.js';
import { castableFor as castables } from '../server/game/mana.js';

const EXTRA = [
  ['Gisa and Geralf', '{2}{U}{B}', 'Legendary Creature — Human Wizard', 'When Gisa and Geralf enters, mill four cards.\nOnce during each of your turns, you may cast a Zombie creature spell from your graveyard.', '4/4'],
  ['Rooftop Storm', '{5}{U}', 'Enchantment', 'You may pay {0} rather than pay the mana cost for Zombie creature spells you cast.'],
  ['Stitcher Geralf', '{3}{U}{U}', 'Legendary Creature — Human Wizard', '{2}{U}, {T}: Each player mills three cards. Exile up to two creature cards put into graveyards this way. Create an X/X blue Zombie creature token, where X is the total power of the cards exiled this way.', '3/4'],
  ['Dread Summons', '{X}{B}{B}', 'Sorcery', 'Each player mills X cards. For each creature card put into a graveyard this way, you create a tapped 2/2 black Zombie creature token.'],
  ['Endless Ranks of the Dead', '{2}{B}{B}', 'Enchantment', 'At the beginning of your upkeep, create X 2/2 black Zombie creature tokens, where X is half the number of Zombies you control, rounded down.'],
  ['Aetherspouts', '{3}{U}{U}', 'Instant', 'For each attacking creature, its owner puts it on their choice of the top or bottom of their library.'],
  ['Curse of Unbinding', '{6}{U}', 'Enchantment — Aura Curse', "Enchant player\nAt the beginning of enchanted player's upkeep, that player reveals cards from the top of their library until they reveal a creature card. Put that card onto the battlefield under your control. That player puts the rest of the revealed cards into their graveyard."],
  ['Dark Salvation', '{X}{X}{B}', 'Sorcery', 'Target player creates X 2/2 black Zombie creature tokens, then up to one target creature gets -1/-1 until end of turn for each Zombie that player controls.'],
  ["Ghouls' Night Out", '{3}{B}{B}', 'Sorcery', "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control. They're black Zombies in addition to their other colors and types and they gain decayed."],
  ['Tomb Tyrant', '{3}{B}', 'Creature — Zombie Noble', 'Other Zombies you control get +1/+1.\n{2}{B}, {T}, Sacrifice a creature: Return a Zombie creature card at random from your graveyard to the battlefield. Activate only during your turn and only if there are at least three Zombie creature cards in your graveyard.', '3/3'],
  ['Hour of Eternity', '{X}{X}{U}{U}{U}', 'Sorcery', "Exile X target creature cards from your graveyard. For each card exiled this way, create a token that's a copy of that card, except it's a 4/4 black Zombie."],
  ['Cleaver Skaab', '{3}{U}', 'Creature — Zombie Horror', '{3}, {T}, Sacrifice another Zombie: Create two tokens that are copies of the sacrificed creature.', '2/4'],
  ['Ravenous Rotbelly', '{4}{B}', 'Creature — Zombie Horror', 'When this creature enters, you may sacrifice up to three Zombies. When you sacrifice one or more Zombies this way, each opponent sacrifices that many creatures of their choice.', '4/5'],
  ['Crypt Test', '{1}', 'Artifact', '{T}, Sacrifice this artifact: Create a 2/2 black Zombie creature token with decayed.'],
  ['Zombie Test', '{1}{B}', 'Creature — Zombie', '', '2/2'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Giant Test', '{4}{G}', 'Creature — Giant', '', '5/5'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Island', 12], ['Swamp', 12]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)) === n);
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
// a copy put in the graveyard; when Gisa and Geralf's own mill took the last ones, one of those (never the same one twice)
const inYard = new WeakMap();
const toYard = (g, pid, name) => {
  const mine = inYard.get(g) || inYard.set(g, new Set()).get(g), here = (z) => zone(g, pid, z).find((u) => obj(g, u).card === db.named(name).id && !mine.has(u));
  const milled = !here('library') && !here('hand') && here('graveyard');
  if (milled) { mine.add(milled); return milled; }
  const u = yardFromHand(g, pid, name); mine.add(u); return u;
};
const yardFromHand = (g, pid, name) => { const u = toHand(g, pid, name); const h = zone(g, pid, 'hand'); h.splice(h.indexOf(u), 1); zone(g, pid, 'graveyard').push(u); obj(g, u).zone = 'graveyard'; return u; };
const toAttack = (g, p, uid, target) => { for (let i = 0; i < 12 && g.turn.step !== 'attackers'; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g); } g.act(p.id, { type: 'attack', uid, target }); g.act(p.id, { type: 'declareAttackers' }); settle(g); };

test('statuses', () => {
  for (const n of EXTRA.slice(0, 14).map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('a decayed token can’t block and is sacrificed after it attacks', () => {
  const { g, a, b } = playing(2);
  const c = put(g, a.id, 'Crypt Test');
  g.act(a.id, { type: 'activate', uid: c, index: 0 }); settle(g);
  const z = named(g, 'Zombie token')[0];
  assert.ok(z && hasKeyword(g, obj(g, z), 'decayed'));
  assert.match(String(cantBlock(g, obj(g, z))), /decayed/);
  obj(g, z).summoningSick = false;
  toAttack(g, a, z, b.id);
  for (let i = 0; i < 8 && !['main2', 'end'].includes(g.turn.step); i++) { try { g.act(g.turn.active, { type: 'nextStep' }); } catch { try { g.act(b.id, { type: 'declareBlockers' }); } catch { /* */ } } settle(g); }
  assert.equal(b.life, 18);
  assert.equal(named(g, 'Zombie token').length, 0, 'sacrificed at end of combat');
});

test('Gisa and Geralf: one Zombie creature spell from the graveyard each of your turns', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Gisa and Geralf'); settle(g);
  const z1 = toYard(g, a.id, 'Zombie Test'), z2 = toYard(g, a.id, 'Zombie Test');
  const bear = toYard(g, a.id, 'Bear Test');
  lands(g, a.id, ...Array(4).fill('Swamp'));
  const can = castables(g, a.id);
  assert.ok(can[z1], 'a Zombie in the graveyard is castable');
  assert.ok(!can[bear], 'a Bear is not');
  g.act(a.id, { type: 'cast', uid: z1 }); settle(g);
  assert.ok(obj(g, z1)?.zone !== 'graveyard', 'it left the graveyard');
  assert.ok(named(g, 'Zombie Test').length === 1);
  assert.ok(!castables(g, a.id)[z2], 'once each turn');
});

test('Rooftop Storm: Zombie creature spells for {0}', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Rooftop Storm');
  const u = toHand(g, a.id, 'Cleaver Skaab');
  g.act(a.id, { type: 'cast', uid: u, alt: 'free' }); settle(g);
  assert.equal(named(g, 'Cleaver Skaab').length, 1);
});

test('Stitcher Geralf: an X/X from the exiled creature cards', () => {
  const { g, a, b } = playing(2);
  const sg = put(g, a.id, 'Stitcher Geralf');
  obj(g, sg).summoningSick = false;
  for (const p of [a, b]) { const lib = zone(g, p.id, 'library'); const gi = lib.findIndex((u) => g.cardName(obj(g, u)) === 'Giant Test'); lib.unshift(...lib.splice(gi, 1)); }
  lands(g, a.id, 'Island', 'Island', 'Island');
  g.act(a.id, { type: 'activate', uid: sg, index: 0 }); settle(g, (o, c) => o.value && c.max >= 2 && false);
  // the default pick takes the first card offered: a Giant (5 power)
  const t = named(g, 'Zombie token')[0];
  assert.ok(t, 'made a Zombie');
  assert.ok(characteristics(g, obj(g, t)).power >= 5);
});

test('Dread Summons: a tapped Zombie for each creature card milled', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, ...Array(5).fill('Swamp'));
  const yards = () => zone(g, a.id, 'graveyard').length + zone(g, b.id, 'graveyard').length;
  const before = yards();
  cast(g, a.id, 'Dread Summons', { x: 3 }); settle(g);
  const milled = [...zone(g, a.id, 'graveyard'), ...zone(g, b.id, 'graveyard')].filter((u) => /Creature/.test(g.card(obj(g, u).card).type)).length;
  assert.equal(yards() - before, 7); // six milled, and the spell
  assert.equal(named(g, 'Zombie token').length, milled);
  for (const z of named(g, 'Zombie token')) assert.equal(obj(g, z).tapped, true);
});

test('Endless Ranks of the Dead: half your Zombies, rounded down', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Endless Ranks of the Dead');
  for (let i = 0; i < 3; i++) put(g, a.id, 'Zombie Test');
  endTurn(g, a.id); settle(g);
  for (let i = 0; i < 3 && g.turn.active !== a.id; i++) { endTurn(g, g.turn.active); settle(g); }
  assert.equal(named(g, 'Zombie token').length, 1);
});

test('Aetherspouts: each attacker goes to its owner’s library', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, a.id, 'Bear Test');
  obj(g, bear).summoningSick = false;
  toAttack(g, a, bear, b.id);
  lands(g, b.id, ...Array(5).fill('Island'));
  cast(g, b.id, 'Aetherspouts'); settle(g, (o) => o.value === 'bottom');
  assert.equal(named(g, 'Bear Test').length, 0);
  assert.equal(g.cardName(obj(g, zone(g, a.id, 'library').at(-1))), 'Bear Test');
});

test('Curse of Unbinding steals the first creature revealed', () => {
  const { g, a, b } = playing(2);
  const c = put(g, a.id, 'Curse of Unbinding');
  obj(g, c).enchantedPlayer = b.id;
  endTurn(g, a.id); settle(g);
  assert.equal(g.turn.active, b.id);
  // (the stolen creature's own abilities may then remove it, so read what the curse did)
  assert.ok(g.events.some((e) => /P\d revealed \d+ cards?; P\d put .+ onto the battlefield/.test(e.text || '')), 'took a creature');
});

test('Dark Salvation: X Zombies, then -1/-1 per Zombie', () => {
  const { g, a, b } = playing(2);
  const giant = put(g, b.id, 'Giant Test');
  lands(g, a.id, ...Array(5).fill('Swamp'));
  cast(g, a.id, 'Dark Salvation', { x: 2, targets: [a.id, giant] }); settle(g);
  assert.equal(named(g, 'Zombie token').length, 2);
  assert.equal(characteristics(g, obj(g, giant)).power, 3);
});

test("Ghouls' Night Out: one creature card from each graveyard, as decayed Zombies", () => {
  const { g, a, b } = playing(2);
  toYard(g, a.id, 'Bear Test'); toYard(g, b.id, 'Giant Test');
  lands(g, a.id, ...Array(5).fill('Swamp'));
  cast(g, a.id, "Ghouls' Night Out"); settle(g);
  const got = g.zones.battlefield.filter((u) => /Bear|Giant/.test(g.cardName(obj(g, u))));
  assert.equal(got.length, 2);
  for (const u of got) { assert.equal(obj(g, u).controller, a.id); assert.match(characteristics(g, obj(g, u)).type, /Zombie/); assert.ok(hasKeyword(g, obj(g, u), 'decayed')); }
});

test('Tomb Tyrant: only with three Zombie cards in the graveyard', () => {
  const { g, a } = playing(2);
  const tt = put(g, a.id, 'Tomb Tyrant');
  const z = put(g, a.id, 'Zombie Test');
  assert.equal(characteristics(g, obj(g, z)).power, 3, 'the anthem');
  obj(g, tt).summoningSick = false;
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp');
  const bear = put(g, a.id, 'Bear Test');
  assert.throws(() => g.act(a.id, { type: 'activate', uid: tt, index: 0, sacrifice: bear }));
  toYard(g, a.id, 'Zombie Test'); toYard(g, a.id, 'Zombie Test'); toYard(g, a.id, 'Cleaver Skaab');
  g.act(a.id, { type: 'activate', uid: tt, index: 0, sacrifice: bear }); settle(g);
  assert.ok(named(g, 'Zombie Test').length + named(g, 'Cleaver Skaab').length >= 2);
});

test('Hour of Eternity: 4/4 black Zombie copies', () => {
  const { g, a } = playing(2);
  const bear = toYard(g, a.id, 'Bear Test');
  lands(g, a.id, ...Array(5).fill('Island'));
  cast(g, a.id, 'Hour of Eternity', { x: 1, targets: [bear] }); settle(g);
  const t = g.zones.battlefield.find((u) => obj(g, u).token && /^Bear Test/.test(g.cardName(obj(g, u))));
  assert.ok(t, 'a token copy');
  const c = characteristics(g, obj(g, t));
  assert.equal(c.power, 4); assert.match(c.type, /Zombie/); assert.doesNotMatch(c.type, /Bear/);
  assert.ok(!zone(g, a.id, 'graveyard').includes(bear), 'exiled');
});

test('Cleaver Skaab: two copies of the sacrificed Zombie', () => {
  const { g, a } = playing(2);
  const cs = put(g, a.id, 'Cleaver Skaab');
  const z = put(g, a.id, 'Ravenous Rotbelly');
  obj(g, cs).summoningSick = false;
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp');
  g.act(a.id, { type: 'activate', uid: cs, index: 0, sacrifice: z }); settle(g, () => false);
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).token && /^Ravenous Rotbelly/.test(g.cardName(obj(g, u)))).length, 2);
});

test('Ravenous Rotbelly: each opponent sacrifices as many creatures', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Zombie Test'); put(g, a.id, 'Zombie Test');
  put(g, b.id, 'Bear Test'); put(g, b.id, 'Bear Test'); put(g, b.id, 'Giant Test');
  lands(g, a.id, ...Array(5).fill('Swamp'));
  cast(g, a.id, 'Ravenous Rotbelly');
  for (let i = 0; i < 40; i++) {
    const c = g.choices[0];
    if (c) { g.act(c.pid, { type: 'choose', id: c.id, values: c.pid === a.id ? c.options.filter((o) => /Zombie/.test(o.label)).map((o) => o.value).slice(0, c.max) : c.options.slice(0, c.min).map((o) => o.value) }); continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    break;
  }
  assert.equal(named(g, 'Zombie Test').length, 0);
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).controller === b.id && /Test/.test(g.cardName(obj(g, u)))).length, 1);
});
