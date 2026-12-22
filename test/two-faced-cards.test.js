// Two-faced cards read from their text, each face as a card of its own (cards/registry.js): spell and land cards, disturb,
// "transform this creature", "transforms into", Sagas that turn into creatures, Sieges, living metal, "converted" casting,
// counters that run out ("Then if it has no ice counters on it, transform it").
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, scryCard, endTurn } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { characteristics } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';

const face = ([name, cost, type, text, pt]) => ({ name, mana_cost: cost, type_line: type, oracle_text: text, colors: [...new Set(cost.match(/[WUBRG]/g) || [])], ...(pt && (/Battle/.test(type) ? { defense: pt } : { power: pt.split('/')[0], toughness: pt.split('/')[1] })) });
const two = (layout, keywords, a, b) => [layout, keywords, a, b];
const CARDS = [
  two('modal_dfc', [], ['Grow Spell', '{G}', 'Instant', 'Put a +1/+1 counter on target creature.'], ['Grow Land', '', 'Land', 'This land enters tapped.\n{T}: Add {G}.']),
  two('modal_dfc', ['Landfall'], ['Fall Beast', '{R}', 'Creature — Elephant', 'Landfall — Whenever a land you control enters, this creature gets +2/+2 until end of turn.', '3/3'], ['Fall Land', '', 'Land', 'As this land enters, you may pay 3 life. If you don\'t, it enters tapped.\n{T}: Add {G}.']),
  two('transform', ['Disturb', 'Flying', 'Transform'], ['Angler Test', '{R}', 'Creature — Human', 'Disturb {1}{R} (You may cast this card from your graveyard transformed for its disturb cost.)', '2/1'], ['Drifter Test', '', 'Creature — Spirit', 'Flying\nIf Drifter Test would be put into a graveyard from anywhere, exile it instead.', '1/2']),
  two('transform', ['Disturb', 'Enchant', 'Transform'], ['Infantry Test', '{R}', 'Creature — Spirit Soldier', 'Disturb {1}{R}', '2/2'], ['Armaments Test', '', 'Enchantment — Aura', 'Enchant creature you control\nEnchanted creature gets +2/+1.\nIf Armaments Test would be put into a graveyard from anywhere, exile it instead.']),
  two('transform', ['Transform'], ['Prowler Test', '{R}', 'Creature — Werewolf', '{1}{R}: Transform this creature.', '2/1'], ['Predator Test', '', 'Creature — Eldrazi Werewolf', 'When this creature transforms into Predator Test, draw a card.', '4/4']),
  two('transform', ['Transform', 'First strike'], ['Era Test', '{R}', 'Enchantment — Saga', '(As this Saga enters and after your draw step, add a lore counter.)\nI — You gain 2 life.\nII — Exile this Saga, then return it to the battlefield transformed under your control.'], ['Hand Test', '', 'Enchantment Creature — Monk', 'First strike', '2/2']),
  two('transform', ['Transform'], ['Ice Test', '{R}', 'Creature — Horror', 'Defender\nThis creature enters with two ice counters on it.\nWhenever you cast an instant or sorcery spell, remove an ice counter from this creature. Then if it has no ice counters on it, transform it.', '0/4'], ['Horror Test', '', 'Creature — Kraken Horror', 'When this creature transforms into Horror Test, return all non-Horror creatures to their owners\' hands.', '7/8']),
  two('transform', ['Transform'], ['Invasion of Test', '{R}', 'Battle — Siege', '(As a Siege enters, choose an opponent to protect it.)\nWhen this Siege enters, you gain 4 life and draw a card.', '5'], ['Test Beast', '', 'Creature — Beast', 'Trample', '5/5']),
  two('transform', ['More Than Meets the Eye', 'Living metal', 'Convert', 'Haste'], ['Botty, Hero', '{4}{R}', 'Legendary Artifact Creature — Robot', 'More Than Meets the Eye {1}{R} (You may cast this card converted for {1}{R}.)\nWhen Botty dies, return it to the battlefield transformed under its owner\'s control.', '4/4'], ['Botty, Truck', '', 'Legendary Artifact — Vehicle', 'Living metal (During your turn, this Vehicle is also a creature.)\nHaste\nWhenever Botty attacks, convert it.', '3/3']),
  two('transform', ['Transform'], ['Rider Test', '{R}', 'Creature — Human Werewolf', '{R}: This creature gets +1/+0 until end of turn.\nAt the beginning of each upkeep, if no spells were cast last turn, transform this creature.', '1/1'], ['Neck Test', '', 'Creature — Werewolf', 'Other creatures you control get +1/+0.\nAt the beginning of each upkeep, if a player cast two or more spells last turn, transform this creature.', '3/3']),
  two('transform', ['Transform'], ['Map Test', '{R}', 'Artifact', '{T}: You gain 1 life.'], ['Cove Test', '', 'Land', '{T}: Add {C}.']),
];
const db = new CardDB(buildIndex([...oracleFixture(), scryCard(['Zap Test', '{R}', 'Instant', 'Zap Test deals 1 damage to any target.'], 90),
  ...CARDS.map(([layout, keywords, a, b], i) => { const { oracle_text, mana_cost, colors, ...c } = scryCard([`${a[0]} // ${b[0]}`, a[1], `${a[2]} // ${b[2]}`, '', null, keywords], i); return { ...c, layout, card_faces: [face(a), face(b)] }; })]));
const full = (n) => `${CARDS.find((c) => c[2][0] === n)[2][0]} // ${CARDS.find((c) => c[2][0] === n)[3][0]}`;
const T = table({ ...Object.fromEntries(CARDS.map((c) => [`${c[2][0]} // ${c[3][0]}`, 2])), 'Zap Test': 4, 'Grizzly Bears': 4, Mountain: 16, Forest: 8 }, db);
const { playing, obj, lands, toHand, put, zone, resolveAll, choiceOf, throwsGame } = T;
const settle = (g) => { for (let i = 0; i < 4; i++) { resolveAll(g); for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } } };
const on = (g, name) => g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === name);
const P = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
const cast = (g, p, uid, extra = {}) => { g.act(p.id, { type: 'cast', uid, ...extra }); settle(g); };
const inYard = (g, p, name) => { g.act(p.id, { type: 'move', uid: toHand(g, p.id, full(name)), to: 'graveyard' }); return zone(g, p.id, 'graveyard').find((u) => g.card(obj(g, u).card).name === full(name)); };
const start = (n = 4) => { const x = playing(2); lands(x.g, x.a.id, ...Array(n).fill('Mountain')); return x; };

test('each plays fully, one face at a time', () => {
  for (const c of CARDS) assert.equal(scriptStatus(db.named(full(c[2][0]))), 'full', c[2][0]);
});

test('a spell with a land on the back: cast it, or play the land', () => {
  const { g, a } = start(0);
  lands(g, a.id, 'Forest');
  const bears = put(g, a.id, 'Grizzly Bears'), beast = put(g, a.id, full('Fall Beast'));
  const one = toHand(g, a.id, full('Grow Spell'));
  cast(g, a, one, { targets: [bears] });
  assert.deepEqual(P(g, bears), [3, 3]);
  const two2 = toHand(g, a.id, full('Grow Spell'));
  g.act(a.id, { type: 'move', uid: two2, to: 'battlefield', face: 1, play: true }); settle(g);
  const land = on(g, 'Grow Land');
  assert.ok(land && obj(g, land).tapped, 'its land enters tapped');
  assert.deepEqual(P(g, beast), [5, 5], 'landfall sees it');
  obj(g, land).tapped = false; a.landsPlayed = 0;
  g.act(a.id, { type: 'tap', uid: land });
  assert.equal(a.manaPool.G, 1);
});

test('disturb: cast from the graveyard as its back, then exiled instead of dying', () => {
  const { g, a } = start(8);
  const u = inYard(g, a, 'Angler Test');
  const f = g.stateFor(a.id).mana.castable[u][0];
  assert.ok(f.ok && f.name === 'Drifter Test' && f.alts[0].alt === 'disturb');
  cast(g, a, u, { alt: 'disturb' });
  const d = on(g, 'Drifter Test');
  assert.deepEqual([obj(g, d).face, ...P(g, d)], [1, 1, 2]);
  g.act(a.id, { type: 'move', uid: d, to: 'graveyard' });
  assert.ok(g.zones.exile.some((x) => g.card(obj(g, x).card).name === full('Angler Test')));
  const bears = put(g, a.id, 'Grizzly Bears');
  const aura = inYard(g, a, 'Infantry Test');
  assert.deepEqual(g.stateFor(a.id).mana.castable[aura][0].targets?.legal, [bears], 'the table asks what it enchants');
  cast(g, a, aura, { alt: 'disturb', face: 1, targets: [bears] }); // as the table sends it
  assert.equal(obj(g, on(g, 'Armaments Test')).attachedTo, bears);
  assert.deepEqual(P(g, bears), [4, 3]);
});

test('"Transform this creature" and "transforms into"', () => {
  const { g, a } = start();
  const u = put(g, a.id, full('Prowler Test')), n = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'activate', uid: u, index: 0 }); settle(g);
  assert.equal(on(g, 'Predator Test'), u);
  assert.deepEqual(P(g, u), [4, 4]);
  assert.equal(zone(g, a.id, 'hand').length, n + 1);
});

test('a Saga that comes back as a creature', () => {
  const { g, a, b } = start();
  cast(g, a, toHand(g, a.id, full('Era Test')));
  assert.equal(a.life, 22);
  endTurn(g, a.id); settle(g); endTurn(g, b.id); settle(g);
  const u = on(g, 'Hand Test');
  assert.ok(u, 'chapter II turned it over');
  assert.deepEqual([...P(g, u), on(g, 'Era Test')], [2, 2, undefined]);
  assert.ok(characteristics(g, obj(g, u)).keywords.has('first strike'));
});

test('ice counters: off with each spell, and the last one turns it over', () => {
  const { g, a, b } = start();
  const u = put(g, a.id, full('Ice Test')); settle(g);
  assert.equal(obj(g, u).counters.ice, 2);
  const bears = put(g, b.id, 'Grizzly Bears');
  cast(g, a, toHand(g, a.id, 'Zap Test'), { targets: [b.id] });
  assert.deepEqual([obj(g, u).counters.ice, obj(g, u).face || 0], [1, 0]);
  cast(g, a, toHand(g, a.id, 'Zap Test'), { targets: [b.id] });
  assert.equal(on(g, 'Horror Test'), u);
  assert.ok(!g.zones.battlefield.includes(bears), 'the rest went home');
});

test('a Siege does what it says as it enters', () => {
  const { g, a } = start();
  const n = zone(g, a.id, 'hand').length;
  cast(g, a, toHand(g, a.id, full('Invasion of Test')));
  assert.deepEqual([a.life, zone(g, a.id, 'hand').length >= n], [24, true]);
  assert.equal(obj(g, on(g, 'Invasion of Test')).counters.defense, 5);
});

test('cast converted: a Vehicle that is a creature on your turn only', () => {
  const { g, a, b } = start(2);
  const h = toHand(g, a.id, full('Botty, Hero'));
  throwsGame(() => g.act(a.id, { type: 'cast', uid: h }));
  cast(g, a, h, { alt: 'more than meets the eye' });
  const u = on(g, 'Botty, Truck');
  assert.ok(characteristics(g, obj(g, u)).creature);
  assert.deepEqual(P(g, u), [3, 3]);
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: u, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); settle(g);
  assert.equal(on(g, 'Botty, Hero'), u, 'it converted as it attacked');
  const v = put(g, b.id, full('Botty, Hero')); obj(g, v).face = 1;
  assert.ok(!characteristics(g, obj(g, v)).creature, 'not on an opponent\'s turn');
});

test('the old werewolves turn over, with their other lines read', () => {
  const { g, a, b } = start();
  const u = put(g, a.id, full('Rider Test')), bears = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'activate', uid: u, index: 0 }); settle(g);
  assert.deepEqual(P(g, u), [2, 1]);
  endTurn(g, a.id); settle(g);
  assert.equal(on(g, 'Neck Test'), u);
  assert.deepEqual(P(g, bears), [3, 2]);
  assert.ok(b);
});

test('a spell with a land on its other side is cast, not played: only its front counts off the battlefield', () => {
  const { g, a } = start(1);
  const saga = toHand(g, a.id, full('Rider Test'));
  assert.equal(g.card(obj(g, saga).card).type, 'Creature — Human Werewolf');
  const map = toHand(g, a.id, full('Map Test'));
  const faces = g.stateFor(a.id).mana.castable[map];
  assert.deepEqual(faces.map((f) => [f.land || false, f.ok]), [[false, true]], 'cast as an artifact');
  throwsGame(() => g.act(a.id, { type: 'move', uid: map, to: 'battlefield', play: true }), /^Cast Map Test/);
  cast(g, a, map);
  assert.ok(on(g, 'Map Test'));
  assert.equal(a.landsPlayed, 0);
});

test('with the sandbox off, its land is still yours to play, once a turn', () => {
  const { g, a } = start(0);
  const one = toHand(g, a.id, full('Grow Spell')), next = toHand(g, a.id, full('Grow Spell'));
  g.options = { ...g.options, sandbox: false };
  assert.deepEqual(g.stateFor(a.id).mana.castable[one].filter((f) => f.land).map((f) => [f.name, f.now]), [['Grow Land', true]]);
  assert.throws(() => g.act(a.id, { type: 'move', uid: one, to: 'battlefield' }), 'its front isn’t a land');
  g.act(a.id, { type: 'move', uid: one, to: 'battlefield', face: 1, play: true });
  assert.equal(a.landsPlayed, 1);
  assert.throws(() => g.act(a.id, { type: 'move', uid: next, to: 'battlefield', face: 1, play: true }));
});
