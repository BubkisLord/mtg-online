// The newest precons' cards, first part (cards/scripts-loaded.js, 31 Dec 2026), each with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadedTable, real } from './loaded-table.js';
import { LOADED_SCRIPTS } from '../server/cards/scripts-loaded.js';
import { LOADED2_SCRIPTS } from '../server/cards/scripts-loaded2.js';
import { seedRandom } from '../server/game/util.js';
import { manaAbilitiesOf } from '../server/game/mana.js';

const MINE = Object.keys(LOADED_SCRIPTS).slice(0, Object.keys(LOADED_SCRIPTS).indexOf(Object.keys(LOADED2_SCRIPTS)[0]));
const { start, use, idx, life, toks, field, kill, names, step, nextTurn, stops, act, energy, grave, pt, minus, hand, has, alive, face, exiled, stack, put, yes, myTurn, emptyHand, says } = loadedTable(MINE, [
  ['Pup', '{R}', 'Creature — Dog', 'Whenever this creature attacks, you gain 1 life.', '1/1'], ['Sliver A', '{2}{R}', 'Creature — Sliver', '', '2/2'], ['Sage', '{1}{U}', 'Creature — Wizard', 'When this creature enters, you gain 2 life.', '1/1'],
  ['Cat', '{1}{W}', 'Creature — Cat', 'Lifelink', '2/2', ['Lifelink']], ['Nut', '{G}', 'Sorcery', 'Create a 1/1 green Squirrel creature token.'],
]);
const later = (x, p) => { yes(x); myTurn(x, p); };
const drew = (x, p) => x.g.turn.drawn?.[p.id] || 0;
const uidOf = (x, p, n) => x.mine(p, 'hand').find((u) => x.g.cardName(x.o(u)) === n) || x.toHand(x.g, p.id, n);

test('Firebender Ascension: each attack trigger adds a quest counter; with four it may be copied', () => {
  const x = start(['Firebender Ascension']), { a, b } = x;
  const f = x.on(a, 'Firebender Ascension'), pup = x.on(a, 'Pup');
  assert.equal(toks(x, 'Soldier').length, 1);
  x.o(f).counters.quest = 2;
  x.attack(a, [pup], b);
  assert.equal(x.o(f).counters.quest, 3); assert.equal(life(x, a), 21, 'too few counters to copy');
  later(x, a);
  x.attack(a, [pup], b); x.say('yes');
  assert.equal(x.o(f).counters.quest, 4); assert.equal(life(x, a), 23, 'its trigger, and the copy');
});

test("Berserker's Frenzy: the better of two d20; chosen creatures must block, or you choose the blocks", () => {
  for (const want of ['low', 'high']) {
    for (let seed = 1; ; seed++) {
      const x = start(["Berserker's Frenzy"]), { a, b, g } = x, big = x.on(a, 'Giant'), bear = x.on(b, 'Bear'), wall = x.on(b, 'Wall');
      seedRandom(seed); x.play(a, "Berserker's Frenzy");
      const n = g.lastRoll.result;
      if ((n < 15) !== (want === 'low')) continue;
      if (want === 'low') { x.say(bear); x.attack(a, [big], b); step(x, 'blockers'); stops(x, () => act(x, b, { type: 'declareBlockers' }), /Bear must block/); act(x, b, { type: 'block', uid: bear, attacker: big }); act(x, b, { type: 'declareBlockers' }); assert.ok(x.o(big).blocked); } else {
        x.attack(a, [big], b); for (let i = 0; i < 2; i++) x.say(g.choices[0].prompt.includes('Bear') ? big : 'none');
        x.hit(); assert.ok(!alive(x, bear) && alive(x, wall)); assert.equal(life(x, b), 20);
      }
      break;
    }
  }
});

test('Aegar: excess damage from a Giant, Wizard or spell of yours draws a card', () => {
  const x = start(['Aegar, the Freezing Flame']), { a, b } = x;
  x.on(a, 'Aegar, the Freezing Flame');
  const bear = x.on(b, 'Bear'), mage = x.on(b, 'Mage'), wall = x.on(b, 'Wall'), mine = x.on(a, 'Bear');
  x.play(a, 'Bolt', { targets: [bear] }); const h = drew(x, a); assert.equal(h, 1, '3 damage to a 2/2');
  x.play(a, 'Bolt', { targets: [wall] }); assert.equal(drew(x, a), h, 'no excess');
  x.play(a, 'Bolt', { targets: [mine] }); assert.equal(drew(x, a), h, 'your own creature');
  x.play(a, 'Bolt', { targets: [mage] }); assert.equal(drew(x, a), h + 1);
  const big = x.on(a, 'Giant'), other = x.on(b, 'Elf Mite');
  x.fight(a, [big], b, [[other, big]]); assert.equal(drew(x, a), h + 2, 'a Giant in combat');
});

test("Zinnia: grows with base-power-1 creatures and gives creature spells offspring {2}", () => {
  const x = start(["Zinnia, Valley's Voice"]), { a } = x, z = x.on(a, "Zinnia, Valley's Voice");
  x.on(a, 'Elf Mite'); x.on(a, 'Bear');
  assert.equal(pt(x, z), '2/3');
  x.play(a, 'Sage', { kicked: 1 });
  assert.equal(toks(x, 'Sage').length, 1); assert.equal(life(x, a), 24, 'both entered'); assert.equal(pt(x, z), '4/3');
  x.play(a, 'Sage'); assert.equal(toks(x, 'Sage').length, 1, 'not paid');
});

test('Hazel: tokens tapped for mana, and a copied token each end step (two of a Squirrel)', () => {
  const x = start(['Hazel of the Rootbloom']), { a, g } = x, h = x.on(a, 'Hazel of the Rootbloom');
  x.play(a, 'Squad'); x.play(a, 'Nut');
  use(x, a, h, /Add X mana/);
  x.say(...toks(x, 'Soldier').map((o) => o.uid)); x.say('G'); x.say('U');
  assert.equal(life(x, a), 18); assert.deepEqual([g.playerById(a.id).manaPool.G, g.playerById(a.id).manaPool.U], [1, 1]);
  step(x, 'end'); x.say(toks(x, 'Squirrel')[0].uid);
  assert.equal(toks(x, 'Squirrel').length, 3);
});

test('New Blood: a Vampire tapped to cast it; the creature is yours and a Vampire', () => {
  const x = start(['New Blood']), { a, b } = x, zed = x.on(b, 'Zed');
  stops(x, () => put(x, a, 'New Blood', { targets: [zed] }), /Vampire/);
  const v = x.on(a, 'Vamp');
  x.play(a, 'New Blood', { targets: [zed] }); yes(x);
  assert.ok(x.o(v).tapped); assert.equal(x.o(zed).controller, a.id); assert.match(x.ch(zed).type, /— Vampire$/);
});

test('Sliver Gravemother: no legend rule for Slivers; Slivers in the graveyard have encore', () => {
  const x = start(['Sliver Gravemother']), { a } = x;
  x.on(a, 'Sliver Gravemother'); x.on(a, 'Sliver Gravemother');
  assert.equal(field(x, a, 'Sliver Gravemother').length, 2);
  const [s] = grave(x, a, 'Sliver A'), [bear] = grave(x, a, 'Bear');
  assert.equal(idx(x, bear, /Encore/i), -1);
  use(x, a, s, /Encore/i); assert.equal(toks(x, 'Sliver A').length, 1); assert.ok(exiled(x, 'Sliver A'));
});

test('Hashaton: a discarded creature card may come back as a tapped 4/4 black Zombie', () => {
  const x = start(["Hashaton, Scarab's Fist"]), { a } = x;
  x.on(a, "Hashaton, Scarab's Fist"); emptyHand(x, a); uidOf(x, a, 'Cat');
  x.play(a, 'Oops'); yes(x, (c) => [c.options[0].value]);
  const [t] = toks(x, 'Cat'); assert.ok(t.tapped); assert.equal(pt(x, t.uid), '4/4'); assert.match(x.ch(t.uid).type, /Zombie/); assert.deepEqual([...x.ch(t.uid).colors], ['B']); assert.ok(has(x, t.uid, 'lifelink'));
});

test('On Wings of Gold: Zombies and tokens fly with +1/+1; cards leaving the graveyard make Zombies', () => {
  const x = start(['On Wings of Gold', 'Unholy Grotto']), { a } = x, zed = x.on(a, 'Zed'), bear = x.on(a, 'Bear');
  const [z2] = grave(x, a, 'Zed'), gr = x.on(a, 'Unholy Grotto');
  x.on(a, 'On Wings of Gold');
  assert.equal(pt(x, zed), '3/3'); assert.ok(has(x, zed, 'flying')); assert.equal(pt(x, bear), '2/2');
  use(x, a, gr, /Put target Zombie/, { targets: [z2] });
  assert.equal(names(x, a, 'library')[0], 'Zed'); assert.equal(toks(x, 'Zombie').length, 1); assert.equal(pt(x, toks(x, 'Zombie')[0].uid), '2/2');
});

test('Priest of the Crossing: counters for the creatures that died under your control', () => {
  const x = start(['Priest of the Crossing']), { a, b } = x, p = x.on(a, 'Priest of the Crossing'), bear = x.on(a, 'Bear');
  kill(x, a, x.on(a, 'Zed')); kill(x, a, x.on(a, 'Vamp')); kill(x, b, x.on(b, 'Bear'));
  step(x, 'end'); assert.equal(x.plus(p), 2); assert.equal(x.plus(bear), 2);
});

test('Wizened Mentor: an opponent activating an ability makes one Zombie a turn', () => {
  const x = start(['Wizened Mentor']), { a, b } = x; x.on(a, 'Wizened Mentor');
  const p = x.on(b, 'Pinger'), q = x.on(b, 'Pinger'), mine = x.on(a, 'Pinger');
  use(x, a, mine, /Draw/); assert.equal(toks(x, 'Zombie').length, 0);
  use(x, b, p, /Draw/); use(x, b, q, /Draw/); assert.equal(toks(x, 'Zombie').length, 1);
});

test('Prophet of the Scarab: the greater of Zombies in play and in the graveyard', () => {
  const x = start(['Prophet of the Scarab']), { a } = x; grave(x, a, 'Zed', 'Zed', 'Zed');
  const h = hand(x, a); x.on(a, 'Prophet of the Scarab'); assert.equal(hand(x, a), h + 3);
});

test('Rhet-Tomb Mystic: creature cards in hand have cycling {1}{U}', () => {
  const x = start(['Rhet-Tomb Mystic']), { a } = x, bear = uidOf(x, a, 'Bear'), bolt = uidOf(x, a, 'Bolt');
  assert.equal(idx(x, bear, /Cycling/i), -1); x.on(a, 'Rhet-Tomb Mystic');
  assert.equal(idx(x, bolt, /Cycling/i), -1);
  const h = hand(x, a); use(x, a, bear, /Cycling/i); assert.equal(hand(x, a), h); assert.ok(names(x, a, 'graveyard').includes('Bear'));
});

test('Lost Monarch of Ifnir: Zombies have afflict 3; a Zombie hitting someone digs up a creature', () => {
  const x = start(['Lost Monarch of Ifnir']), { a, b } = x; x.on(a, 'Lost Monarch of Ifnir');
  const z = x.on(a, 'Zed'), z2 = x.on(a, 'Zed'), wall = x.on(b, 'Wall'); grave(x, a, 'Giant');
  x.fight(a, [z, z2], b, [[wall, z]]);
  assert.equal(life(x, b), 15, 'afflict 3 for the block, 2 from the other');
  step(x, 'main2'); yes(x, (c) => [c.options.find((o) => o.label === 'Giant')?.value ?? 'yes']);
  assert.ok(names(x, a, 'hand').includes('Giant'));
});

test('Commence the Endgame: draw two, then a Zombie Army as big as your hand', () => {
  const x = start(['Commence the Endgame']), { a } = x; emptyHand(x, a); uidOf(x, a, 'Bear');
  x.play(a, 'Commence the Endgame'); const [army] = x.g.zones.battlefield.map((u) => x.o(u)).filter((o) => o.token);
  assert.equal(hand(x, a), 3); assert.equal(x.plus(army.uid), 3);
});

test('the God-Eternals go third from the top when they die or are exiled', () => {
  const x = start(['God-Eternal Oketra', 'God-Eternal Bontu', 'God-Eternal Rhonas']), { a } = x;
  const rock = x.on(a, 'Rock'), bear = x.on(a, 'Bear'), h = hand(x, a), bontu = x.on(a, 'God-Eternal Bontu');
  x.say(rock, bear); assert.equal(hand(x, a), h + 2);
  kill(x, a, bontu); x.say('yes'); assert.equal(names(x, a, 'library')[2], 'God-Eternal Bontu');
  const o = x.on(a, 'God-Eternal Oketra'); act(x, a, { type: 'move', uid: o, to: 'exile' }); x.say('yes'); assert.equal(names(x, a, 'library')[2], 'God-Eternal Oketra');
  const r = x.on(a, 'God-Eternal Rhonas'); kill(x, a, r); x.say('no'); assert.equal(names(x, a, 'graveyard').at(-1), 'God-Eternal Rhonas');
});

test('Vizier of Many Faces: a copy, and embalmed a white Zombie copy', () => {
  const x = start(['Vizier of Many Faces'], { lands: 12 }), { a } = x, cat = x.on(a, 'Cat');
  x.play(a, 'Vizier of Many Faces', { copy: cat }); assert.equal(field(x, a, 'Cat').length, 2);
  const [v] = grave(x, a, 'Vizier of Many Faces'); use(x, a, v, /Embalm/i); x.say(cat);
  const [t] = toks(x, 'Cat'); assert.match(x.ch(t.uid).type, /Zombie/); assert.deepEqual([...x.ch(t.uid).colors], ['W']);
});

test("Rot Hulk, God-Pharaoh's Gift and Gate to the Afterlife", () => {
  const x = start(['Rot Hulk', "God-Pharaoh's Gift", 'Gate to the Afterlife'], { n: 3 }), { a } = x;
  const zs = grave(x, a, 'Zed', 'Zed', 'Zed'); x.on(a, 'Rot Hulk'); x.say(zs[0], zs[1]); assert.equal(field(x, a, 'Zed').length, 2);
  const gate = x.on(a, 'Gate to the Afterlife');
  kill(x, a, field(x, a, 'Zed')[0]); x.say('no'); assert.equal(life(x, a), 21 + (x.g.mode?.life ?? 20) - 20);
  grave(x, a, 'Bear', 'Bear', 'Giant');
  stops(x, () => use(x, a, gate, /Search your/), /six or more/);
  grave(x, a, 'Cat'); use(x, a, gate, /Search your/); yes(x);
  assert.equal(field(x, a, "God-Pharaoh's Gift").length, 1);
  step(x, 'beginCombat'); x.say('Cat'); const [t] = toks(x, 'Cat'); assert.equal(pt(x, t.uid), '4/4'); assert.ok(has(x, t.uid, 'haste'));
});

test('Saheeli and Pia: energy for a 5/5 artifact copy, and for a Vehicle as big as what you pay', () => {
  const x = start(['Saheeli, Radiant Creator', 'Pia Nalaar, Chief Mechanic']), { a } = x;
  x.on(a, 'Saheeli, Radiant Creator'); energy(x, a, 3); const cat = x.on(a, 'Cat');
  step(x, 'beginCombat'); x.say('pay'); x.say(cat);
  const [t] = toks(x, 'Cat'); assert.equal(pt(x, t.uid), '5/5'); assert.match(x.ch(t.uid).type, /Artifact/); assert.ok(has(x, t.uid, 'haste')); assert.equal(energy(x, a), 0);
  x.on(a, 'Pia Nalaar, Chief Mechanic'); energy(x, a, 5); step(x, 'end'); yes(x, (c) => [c.options.find((o) => /4/.test(o.label))?.value ?? c.options[0].value]);
  const [v] = toks(x, 'Nalaar Aetherjet'); assert.equal(pt(x, v.uid), '4/4'); assert.ok(idx(x, v.uid, /Crew/i) >= 0); assert.equal(energy(x, a), 1); assert.equal(toks(x, 'Cat').length, 0, 'sacrificed');
});

test('Territorial Aetherkite, Rampaging Aetherhood and Lightning Runner spend energy', () => {
  const x = start(['Territorial Aetherkite', 'Rampaging Aetherhood', 'Lightning Runner']), { a, b } = x, bear = x.on(b, 'Bear'), wall = x.on(b, 'Wall');
  const k = x.on(a, 'Territorial Aetherkite'); x.say('Pay 2 energy'); assert.ok(!alive(x, bear) && alive(x, wall) && !x.o(k).damage);
  const r = x.on(a, 'Lightning Runner'); energy(x, a, 6); x.attack(a, [r], b); x.say('pay'); assert.ok(!x.o(r).tapped); assert.equal(energy(x, a), 0);
  x.on(a, 'Rampaging Aetherhood'); do { nextTurn(x); } while (x.g.turn.active !== a.id); step(x, 'upkeep'); x.say('Pay 3 energy');
  assert.equal(x.plus(field(x, a, 'Rampaging Aetherhood')[0]), 3); assert.equal(energy(x, a), 1);
});

test('Nissa: permanent spells for eight energy', () => {
  const x = start(['Nissa, Worldsoul Speaker']), { a } = x; x.on(a, 'Nissa, Worldsoul Speaker'); energy(x, a, 9);
  x.play(a, 'Giant', { alt: 'energy' }); assert.equal(energy(x, a), 1); assert.equal(field(x, a, 'Giant').length, 1);
  assert.equal(x.g.zones.battlefield.filter((u) => x.o(u).tapped).length, 0);
  stops(x, () => put(x, a, 'Bear', { alt: 'energy' }), /energy/);
  x.on(a, 'Isle'); assert.equal(energy(x, a), 3, 'landfall');
});

test('Aetherflux Conduit, Aetheric Amplifier and Aetherworks Marvel', () => {
  const x = start(['Aetherflux Conduit', 'Aetheric Amplifier', 'Aetherworks Marvel'], { lands: 14 }), { a } = x, c = x.on(a, 'Aetherflux Conduit');
  x.play(a, 'Giant'); assert.equal(energy(x, a), 5);
  const amp = x.on(a, 'Aetheric Amplifier'), g = field(x, a, 'Giant')[0]; x.o(g).counters['+1/+1'] = 2;
  use(x, a, amp, /on target permanent/, { targets: [g] }); assert.equal(x.plus(g), 4); later(x, a); energy(x, a, 5);
  use(x, a, amp, /counter you have/); assert.equal(energy(x, a), 10);
  const m = x.on(a, 'Aetherworks Marvel'); kill(x, a, x.on(a, 'Rock')); assert.equal(energy(x, a), 11);
  stack(x, a, 'Bear', 'Bolt', 'Rune', 'Cat', 'Zed', 'Study'); use(x, a, m, /top six/); x.say(x.g.choices[0].options.find((o) => /Rune/.test(o.label)).value);
  assert.equal(field(x, a, 'Rune').length, 1); assert.equal(energy(x, a), 5); assert.ok(!exiled(x, 'Bear') && names(x, a, 'library').slice(-5).includes('Bear'));
  energy(x, a, 50); emptyHand(x, a); use(x, a, c, /Draw seven/); assert.equal(hand(x, a), 7);
});

test('energy creatures and spells: Whale, Basker, Confiscation Coup, Battlewagon, Era, Peema, Refiner, One with the Machine', () => {
  const x = start(['Aethertide Whale', 'Aetherwind Basker', 'Confiscation Coup', 'Bespoke Battlewagon', 'Era of Innovation', 'Peema Aether-Seer', 'Rogue Refiner', 'One with the Machine'], { lands: 14 }), { a, b } = x;
  const w = x.on(a, 'Aethertide Whale'); assert.equal(energy(x, a), 6); use(x, a, w, /Return/); assert.equal(energy(x, a), 2);
  const bk = x.on(a, 'Aetherwind Basker'); assert.equal(energy(x, a), 3); use(x, a, bk, /\+1\/\+1/); assert.equal(pt(x, bk), '8/8');
  const r = x.on(b, 'Rock'), g = x.on(b, 'Giant'); energy(x, a, 1); x.play(a, 'Confiscation Coup', { targets: [g] }); x.say('yes'); assert.equal(x.o(g).controller, a.id); assert.equal(energy(x, a), 0);
  const bw = x.on(a, 'Bespoke Battlewagon'); energy(x, a, 4); use(x, a, bw, /artifact creature/); assert.ok(x.ch(bw).creature);
  const era = x.on(a, 'Era of Innovation'); x.on(a, 'Golem'); x.say('pay'); assert.equal(energy(x, a), 2); energy(x, a, 6); let h = hand(x, a); use(x, a, era, /Draw three/); assert.equal(hand(x, a), h + 3); assert.ok(!alive(x, era));
  const p = x.on(a, 'Peema Aether-Seer'); assert.equal(energy(x, a), 8); const bear = x.on(b, 'Bear'); use(x, a, p, /blocks this turn/, { targets: [bear] }); assert.equal(energy(x, a), 5);
  h = hand(x, a); x.on(a, 'Rogue Refiner'); assert.equal(energy(x, a), 7); assert.equal(hand(x, a), h + 1);
  h = hand(x, a); x.play(a, 'One with the Machine'); assert.equal(hand(x, a), h + 4, 'the Battlewagon costs four');
  x.o(g).summoningSick = false; x.attack(a, [g], b); step(x, 'blockers'); stops(x, () => act(x, b, { type: 'declareBlockers' }), /must block/); assert.ok(r);
});

test('Polluted Cistern // Dim Oubliette: milled cards drain by their types; the other door digs up a creature', () => {
  const x = start(['Polluted Cistern']), { a, b } = x;
  x.play(a, 'Polluted Cistern // Dim Oubliette', { face: 0 }); const r = field(x, a, 'Polluted Cistern')[0] || x.g.zones.battlefield.at(-1);
  stack(x, a, 'Bear', 'Golem', 'Bolt'); use(x, a, r, /Unlock Dim Oubliette/); yes(x);
  assert.equal(life(x, b), 17, 'creature, artifact, instant'); assert.equal(x.g.zones.battlefield.filter((u) => ['Bear', 'Golem'].includes(x.ch(u).name)).length, 1);
});

test('each of them is in a test above', () => { assert.equal(real(MINE).length, MINE.length); assert.ok(says && manaAbilitiesOf && face && minus); });
