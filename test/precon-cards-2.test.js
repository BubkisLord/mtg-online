// Precon staples, second batch: pain lands and talismans, cycling and landcycling, cost reduction,
// snarls, sweepers, Chaos Warp, Chromatic Lantern, Bojuka Bog, Solemn Simulacrum and friends.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { scriptStatus } from '../server/cards/status.js';
import { handLimit } from '../server/game/turns.js';

const NEW = ['Battlefield Forge', 'Talisman of Progress', 'Ash Barrens', 'Irrigated Farmland', 'Blasphemous Act', 'Chain Reaction', 'Chaos Warp', 'Chromatic Lantern', "Nature's Lore", "Wayfarer's Bauble", 'Solemn Simulacrum', 'Bojuka Bog', 'Thought Vessel', 'Fortified Village', 'Furycalm Snarl'];
const DECK = Object.fromEntries([...NEW, 'Grizzly Bears', 'Serra Angel', 'Raise the Alarm', 'Reliquary Tower'].map((n) => [n, 4]).concat([['Plains', 12], ['Island', 12], ['Swamp', 12], ['Mountain', 12], ['Forest', 12]]));
const T = table(DECK);
const { db, playing, zone, obj, toHand, put, lands, cast, resolveAll, choiceOf, pick, life, onField, sources, abilities } = T;

test('the second batch of precon staples is fully scripted', () => {
  for (const n of NEW) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Battlefield Forge pays generic with {C} for free; its coloured mana deals 1 damage', () => {
  const { g, a } = playing();
  const forge = put(g, a.id, 'Battlefield Forge');
  lands(g, a.id, 'Forest');
  assert.deepEqual([...sources(g, a.id)[forge].units[0]].sort(), ['C', 'R', 'W']);
  cast(g, a.id, 'Grizzly Bears');
  assert.equal(life(g, a), 20, '{1} paid with {C}');
  resolveAll(g);
  g.act(a.id, { type: 'tap', uid: forge, tapped: false });
  g.act(a.id, { type: 'move', uid: onField(g, 'Forest')[0], to: 'graveyard' });
  lands(g, a.id, 'Forest');
  cast(g, a.id, 'Raise the Alarm');
  assert.equal(life(g, a), 19, '{W} from the Forge hurts');
});

test('tapping a talisman by hand for a colour deals the damage; untapping it takes it back', () => {
  const { g, a } = playing();
  const tal = put(g, a.id, 'Talisman of Progress');
  g.act(a.id, { type: 'tap', uid: tal, mana: 'U' });
  assert.equal(life(g, a), 19);
  assert.equal(g.playerById(a.id).manaPool.U, 1);
  g.act(a.id, { type: 'tap', uid: tal });
  assert.equal(life(g, a), 20);
  g.act(a.id, { type: 'tap', uid: tal, mana: 'C' });
  assert.equal(life(g, a), 20, '{C} is painless');
});

test('cycling: pay, discard the card from your hand, draw a card', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Plains', 'Plains');
  const farm = toHand(g, a.id, 'Irrigated Farmland');
  const ab = abilities(g, a.id, farm);
  assert.equal(ab.length, 1);
  assert.equal(ab[0].ok, true);
  const n = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'activate', uid: farm, index: 0 });
  assert.ok(zone(g, a.id, 'graveyard').some((u) => obj(g, u).card === T.ref('Irrigated Farmland')), 'discarded');
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, n, 'one card out, one card in');
});

test('basic landcycling finds a basic land for your hand', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Plains');
  const ash = toHand(g, a.id, 'Ash Barrens');
  g.act(a.id, { type: 'activate', uid: ash, index: 0 });
  resolveAll(g);
  const c = choiceOf(g, a.id);
  assert.ok(c.options.every((o) => /^(Plains|Island|Swamp|Mountain|Forest)$/.test(o.label)));
  pick(g, a.id, 'Swamp');
  resolveAll(g);
  assert.equal(obj(g, zone(g, a.id, 'hand').at(-1)).card, T.ref('Swamp'));
});

test('Blasphemous Act costs {1} less per creature and deals 13 to each creature', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  put(g, a.id, 'Grizzly Bears'); put(g, a.id, 'Serra Angel');
  put(g, b.id, 'Grizzly Bears'); put(g, b.id, 'Serra Angel');
  const act = toHand(g, a.id, 'Blasphemous Act');
  T.throwsGame(() => cast(g, a.id, 'Blasphemous Act', { uid: act }), /mana/i);
  put(g, b.id, 'Grizzly Bears');
  cast(g, a.id, 'Blasphemous Act', { uid: act });
  resolveAll(g);
  assert.deepEqual([...onField(g, 'Grizzly Bears'), ...onField(g, 'Serra Angel')], []);
});

test('Chain Reaction deals damage equal to the number of creatures', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  put(g, a.id, 'Grizzly Bears'); put(g, b.id, 'Grizzly Bears'); put(g, b.id, 'Serra Angel');
  cast(g, a.id, 'Chain Reaction');
  resolveAll(g);
  assert.deepEqual(onField(g, 'Grizzly Bears'), [], '3 damage kills the Bears');
  assert.equal(onField(g, 'Serra Angel').length, 1, 'a 4/4 survives');
});

test("Chaos Warp shuffles a permanent into its owner's library and reveals the top card", () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  const tower = put(g, b.id, 'Reliquary Tower');
  const lib = zone(g, b.id, 'library').length;
  cast(g, a.id, 'Chaos Warp', { targets: [tower] });
  resolveAll(g);
  assert.equal(obj(g, tower), undefined, 'it left the battlefield');
  const after = zone(g, b.id, 'library').length;
  const entered = g.zones.battlefield.filter((u) => obj(g, u).controller === b.id && u !== tower).length > 0;
  assert.ok(after === lib + 1 || (after === lib && entered), 'into the library, or a revealed permanent entered');
});

test('Chromatic Lantern: your lands tap for any colour', () => {
  const { g, a, b } = playing();
  const forest = put(g, a.id, 'Forest');
  put(g, a.id, 'Chromatic Lantern');
  const units = sources(g, a.id)[forest].units.flat();
  for (const c of ['W', 'U', 'B', 'R', 'G']) assert.ok(units.includes(c), c);
  const theirs = put(g, b.id, 'Forest');
  assert.deepEqual(sources(g, b.id)[theirs].units, [['G']], "not an opponent's lands");
});

test('snarls enter untapped only when you can reveal one of their types', () => {
  const { g, a } = playing();
  for (const u of [...zone(g, a.id, 'hand')]) if (/Forest|Plains|Mountain/.test(g.card(obj(g, u).card).type)) g.act(a.id, { type: 'move', uid: u, to: 'graveyard' });
  assert.equal(obj(g, put(g, a.id, 'Fortified Village')).tapped, true);
  toHand(g, a.id, 'Plains');
  assert.equal(obj(g, put(g, a.id, 'Fortified Village')).tapped, false);
  assert.equal(obj(g, put(g, a.id, 'Furycalm Snarl')).tapped, false, 'the Plains works for it too');
});

test("Bojuka Bog enters tapped and exiles target player's graveyard", () => {
  const { g, a, b } = playing();
  for (const u of zone(g, b.id, 'hand').slice(0, 3)) g.act(b.id, { type: 'move', uid: u, to: 'graveyard' });
  assert.equal(zone(g, b.id, 'graveyard').length, 3);
  const bog = put(g, a.id, 'Bojuka Bog');
  assert.equal(obj(g, bog).tapped, true);
  resolveAll(g);
  T.choose(g, a.id, [b.id]);
  resolveAll(g);
  assert.equal(zone(g, b.id, 'graveyard').length, 0);
});

test('Solemn Simulacrum fetches a basic land tapped on entering and draws when it dies', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Solemn Simulacrum');
  resolveAll(g);
  pick(g, a.id, 'Island');
  resolveAll(g);
  assert.equal(obj(g, onField(g, 'Island').at(-1)).tapped, true);
  const n = zone(g, a.id, 'hand').length;
  lands(g, b.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  g.act(a.id, { type: 'move', uid: onField(g, 'Solemn Simulacrum')[0], to: 'graveyard' });
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, n + 1);
});

test("Wayfarer's Bauble and Nature's Lore put lands onto the battlefield", () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  const bauble = put(g, a.id, "Wayfarer's Bauble");
  g.act(a.id, { type: 'activate', uid: bauble, index: 0 });
  resolveAll(g);
  pick(g, a.id, 'Plains');
  resolveAll(g);
  assert.equal(obj(g, onField(g, 'Plains').at(-1)).tapped, true);
  g.act(a.id, { type: 'untapAll' });
  cast(g, a.id, "Nature's Lore");
  resolveAll(g);
  const c = choiceOf(g, a.id);
  assert.ok(c.options.every((o) => o.label === 'Forest'));
  pick(g, a.id, 'Forest');
  resolveAll(g);
  assert.equal(obj(g, onField(g, 'Forest').at(-1)).tapped, false);
});

test('Thought Vessel: no maximum hand size', () => {
  const { g, a } = playing();
  put(g, a.id, 'Thought Vessel');
  assert.equal(handLimit(g, a.id), Infinity);
});

// Filter mana: signets and filter lands turn one mana into two.
const F = table(Object.fromEntries(['Selesnya Signet', 'Sungrass Prairie', 'Rugged Prairie', 'Grizzly Bears', 'Serra Angel', 'Raise the Alarm'].map((n) => [n, 4]).concat([['Plains', 20], ['Mountain', 20], ['Forest', 20]])));

test('signets and filter lands are fully run', () => {
  for (const n of ['Selesnya Signet', 'Sungrass Prairie', 'Rugged Prairie']) assert.equal(scriptStatus(F.db.named(n)), 'full', n);
});

test('auto-pay uses a signet: a Mountain pays its {1}, it makes {G}{W}', () => {
  const { g, a } = F.playing();
  F.lands(g, a.id, 'Mountain');
  F.put(g, a.id, 'Selesnya Signet');
  const bears = F.toHand(g, a.id, 'Grizzly Bears');
  assert.ok(g.stateFor(a.id).mana.castable[bears]?.[0].ok, '{1}{G} from Mountain + Signet');
  F.cast(g, a.id, 'Grizzly Bears', { uid: bears });
  assert.equal(g.zones.stack.length, 1);
  assert.equal(F.obj(g, F.onField(g, 'Selesnya Signet')[0]).tapped, true);
  const p = g.playerById(a.id);
  assert.equal(p.manaPool.R + p.manaPool.G + p.manaPool.W, 0, 'Mountain paid the Signet; G and W paid {1}{G}');
});

test('a signet cannot pay its own activation', () => {
  const { g, a } = F.playing();
  F.put(g, a.id, 'Selesnya Signet');
  const bears = F.toHand(g, a.id, 'Grizzly Bears');
  assert.equal(g.stateFor(a.id).mana.castable[bears]?.[0].ok, false);
});

test('Sungrass Prairie turns a Forest into {G}{W}; Rugged Prairie makes {R}{R}, {R}{W} or {W}{W} for {R/W}', () => {
  const { g, a } = F.playing();
  F.lands(g, a.id, 'Forest');
  F.put(g, a.id, 'Sungrass Prairie');
  F.cast(g, a.id, 'Raise the Alarm'); // {1}{W}: Forest pays the Prairie's {1}; G and W pay
  F.resolveAll(g);
  assert.equal(F.tokens(g, 'Soldier').length, 2);
  const { g: g2, a: a2 } = F.playing();
  F.lands(g2, a2.id, 'Mountain', 'Mountain');
  F.put(g2, a2.id, 'Rugged Prairie');
  // Serra Angel {3}{W}{W}: one Mountain pays {R/W}, the Prairie makes {W}{W}; one Mountain left for {3}: not enough
  const angel = F.toHand(g2, a2.id, 'Serra Angel');
  assert.equal(g2.stateFor(a2.id).mana.castable[angel]?.[0].ok, false);
  F.lands(g2, a2.id, 'Mountain', 'Mountain');
  assert.equal(g2.stateFor(a2.id).mana.castable[angel]?.[0].ok, true, 'four Mountains and the Prairie: {3}{W}{W}');
});

test('tapping a signet by hand pays {1} from the pool; untapping refunds it', () => {
  const { g, a } = F.playing();
  const signet = F.put(g, a.id, 'Selesnya Signet');
  F.throwsGame(() => g.act(a.id, { type: 'tap', uid: signet }), /mana pool first/);
  g.act(a.id, { type: 'tap', uid: F.put(g, a.id, 'Mountain') });
  g.act(a.id, { type: 'tap', uid: signet });
  const pool = g.playerById(a.id).manaPool;
  assert.deepEqual([pool.R, pool.G, pool.W], [0, 1, 1]);
  g.act(a.id, { type: 'tap', uid: signet });
  assert.deepEqual([pool.R, pool.G, pool.W], [1, 0, 0]);
});
