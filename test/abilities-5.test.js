// Activated abilities and static effects, fifth round (drafter-abilities.js, game/abilities.js): mana for a
// sacrifice or a tapped creature (Ashnod's Altar, Bolg's Company, Jaspera Sentinel); reanimation until the end
// step (Apprentice Necromancer); exile until the end step (Mystifying Maze); returning an Elf as a cost
// (Wirewood Symbiote); base P/T plus a keyword and a type (Werewolf Pack Leader); and spell lines met on the way:
// Ram Through, Chart a Course, Power Word Kill, Dig Through Time, Pieces of the Puzzle, Skull Raid, Winds of
// Rath, Windfall, Oblivion's Hunger, Reject and Extinction Event.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';

const EXTRA = [
  ['Altar Test', '{3}', 'Artifact', 'Sacrifice a creature: Add {C}{C}.'],
  ['Company Test', '{B}{R}', 'Creature — Goblin Soldier', '{T}, Sacrifice another Goblin: Add {B}{R}.', '2/2'],
  ['Goblin Test', '{R}', 'Creature — Goblin', '', '1/1'],
  ['Sentinel Test', '{G}', 'Creature — Elf Rogue', 'Reach\n{T}, Tap an untapped creature you control: Add one mana of any color.', '1/2', ['Reach']],
  ['Necro Test', '{1}{B}', 'Creature — Human Wizard', '{B}, {T}, Sacrifice this creature: Return target creature card from your graveyard to the battlefield. That creature gains haste. At the beginning of the next end step, sacrifice it.', '1/1'],
  ['Maze Test', '', 'Land', '{T}: Add {C}.\n{4}, {T}: Exile target attacking creature an opponent controls. At the beginning of the next end step, return it to the battlefield tapped under its owner\'s control.'],
  ['Symbiote Test', '{G}', 'Creature — Insect', 'Return an Elf you control to its owner\'s hand: Untap target creature. Activate only once each turn.', '1/1'],
  ['Leader Test', '{G}{G}', 'Creature — Wolf', '{3}{G}: Until end of turn, this creature has base power and toughness 5/3, gains trample, and is a Werewolf.', '3/3'],
  ['Ram Test', '{1}{G}', 'Sorcery', "Target creature you control deals damage equal to its power to target creature you don't control. If the creature you control has trample, excess damage is dealt to that creature's controller instead."],
  ['Chart Test', '{1}{U}', 'Sorcery', 'Draw two cards. Then discard a card unless you attacked this turn.'],
  ['PWK Test', '{1}{B}', 'Instant', 'Destroy target non-Angel, non-Demon, non-Devil, non-Dragon creature.'],
  ['Angel Test', '{W}', 'Creature — Angel', '', '1/1'],
  ['Dig Test', '{U}', 'Instant', 'Look at the top seven cards of your library. Put two of them into your hand and the rest on the bottom of your library in any order.'],
  ['Skull Test', '{3}{B}', 'Sorcery', 'Target opponent discards two cards. If fewer than two cards were discarded this way, you draw cards equal to the difference.'],
  ['Winds Test', '{3}{W}{W}', 'Sorcery', "Destroy all creatures that aren't enchanted. They can't be regenerated."],
  ['Aura Test', '{W}', 'Enchantment — Aura', 'Enchant creature'],
  ['Windfall Test', '{2}{U}', 'Sorcery', 'Each player discards their hand, then draws cards equal to the greatest number of cards a player discarded this way.'],
  ['Hunger Test', '{1}{B}', 'Instant', 'Target creature you control gains indestructible until end of turn. Draw a card if that creature has a +1/+1 counter on it.'],
  ['Reject Test', '{1}{U}', 'Instant', "Counter target creature or planeswalker spell unless its controller pays {2}. If that spell is countered this way, exile it instead of putting it into its owner's graveyard."],
  ['Event Test', '{3}{B}', 'Sorcery', 'Choose odd or even. Exile each creature with mana value of the chosen quality.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 4], ['Forest', 12], ['Island', 12], ['Plains', 8], ['Swamp', 12], ['Mountain', 8]]), db);
const { playing, obj, lands, put, toHand, zone, abilities, life, cast, choiceOf } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const ab = (g, pid, uid, re) => abilities(g, pid, uid)?.find((x) => re.test(x.text));
const activate = (g, pid, uid, re, extra = {}) => g.act(pid, { type: 'activate', uid, index: ab(g, pid, uid, re).index, ...extra });
function toEnd(g, pid, done) { g.act(pid, { type: 'nextStep', to: 'end' }); for (let i = 0; i < 20 && !done(); i++) { if (g.priority) g.tick(g.priority.endsAt); else if (g.combat && !g.combat.declared) g.act(pid, { type: 'declareAttackers' }); else g.act(pid, { type: 'nextStep' }); } }
const pool = (g, p) => g.playerById(p.id).manaPool;
const named = (g, pid, z, n) => zone(g, pid, z).filter((u) => g.cardName(obj(g, u)) === n);

test('every card here plays fully', () => {
  for (const [name] of EXTRA) if (!/^(Goblin|Angel|Aura) Test$/.test(name)) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('mana for a sacrifice or a tapped creature', () => {
  const { g, a } = playing(2);
  const altar = put(g, a.id, 'Altar Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  activate(g, a.id, altar, /Add/, { sacrifice: bears });
  resolve(g);
  assert.ok(!g.zones.battlefield.includes(bears));
  assert.equal(pool(g, a).C, 2);
  const co = put(g, a.id, 'Company Test');
  assert.equal(ab(g, a.id, co, /Add/).ok, false, 'no other Goblin');
  const gob = put(g, a.id, 'Goblin Test');
  activate(g, a.id, co, /Add/, { sacrifice: gob });
  resolve(g);
  assert.equal(pool(g, a).B, 1);
  assert.equal(pool(g, a).R, 1);
  const se = put(g, a.id, 'Sentinel Test');
  assert.equal(ab(g, a.id, se, /Add/).ok, false, 'no other untapped creature');
  const bears2 = put(g, a.id, 'Grizzly Bears');
  activate(g, a.id, se, /Add/);
  if (choiceOf(g, a.id)) g.act(a.id, { type: 'choose', id: choiceOf(g, a.id).id, values: [choiceOf(g, a.id).options.find((o) => /G|green/i.test(o.label))?.value ?? choiceOf(g, a.id).options[0].value] });
  resolve(g);
  const c = choiceOf(g, a.id);
  if (c) g.act(a.id, { type: 'choose', id: c.id, values: [c.options[0].value] });
  assert.ok(obj(g, bears2).tapped && obj(g, se).tapped);
  assert.equal(Object.entries(pool(g, a)).filter(([k]) => 'WUBRG'.includes(k)).reduce((n, [, v]) => n + v, 0), 3);
});

test('reanimated until the end step; exiled until the end step; an Elf back to hand untaps', () => {
  const { g, a, b } = playing(2);
  const dead = toHand(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'move', uid: dead, to: 'graveyard' });
  const card = named(g, a.id, 'graveyard', 'Grizzly Bears')[0];
  const nec = put(g, a.id, 'Necro Test');
  lands(g, a.id, 'Swamp');
  activate(g, a.id, nec, /Return target/, { targets: [card], sacrifice: nec });
  resolve(g);
  const back = g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === 'Grizzly Bears' && obj(g, u).controller === a.id);
  assert.ok(back && hasKeyword(g, obj(g, back), 'haste'));
  const sym = put(g, a.id, 'Symbiote Test');
  const elf = put(g, a.id, 'Sentinel Test');
  obj(g, back).tapped = true;
  activate(g, a.id, sym, /Untap/, { targets: [back], sacrifice: elf });
  resolve(g);
  assert.equal(obj(g, back).tapped, false);
  assert.ok(named(g, a.id, 'hand', 'Sentinel Test').length >= 1);
  assert.equal(ab(g, a.id, sym, /Untap/).ok, false, 'once each turn');
  const bearsGone = () => !g.zones.battlefield.some((u) => g.cardName(obj(g, u)) === 'Grizzly Bears' && obj(g, u).controller === a.id);
  toEnd(g, a.id, bearsGone);
  assert.ok(bearsGone(), 'sacrificed at the end step');
  endTurn(g, a.id);
  // Mystifying Maze on b's attacker during b's turn
  const maze = put(g, a.id, 'Maze Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  const atk = put(g, b.id, 'Grizzly Bears');
  obj(g, atk).attacking = b.id; obj(g, atk).temp = { ...obj(g, atk).temp, attacked: true };
  activate(g, a.id, maze, /Exile target attacking/, { targets: [atk] });
  resolve(g);
  assert.ok(!g.zones.battlefield.includes(atk));
  const isBack = () => g.zones.battlefield.some((u) => g.cardName(obj(g, u)) === 'Grizzly Bears' && obj(g, u).controller === b.id);
  toEnd(g, b.id, isBack);
  const ret = g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === 'Grizzly Bears' && obj(g, u).controller === b.id);
  assert.ok(ret && obj(g, ret).tapped, 'back, tapped, under its owner');
});

test('Werewolf Pack Leader: base 5/3, trample, a Werewolf', () => {
  const { g, a } = playing(2);
  const w = put(g, a.id, 'Leader Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  activate(g, a.id, w, /base power/);
  resolve(g);
  const c = characteristics(g, obj(g, w));
  assert.deepEqual([c.power, c.toughness], [5, 3]);
  assert.ok(hasKeyword(g, obj(g, w), 'trample'));
  assert.match(c.type, /Werewolf/);
});

test('Ram Through sends excess to the controller only with trample; Power Word Kill spares an Angel', () => {
  const { g, a, b } = playing(2);
  const w = put(g, a.id, 'Leader Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  activate(g, a.id, w, /base power/);
  resolve(g);
  const bears = put(g, b.id, 'Grizzly Bears');
  const before = life(g, b);
  cast(g, a.id, 'Ram Test', { targets: [w, bears] });
  resolve(g);
  assert.ok(!g.zones.battlefield.includes(bears));
  assert.equal(life(g, b), before - 3);
  const angel = put(g, b.id, 'Angel Test');
  lands(g, a.id, 'Swamp', 'Swamp');
  assert.throws(() => cast(g, a.id, 'PWK Test', { targets: [angel] }));
});

test('Chart a Course discards unless you attacked; Dig Through Time keeps two; Skull Raid draws the shortfall', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Island', 'Island');
  const h0u = toHand(g, a.id, 'Chart Test'); // (the shuffle may already have dealt it)
  const h0 = zone(g, a.id, 'hand').length - 1;
  cast(g, a.id, 'Chart Test', { uid: h0u });
  resolve(g);
  let c = choiceOf(g, a.id);
  assert.ok(c, 'asked to discard');
  g.act(a.id, { type: 'choose', id: c.id, values: [c.options[0].value] });
  assert.equal(zone(g, a.id, 'hand').length, h0 + 2 - 1);
  lands(g, a.id, 'Island');
  const h1u = toHand(g, a.id, 'Dig Test'); // (the shuffle may already have dealt it)
  const h1 = zone(g, a.id, 'hand').length - 1;
  cast(g, a.id, 'Dig Test', { uid: h1u });
  resolve(g);
  c = choiceOf(g, a.id);
  assert.equal(c.min, 2);
  g.act(a.id, { type: 'choose', id: c.id, values: c.options.slice(0, 2).map((o) => o.value) });
  assert.equal(zone(g, a.id, 'hand').length, h1 + 2);
  for (const u of [...zone(g, b.id, 'hand')].slice(1)) g.act(b.id, { type: 'move', uid: u, to: 'graveyard' });
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  const h2u = toHand(g, a.id, 'Skull Test');
  const h2 = zone(g, a.id, 'hand').length - 1;
  cast(g, a.id, 'Skull Test', { uid: h2u, targets: [b.id] });
  resolve(g);
  c = choiceOf(g, b.id);
  if (c) g.act(b.id, { type: 'choose', id: c.id, values: c.options.map((o) => o.value).slice(0, 1) });
  assert.equal(zone(g, b.id, 'hand').length, 0);
  assert.equal(zone(g, a.id, 'hand').length, h2 + 1, 'one card short');
});

test('Winds of Rath spares enchanted creatures; Windfall; Oblivion\'s Hunger draws with a counter', () => {
  const { g, a, b } = playing(2);
  const keep = put(g, a.id, 'Grizzly Bears');
  const aura = put(g, a.id, 'Aura Test');
  obj(g, aura).attachedTo = keep;
  const gone = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Winds Test');
  resolve(g);
  assert.ok(g.zones.battlefield.includes(keep));
  assert.ok(!g.zones.battlefield.includes(gone));
  lands(g, a.id, 'Island', 'Island', 'Island');
  const wu = toHand(g, a.id, 'Windfall Test'); // (the shuffle may already have dealt it)
  const most = Math.max(zone(g, a.id, 'hand').length - 1, zone(g, b.id, 'hand').length);
  cast(g, a.id, 'Windfall Test', { uid: wu });
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, most);
  assert.equal(zone(g, b.id, 'hand').length, most);
  lands(g, a.id, 'Swamp', 'Swamp');
  obj(g, keep).counters = { '+1/+1': 1 };
  // (Windfall may have discarded both copies: one back from the graveyard)
  const inYard = zone(g, a.id, 'graveyard').find((u) => g.cardName(obj(g, u)) === 'Hunger Test');
  if (inYard && ![...zone(g, a.id, 'hand'), ...zone(g, a.id, 'library')].some((u) => g.cardName(obj(g, u)) === 'Hunger Test')) g.act(a.id, { type: 'move', uid: inYard, to: 'hand' });
  const hu = toHand(g, a.id, 'Hunger Test');
  const h = zone(g, a.id, 'hand').length - 1;
  cast(g, a.id, 'Hunger Test', { uid: hu, targets: [keep] });
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, h + 1);
  assert.ok(hasKeyword(g, obj(g, keep), 'indestructible'));
});

test('Reject exiles a creature spell; Extinction Event exiles the chosen parity', () => {
  const { g, a, b } = playing(2);
  lands(g, b.id, 'Island', 'Island');
  lands(g, a.id, 'Forest', 'Forest');
  const bears = cast(g, a.id, 'Grizzly Bears');
  const rj = toHand(g, b.id, 'Reject Test');
  g.act(b.id, { type: 'cast', uid: rj, targets: [bears] });
  resolve(g);
  const c = choiceOf(g, a.id);
  if (c) g.act(a.id, { type: 'choose', id: c.id, values: ['no'] });
  resolve(g);
  assert.ok(g.zones.exile.some((u) => g.cardName(obj(g, u)) === 'Grizzly Bears'));
  const even = put(g, b.id, 'Grizzly Bears'); // mv 2
  const odd = put(g, b.id, 'Angel Test'); // mv 1
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Event Test');
  resolve(g);
  const e = choiceOf(g, a.id);
  g.act(a.id, { type: 'choose', id: e.id, values: [e.options.find((o) => o.label === 'Odd').value] });
  resolve(g);
  assert.ok(g.zones.battlefield.includes(even));
  assert.ok(!g.zones.battlefield.includes(odd));
});
