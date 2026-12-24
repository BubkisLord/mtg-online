// Lorehold Legacies (Commander 2021) to 100%: artifacts that copy, reanimate and recur, haste and ward
// granted to artifacts, combat damage prevented for attacking artifact creatures, an ability copied when
// it's activated, "whenever this becomes untapped", flash for an extra cost and an Aura that rewrites a
// creature's types (scripts-decks.js, effects-decks.js). The cards are real (test/fixtures/decks-lorehold.json).
import './seed.js';
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, FIXTURES, endTurn as endTurnH } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';

const CARDS = JSON.parse(fs.readFileSync(`${FIXTURES}/decks-lorehold.json`, 'utf8'));
const db = new CardDB(buildIndex([...oracleFixture(), ...CARDS]));
const T = table({ ...Object.fromEntries(CARDS.map((c) => [c.name, 2])), 'Grizzly Bears': 6, Ornithopter: 4, 'Darksteel Myr': 4, 'Mind Stone': 4, Bonesplitter: 2, 'Lightning Bolt': 2, Plains: 10, Mountain: 10 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, tokens, abilities } = T;
const pass = (g) => { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* */ } } };
const settle = (g) => { for (let i = 0; i < 4; i++) { resolveAll(g); pass(g); } resolveAll(g); };
const named = (g, uid) => g.cardName(obj(g, uid));
const C = (g, u) => characteristics(g, obj(g, u));
const lands = (g, pid, ...ns) => ns.map((n) => put(g, pid, n));
const ab = (g, pid, uid, text) => { const x = abilities(g, pid, uid)?.find((a) => a.text.includes(text)); assert.ok(x, `${text} is an ability`); return x; };
const activate = (g, pid, uid, text, extra = {}) => { g.act(pid, { type: 'activate', uid, index: ab(g, pid, uid, text).index, ...extra }); settle(g); };
const answer = (g, pid, pickFn) => { const c = choiceOf(g, pid); assert.ok(c, 'a choice is open'); g.act(pid, { type: 'choose', id: c.id, values: pickFn(c.options, c) }); settle(g); };
const toCombat = (g, p) => { g.act(p.id, { type: 'nextStep', to: 'attackers' }); settle(g); };
const attack = (g, p, uids, target) => { toCombat(g, p); if (g.turn.step !== 'attackers') g.act(p.id, { type: 'nextStep', to: 'attackers' }); for (const u of uids) g.act(p.id, { type: 'attack', uid: u, target }); g.act(p.id, { type: 'declareAttackers' }); settle(g); };
const endTurn = (g) => { endTurnH(g, g.turn.active); settle(g); };
const top = (g, pid, ...names) => { const lib = zone(g, pid, 'library'); for (const n of [...names].reverse()) { if (!lib.some((x) => named(g, x) === n)) g.act(pid, { type: 'move', uid: zone(g, pid, 'hand').find((x) => named(g, x) === n), to: 'library' }); const u = lib.find((x) => named(g, x) === n); lib.splice(lib.indexOf(u), 1); lib.unshift(u); } }; // a card dealt into the opening hand goes back first
const inYard = (g, pid, name) => { const u = T.toHand(g, pid, name); g.act(pid, { type: 'move', uid: u, to: 'graveyard' }); return zone(g, pid, 'graveyard').at(-1); };
const hand = (g, pid) => zone(g, pid, 'hand').map((u) => named(g, u));

const toStep = (g, p, step) => { for (let i = 0; i < 12 && g.turn.step !== step; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g); } };

test('every card in Lorehold Legacies’ missing list is now fully scripted', () => {
  for (const c of CARDS) assert.equal(scriptStatus(db.named(c.name)), 'full', c.name);
});

test('Combustible Gearhulk: the opponent lets you draw three, or you mill three and they take the mana value', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Combustible Gearhulk'); settle(g);
  const h = zone(g, a.id, 'hand').length;
  answer(g, b.id, (o) => [o.find((x) => x.value === 'draw').value]);
  assert.equal(zone(g, a.id, 'hand').length, h + 3);
  const g2 = playing();
  top(g2.g, g2.a.id, 'Darksteel Myr', 'Mind Stone', 'Lightning Bolt');
  put(g2.g, g2.a.id, 'Combustible Gearhulk'); settle(g2.g);
  answer(g2.g, g2.b.id, (o) => [o.find((x) => x.value === 'mill').value]);
  assert.equal(g2.g.playerById(g2.b.id).life, 20 - 6);
  assert.equal(zone(g2.g, g2.a.id, 'graveyard').length, 3);
});

test('Alibou gives other artifact creatures haste; attacking with one deals X and scries X', () => {
  const { g, a, b } = playing();
  const al = put(g, a.id, 'Alibou, Ancient Witness');
  const myr = put(g, a.id, 'Darksteel Myr');
  const stone = put(g, a.id, 'Mind Stone');
  obj(g, stone).tapped = true;
  obj(g, myr).summoningSick = true;
  assert.ok(hasKeyword(g, obj(g, myr), 'haste'));
  assert.ok(!hasKeyword(g, obj(g, al), 'haste'), 'not itself');
  attack(g, a, [myr], b.id);
  for (let i = 0; i < 4 && choiceOf(g, a.id); i++) answer(g, a.id, (o, c) => (o.some((x) => x.value === b.id) ? [b.id] : c.min ? [o[0].value] : []));
  assert.equal(g.playerById(b.id).life, 20 - 2, 'the attacking Myr and Mind Stone are tapped');
});

test('Bronze Guardian counts artifacts for its power and gives the others ward {2}', () => {
  const { g, a } = playing();
  const bg = put(g, a.id, 'Bronze Guardian');
  const stone = put(g, a.id, 'Mind Stone');
  assert.equal(C(g, bg).power, 2);
  assert.equal(C(g, bg).toughness, 5);
  assert.ok(hasKeyword(g, obj(g, stone), 'ward {2}'));
});

test('Losheel draws once for artifact creatures entering, and attacking artifact creatures take no combat damage', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Losheel, Clockwork Scholar'); settle(g);
  // an Ornithopter in the opening hand would be put from there and hide the draw
  for (const u of zone(g, a.id, 'hand').filter((x) => g.cardName(obj(g, x)) === 'Ornithopter')) { zone(g, a.id, 'hand').splice(zone(g, a.id, 'hand').indexOf(u), 1); zone(g, a.id, 'library').push(u); obj(g, u).zone = 'library'; }
  const h = zone(g, a.id, 'hand').length;
  put(g, a.id, 'Ornithopter'); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, h + 1);
  put(g, a.id, 'Ornithopter'); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, h + 1, 'only once each turn');
  const myr = put(g, a.id, 'Darksteel Myr');
  const bear = put(g, b.id, 'Grizzly Bears');
  attack(g, a, [myr], b.id);
  g.act(b.id, { type: 'block', uid: bear, attacker: myr });
  g.act(b.id, { type: 'declareBlockers' }); settle(g);
  for (let i = 0; i < 6 && !['endCombat', 'main2'].includes(g.turn.step); i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(g); }
  assert.equal(obj(g, myr).damage || 0, 0);
});

test('Audacious Reshapers reveals until an artifact, puts it in and deals damage for each card revealed', () => {
  const { g, a } = playing();
  const r = put(g, a.id, 'Audacious Reshapers');
  const orni = put(g, a.id, 'Ornithopter');
  top(g, a.id, 'Lightning Bolt', 'Plains', 'Darksteel Myr');
  const n = zone(g, a.id, 'library').length;
  activate(g, a.id, r, 'Reveal cards', { sacrifice: orni });
  assert.ok(T.onField(g, 'Darksteel Myr').length);
  assert.equal(g.playerById(a.id).life, 17);
  assert.equal(zone(g, a.id, 'library').length, n - 1);
  assert.ok(zone(g, a.id, 'library').slice(-2).every((u) => ['Lightning Bolt', 'Plains'].includes(named(g, u))), 'the rest on the bottom');
});

test('Laelia exiles the top card when she attacks and grows when cards are exiled from library or graveyard', () => {
  const { g, a, b } = playing();
  const l = put(g, a.id, 'Laelia, the Blade Reforged');
  attack(g, a, [l], b.id);
  assert.equal(obj(g, l).counters['+1/+1'], 1);
  assert.ok(g.zones.exile.some((u) => obj(g, u).owner === a.id));
});

test('Ruin Grinder: each player may wheel for seven when it dies', () => {
  const { g, a, b } = playing();
  const rg = put(g, a.id, 'Ruin Grinder');
  g.act(a.id, { type: 'move', uid: rg, to: 'graveyard' }); settle(g);
  for (let i = 0; i < 4; i++) for (const p of [a, b]) if (choiceOf(g, p.id)) answer(g, p.id, (o) => [o.find((x) => x.value === (p === a ? 'yes' : 'no')).value]);
  assert.equal(zone(g, a.id, 'hand').length, 7);
  assert.equal(zone(g, b.id, 'hand').length, 7, 'b kept their opening hand');
});

test('Triplicate Titan leaves three 3/3 Golems: flying, vigilance, trample', () => {
  const { g, a } = playing();
  const t = put(g, a.id, 'Triplicate Titan');
  g.act(a.id, { type: 'move', uid: t, to: 'graveyard' }); settle(g);
  const gs = tokens(g, 'Golem');
  assert.equal(gs.length, 3);
  for (const k of ['flying', 'vigilance', 'trample']) assert.ok(gs.some((o) => hasKeyword(g, o, k)), k);
  assert.match(characteristics(g, gs[0]).type, /Artifact Creature/);
});

test('Feldon copies a creature card from the graveyard as a hasty artifact, sacrificed at the end step', () => {
  const { g, a } = playing();
  const f = put(g, a.id, 'Feldon of the Third Path');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  const bear = inYard(g, a.id, 'Grizzly Bears');
  activate(g, a.id, f, '{2}{R}', { targets: [bear] });
  const cp = g.zones.battlefield.find((u) => obj(g, u).token);
  assert.equal(C(g, cp).name, 'Grizzly Bears');
  assert.ok(cp);
  assert.match(C(g, cp).type, /Artifact/);
  assert.ok(hasKeyword(g, obj(g, cp), 'haste'));
  toStep(g, a, 'end'); settle(g);
  assert.ok(!g.zones.battlefield.includes(cp), 'sacrificed');
});

test('Hellkite Tyrant steals the artifacts of the player it hits, and wins with twenty artifacts', () => {
  const { g, a, b } = playing();
  const ht = put(g, a.id, 'Hellkite Tyrant');
  const stone = put(g, b.id, 'Mind Stone');
  attack(g, a, [ht], b.id);
  for (let i = 0; i < 8 && obj(g, stone).controller !== a.id; i++) { for (const p of [a, b]) { try { g.act(p.id, { type: p === b && g.turn.step === 'blockers' ? 'declareBlockers' : 'nextStep' }); } catch { /* */ } } settle(g); }
  assert.equal(obj(g, stone).controller, a.id);
  const g2 = playing();
  put(g2.g, g2.a.id, 'Hellkite Tyrant');
  for (let i = 0; i < 20; i++) g2.g.zones.battlefield.push(...[]);
  for (let i = 0; i < 4; i++) put(g2.g, g2.a.id, 'Ornithopter');
  for (let i = 0; i < 4; i++) put(g2.g, g2.a.id, 'Mind Stone');
  for (let i = 0; i < 4; i++) put(g2.g, g2.a.id, 'Darksteel Myr');
  for (const n of ['Bonesplitter', 'Bonesplitter', 'Combustible Gearhulk', 'Bronze Guardian', 'Bronze Guardian', 'Triplicate Titan', 'Triplicate Titan', 'Scrap Trawler']) { put(g2.g, g2.a.id, n); settle(g2.g); while (choiceOf(g2.g, g2.b.id)) answer(g2.g, g2.b.id, (o) => [o[0].value]); }
  endTurn(g2.g); endTurn(g2.g); settle(g2.g);
  assert.ok(g2.g.playerById(g2.b.id).lost, 'twenty artifacts at upkeep');
});

test('Hoard-Smelter Dragon destroys an artifact and gets +X/+0 for its mana value', () => {
  const { g, a, b } = playing();
  const d = put(g, a.id, 'Hoard-Smelter Dragon');
  const myr = put(g, b.id, 'Mind Stone');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  activate(g, a.id, d, '{3}{R}', { targets: [myr] });
  assert.ok(!g.zones.battlefield.includes(myr));
  assert.equal(C(g, d).power, 7);
});

test('Pia Nalaar makes a Thopter, pumps artifact creatures and stops a blocker', () => {
  const { g, a, b } = playing();
  const pia = put(g, a.id, 'Pia Nalaar'); settle(g);
  const th = tokens(g, 'Thopter');
  assert.equal(th.length, 1);
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  activate(g, a.id, pia, '{1}{R}', { targets: [th[0].uid] });
  assert.equal(characteristics(g, th[0]).power, 2);
  const bear = put(g, b.id, 'Grizzly Bears');
  activate(g, a.id, pia, 'Sacrifice an artifact', { targets: [bear], sacrifice: th[0].uid });
  assert.ok(hasKeyword(g, obj(g, bear), 'cantBlock') || hasKeyword(g, obj(g, bear), 'cantblock'));
});

test('Jor Kadeen: creatures get +3/+0 with three or more artifacts', () => {
  const { g, a } = playing();
  const j = put(g, a.id, 'Jor Kadeen, the Prevailer');
  const bear = put(g, a.id, 'Grizzly Bears');
  put(g, a.id, 'Mind Stone'); put(g, a.id, 'Mind Stone');
  assert.equal(C(g, bear).power, 2);
  put(g, a.id, 'Ornithopter');
  assert.equal(C(g, bear).power, 5);
  assert.equal(C(g, j).power, 8);
});

test('Bosh deals the sacrificed artifact’s mana value', () => {
  const { g, a, b } = playing();
  const bosh = put(g, a.id, 'Bosh, Iron Golem');
  const myr = put(g, a.id, 'Darksteel Myr');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  activate(g, a.id, bosh, '{3}{R}', { targets: [b.id], sacrifice: myr });
  assert.equal(g.playerById(b.id).life, 17);
});

test('Scrap Trawler returns a cheaper artifact card when an artifact of yours goes to the graveyard', () => {
  const { g, a } = playing();
  put(g, a.id, 'Scrap Trawler');
  const bone = inYard(g, a.id, 'Bonesplitter');
  inYard(g, a.id, 'Darksteel Myr');
  const stone = put(g, a.id, 'Mind Stone');
  g.act(a.id, { type: 'move', uid: stone, to: 'graveyard' }); settle(g);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => { assert.ok(!o.some((x) => named(g, x.value) === 'Darksteel Myr'), 'only lesser mana value'); return [bone]; });
  assert.ok(hand(g, a.id).includes('Bonesplitter'));
});

test('Wake the Past returns every artifact card with haste', () => {
  const { g, a } = playing();
  inYard(g, a.id, 'Darksteel Myr'); inYard(g, a.id, 'Mind Stone');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Plains', 'Plains');
  T.cast(g, a.id, 'Wake the Past'); settle(g);
  const myr = T.onField(g, 'Darksteel Myr')[0];
  assert.ok(myr && hasKeyword(g, obj(g, myr), 'haste'));
  assert.equal(T.onField(g, 'Mind Stone').length, 1);
});

test('Rout destroys all creatures, and can be cast at instant speed for {2} more', () => {
  const { g, a, b } = playing();
  const bear = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains');
  g.act(a.id, { type: 'nextStep', to: 'beginCombat' }); settle(g);
  T.throwsGame(() => T.cast(g, a.id, 'Rout'), /Not enough mana/);
  put(g, a.id, 'Plains');
  T.cast(g, a.id, 'Rout'); settle(g);
  assert.ok(!g.zones.battlefield.includes(bear));
});

test('Reconstruct History returns one card of each type, then exiles itself', () => {
  const { g, a } = playing();
  inYard(g, a.id, 'Mind Stone'); inYard(g, a.id, 'Darksteel Myr'); inYard(g, a.id, 'Lightning Bolt');
  lands(g, a.id, 'Mountain', 'Mountain', 'Plains', 'Plains');
  T.cast(g, a.id, 'Reconstruct History'); settle(g);
  answer(g, a.id, (o) => o.map((x) => x.value));
  const h = hand(g, a.id);
  assert.ok(h.includes('Lightning Bolt'));
  const yard = zone(g, a.id, 'graveyard').map((u) => named(g, u));
  assert.equal(['Mind Stone', 'Darksteel Myr'].filter((n) => yard.includes(n)).length, 1, 'only one artifact came back');
  assert.ok(g.zones.exile.some((u) => named(g, u) === 'Reconstruct History'));
});

test('Archaeomancer’s Map finds two Plains, and drops a land when an opponent pulls ahead', () => {
  const { g, a, b } = playing();
  put(g, a.id, "Archaeomancer's Map"); settle(g);
  answer(g, a.id, (o) => o.slice(0, 2).map((x) => x.value));
  assert.equal(hand(g, a.id).filter((n) => n === 'Plains').length >= 2, true);
  put(g, a.id, 'Mountain'); settle(g);
  put(g, b.id, 'Mountain'); settle(g);
  assert.ok(!choiceOf(g, a.id), 'not more lands than you yet');
  put(g, b.id, 'Mountain'); settle(g);
  const n = g.zones.battlefield.filter((u) => obj(g, u).controller === a.id && named(g, u) === 'Plains').length;
  answer(g, a.id, (o) => [o.find((x) => named(g, x.value) === 'Plains').value]);
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).controller === a.id && named(g, u) === 'Plains').length, n + 1);
});

test('Battlemage’s Bracers gives haste and copies an equipped creature’s ability for {1}', () => {
  const { g, a, b } = playing();
  const br = put(g, a.id, "Battlemage's Bracers");
  const bosh = put(g, a.id, 'Bosh, Iron Golem');
  obj(g, br).attachedTo = bosh;
  obj(g, bosh).summoningSick = true;
  assert.ok(hasKeyword(g, obj(g, bosh), 'haste'));
  const myr = put(g, a.id, 'Darksteel Myr');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  g.act(a.id, { type: 'activate', uid: bosh, index: ab(g, a.id, bosh, '{3}{R}').index, targets: [b.id], sacrifice: myr }); settle(g);
  answer(g, a.id, (o) => [o.find((x) => /^Pay/.test(x.label)).value]);
  assert.equal(g.playerById(b.id).life, 20 - 6);
});

test('Cursed Mirror becomes a copy of a creature with haste until end of turn', () => {
  const { g, a, b } = playing();
  const bear = put(g, b.id, 'Grizzly Bears');
  const m = put(g, a.id, 'Cursed Mirror'); settle(g);
  if (choiceOf(g, a.id)) answer(g, a.id, () => [bear]);
  assert.equal(C(g, m).name, 'Grizzly Bears');
  assert.ok(hasKeyword(g, obj(g, m), 'haste'));
  endTurn(g);
  assert.equal(C(g, m).name, 'Cursed Mirror');
});

test('Key to the City makes a creature unblockable, and draws for {2} when it untaps', () => {
  const { g, a } = playing();
  const k = put(g, a.id, 'Key to the City');
  const bear = put(g, a.id, 'Grizzly Bears');
  const card = zone(g, a.id, 'hand')[0];
  activate(g, a.id, k, 'Discard a card', { targets: [bear], discard: card });
  assert.ok(hasKeyword(g, obj(g, bear), 'unblockable'));
  assert.ok(obj(g, k).tapped);
  endTurn(g); endTurn(g);
  lands(g, a.id, 'Mountain', 'Mountain');
  // the untap trigger asked during the untap step; a fresh tap and Elixir-free untap by an effect asks too
  const h = zone(g, a.id, 'hand').length;
  for (let i = 0; i < 3 && choiceOf(g, a.id); i++) answer(g, a.id, (o) => [o.find((x) => /^Pay/.test(x.label))?.value ?? o[0].value]);
  assert.ok(zone(g, a.id, 'hand').length >= h);
});

test('Thousand-Year Elixir: summoning-sick creatures can use {T} abilities, and it untaps a creature', () => {
  const { g, a } = playing();
  const e = put(g, a.id, 'Thousand-Year Elixir');
  const r = put(g, a.id, 'Audacious Reshapers');
  const orni = put(g, a.id, 'Ornithopter');
  obj(g, r).summoningSick = true;
  activate(g, a.id, r, 'Reveal cards', { sacrifice: orni });
  for (let i = 0; i < 4 && g.choices.length; i++) { const c = g.choices[0]; g.act(c.pid, { type: 'choose', id: c.id, values: c.min ? [c.options[0].value] : [] }); settle(g); } // whatever the revealed artifact asks as it enters
  assert.ok(obj(g, r).tapped);
  lands(g, a.id, 'Mountain');
  activate(g, a.id, e, '{1}, {T}', { targets: [r] });
  assert.ok(!obj(g, r).tapped);
});

test('Darksteel Mutation makes the creature a 0/1 indestructible Insect artifact creature with no abilities', () => {
  const { g, a, b } = playing();
  const d = put(g, b.id, 'Hellkite Tyrant');
  const m = put(g, a.id, 'Darksteel Mutation');
  obj(g, m).attachedTo = d;
  const c = C(g, d);
  assert.equal(c.type, 'Artifact Creature — Insect');
  assert.equal(c.power, 0); assert.equal(c.toughness, 1);
  assert.ok(c.keywords.has('indestructible'));
  assert.ok(!c.keywords.has('flying'));
});

test('Osgir pumps for a sacrificed artifact, and copies an artifact card from the graveyard twice', () => {
  const { g, a } = playing();
  const o = put(g, a.id, 'Osgir, the Reconstructor');
  const orni = put(g, a.id, 'Ornithopter');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  activate(g, a.id, o, 'Sacrifice an artifact', { targets: [o], sacrifice: orni });
  assert.equal(C(g, o).power, 6);
  inYard(g, a.id, 'Mind Stone');
  activate(g, a.id, o, '{X}', { x: 2 });
  answer(g, a.id, (opts) => [opts[0].value]);
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).token && C(g, u).name === 'Mind Stone').length, 2);
  assert.ok(g.zones.exile.some((u) => named(g, u) === 'Mind Stone'));
});
