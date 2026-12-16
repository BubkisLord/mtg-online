// Planeswalkers, Duet batch 1 (scripts-pw-duet.js): Gideon Ally of Zendikar, Vivien Reid, Liliana of the Veil,
// Sorin Lord of Innistrad, Ajani Unyielding.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { legalTargets } from '../server/game/targets.js';
import { scriptStatus } from '../server/cards/status.js';

const WALKERS = [
  ["Gideon, Ally of Zendikar","{2}{W}{W}","Legendary Planeswalker — Gideon","+1: Until end of turn, Gideon becomes a 5/5 Human Soldier Ally creature with indestructible that's still a planeswalker. Prevent all damage that would be dealt to him this turn.\n0: Create a 2/2 white Knight Ally creature token.\n−4: You get an emblem with \"Creatures you control get +1/+1.\"","4",[]],
  ["Vivien Reid","{3}{G}{G}","Legendary Planeswalker — Vivien","+1: Look at the top four cards of your library. You may reveal a creature or land card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.\n−3: Destroy target artifact, enchantment, or creature with flying.\n−8: You get an emblem with \"Creatures you control get +2/+2 and have vigilance, trample, and indestructible.\"","5",[]],
  ["Liliana of the Veil","{1}{B}{B}","Legendary Planeswalker — Liliana","+1: Each player discards a card.\n−2: Target player sacrifices a creature.\n−6: Separate all permanents target player controls into two piles. That player sacrifices all permanents in the pile of their choice.","3",[]],
  ["Sorin, Lord of Innistrad","{2}{W}{B}","Legendary Planeswalker — Sorin","+1: Create a 1/1 black Vampire creature token with lifelink.\n−2: You get an emblem with \"Creatures you control get +1/+0.\"\n−6: Destroy up to three target creatures and/or other planeswalkers. Return each card put into a graveyard this way to the battlefield under your control.","3",[]],
  ["Ajani Unyielding","{4}{G}{W}","Legendary Planeswalker — Ajani","+2: Reveal the top three cards of your library. Put all nonland permanent cards revealed this way into your hand and the rest on the bottom of your library in any order.\n−2: Exile target creature. Its controller gains life equal to its power.\n−9: Put five +1/+1 counters on each creature you control and five loyalty counters on each other planeswalker you control.","4",[]]
];
const EXTRA = [...WALKERS];
const db = dbWith(EXTRA);
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 2])), 'Grizzly Bears': 4, 'Serra Angel': 2, 'Lightning Bolt': 4, Exploration: 2, 'Arcane Signet': 2, Bonesplitter: 2, Forest: 20, Mountain: 10 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, tokens, cast, lands, life } = T;
const walker = (g, me, name, loyalty) => { const u = put(g, me, name); obj(g, u).counters.loyalty = loyalty; return u; };
const ab = (g, me, u, loyalty, i = 0) => g.stateFor(me).mana.abilities[u].filter((x) => x.loyalty === loyalty)[i];
const use = (g, me, u, loyalty, extra = {}, i = 0) => { const a = ab(g, me, u, loyalty, i); assert.ok(a && !a.manual, `${loyalty} is scripted`); g.act(me, { type: 'activate', uid: u, index: a.index, ...extra }); resolveAll(g); };
const answer = (g, pid, pickFn) => { const c = choiceOf(g, pid); assert.ok(c, 'a choice is open'); g.act(pid, { type: 'choose', id: c.id, values: pickFn(c.options) }); resolveAll(g); };
const endTurn = (g) => { const p = g.turn.active; for (const u of zone(g, p, 'hand').slice(7)) g.act(p, { type: 'move', uid: u, to: 'library' }); g.act(p, { type: 'nextStep', to: 'cleanup' }); resolveAll(g); while (g.turn.active === p) { g.act(p, { type: 'nextStep' }); resolveAll(g); } };
const named = (g, pid, z, name) => zone(g, pid, z).filter((u) => g.cardName(obj(g, u)) === name);

test('every walker in Duet batch 1 is fully scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Gideon, Ally of Zendikar: +1 a 5/5 that takes no damage; 0 a Knight; −4 the +1/+1 emblem', () => {
  const { g, a } = playing();
  const u = walker(g, a.id, 'Gideon, Ally of Zendikar', 4);
  use(g, a.id, u, 1);
  const c = characteristics(g, obj(g, u));
  assert.equal(c.creature, true); assert.equal(c.power, 5); assert.ok(c.keywords.has('indestructible'));
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Lightning Bolt', { targets: [u] }); resolveAll(g);
  assert.equal(obj(g, u).counters.loyalty, 5);
  endTurn(g); endTurn(g);
  use(g, a.id, u, 0);
  assert.equal(tokens(g, 'Knight Ally').length, 1);
  endTurn(g); endTurn(g);
  const bears = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, u, -4);
  assert.equal(characteristics(g, obj(g, bears)).power, 3);
  assert.equal(characteristics(g, tokens(g, 'Knight Ally')[0]).toughness, 3);
});

test('Vivien Reid: −3 hits an artifact, an enchantment or a flier, not a ground creature; −8 the +2/+2 emblem', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Vivien Reid', 11);
  const angel = put(g, b.id, 'Serra Angel');
  const bears = put(g, b.id, 'Grizzly Bears');
  const ench = put(g, b.id, 'Exploration');
  const art = put(g, b.id, 'Bonesplitter');
  const ok = legalTargets(g, obj(g, u), { target: 'artifact or enchantment or creature.flying' }, a.id);
  assert.ok(ok.includes(angel) && ok.includes(ench) && ok.includes(art));
  assert.ok(!ok.includes(bears));
  use(g, a.id, u, -3, { targets: [angel] });
  assert.notEqual(obj(g, angel)?.zone, 'battlefield');
  endTurn(g); endTurn(g);
  const mine = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, u, -8);
  const c = characteristics(g, obj(g, mine));
  assert.equal(c.power, 4); assert.ok(c.keywords.has('trample') && c.keywords.has('indestructible') && c.keywords.has('vigilance'));
});

test('Liliana of the Veil: +1 each player discards; −2 an edict; −6 piles', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Liliana of the Veil', 7);
  const [ha, hb] = [zone(g, a.id, 'hand').length, zone(g, b.id, 'hand').length];
  use(g, a.id, u, 1);
  for (let i = 0; i < 2; i++) { const who = choiceOf(g, a.id) ? a.id : b.id; answer(g, who, (o) => [o[0].value]); }
  assert.equal(zone(g, a.id, 'hand').length, ha - 1);
  assert.equal(zone(g, b.id, 'hand').length, hb - 1);
  endTurn(g); endTurn(g);
  const bears = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, u, -2, { targets: [b.id] });
  if (choiceOf(g, b.id)) answer(g, b.id, (o) => [o[0].value]);
  assert.notEqual(obj(g, bears)?.zone, 'battlefield');
  endTurn(g); endTurn(g);
  const keep = put(g, b.id, 'Serra Angel');
  const lose1 = put(g, b.id, 'Grizzly Bears');
  const lose2 = put(g, b.id, 'Exploration');
  use(g, a.id, u, -6, { targets: [b.id] });
  answer(g, a.id, () => [keep]); // pile 1: the Angel; pile 2: the rest
  answer(g, b.id, (o) => [o.find((x) => x.label.startsWith('Pile 2')).value]);
  assert.equal(obj(g, keep).zone, 'battlefield');
  assert.notEqual(obj(g, lose1)?.zone, 'battlefield');
  assert.notEqual(obj(g, lose2)?.zone, 'battlefield');
});

test('Sorin, Lord of Innistrad: −6 destroys up to three creatures or planeswalkers and takes them', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Sorin, Lord of Innistrad', 6);
  const bears = put(g, b.id, 'Grizzly Bears');
  const theirWalker = walker(g, b.id, 'Gideon, Ally of Zendikar', 4);
  use(g, a.id, u, -6, { targets: [bears, theirWalker] });
  const mine = g.zones.battlefield.map((x) => obj(g, x)).filter((o) => o.controller === a.id).map((o) => g.cardName(o));
  assert.ok(mine.includes('Grizzly Bears'));
  assert.ok(mine.includes('Gideon, Ally of Zendikar'));
});

test('Ajani Unyielding: −2 exiles a creature and its controller gains life equal to its power; +2 keeps nonland permanents', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Ajani Unyielding', 4);
  const angel = put(g, b.id, 'Serra Angel');
  const theirs = life(g, b);
  use(g, a.id, u, -2, { targets: [angel] });
  assert.notEqual(obj(g, angel)?.zone, 'battlefield');
  assert.equal(life(g, b), theirs + 4);
  endTurn(g); endTurn(g);
  const lib = zone(g, a.id, 'library');
  const top3 = lib.slice(0, 3).map((x) => obj(g, x));
  const keep = top3.filter((o) => !/Land|Instant|Sorcery/.test(g.card(o.card).type)).length;
  const n = zone(g, a.id, 'hand').length;
  use(g, a.id, u, 2);
  assert.equal(zone(g, a.id, 'hand').length, n + keep);
});
