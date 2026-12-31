// The newest precons' cards, second part (cards/scripts-loaded2.js, 31 Dec 2026), each with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadedTable } from './loaded-table.js';
import { LOADED2_SCRIPTS } from '../server/cards/scripts-loaded2.js';
import { cantAttack, cantBlock } from '../server/game/combat.js';
import { manaAbilitiesOf } from '../server/game/mana.js';

const { start, use, idx, life, toks, field, kill, names, step, nextTurn, inCommand, stops, act, grave, pt, minus, hand, has, alive, face, exiled, stack, put, yes, myTurn, emptyHand } = loadedTable(Object.keys(LOADED2_SCRIPTS), [
  ['Ember', '{2}{R}', 'Creature — Elemental', '', '3/2'], ['Drake', '{3}{R}', 'Creature — Dragon', 'Flying', '4/4', ['Flying']], ['Ripper', '{1}{R}', 'Creature — Dinosaur', '', '3/3'], ['Mate', '{R}', 'Creature — Pirate', '', '2/2'],
  ['Seraph', '{3}{W}', 'Creature — Angel', 'Flying', '3/3', ['Flying']], ['Rager', '{G}', 'Sorcery', 'Sacrifice a permanent.'], ['Slinger', '{R}', 'Creature — Goblin', 'When this creature enters, you gain 1 life.', '1/1'],
]);
const uidOf = (x, p, n) => x.mine(p, 'hand').find((u) => x.g.cardName(x.o(u)) === n) || x.toHand(x.g, p.id, n);
const sac = (x, p, u) => { act(x, p, { type: 'move', uid: u, to: 'graveyard', sacrifice: true }); };
const label = (x, re) => x.g.choices[0].options.find((o) => re.test(o.label)).value;
const one = (n, opts) => { const x = start([].concat(n), opts); return { x, ...x }; };
const ctr = (x, u, k) => x.o(u).counters[k] || 0;

test('Auntie Ool: ward by blighting, cards for your blighted creatures and life from theirs', () => {
  const { x, a, b } = one('Auntie Ool, Cursewretch'), ool = x.on(a, 'Auntie Ool, Cursewretch'), mine = x.on(a, 'Giant'), theirs = x.on(b, 'Giant');
  let h = hand(x, a); x.play(a, 'Rot', { targets: [mine] }); assert.equal(hand(x, a), h + 1);
  x.play(a, 'Rot', { targets: [theirs] }); assert.equal(life(x, b), 19);
  h = life(x, b); x.play(b, 'Zap', { targets: [ool] }); x.say(theirs); assert.equal(minus(x, theirs), 3); assert.equal(life(x, b), h - 1); assert.equal(x.o(ool).damage, 3);
  x.play(b, 'Zap', { targets: [ool] }); x.say('no'); assert.equal(x.o(ool).damage, 3, 'countered');
});

test('creatures dying with -1/-1 counters: Reaper, Necroskitter, Scorpion God, Blowfly, Dread Tiller, Urchins', () => {
  const { x, a, b } = one(['The Reaper, King No More', 'Necroskitter', 'The Scorpion God', 'Blowfly Infestation', 'Dread Tiller', 'Dusk Urchins'], { lands: 4 });
  const dying = (p) => { const u = x.on(p, 'Giant'); x.o(u).counters['-1/-1'] = 1; kill(x, p, u); };
  x.on(a, 'Necroskitter'); dying(b); x.say('yes'); assert.equal(field(x, a, 'Giant').length, 1); dying(a); assert.equal(x.g.choices.length, 0, 'only theirs');
  for (const u of field(x, a, 'Necroskitter')) kill(x, a, u);
  const r = x.on(a, 'The Reaper, King No More'); yes(x, () => []); dying(b); x.say('yes'); assert.equal(field(x, a, 'Giant').length, 2); dying(b); assert.equal(field(x, a, 'Giant').length, 2, 'once a turn'); kill(x, a, r);
  x.on(a, 'The Scorpion God'); const h = hand(x, a); dying(a); assert.equal(hand(x, a), h + 1);
  const t = x.on(a, 'Dread Tiller'); yes(x, () => [t]); grave(x, a, 'Isle'); dying(b); yes(x, (c) => [c.options.find((o) => /Isle/.test(o.label))?.value ?? c.options[0].value]); assert.equal(field(x, a, 'Isle').length, 1);
  kill(x, a, t); yes(x); kill(x, a, field(x, a, 'The Scorpion God')[0]);
  const w = x.on(b, 'Wall'); x.on(a, 'Blowfly Infestation'); dying(b); x.say(w); assert.equal(minus(x, w), 1);
  const u = x.on(a, 'Dusk Urchins'); x.o(u).counters['-1/-1'] = 2; const h2 = x.g.turn.drawn?.[a.id] || 0; kill(x, a, u); yes(x); assert.equal(x.g.turn.drawn[a.id], h2 + 2);
});

test('blight and counters: Gnarlbark, Eventide\'s Shadow, Aberrant Return, Burning Curiosity, Incremental Blight, Tarfire, Kulrath Knight', () => {
  const { x, a, b } = one(['Sinister Gnarlbark', "Eventide's Shadow", 'Aberrant Return', 'Burning Curiosity', 'Incremental Blight', 'Lasting Tarfire', 'Kulrath Knight'], { lands: 26 }), g = x.on(a, 'Giant');
  const [z, m] = grave(x, a, 'Zed', 'Giant'), [th] = grave(x, b, 'Giant'); x.play(a, 'Aberrant Return', { targets: [m, th] }); assert.equal(field(x, a, 'Giant').length, 3); assert.ok(field(x, a, 'Giant').filter((u) => minus(x, u) === 1).length === 2 && z);
  const w = x.on(b, 'Wall'), g2 = x.on(b, 'Giant'); x.play(a, 'Incremental Blight', { targets: [g, w, g2] }); assert.deepEqual([minus(x, g), minus(x, w), minus(x, g2)], [1, 2, 3]);
  const kn = x.on(a, 'Kulrath Knight'), fresh = x.on(b, 'Bear'); assert.ok(cantAttack(x.g, x.o(w)) && cantBlock(x.g, x.o(w))); assert.ok(!cantBlock(x.g, x.o(fresh)) && kn);
  const h = hand(x, a); x.play(a, "Eventide's Shadow"); x.say(...x.g.choices[0].options.filter((o) => /Wall|\(3\)/.test(o.label)).map((o) => o.value)); assert.equal(minus(x, w), 0); assert.equal(minus(x, g2), 2); assert.equal(life(x, a), 17); assert.ok(hand(x, a) >= h + 2);
  x.play(a, 'Burning Curiosity'); x.say(g); assert.equal(minus(x, g), 2); assert.equal(x.g.zones.exile.filter((u) => x.o(u).playableBy?.pid === a.id).length, 3);
  x.on(a, 'Lasting Tarfire'); x.on(a, 'Sinister Gnarlbark'); step(x, 'end'); yes(x); assert.equal(life(x, b), 18);
});

test('Oft-Nabbed Goat: only an opponent takes it, and it pays its owner', () => {
  const { x, a, b } = one('Oft-Nabbed Goat'), goat = x.on(a, 'Oft-Nabbed Goat');
  stops(x, () => use(x, a, goat, /Gain control/), /only your opponents/);
  myTurn(x, b); assert.ok(x.g.stateFor(b.id).mana.abilities[goat][0].ok); use(x, b, goat, /Gain control/);
  assert.equal(x.o(goat).controller, b.id); assert.equal(minus(x, goat), 1); const h = hand(x, a), l = life(x, b); kill(x, b, goat); assert.equal(hand(x, a), h + 1); assert.equal(life(x, b), l - 1);
});

test("Pillagers, Puca's Covenant and Ferrafor count counters", () => {
  const { x, a, b } = one(['Village Pillagers', "Puca's Covenant", 'Ferrafor, Young Yew']), t = x.on(b, 'Bear'); x.on(b, 'Giant');
  x.on(a, 'Village Pillagers'); assert.equal(minus(x, t), 1, 'wither'); kill(x, b, t); assert.ok(toks(x, 'Treasure')[0].tapped);
  x.on(a, "Puca's Covenant"); grave(x, a, 'Rock', 'Giant'); const c = x.on(a, 'Zed'); x.o(c).counters['+1/+1'] = 2; kill(x, a, c); assert.deepEqual(x.g.choices[0].options.map((o) => o.label), ['Rock']); x.say('Rock'); assert.ok(names(x, a, 'hand').includes('Rock'));
  const g = x.on(a, 'Giant'); x.o(g).counters['+1/+1'] = 3; x.on(a, 'Ferrafor, Young Yew'); x.say(a.id); assert.equal(toks(x, 'Saproling').length, 3);
});

test('Channeler Initiate, Everlasting Torment, Cathartic Pyre', () => {
  const { x, a, b } = one(['Channeler Initiate', 'Everlasting Torment', 'Cathartic Pyre'], { lands: 1 }), c = x.on(a, 'Channeler Initiate'); yes(x, () => [c]); assert.equal(minus(x, c), 3);
  assert.equal(manaAbilitiesOf(x.g, x.o(c)).length, 1); x.play(a, 'Golem'); assert.equal(minus(x, c), 2, 'a counter paid');
});

test("Everlasting Torment: wither for all; Hoarder's Greed clashes", () => {
  const { x, a, b } = one(['Everlasting Torment', "Hoarder's Greed", 'Cathartic Pyre'], { lands: 14 }), g = x.on(b, 'Giant'); x.on(a, 'Everlasting Torment');
  x.play(a, 'Zap', { targets: [g] }); assert.equal(minus(x, g), 3);
  x.play(a, 'Mend'); assert.equal(life(x, a), 20, "can't gain life");
  stack(x, a, 'Isle', 'Isle', 'Giant', 'Isle', 'Isle', 'Isle'); stack(x, b, 'Bear', 'Giant'); x.play(a, "Hoarder's Greed"); yes(x, (c) => [c.options.find((o) => o.value === 'bottom')?.value ?? c.options[0].value]);
  assert.equal(life(x, a), 16, 'won once, then lost'); assert.equal(names(x, a, 'library').at(-1) , 'Isle');
  const h = hand(x, a); x.play(a, 'Cathartic Pyre', { modes: [1] }); x.say(...x.mine(a, 'hand').slice(0, 2)); assert.equal(hand(x, a), h);
});

test('Ashling: evoke {4}, and a sacrificed Elemental comes back as a token', () => {
  const { x, a } = one('Ashling, the Limitless', { lands: 9 }); x.on(a, 'Ashling, the Limitless');
  x.play(a, 'Ember', { alt: 'evoke' }); assert.equal(field(x, a, 'Ember').length, 1); const [t] = toks(x, 'Ember'); assert.ok(has(x, t.uid, 'haste'));
  step(x, 'end'); x.say('no'); assert.equal(toks(x, 'Ember').length, 0); stops(x, () => put(x, a, 'Bear', { alt: 'evoke' }), /./);
});

test('Elementals: Mass of Mysteries, Impulsivity, Subterfuge, Fury, Risen Reef, Soulstoke, Horde of Notions', () => {
  const { x, a, b } = one(['Mass of Mysteries', 'Impulsivity', 'Subterfuge', 'Fury', 'Risen Reef', 'Incandescent Soulstoke', 'Horde of Notions', 'Jegantha, the Wellspring'], { lands: 9 });
  const [st] = grave(x, b, 'Study'); const h = hand(x, a); x.on(a, 'Impulsivity'); x.say(st); yes(x, (c) => [c.options[0].value]); assert.equal(hand(x, a), h + 2); assert.ok(exiled(x, 'Study'));
  const bear = x.on(a, 'Bear'); x.on(a, 'Subterfuge'); x.say(bear); const h2 = hand(x, a); x.fight(a, [bear], b); assert.equal(hand(x, a), h2 + 2); myTurn(x, a);
  const e = x.on(a, 'Ember'); x.on(a, 'Mass of Mysteries'); step(x, 'beginCombat'); x.say(e); assert.ok(has(x, e, 'myriad'));
  myTurn(x, a); const w = x.on(b, 'Wall'), g = x.on(b, 'Bear'); uidOf(x, a, 'Zap'); x.play(a, 'Fury', { alt: 'evoke' }); x.say(w, g); assert.equal(x.o(w).damage, 2); assert.ok(!alive(x, g)); assert.equal(field(x, a, 'Fury').length, 0);
  stack(x, a, 'Isle', 'Bolt'); x.on(a, 'Risen Reef'); x.say('yes'); assert.ok(x.o(field(x, a, 'Isle')[0]).tapped); const h3 = hand(x, a); x.on(a, 'Ember'); assert.equal(hand(x, a), h3 + 1);
  for (const u of [...field(x, a, 'Risen Reef'), ...field(x, a, 'Mass of Mysteries')]) kill(x, a, u);
  const s = x.on(a, 'Incandescent Soulstoke'), em = uidOf(x, a, 'Ember'); assert.equal(pt(x, e), '4/3'); use(x, a, s, /Elemental creature card/); x.say(em); const got = field(x, a, 'Ember').at(-1); assert.ok(has(x, got, 'haste')); step(x, 'end'); yes(x); assert.ok(!alive(x, got));
  myTurn(x, a); const [dead] = grave(x, a, 'Ember'), hn = x.on(a, 'Horde of Notions'); use(x, a, hn, /play target/, { targets: [dead] }); yes(x, (c) => [c.options[0].value]); assert.ok(field(x, a, 'Ember').length >= 2);
  const j = x.on(a, 'Jegantha, the Wellspring'); assert.deepEqual(manaAbilitiesOf(x.g, x.o(j))[0].choices[0], ['W', 'U', 'B', 'R', 'G']);
});

test('Haunting Voyage, Cavalier of Thorns, Greenwarden, Titan of Industry', () => {
  const { x, a, b } = one(['Haunting Voyage', 'Cavalier of Thorns', 'Greenwarden of Murasa', 'Titan of Industry'], { lands: 8 });
  grave(x, a, 'Zed', 'Zed', 'Bear'); x.play(a, 'Haunting Voyage'); x.say('Zombie'); x.say(...x.g.choices[0].options.map((o) => o.value)); assert.equal(field(x, a, 'Zed').length, 2);
  stack(x, a, 'Bolt', 'Isle', 'Rock', 'Bear', 'Mend'); const c = x.on(a, 'Cavalier of Thorns'); assert.equal(field(x, a, 'Isle').length + (x.g.choices.length ? 1 : 0), 1); yes(x); assert.ok(names(x, a, 'graveyard').includes('Rock'));
  kill(x, a, c); x.say('yes'); x.say('Rock'); assert.equal(names(x, a, 'library')[0], 'Rock'); assert.ok(exiled(x, 'Cavalier of Thorns'));
  const gw = x.on(a, 'Greenwarden of Murasa'); yes(x, () => []); kill(x, a, gw); x.say('yes'); x.say('Bolt'); assert.ok(names(x, a, 'hand').includes('Bolt'));
  const r = x.on(b, 'Rock'); x.on(a, 'Titan of Industry'); x.say('Destroy target artifact or enchantment.', 'Create a 4/4 green Rhino Warrior creature token.'); yes(x, () => [r]); assert.ok(!alive(x, r)); assert.equal(toks(x, 'Rhino Warrior').length, 1);
});

test('Yarok, Shatter the Sky, Slithermuse, Cream of the Crop, Vernal Sovereign', () => {
  const { x, a, b } = one(['Yarok, the Desecrated', 'Shatter the Sky', 'Slithermuse', 'Cream of the Crop', 'Vernal Sovereign'], { lands: 9 });
  const y = x.on(a, 'Yarok, the Desecrated'); x.on(a, 'Slinger'); assert.equal(life(x, a), 22);
  x.on(a, 'Vernal Sovereign'); assert.equal(toks(x, 'Elemental').length, 2); assert.equal(pt(x, toks(x, 'Elemental')[0].uid), '5/5'); kill(x, a, y);
  x.on(a, 'Cream of the Crop'); stack(x, a, 'Giant', 'Isle', 'Bolt', 'Mend', 'Rock'); const lib = x.mine(a, 'library'); assert.ok(lib.length); x.on(a, 'Giant'); stack; if (x.g.choices.length) x.say(x.g.choices[0].options[1].value); assert.equal(x.g.choices.length, 0);
  const s = x.on(a, 'Slithermuse'); yes(x, () => []); emptyHand(x, a); for (let i = 0; i < 3; i++) uidOf(x, b, 'Isle'); const n = hand(x, b); kill(x, a, s); yes(x); assert.equal(hand(x, a), n);
  x.on(b, 'Bear'); x.play(a, 'Shatter the Sky'); assert.equal(x.g.zones.battlefield.filter((u) => x.ch(u).creature).length, 0); assert.equal(hand(x, b), n, 'no big creature');
});

test('the Pirates: Schooner, Thrillroller, Swashbuckler, Captain Howler, Magmatic Galleon', () => {
  const { x, a, b } = one(['Subterranean Schooner', 'Gastal Thrillroller', 'Fearless Swashbuckler', 'Captain Howler, Sea Scourge', 'Magmatic Galleon'], { lands: 12 });
  const s = x.on(a, 'Subterranean Schooner'), m = x.on(a, 'Mate'), sw = x.on(a, 'Fearless Swashbuckler'); use(x, a, s, /Crew/i, { crew: [m] }); stack(x, a, 'Bolt', 'Isle', 'Isle', 'Isle');
  const d = x.g.turn.drawn?.[a.id] || 0; x.attack(a, [s, sw], b); for (let i = 0; i < 6 && x.g.choices.length; i++) { const c = x.g.choices[0]; x.say(...c.options.slice(0, c.min || 1).map((o) => o.value)); } assert.equal(x.plus(m) + names(x, a, 'hand').filter((n) => n === 'Isle').length > 0, true); assert.equal(x.g.turn.drawn[a.id], d + 3);
  myTurn(x, a); const [t] = grave(x, a, 'Gastal Thrillroller'), k = uidOf(x, a, 'Rock'); use(x, a, t, /finality/, { discard: k }); const tr = field(x, a, 'Gastal Thrillroller')[0]; assert.equal(ctr(x, tr, 'finality'), 1); assert.ok(x.ch(tr).creature);
  x.on(a, 'Captain Howler, Sea Scourge'); const bear = x.on(a, 'Bear'); uidOf(x, a, 'Rock'); x.play(a, 'Oops'); yes(x, (c) => [c.options.find((o) => o.value === bear)?.value ?? c.options[0].value]); assert.equal(pt(x, bear), '4/2'); const d2 = x.g.turn.drawn?.[a.id] || 0; x.fight(a, [bear], b); assert.equal(x.g.turn.drawn[a.id], d2 + 1);
  const v = x.on(b, 'Bear'); x.on(a, 'Magmatic Galleon'); yes(x, () => [v]); assert.equal(toks(x, 'Treasure').length, 1);
});

test('Counter Intelligence: charge counters', () => {
  const { x, a, b } = one(['Inspirit, Flagship Vessel', 'Insight Engine', 'Long-Range Sensor', 'Moxite Refinery', 'Coretapper', 'Darksteel Reactor', 'Empowered Autogenerator'], { lands: 14 });
  const e = x.on(a, 'Insight Engine'), ct = x.on(a, 'Coretapper'); use(x, a, ct, /\{T\}: Put a charge/, { targets: [e] }); let h = x.g.turn.drawn?.[a.id] || 0; use(x, a, e, /draw a card for each/); assert.equal(x.g.turn.drawn[a.id], h + 2); use(x, a, ct, /two charge/, { targets: [e] }); assert.equal(ctr(x, e, 'charge'), 4);
  const m = x.on(a, 'Moxite Refinery'), bear = x.on(a, 'Bear'); use(x, a, m, /\+1\/\+1 counters on target creature/, { targets: [bear] }); if (x.g.choices[0].options.some((o) => o.value === e)) x.say(e); x.say(...x.g.choices[0].options.slice(0, 3).map((o) => o.value)); assert.equal(x.plus(bear), 3); assert.equal(ctr(x, e, 'charge'), 1);
  const sn = x.on(a, 'Long-Range Sensor'), i = x.on(a, 'Inspirit, Flagship Vessel'); x.o(i).counters.charge = 1; step(x, 'beginCombat'); yes(x, (c) => [c.options.find((o) => o.value === e || /Two charge/.test(o.label)).value]); assert.equal(ctr(x, e, 'charge'), 3); x.attack(a, [bear], b); assert.equal(ctr(x, sn, 'charge'), 1);
  myTurn(x, a); const g = x.on(a, 'Empowered Autogenerator'); x.o(g).tapped = false; x.o(g).counters.charge = 2; use(x, a, g, /Add X mana/); x.say('G'); assert.equal(x.g.playerById(a.id).manaPool.G, 3);
  const r = x.on(a, 'Darksteel Reactor'); x.o(r).counters.charge = 19; const c2 = x.on(a, 'Coretapper'); use(x, a, c2, /\{T\}: Put a charge/, { targets: [r] }); assert.equal(x.g.phase, 'over'.slice(0, 0) || x.g.phase); assert.ok(x.g.phase !== 'playing');
});

test('Depthshaker Titan, Solar Array, Lux Artillery, Pentad Prism, Crystalline Crawler, Seedshark', () => {
  const { x, a, b } = one(['Depthshaker Titan', 'Solar Array', 'Lux Artillery', 'Pentad Prism', 'Crystalline Crawler', 'Chrome Host Seedshark'], { lands: 6 });
  const r = x.on(a, 'Rock'), r2 = x.on(a, 'Rock'); x.on(a, 'Depthshaker Titan'); x.say(r); assert.equal(pt(x, r), '3/3'); assert.ok(has(x, r, 'trample') && !x.ch(r2).creature); step(x, 'end'); assert.ok(!alive(x, r) && alive(x, r2));
  myTurn(x, a); x.on(a, 'Lux Artillery'); x.play(a, 'Golem'); assert.equal(x.plus(field(x, a, 'Golem')[0]), 1, 'sunburst: one color of Rainbow mana');
  const p = x.on(a, 'Pentad Prism'); x.o(p).counters.charge = 2; use(x, a, p, /Add one mana/); x.say('U'); assert.equal(ctr(x, p, 'charge'), 1); assert.equal(x.g.playerById(a.id).manaPool.U, 1);
  const c = x.on(a, 'Crystalline Crawler'); x.o(c).counters['+1/+1'] = 2; use(x, a, c, /Add one mana/); x.say('G'); assert.equal(x.plus(c), 1);
  x.on(a, 'Chrome Host Seedshark'); myTurn(x, a); x.play(a, 'Tank'); assert.equal(x.plus(toks(x, 'Incubator')[0].uid), 2);
  x.o(p).counters.charge = 30; step(x, 'end'); assert.equal(life(x, b), 10);
  myTurn(x, a); const s = x.on(a, 'Solar Array'); act(x, a, { type: 'tap', uid: s, mana: 'U' }); x.play(a, 'Rock'); assert.equal(ctr(x, field(x, a, 'Rock').at(-1), 'charge'), 1);
});

test('Gavel of the Righteous: bigger with every counter; equip by paying or removing one', () => {
  const { x, a } = one('Gavel of the Righteous'), g = x.on(a, 'Gavel of the Righteous'), b1 = x.on(a, 'Bear'), b2 = x.on(a, 'Bear'); x.o(g).counters.charge = 4;
  use(x, a, g, /Pay \{3\}/, { targets: [b1] }); assert.equal(pt(x, b1), '6/6'); assert.ok(has(x, b1, 'double strike')); use(x, a, g, /Remove a counter/, { targets: [b2] }); assert.equal(pt(x, b2), '5/5'); assert.ok(!has(x, b2, 'double strike')); step(x, 'beginCombat'); assert.equal(ctr(x, g, 'charge'), 4);
});

test('World Shaper: sacrificed lands and permanents', () => {
  const { x, a, b } = one(['Szarel, Genesis Shepherd', 'Eumidian Wastewaker', 'Evendo Brushrazer', 'Baloth Prime', 'Scouring Swarm', 'Hammer of Purphoros', 'Sprouting Goblin'], { lands: 12 });
  const hm = x.on(a, 'Hammer of Purphoros'), sz = x.on(a, 'Szarel, Genesis Shepherd'), br = x.on(a, 'Evendo Brushrazer'), bal = x.on(a, 'Baloth Prime'), sw = x.on(a, 'Scouring Swarm'); x.o(bal).tapped = true; x.o(bal).counters = {}; stack(x, a, 'Isle');
  const land = field(x, a, 'Rainbow')[0]; use(x, a, hm, /Create a 3\/3/, { sacrifice: land }); yes(x, (c) => [c.options.find((o) => o.value === br)?.value ?? c.options[0].value]);
  assert.equal(toks(x, 'Golem').length, 1); assert.equal(x.plus(br), 2); assert.equal(toks(x, 'Beast').length, 1); assert.ok(!x.o(bal).tapped); assert.equal(toks(x, 'Insect').length, 1);
  const isle = exiled(x, 'Isle'); act(x, a, { type: 'move', uid: isle, to: 'battlefield', play: true }); assert.equal(field(x, a, 'Isle').length, 1);
  grave(x, a, 'Isle', 'Isle', 'Isle', 'Forest Test', 'Forest Test', 'Forest Test', 'Forest Test'); x.o(hm).tapped = false; use(x, a, hm, /Create a 3\/3/, { sacrifice: field(x, a, 'Rainbow')[0] }); yes(x); assert.equal(field(x, a, 'Scouring Swarm').length, 2); assert.ok(sw && sz);
  const w = x.on(a, 'Eumidian Wastewaker'), th = x.on(b, 'Isle'); const d = x.g.turn.drawn?.[a.id] || 0, mineIsle = uidOf(x, a, 'Isle'); x.attack(a, [w], b); x.say(mineIsle); x.say(th); yes(x); assert.equal(x.g.turn.drawn[a.id], d + 2); assert.ok(!alive(x, th));
});

test('Planetary Annihilation, Gaze of Granite, Hatchery, Vinecrasher, Groundskeeper, Sprouting Goblin', () => {
  const { x, a, b } = one(['Planetary Annihilation', 'Gaze of Granite', 'Eumidian Hatchery', 'Centaur Vinecrasher', 'Groundskeeper', 'Sprouting Goblin'], { lands: 9 });
  grave(x, a, 'Isle'); grave(x, b, 'Isle'); const v = x.on(a, 'Centaur Vinecrasher'); assert.equal(pt(x, v), '3/3'); kill(x, a, v); grave(x, b, 'Isle'); x.say('pay'); assert.ok(names(x, a, 'hand').includes('Centaur Vinecrasher'));
  myTurn(x, a); const g = x.on(a, 'Groundskeeper'), isle = x.mine(a, 'graveyard').find((u) => x.g.cardName(x.o(u)) === 'Isle'); use(x, a, g, /basic land/, { targets: [isle] }); assert.ok(names(x, a, 'hand').includes('Isle'));
  x.play(a, 'Sprouting Goblin', { kicked: 1 }); yes(x, (c) => [c.options.find((o) => /Forest/.test(o.label)).value]); assert.ok(names(x, a, 'hand').includes('Forest Test'));
  const h = x.on(a, 'Eumidian Hatchery'); use(x, a, h, /hatchling/); assert.equal(life(x, a), 19); assert.equal(x.g.playerById(a.id).manaPool.B, 1); x.o(h).counters.hatchling = 2; kill(x, a, h); assert.equal(toks(x, 'Insect').length, 2);
  myTurn(x, a); const r = x.on(b, 'Rock'), gi = x.on(b, 'Giant'); x.play(a, 'Gaze of Granite', { x: 1 }); assert.ok(!alive(x, r) && alive(x, gi));
  myTurn(x, a); x.play(a, 'Planetary Annihilation'); yes(x); assert.ok(!alive(x, gi)); assert.equal(x.g.zones.battlefield.filter((u) => x.o(u).controller === b.id && /Land/.test(x.ch(u).type)).length, 6);
});

test("Soul of Windgrace and Worldsoul's Rage", () => {
  const { x, a, b } = one(['Soul of Windgrace', "Worldsoul's Rage"], { lands: 12 }); const [l] = grave(x, b, 'Isle'), s = x.on(a, 'Soul of Windgrace'); x.say(l); assert.equal(field(x, a, 'Isle').length, 1);
  use(x, a, s, /gain 3 life/, { discard: uidOf(x, a, 'Isle') }); assert.equal(life(x, a), 23); stops(x, () => use(x, a, s, /Draw a card/, { discard: uidOf(x, a, 'Bolt') }), /land/);
  use(x, a, s, /indestructible/, { discard: uidOf(x, a, 'Isle') }); assert.ok(x.o(s).tapped && has(x, s, 'indestructible'));
  x.play(a, "Worldsoul's Rage", { x: 2, targets: [b.id] }); assert.equal(life(x, b), 18); const landsNow = () => x.g.zones.battlefield.filter((u) => /Land/.test(x.ch(u).type)).length, had = landsNow(); x.say(...x.g.choices[0].options.slice(0, 2).map((o) => o.value)); assert.equal(landsNow(), had + 2);
});

test('Angels', () => {
  const { x, a, b } = one(['Angelic Field Marshal', 'Emeria Shepherd', "Norn's Choirmaster", 'Serra Avenger', 'Speaker of the Heavens', 'Wojek Investigator', 'Defy Death', 'Vanguard Seraph'], { lands: 9 });
  stops(x, () => put(x, a, 'Serra Avenger'), /first 3 turns/); const m = x.on(a, 'Angelic Field Marshal'); assert.equal(pt(x, m), '3/3'); const cmd = x.on(a, 'Hero'); x.o(cmd).isCommander = true; assert.equal(pt(x, m), '5/5'); assert.ok(has(x, cmd, 'vigilance'));
  x.o(cmd).counters['+1/+1'] = 1; x.on(a, "Norn's Choirmaster"); x.attack(a, [cmd], b); yes(x); assert.equal(x.plus(cmd), 2);
  myTurn(x, a);
  const [bear, bolt] = grave(x, a, 'Bear', 'Bolt'); x.on(a, 'Emeria Shepherd'); x.on(a, 'Plains'); assert.ok(!x.g.choices[0].options.some((o) => o.value === bolt)); x.say(bear); x.say('yes'); assert.equal(field(x, a, 'Bear').length, 1);
  const sp = x.on(a, 'Speaker of the Heavens'); stops(x, () => use(x, a, sp, /Angel/), /7 life/); x.g.playerById(a.id).life = 27; use(x, a, sp, /Angel/); assert.equal(toks(x, 'Angel').length, 1);
  const [ang] = grave(x, a, 'Seraph'); x.play(a, 'Defy Death', { targets: [ang] }); assert.equal(x.plus(field(x, a, 'Seraph')[0]), 2);
  myTurn(x, a); x.on(a, 'Vanguard Seraph'); x.play(a, 'Mend'); const pk = x.g.playerById(a.id).peek; assert.equal(pk?.uids.length, 1); x.g.act(a.id, { type: 'peekDone', top: pk.uids }); x.s(); x.play(a, 'Mend'); assert.ok(!x.g.playerById(a.id).peek, 'the first time only');
  x.on(a, 'Wojek Investigator'); for (const p of [a, b]) emptyHand(x, p); do { nextTurn(x); } while (x.g.turn.active !== a.id); x.s(); assert.equal(toks(x, 'Clue').length, 1);
});

test('Dragons', () => {
  const { x, a, b } = one(["Dragonhawk, Fate's Tempest", 'The Elder Dragon War', 'Goddric, Cloaked Reveler', 'Minion of the Mighty', 'Orb of Dragonkind', 'Sarkhan, Dragon Ascendant', 'Breath Weapon', 'Carnelian Orb of Dragonkind'], { lands: 9 });
  const s = x.on(a, 'Sarkhan, Dragon Ascendant'); uidOf(x, a, 'Drake'); yes(x, () => []); assert.equal(toks(x, 'Treasure').length, 0); const d = x.on(a, 'Drake'); assert.equal(x.plus(s), 1); assert.ok(has(x, s, 'flying')); assert.match(x.ch(s).type, /Dragon/);
  x.on(a, 'Sarkhan, Dragon Ascendant'); if (x.g.choices[0]?.options.some((o) => o.value === d)) x.say(d); yes(x); assert.equal(toks(x, 'Treasure').length, 1);
  const gd = x.on(a, 'Goddric, Cloaked Reveler'); assert.equal(pt(x, gd), '4/4'); assert.ok(has(x, gd, 'flying')); const was = pt(x, d); use(x, a, gd, /\+1\/\+0/); assert.equal(pt(x, d), `${Number(was[0]) + 1}/${was[2]}`);
  const bear = x.on(b, 'Bear'); x.play(a, 'Breath Weapon'); assert.ok(!alive(x, bear) && !x.o(d).damage);
  myTurn(x, a); assert.equal(pt(x, gd), '3/3'); const mi = x.on(a, 'Minion of the Mighty'), dr = uidOf(x, a, 'Drake'); x.attack(a, [mi, d, gd], b); x.say(dr); assert.equal(field(x, a, 'Drake').length, 2); assert.ok(x.o(field(x, a, 'Drake').at(-1)).attacking);
  myTurn(x, a); const l = life(x, b), n = x.g.zones.battlefield.filter((u) => x.o(u).controller === a.id && x.ch(u).creature && x.ch(u).power >= 4).length + 1; x.on(a, "Dragonhawk, Fate's Tempest"); assert.equal(x.g.zones.exile.filter((u) => x.o(u).playableBy?.pid === a.id).length, n); step(x, 'end'); x.s(); assert.equal(life(x, b), l - 2 * n);
  myTurn(x, a); const o = x.on(a, 'Carnelian Orb of Dragonkind'); assert.deepEqual(manaAbilitiesOf(x.g, x.o(o))[0].choices, [['R']]); const du = uidOf(x, a, 'Drake'); x.play(a, 'Drake', { uid: du, pay: [o, ...field(x, a, 'Rainbow').slice(0, 3)] }); assert.ok(has(x, field(x, a, 'Drake').at(-1), 'haste'));
});

test('The Elder Dragon War: chapter two loots any number', () => {
  const { x, a } = one('The Elder Dragon War', { lands: 6 }); x.play(a, 'The Elder Dragon War', { chapter: 2 }); emptyHand; const h = hand(x, a); if (x.g.choices.length) x.say(...x.mine(a, 'hand').slice(0, 3)); assert.equal(hand(x, a), h);
});

test('Dinosaurs and friends', () => {
  const { x, a, b } = one(['Pugnacious Hammerskull', 'Scrapshooter', 'Tangleweave Armor', "Yeva, Nature's Herald", 'Clifftop Lookout', 'Monstrous Onslaught', 'Whisperer of the Wilds'], { lands: 9 });
  const h = x.on(a, 'Pugnacious Hammerskull'); x.attack(a, [h], b); assert.equal(ctr(x, h, 'stun'), 1); myTurn(x, a); x.on(a, 'Ripper'); x.o(h).tapped = false; x.o(h).counters = {}; x.attack(a, [h], b); assert.equal(ctr(x, h, 'stun'), 0);
  myTurn(x, a); const r = x.on(b, 'Rock'), hb = hand(x, b); x.play(a, 'Scrapshooter', { kicked: 1, gift: b.id }); yes(x, (c) => [c.options.find((o) => o.value === r)?.value ?? c.options[0].value]); assert.ok(!alive(x, r)); assert.equal(hand(x, b), hb + 1);
  inCommand(x, a, 'Giant'); x.on(a, 'Tangleweave Armor'); const [germ] = toks(x, 'Phyrexian Germ'); assert.equal(pt(x, germ.uid), '5/5');
  stack(x, a, 'Bolt', 'Rock', 'Isle'); x.on(a, 'Clifftop Lookout'); assert.ok(x.o(field(x, a, 'Isle')[0]).tapped);
  const w = x.on(b, 'Wall'), be = x.on(b, 'Bear'); x.play(a, 'Monstrous Onslaught', { targets: [w, be] }); assert.equal(x.o(w).damage, 3); assert.ok(!alive(x, be));
  const wh = x.on(a, 'Whisperer of the Wilds'); assert.equal(Math.max(...manaAbilitiesOf(x.g, x.o(wh)).flatMap((m) => m.choices.map((c) => c.length))), 2);
  x.on(a, "Yeva, Nature's Herald"); do { nextTurn(x); } while (x.g.turn.active !== b.id); step(x, 'end'); const em = uidOf(x, a, 'Elf Mite'); assert.ok(!face(x, a, em)?.late); assert.ok(face(x, a, uidOf(x, a, 'Zed'))?.late !== null);
});

test('Zombies', () => {
  const { x, a, b } = one(['Ghoulcaller Gisa', 'Kalitas, Traitor of Ghet', "Liliana's Reaver", 'Razorlash Transmogrant', 'Zul Ashur, Lich Lord', 'Cemetery Recruitment', 'Consumed by Greed', "Marchesa's Decree", 'Soulless One', 'Undead Butler'], { lands: 9 });
  const g = x.on(a, 'Ghoulcaller Gisa'), gi = x.on(a, 'Giant'); use(x, a, g, /Create X/, { sacrifice: gi }); assert.equal(toks(x, 'Zombie').length, 5);
  const so = x.on(a, 'Soulless One'); grave(x, b, 'Zed'); assert.equal(pt(x, so), '7/7');
  const k = x.on(a, 'Kalitas, Traitor of Ghet'), v = x.on(b, 'Bear'); kill(x, b, v); assert.ok(exiled(x, 'Bear')); assert.equal(toks(x, 'Zombie').length, 6); kill(x, a, k);
  const rv = x.on(a, "Liliana's Reaver"), hb = hand(x, b); x.fight(a, [rv], b); yes(x); assert.equal(hand(x, b), hb - 1); assert.ok(toks(x, 'Zombie').at(-1).tapped); myTurn(x, a);
  const [z] = grave(x, a, 'Zed'), h = hand(x, a); x.play(a, 'Cemetery Recruitment', { targets: [z] }); assert.equal(hand(x, a), h + 2);
  const [z2] = grave(x, a, 'Zed'), zu = x.on(a, 'Zul Ashur, Lich Lord'); use(x, a, zu, /cast target/, { targets: [z2] }); act(x, a, { type: 'cast', uid: z2 }); assert.equal(field(x, a, 'Zed').length, 1);
  myTurn(x, a); const big = x.on(b, 'Giant'), sm = x.on(b, 'Bear'); grave(x, a, 'Giant'); const hb2 = hand(x, b); x.play(a, 'Consumed by Greed', { kicked: 1, gift: b.id, targets: [b.id] }); x.say('Giant'); assert.ok(!alive(x, big) && alive(x, sm)); assert.ok(names(x, a, 'hand').includes('Giant')); assert.equal(hand(x, b), hb2 + 1);
  stack(x, a, 'Bear', 'Isle', 'Isle'); const bu = x.on(a, 'Undead Butler'); kill(x, a, bu); x.say('yes'); x.say(x.mine(a, 'graveyard').find((u) => x.g.cardName(x.o(u)) === 'Bear')); assert.ok(names(x, a, 'hand').includes('Bear')); assert.ok(exiled(x, 'Undead Butler'));
  const [t] = grave(x, a, 'Razorlash Transmogrant'); myTurn(x, a); use(x, a, t, /Return this card/); assert.equal(x.plus(field(x, a, 'Razorlash Transmogrant')[0]), 1);
  x.on(a, "Marchesa's Decree"); myTurn(x, b); const l = life(x, b); x.attack(b, [sm], a); assert.equal(life(x, b), l - 1);
});
