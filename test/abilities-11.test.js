// Activated abilities and static effects, eleventh round: spells met in the decks. Blinks (Momentary Blink, Ghostly
// Flicker, Eerie Interlude's "until the next end step"), damage counted from lands (Spitting Earth) or from power to
// everything (Chandra's Ignition), "where X is your life total" (Storm Herd) or "the life you gained this turn"
// (Fortifying Draught), Zombie Apocalypse, Release to Memory, Access Denied, Grapple with the Past, Tales of the
// Ancestors, sweepers that also hit planeswalkers or players (Magmaquake), Compulsive Research, Razor Rings, Sold Out.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Spit Test', '{1}{R}', 'Sorcery', 'Spit Test deals damage to target creature equal to the number of Mountains you control.'],
  ['Blink Test', '{1}{W}', 'Instant', "Exile target creature you control, then return it to the battlefield under its owner's control."],
  ['Flicker Test', '{2}{U}', 'Instant', "Exile two target artifacts, creatures, and/or lands you control, then return those cards to the battlefield under your control."],
  ['Interlude Test', '{2}{W}', 'Instant', "Exile any number of target creatures you control. Return those cards to the battlefield under their owner's control at the beginning of the next end step."],
  ['Herd Test', '{8}{W}{W}', 'Sorcery', 'Create X 1/1 white Pegasus creature tokens with flying, where X is your life total.'],
  ['Ignition Test', '{3}{R}', 'Sorcery', "Target creature you control deals damage equal to its power to each other creature and each opponent."],
  ['Apocalypse Test', '{4}{B}{B}', 'Sorcery', 'Return all Zombie creature cards from your graveyard to the battlefield tapped, then destroy all Humans.'],
  ['Memory Test', '{3}{W}', 'Instant', "Exile target opponent's graveyard. For each creature card exiled this way, create a 1/1 colorless Spirit creature token."],
  ['Denied Test', '{3}{W}{U}', 'Instant', "Counter target spell. Create X 1/1 colorless Thopter artifact creature tokens with flying, where X is that spell's mana value."],
  ['Grapple Test', '{1}{G}', 'Instant', 'Mill three cards, then you may return a creature or land card from your graveyard to your hand.'],
  ['Tales Test', '{2}{U}', 'Sorcery', 'Each player with fewer cards in hand than the player with the most cards in hand draws cards equal to the difference.'],
  ['Quake Test', '{X}{R}{R}', 'Instant', 'Quake Test deals X damage to each creature without flying and each planeswalker.'],
  ['Research Test', '{2}{U}', 'Sorcery', 'Target player draws three cards. Then that player discards two cards unless they discard a land card.'],
  ['Rings Test', '{1}{W}', 'Instant', 'Rings Test deals 4 damage to target attacking or blocking creature. You gain life equal to the excess damage dealt this way.'],
  ['Sold Test', '{3}{B}', 'Instant', "Exile target creature. If it was dealt damage this turn, create a Clue token. (It's an artifact with \"{2}, Sacrifice this token: Draw a card.\")"],
  ['Draught Test', '{2}{W}', 'Instant', 'You gain 2 life. Target creature gets +X/+X until end of turn, where X is the amount of life you gained this turn.'],
  ['Zombie Test', '{1}{B}', 'Creature — Zombie', '', '2/2'],
  ['Human Test', '{W}', 'Creature — Human Soldier', '', '1/1'],
  ['Bird Test', '{1}{W}', 'Creature — Bird', 'Flying', '1/1', ['Flying']],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Forest', 10], ['Island', 10], ['Plains', 10], ['Swamp', 10], ['Mountain', 10]]), db);
const { playing, obj, lands, put, toHand, zone, cast, choiceOf, tokens } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
function toEnd(g, pid, done) { g.act(pid, { type: 'nextStep', to: 'end' }); for (let i = 0; i < 20 && !done(); i++) { if (g.priority) g.tick(g.priority.endsAt); else if (g.combat && !g.combat.declared) g.act(pid, { type: 'declareAttackers' }); else g.act(pid, { type: 'nextStep' }); } }
const on = (g, u) => g.zones.battlefield.includes(u);
const named = (g, pid, name) => g.zones.battlefield.filter((u) => obj(g, u).controller === pid && g.cardName(obj(g, u)) === name);
const toGrave = (g, pid, name) => { const u = toHand(g, pid, name); g.act(pid, { type: 'move', uid: u, to: 'graveyard' }); return u; };

test('every card here plays fully', () => {
  for (const [name, , , text] of EXTRA) if (text && !/Flying$/.test(text)) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Spitting Earth counts Mountains; Chandra\'s Ignition hits every other creature and each opponent', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Mountain', 'Forest');
  cast(g, a.id, 'Spit Test', { targets: [bears] });
  resolve(g);
  assert.equal(obj(g, bears).damage, 1, 'one Mountain: one damage');
  lands(g, a.id, 'Mountain', 'Mountain');
  const big = put(g, a.id, 'Grizzly Bears');
  const other = put(g, a.id, 'Human Test');
  const life = b.life;
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Ignition Test', { targets: [big] });
  resolve(g);
  assert.ok(on(g, big) && !on(g, other) && !on(g, bears));
  assert.equal(b.life, life - 2);
  assert.equal(a.life, 20, 'not its controller');
});

test('Momentary Blink and Ghostly Flicker return what they exiled; Eerie Interlude waits for the end step', () => {
  const { g, a } = playing(2);
  const bears = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains');
  cast(g, a.id, 'Blink Test', { targets: [bears] });
  resolve(g);
  assert.ok(!on(g, bears));
  assert.equal(named(g, a.id, 'Grizzly Bears').length, 1, 'back as a new object');
  const one = named(g, a.id, 'Grizzly Bears')[0], land = put(g, a.id, 'Forest');
  lands(g, a.id, 'Island', 'Island', 'Island');
  cast(g, a.id, 'Flicker Test', { targets: [one, land] });
  resolve(g);
  assert.ok(!on(g, one) && !on(g, land));
  assert.equal(named(g, a.id, 'Grizzly Bears').length, 1);
  assert.equal(named(g, a.id, 'Forest').length, 1);
  const two = put(g, a.id, 'Human Test'), three = named(g, a.id, 'Grizzly Bears')[0];
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Interlude Test', { targets: [two, three] });
  resolve(g);
  assert.equal(named(g, a.id, 'Grizzly Bears').length + named(g, a.id, 'Human Test').length, 0, 'gone for now');
  toEnd(g, a.id, () => named(g, a.id, 'Human Test').length > 0);
  assert.equal(named(g, a.id, 'Grizzly Bears').length, 1);
  assert.equal(named(g, a.id, 'Human Test').length, 1);
});

test('Storm Herd makes a Pegasus per life; Fortifying Draught counts the life it just gained', () => {
  const { g, a } = playing(2);
  a.life = 5;
  lands(g, a.id, 'Plains', 'Plains', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Herd Test');
  resolve(g);
  assert.equal(tokens(g, 'Pegasus').length, 5);
  const bears = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Forest', 'Forest');
  cast(g, a.id, 'Draught Test', { targets: [bears] });
  resolve(g);
  const c = characteristics(g, obj(g, bears));
  assert.deepEqual([c.power, c.toughness], [4, 4]);
  assert.equal(a.life, 7);
});

test('Zombie Apocalypse returns Zombies tapped and destroys Humans', () => {
  const { g, a, b } = playing(2);
  toGrave(g, a.id, 'Zombie Test');
  toGrave(g, a.id, 'Grizzly Bears');
  const human = put(g, b.id, 'Human Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Apocalypse Test');
  resolve(g);
  const z = named(g, a.id, 'Zombie Test');
  assert.equal(z.length, 1);
  assert.ok(obj(g, z[0]).tapped);
  assert.equal(named(g, a.id, 'Grizzly Bears').length, 0);
  assert.ok(!on(g, human));
});

test('Release to Memory: a Spirit per creature card; Access Denied: Thopters for the mana value', () => {
  const { g, a, b } = playing(2);
  toGrave(g, b.id, 'Grizzly Bears');
  toGrave(g, b.id, 'Zombie Test');
  toGrave(g, b.id, 'Forest');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Memory Test', { targets: [b.id] });
  resolve(g);
  assert.equal(zone(g, b.id, 'graveyard').length, 0);
  assert.equal(tokens(g, 'Spirit').length, 2);
  // b casts a 2-mana creature; a counters it
  g.turn.active = b.id; g.turn.step = 'main1'; g.priority = null;
  lands(g, b.id, 'Forest', 'Forest');
  const spell = cast(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains', 'Island', 'Island', 'Island');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Denied Test'), targets: [spell] });
  resolve(g);
  assert.equal(named(g, b.id, 'Grizzly Bears').length, 0);
  assert.equal(tokens(g, 'Thopter').length, 2);
});

test('Grapple with the Past mills three and may return a creature or land; Tales of the Ancestors evens hands', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Forest', 'Forest');
  const before = zone(g, a.id, 'graveyard').length;
  const gu = toHand(g, a.id, 'Grapple Test'), hand = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Grapple Test', { uid: gu });
  resolve(g);
  const ch = choiceOf(g, a.id);
  if (ch) {
    const pick = ch.options[0].value;
    g.act(a.id, { type: 'choose', id: ch.id, values: [pick] });
    resolve(g);
    assert.equal(zone(g, a.id, 'hand').length, hand, 'the spell out, one card back');
    assert.equal(zone(g, a.id, 'graveyard').length, before + 3 + 1 - 1, 'three milled, the spell, one back');
  } else assert.equal(zone(g, a.id, 'graveyard').length, before + 4);
  for (const u of [...zone(g, b.id, 'hand')].slice(2)) g.act(b.id, { type: 'move', uid: u, to: 'graveyard' });
  lands(g, a.id, 'Island', 'Island', 'Island');
  const tu = toHand(g, a.id, 'Tales Test');
  const most = zone(g, a.id, 'hand').length - 1;
  cast(g, a.id, 'Tales Test', { uid: tu });
  resolve(g);
  assert.equal(zone(g, b.id, 'hand').length, most);
});

test('Magmaquake spares fliers; Compulsive Research takes a land instead of two cards', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, b.id, 'Grizzly Bears'), bird = put(g, b.id, 'Bird Test');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Quake Test', { x: 2 });
  resolve(g);
  assert.ok(!on(g, bears) && on(g, bird));
  lands(g, a.id, 'Island', 'Island', 'Island');
  toHand(g, b.id, 'Forest');
  const h = zone(g, b.id, 'hand').length;
  cast(g, a.id, 'Research Test', { targets: [b.id] });
  resolve(g);
  const ch = choiceOf(g, b.id);
  assert.ok(ch, 'asked for a land first');
  const land = ch.options.find((o) => /Forest/.test(o.label))?.value ?? ch.options[0].value;
  g.act(b.id, { type: 'choose', id: ch.id, values: [land] });
  resolve(g);
  assert.equal(zone(g, b.id, 'hand').length, h + 3 - 1);
});

test('Razor Rings gains the excess; Sold Out gives a Clue only for a damaged creature', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, b.id, 'Grizzly Bears');
  obj(g, bears).attacking = a.id;
  g.combat = { attackers: [bears], declared: true, blocks: {} };
  lands(g, a.id, 'Plains', 'Plains');
  const life = a.life;
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Rings Test'), targets: [bears] });
  resolve(g);
  assert.ok(!on(g, bears));
  assert.equal(a.life, life + 2);
  g.combat = null;
  const hurt = put(g, b.id, 'Grizzly Bears'), fresh = put(g, b.id, 'Grizzly Bears');
  obj(g, hurt).damage = 1;
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Sold Test', { targets: [fresh] });
  resolve(g);
  assert.ok(!on(g, fresh));
  assert.equal(tokens(g, 'Clue').length, 0);
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Sold Test', { targets: [hurt] });
  resolve(g);
  assert.equal(tokens(g, 'Clue').length, 1);
});
