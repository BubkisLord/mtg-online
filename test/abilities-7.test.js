// Activated abilities and static effects, seventh round (drafter-abilities.js, game/abilities.js, combat.js,
// mana.js): "can't be blocked except by …" statics (Midnight Pathlighter, Shifting Sliver, Skirk Shaman) and Sidar
// Kondo's "can't block"; riot for every nontoken creature (Rhythm of the Wild); counters on entering for each card in
// the graveyard (Diregraf Colossus); a creature or planeswalker as a sacrifice; "two other creatures"; cards exiled
// from your graveyard as a cost (Ongoing Investigation); "artifact or enchantment card" from your graveyard; one
// condition per draw (Roadside Reliquary); creatures with defender counted (Blight Pile, Overgrown Battlement,
// Axebane Guardian); X mana of one colour per enchantment (Sanctum Weaver).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { cantBlock } from '../server/game/combat.js';
import { manaAbilitiesOf } from '../server/game/mana.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Pathlighter Test', '{3}{U}', 'Creature — Faerie', "Flying\nCreatures you control can't be blocked except by legendary creatures.", '2/2', ['Flying']],
  ['Legend Test', '{1}{G}', 'Legendary Creature — Elf', '', '2/2'],
  ['Shaman Test', '{1}{R}', 'Creature — Goblin Shaman', "This creature can't be blocked except by artifact creatures and/or red creatures.", '2/2'],
  ['Red Test', '{R}', 'Creature — Goblin', '', '1/1'],
  ['Kondo Test', '{2}{G}{W}', 'Legendary Creature — Human Warrior', "Trample\nCreatures your opponents control without flying or reach can't block creatures with power 2 or less.", '5/5', ['Trample']],
  ['Rhythm Test', '{1}{R}{G}', 'Enchantment', 'Nontoken creatures you control have riot.'],
  ['Colossus Test', '{5}{B}', 'Creature — Zombie Giant', 'This creature enters with a +1/+1 counter on it for each Zombie card in your graveyard.', '2/2'],
  ['Zombie Test', '{B}', 'Creature — Zombie', '', '2/2'],
  ['Reaper Test', '{2}{B}', 'Creature — Zombie Knight', '{1}{B}, Sacrifice a creature or planeswalker: You gain 1 life and draw a card.', '3/2'],
  ['Eater Test', '{5}{B}{B}', 'Creature — Demon', '{B}, Sacrifice two other creatures: Destroy target creature.', '6/6'],
  ['Investigation Test', '{G}', 'Enchantment', '{1}{G}, Exile a creature card from your graveyard: Investigate. You gain 2 life.'],
  ['Hanna Test', '{1}{W}{U}', 'Legendary Creature — Human Artificer', '{1}{W}{U}, {T}: Return target artifact or enchantment card from your graveyard to your hand.', '1/2'],
  ['Reliquary Test', '{2}', 'Artifact', '{2}, {T}, Sacrifice this artifact: Draw a card if you control an artifact. Draw a card if you control an enchantment.'],
  ['Wall Test', '{2}{G}', 'Creature — Plant Wall', 'Defender\n{T}: Add {G} for each creature you control with defender.', '0/4', ['Defender']],
  ['Axebane Test', '{2}{G}', 'Creature — Human Druid', 'Defender\n{T}: Add X mana in any combination of colors, where X is the number of creatures you control with defender.', '0/3', ['Defender']],
  ['Weaver Test', '{1}{G}', 'Enchantment Creature — Dryad', '{T}: Add X mana of any one color, where X is the number of enchantments you control.', '0/2'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Zombie Test', 6], ['Grizzly Bears', 6], ['Forest', 12], ['Island', 8], ['Plains', 8], ['Swamp', 12], ['Mountain', 8]]), db);
const { playing, obj, lands, put, toHand, zone, abilities, life, choiceOf } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const ab = (g, pid, uid, re) => abilities(g, pid, uid)?.find((x) => re.test(x.text));
const activate = (g, pid, uid, re, extra = {}) => g.act(pid, { type: 'activate', uid, index: ab(g, pid, uid, re).index, ...extra });
const on = (g, u) => g.zones.battlefield.includes(u);
const blocks = (g, blocker, atk) => !cantBlock(g, obj(g, blocker), obj(g, atk));

test('every card here plays fully', () => {
  for (const [name, , , text] of EXTRA) if (text) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('blocking rules from statics', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, a.id, 'Grizzly Bears');
  const theirBears = put(g, b.id, 'Grizzly Bears');
  const legend = put(g, b.id, 'Legend Test');
  assert.ok(blocks(g, theirBears, bears));
  put(g, a.id, 'Pathlighter Test');
  assert.ok(!blocks(g, theirBears, bears), 'only legendary creatures block');
  assert.ok(blocks(g, legend, bears));
  const { g: g1, a: a1, b: b1 } = playing(2);
  const shaman = put(g1, a1.id, 'Shaman Test');
  const red = put(g1, b1.id, 'Red Test');
  const green = put(g1, b1.id, 'Legend Test');
  assert.ok(blocks(g1, red, shaman) && !blocks(g1, green, shaman), 'red yes, green no');
  const { g: g2, a: a2, b: b2 } = playing(2);
  const small = put(g2, a2.id, 'Grizzly Bears');
  const big = put(g2, a2.id, 'Kondo Test');
  const def = put(g2, b2.id, 'Grizzly Bears');
  assert.ok(!blocks(g2, def, small), 'power 2 or less');
  assert.ok(blocks(g2, def, big));
});

test('Rhythm of the Wild asks riot\'s choice for a nontoken creature; Diregraf Colossus counts Zombie cards', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Rhythm Test');
  lands(g, a.id, 'Forest', 'Forest');
  const u = toHand(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'cast', uid: u });
  resolve(g);
  const c = choiceOf(g, a.id);
  assert.ok(c, 'riot asks');
  g.act(a.id, { type: 'choose', id: c.id, values: [c.options.find((o) => /counter/i.test(o.label))?.value ?? c.options[0].value] });
  resolve(g);
  const bears = g.zones.battlefield.find((x) => g.cardName(obj(g, x)) === 'Grizzly Bears');
  assert.equal(obj(g, bears).counters?.['+1/+1'], 1);
  for (let i = 0; i < 3; i++) { const z = toHand(g, a.id, 'Zombie Test'); g.act(a.id, { type: 'move', uid: z, to: 'graveyard' }); }
  const col = put(g, a.id, 'Colossus Test');
  const ch = choiceOf(g, a.id);
  if (ch) { g.act(a.id, { type: 'choose', id: ch.id, values: [ch.options.find((o) => /counter/i.test(o.label))?.value ?? ch.options[0].value] }); resolve(g); }
  assert.ok(obj(g, col).counters?.['+1/+1'] >= 3);
});

test('sacrifice costs: a creature or planeswalker; two other creatures', () => {
  const { g, a, b } = playing(2);
  const rp = put(g, a.id, 'Reaper Test');
  const fodder = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Swamp', 'Swamp');
  const h = zone(g, a.id, 'hand').length;
  activate(g, a.id, rp, /draw a card/, { sacrifice: fodder });
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, h + 1);
  const eat = put(g, a.id, 'Eater Test');
  const one = put(g, a.id, 'Grizzly Bears');
  const target = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Swamp');
  const ok = ab(g, a.id, eat, /Destroy target/);
  assert.ok(ok);
  activate(g, a.id, eat, /Destroy target/, { targets: [target], sacrifice: [one, rp] });
  resolve(g);
  assert.ok(!on(g, target) && !on(g, one) && !on(g, rp) && on(g, eat));
});

test('exiling a creature card from your graveyard pays; Hanna returns an artifact; Reliquary draws per condition', () => {
  const { g, a } = playing(2);
  const inv = put(g, a.id, 'Investigation Test');
  lands(g, a.id, 'Forest', 'Forest');
  assert.equal(ab(g, a.id, inv, /Investigate/).ok, false, 'no creature card in the graveyard');
  const z = toHand(g, a.id, 'Zombie Test');
  g.act(a.id, { type: 'move', uid: z, to: 'graveyard' });
  const before = life(g, a);
  activate(g, a.id, inv, /Investigate/);
  resolve(g);
  assert.equal(life(g, a), before + 2);
  assert.equal(zone(g, a.id, 'graveyard').filter((u) => g.cardName(obj(g, u)) === 'Zombie Test').length, 0);
  assert.ok(g.zones.battlefield.some((u) => obj(g, u).token?.name === 'Clue'));
  const rel = toHand(g, a.id, 'Reliquary Test');
  g.act(a.id, { type: 'move', uid: rel, to: 'graveyard' });
  const card = zone(g, a.id, 'graveyard').find((u) => g.cardName(obj(g, u)) === 'Reliquary Test');
  const hanna = put(g, a.id, 'Hanna Test');
  lands(g, a.id, 'Plains', 'Island', 'Forest');
  activate(g, a.id, hanna, /Return target/, { targets: [card] });
  resolve(g);
  assert.ok(zone(g, a.id, 'hand').some((u) => g.cardName(obj(g, u)) === 'Reliquary Test'));
  const r2 = put(g, a.id, 'Reliquary Test');
  lands(g, a.id, 'Forest', 'Forest');
  const h = zone(g, a.id, 'hand').length;
  activate(g, a.id, r2, /Draw a card/);
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, h + 2, 'an enchantment (Investigation) and an artifact (the Clue)');
});

test('mana counted from defenders and enchantments', () => {
  const { g, a } = playing(2);
  const w = put(g, a.id, 'Wall Test');
  const ax = put(g, a.id, 'Axebane Test');
  assert.deepEqual(manaAbilitiesOf(g, obj(g, w)).map((m) => m.choices), [[['G', 'G']]]);
  const combos = manaAbilitiesOf(g, obj(g, ax))[0].choices;
  assert.equal(combos.length, 15, 'two mana in any combination');
  const wv = put(g, a.id, 'Weaver Test');
  put(g, a.id, 'Rhythm Test');
  assert.deepEqual(manaAbilitiesOf(g, obj(g, wv))[0].choices.map((c) => c.length), [2, 2, 2, 2, 2]);
  void characteristics;
});
