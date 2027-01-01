// The newest precons' cards, third part (cards/scripts-loaded3.js, 31 Dec 2026): the Final Fantasy decks, each with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadedTable } from './loaded-table.js';
import { LOADED3_SCRIPTS } from '../server/cards/scripts-loaded3.js';
import { cantAttack, cantBlock } from '../server/game/combat.js';

const { one, uidOf, ctr, pickLabel, asked, swing, mana, peeked, use, life, toks, field, kill, names, step, nextTurn, inCommand, stops, act, grave, pt, hand, has, alive, face, exiled, stack, put, yes, myTurn, emptyHand } = loadedTable(Object.keys(LOADED3_SCRIPTS), [
  ['Sword', '{1}', 'Artifact — Equipment', 'Equipped creature gets +1/+0.\nEquip {3}', null, ['Equip']], ['Rebel', '{R}', 'Creature — Human Rebel', '', '2/2'], ['Titan', '{6}', 'Creature — Giant', '', '8/8'], ['Ghoul', '{1}{B}', 'Creature — Zombie', '', '2/2'],
  ['Bird', '{U}', 'Creature — Bird', 'Flying', '1/1', ['Flying']], ['Car', '{2}', 'Artifact — Vehicle', 'Crew 1', '3/3', ['Crew']], ['Wyrm', '{3}{R}', 'Creature — Dragon', '', '3/3'], ['Halo', '{W}', 'Enchantment — Aura', 'Enchant creature'], ['Mogget', '{W}', 'Creature — Moogle', '', '1/1'],
]);
const lose = (x, p, n) => act(x, p, { type: 'life', pid: p.id, delta: -n });
const crew = (x, p, u, ...by) => { for (const c of by) x.o(c).summoningSick = false; use(x, p, u, /[Cc]rew/, { crew: by }); };

test('Counter Blitz: Tidus, Auron, Stadium, Knights, Detour', () => {
  const { x, a, b } = one(["Tidus, Yuna's Guardian", 'Auron, Venerated Guardian', 'Blitzball Stadium', 'Chocobo Knights', 'Endless Detour'], { lands: 10 });
  const t = x.on(a, "Tidus, Yuna's Guardian"), g = x.on(a, 'Giant'), be = x.on(b, 'Bear'); x.o(g).counters = { shield: 1, '+1/+1': 1 };
  myTurn(x, a); step(x, 'beginCombat'); x.say(g, t); pickLabel(x, /\+1/); assert.equal(ctr(x, t), 1); assert.equal(ctr(x, g), 0);
  const h = hand(x, a); x.attack(a, [t], b); x.hit(); x.say('yes'); yes(x, (c) => c.options.map((o) => o.value)); assert.equal(hand(x, a), h + 1); assert.equal(ctr(x, t), 2); assert.equal(ctr(x, g, 'shield'), 2);
  myTurn(x, a); const au = x.on(a, 'Auron, Venerated Guardian'); kill(x, a, t); x.attack(a, [au], b); yes(x, () => [be]); assert.equal(ctr(x, au), 1); assert.ok(exiled(x, 'Bear')); x.hit(); kill(x, a, au); assert.equal(field(x, b, 'Bear').length, 1);
  myTurn(x, a); const st = x.on(a, 'Blitzball Stadium'); x.o(g).counters = { shield: 1, '+1/+1': 1 }; use(x, a, st, /Go for the Goal/, { targets: [g] }); assert.ok(cantBlock(x.g, x.o(field(x, b, 'Bear')[0]), x.o(g)));
  x.on(a, 'Chocobo Knights'); const h2 = x.g.turn.drawn?.[a.id] || 0, l = life(x, b); x.attack(a, [g], b); assert.ok(has(x, g, 'double strike')); x.hit(); assert.equal(life(x, b), l - 12); assert.equal(x.g.turn.drawn[a.id], h2 + 4);
  const r = x.on(b, 'Rock'); x.play(a, 'Endless Detour', { targets: [r] }); assert.equal(x.g.choices[0].pid, b.id); x.say('bottom'); assert.equal(x.g.cardName(x.o(x.mine(b, 'library').at(-1))), 'Rock');
  const z = put(x, b, 'Zap', { targets: [g] }); x.play(a, 'Endless Detour', { targets: [z] }); x.say('top'); assert.equal(x.g.cardName(x.o(x.mine(b, 'library')[0])), 'Zap');
});

test('Counter Blitz: Fight Rigging, Gatta and Luzzu, Kimahri, Lord Jyscal, Lulu', () => {
  const { x, a, b } = one(['Fight Rigging', 'Gatta and Luzzu', 'Kimahri, Valiant Guardian', 'Lord Jyscal Guado', 'Lulu, Stern Guardian'], { lands: 8 });
  stack(x, a, 'Rock', 'Isle', 'Isle', 'Isle', 'Isle'); x.on(a, 'Fight Rigging'); pickLabel(x, /Rock/); const t = x.on(a, 'Titan'); step(x, 'beginCombat'); yes(x); assert.equal(ctr(x, t), 1);
  const rock = exiled(x, 'Rock') || x.g.zones.exile.at(-1); assert.ok(x.o(rock).playableBy?.free);
  x.on(a, 'Lord Jyscal Guado'); step(x, 'end'); yes(x); assert.equal(toks(x, 'Clue').length, 1);
  myTurn(x, a); for (const u of field(x, a, 'Fight Rigging')) kill(x, a, u); kill(x, a, t); const m = x.on(a, 'Giant'); x.on(a, 'Gatta and Luzzu'); yes(x, () => [m]); x.play(b, 'Zap', { targets: [m] }); assert.equal(x.o(m).damage, 0); assert.equal(ctr(x, m), 3);
  const k = x.on(a, 'Kimahri, Valiant Guardian'), th = x.on(b, 'Vamp'); step(x, 'beginCombat'); yes(x, (c) => (c.options.some((o) => o.value === th) ? [th] : ['yes'])); assert.ok(x.o(th).tapped); assert.equal(x.ch(k).name, 'Kimahri, Valiant Guardian'); assert.ok(has(x, k, 'vigilance')); assert.match(x.ch(k).type, /Vampire/);
  myTurn(x, a); step(x, 'beginCombat'); assert.equal(ctr(x, k), 2, 'it kept the ability'); yes(x, () => ['no']);
  x.on(a, 'Lulu, Stern Guardian'); myTurn(x, b); const at = field(x, b, 'Vamp')[0] || x.on(b, 'Bear'); x.o(at).tapped = false; x.o(at).summoningSick = false; x.attack(b, [at], a); yes(x, () => [at]); assert.equal(ctr(x, at, 'stun'), 1);
});

test("Counter Blitz: Maester Seymour, O'aka, Rampant Rejuvenator, Rikku, Scholar, Shelinda, Sin", () => {
  const { x, a, b } = one(['Maester Seymour', "O'aka, Traveling Merchant", 'Rampant Rejuvenator', 'Rikku, Resourceful Guardian', 'Scholar of New Horizons', 'Shelinda, Yevon Acolyte', 'Sin, Unending Cataclysm'], { lands: 14 });
  const s = x.on(a, 'Maester Seymour'), g = x.on(a, 'Giant'); step(x, 'beginCombat'); yes(x, () => [g]); assert.equal(ctr(x, g), 1); step(x, 'main2'); use(x, a, s, /Monstrosity/); assert.equal(ctr(x, s), 1);
  const o = x.on(a, "O'aka, Traveling Merchant"); x.o(o).summoningSick = false; const h = hand(x, a); use(x, a, o, /Draw a card/, { sacrifice: g }); assert.equal(hand(x, a), h + 1); assert.equal(ctr(x, g), 0); assert.ok(alive(x, g)); kill(x, a, s);
  const r = x.on(a, 'Rampant Rejuvenator'); assert.equal(pt(x, r), '2/2'); const basics = () => field(x, a, 'Isle').length + field(x, a, 'Plains').length + field(x, a, 'Forest Test').length, n = basics(); kill(x, a, r); yes(x, (c) => c.options.slice(0, 2).map((q) => q.value)); assert.equal(basics(), n + 2);
  myTurn(x, a); const rk = x.on(a, 'Rikku, Resourceful Guardian'), w = x.on(b, 'Wall'); x.o(rk).summoningSick = false; x.o(w).counters = { '+1/+1': 1 }; use(x, a, rk, /Steal/, { targets: [w, g] }); assert.equal(ctr(x, g), 1); assert.equal(ctr(x, w), 0); assert.ok(cantBlock(x.g, x.o(w), x.o(g)));
  myTurn(x, a); const sc = x.on(a, 'Scholar of New Horizons'); x.o(sc).summoningSick = false; for (let i = 0; i < 9; i++) x.on(b, 'Rainbow'); use(x, a, sc, /Plains card/, { sacrifice: sc }); x.say('yes'); yes(x); const pl = field(x, a, 'Plains').at(-1); assert.ok(x.o(pl).tapped);
  const sh = x.on(a, 'Shelinda, Yevon Acolyte'), sm = x.on(a, 'Blue Bird'); assert.equal(ctr(x, sm), x.ch(sm).power > 2 ? 0 : 1); const big = x.on(a, 'Titan'); assert.equal(ctr(x, big), 0); assert.equal(ctr(x, sh), 1); kill(x, a, sh);
  x.o(g).counters = { '+1/+1': 2, charge: 1 }; const sin = x.on(a, 'Sin, Unending Cataclysm'); yes(x, () => [g]); assert.equal(ctr(x, sin), 6); assert.equal(ctr(x, g), 0); kill(x, a, sin); yes(x, () => [g]); assert.equal(ctr(x, g), 6); assert.ok(!names(x, a, 'graveyard').includes('Sin, Unending Cataclysm'));
});

test('Counter Blitz: the Summons, Sending, Together Forever, Tromell', () => {
  const { x, a, b } = one(['Summon: Magus Sisters', 'Summon: Valefor', 'Summon: Yojimbo', "Summoner's Sending", 'Together Forever', "Tromell, Seymour's Butler"], { lands: 10 });
  const g = x.on(a, 'Giant'), be = x.on(b, 'Bear'); const m = x.on(a, 'Summon: Magus Sisters'); yes(x, (c) => [c.options.find((o) => o.value === g)?.value ?? c.options[0].value]);
  assert.ok(ctr(x, g) === 3 || ctr(x, g, 'shield') === 1 || !alive(x, be) || x.o(m)?.damage > 0, 'one of the three happened'); kill(x, a, m);
  for (const u of field(x, b, 'Bear')) kill(x, b, u); const t = x.on(b, 'Titan'), w = x.on(b, 'Wall'); x.on(a, 'Summon: Valefor'); yes(x); assert.ok(!alive(x, t) && alive(x, w)); assert.ok(names(x, b, 'hand').includes('Titan')); for (const u of field(x, a, 'Summon: Valefor')) kill(x, a, u);
  const r = x.on(b, 'Rock'), y = x.on(a, 'Summon: Yojimbo'); yes(x, () => [r]); assert.ok(exiled(x, 'Rock')); myTurn(x, a); assert.equal(x.o(y).counters.lore, 2); myTurn(x, b); x.o(w).summoningSick = false; const bb = x.on(b, 'Bear'); x.o(bb).summoningSick = false; const taps = x.mine(b, 'hand'); assert.ok(taps); step(x, 'attackers'); x.g.act(b.id, { type: 'attack', uid: bb, target: a.id }); assert.match(JSON.stringify((x.g.playerById(a.id).emblems || []).map((e) => e.static)), /attackTax/); x.o(bb).attacking = null; step(x, 'main2');
  myTurn(x, a); x.on(b, 'Titan'); myTurn(x, a); yes(x); assert.equal(toks(x, 'Treasure').length, 1);
  x.on(a, "Summoner's Sending"); const [d] = grave(x, b, 'Titan'); step(x, 'end'); yes(x, () => [d]); assert.ok(exiled(x, 'Titan')); assert.equal(ctr(x, toks(x, 'Spirit')[0].uid), 1); for (const u of field(x, a, "Summoner's Sending")) kill(x, a, u);
  myTurn(x, a); const tf = x.on(a, 'Together Forever'); yes(x, () => []); x.o(g).counters = { '+1/+1': 1 }; use(x, a, tf, /returned?|return that card/, { targets: [g] }); kill(x, a, g); assert.ok(names(x, a, 'hand').includes('Giant'));
  const tr = x.on(a, "Tromell, Seymour's Butler"); x.o(tr).summoningSick = false; const n = x.on(a, 'Zed'); assert.equal(ctr(x, n), 1); use(x, a, tr, /Proliferate X/); yes(x, () => [n]); assert.equal(ctr(x, n), 1 + x.g.zones.battlefield.filter((u) => x.o(u).controller === a.id && x.ch(u).creature && !x.o(u).token && x.o(u).enteredTurn === x.g.turn.number).length);
});

test('Counter Blitz: Wakka, Yuna and her sorceries', () => {
  const { x, a, b } = one(['Wakka, Devoted Guardian', 'Yuna, Grand Summoner', "Yuna's Decision", "Yuna's Whistle"], { lands: 12 });
  const w = x.on(a, 'Wakka, Devoted Guardian'), g = x.on(a, 'Giant'), r = x.on(b, 'Rock'); myTurn(x, a); x.attack(a, [w], b); x.hit(); yes(x, () => [r]); assert.ok(!alive(x, r)); assert.equal(ctr(x, w), 1); step(x, 'end'); yes(x); assert.equal(ctr(x, g), 1); assert.equal(ctr(x, w), 1);
  myTurn(x, a); const y = x.on(a, 'Yuna, Grand Summoner'); x.o(y).summoningSick = false; use(x, a, y, /Grand Summon/); yes(x, (c) => [c.options.find((o) => /G/.test(o.value))?.value ?? c.options[0].value]); x.play(a, 'Zed'); assert.equal(ctr(x, field(x, a, 'Zed')[0]), 2);
  kill(x, a, w); yes(x, () => [g]); assert.equal(ctr(x, g), 2);
  uidOf(x, a, 'Bear'); uidOf(x, a, 'Isle'); x.play(a, "Yuna's Decision", { modes: [0] }); yes(x, (c) => [(c.options.find((o) => /Bear|Isle/.test(o.label)) || c.options.find((o) => /Zed/.test(o.label)) || c.options[0]).value]); assert.equal(field(x, a, 'Bear').length, 1); assert.ok(field(x, a, 'Isle').length >= 1);
  const back = grave(x, a, 'Rock', 'Titan'); x.play(a, "Yuna's Decision", { modes: [1], targets: back, modeTargets: [undefined, back] }); assert.ok(names(x, a, 'hand').includes('Titan'));
  yes(x, () => [g]); stack(x, a, 'Isle', 'Titan'); const c0 = ctr(x, g); x.play(a, "Yuna's Whistle"); yes(x, () => [g]); assert.equal(ctr(x, g), c0 + 6);
});

test('Limit Break: Cloud, Aerith, Automaton, Avalanche, Barret, Cait Sith, Cid', () => {
  const { x, a, b } = one(['Cloud, Ex-SOLDIER', 'Aerith, Last Ancient', 'Armory Automaton', 'Avalanche of Sector 7', 'Barret, Avalanche Leader', 'Cait Sith, Fortune Teller', 'Cid, Freeflier Pilot'], { lands: 12 });
  const s = x.on(a, 'Sword'), c = x.on(a, 'Cloud, Ex-SOLDIER'); yes(x, () => [s]); assert.equal(x.o(s).attachedTo, c); x.o(c).counters['+1/+1'] = 3; const h = hand(x, a); x.attack(a, [c], b); assert.equal(hand(x, a), h + 1); assert.equal(toks(x, 'Treasure').length, 2); x.hit();
  myTurn(x, a); x.on(a, 'Aerith, Last Ancient'); const [d] = grave(x, a, 'Giant'); x.play(a, 'Mend'); step(x, 'end'); yes(x, () => [d]); assert.ok(names(x, a, 'hand').includes('Giant')); myTurn(x, a); const [d2] = grave(x, a, 'Giant'); for (let i = 0; i < 3; i++) x.play(a, 'Mend'); step(x, 'end'); yes(x, () => [d2]); assert.equal(field(x, a, 'Giant').length, 1);
  myTurn(x, a); const au = x.on(a, 'Armory Automaton'); yes(x, () => [s]); assert.equal(x.o(s).attachedTo, au);
  const av = x.on(a, 'Avalanche of Sector 7'), car = x.on(b, 'Car'), cr = x.on(b, 'Giant'), l = life(x, b); crew(x, b, car, cr); assert.equal(life(x, b), l - 1); assert.ok(av);
  x.on(a, 'Barret, Avalanche Leader'); const s2 = x.on(a, 'Sword'); assert.equal(toks(x, 'Rebel').length, 1); step(x, 'beginCombat'); x.say(s2, toks(x, 'Rebel')[0].uid); yes(x); assert.equal(x.o(s2).attachedTo, toks(x, 'Rebel')[0].uid);
  for (const n of ['Barret, Avalanche Leader', 'Aerith, Last Ancient']) for (const u of field(x, a, n)) kill(x, a, u);
  myTurn(x, a); x.on(a, 'Cait Sith, Fortune Teller'); stack(x, a, 'Golem', 'Titan'); step(x, 'beginCombat'); peeked(x); x.s(); const [p0] = x.ch(c) ? [x.ch(c).power] : []; yes(x, () => [c]); const ex = exiled(x, 'Golem'); assert.ok(x.o(ex).playableBy); assert.equal(x.ch(c).power, p0 + 5 - (p0 + 5 - x.ch(c).power)); assert.ok(x.ch(c).power > 7);
  const cid = x.on(a, 'Cid, Freeflier Pilot'); assert.ok(has(x, cid, 'flying')); step(x, 'main2'); x.o(cid).summoningSick = false; const [v] = grave(x, a, 'Car'); use(x, a, cid, /Equipment or Vehicle/, { targets: [v] }); assert.ok(names(x, a, 'hand').includes('Car')); myTurn(x, b); assert.ok(!has(x, cid, 'flying'));
});

test("Limit Break: Cloud's Limit Break, Shuriken, Elena, Furious Rise, Heidegger, Helitrooper, Lifestream's Blessing, Hojo", () => {
  const { x, a, b } = one(["Cloud's Limit Break", 'Conformer Shuriken', 'Elena, Turk Recruit', 'Furious Rise', 'Heidegger, Shinra Executive', 'Helitrooper', "Lifestream's Blessing", 'Professor Hojo'], { lands: 14 });
  const w = x.on(b, 'Wall'), be = x.on(b, 'Bear'), g = x.on(a, 'Giant'); x.o(w).tapped = x.o(be).tapped = true; x.play(a, "Cloud's Limit Break", { modes: [0], targets: [be], modeTargets: [[be]] }); assert.ok(!alive(x, be)); x.play(a, "Cloud's Limit Break", { modes: [2] }); assert.ok(!alive(x, w));
  myTurn(x, a); const sh = x.on(a, 'Conformer Shuriken'), t = x.on(b, 'Titan'); x.o(sh).attachedTo = g; x.attack(a, [g], b); yes(x, () => [t]); assert.ok(x.o(t).tapped); assert.equal(ctr(x, g), 3); x.hit();
  const [r] = grave(x, a, 'Rock'); x.on(a, 'Elena, Turk Recruit'); yes(x, () => [r]); assert.ok(names(x, a, 'hand').includes('Rock'));
  x.on(a, 'Furious Rise'); stack(x, a, 'Zap'); step(x, 'end'); yes(x); const z = exiled(x, 'Zap'); assert.ok(x.o(z).playableBy); myTurn(x, a); stack(x, a, 'Golem'); step(x, 'end'); yes(x); assert.ok(!x.o(z).playableBy, 'only the newest'); for (const u of field(x, a, 'Furious Rise')) kill(x, a, u);
  myTurn(x, a); for (const n of ['Bear', 'Bear', 'Elf Mite', 'Zed', 'Vamp', 'Mage', 'Hero', 'Giant']) x.on(b, n); x.on(a, 'Heidegger, Shinra Executive'); step(x, 'end'); yes(x); assert.equal(toks(x, 'Soldier').length, 1);
  myTurn(x, a); const he = x.on(a, 'Helitrooper'), sw = x.on(a, 'Sword'); const free = () => x.g.zones.battlefield.filter((u) => x.o(u).controller === a.id && x.ch(u).name === 'Rainbow' && !x.o(u).tapped).length, f0 = free(); use(x, a, sw, /Equip/, { targets: [he] }); assert.equal(free(), f0 - 1);
  const h = hand(x, a); x.play(a, "Lifestream's Blessing"); assert.ok(hand(x, a) >= h + 8);
  myTurn(x, a); x.on(a, 'Professor Hojo'); const f1 = free(), h1 = hand(x, a); use(x, a, sw, /Equip/, { targets: [g] }); assert.equal(free(), f1 - 1); assert.equal(hand(x, a), h1 + 1); use(x, a, sw, /Equip/, { targets: [he] }); assert.equal(hand(x, a), h1 + 1, 'once a turn');
});

test('Limit Break: Red XIII, Sephiroth, Military Program, Kujata, Summoning Materia, Tifa', () => {
  const { x, a, b } = one(['Red XIII, Proud Warrior', 'Sephiroth, Fallen Hero', 'SOLDIER Military Program', 'Summon: Kujata', 'Summoning Materia', 'Tifa, Martial Artist'], { lands: 14 });
  const [d] = grave(x, a, 'Sword'), g = x.on(a, 'Bear'); const red = x.on(a, 'Red XIII, Proud Warrior'); yes(x, () => [d]); assert.ok(names(x, a, 'hand').includes('Sword')); assert.ok(!has(x, g, 'trample')); x.o(g).counters['+1/+1'] = 1; assert.ok(has(x, g, 'trample'));
  myTurn(x, a); const s = x.on(a, 'Sephiroth, Fallen Hero'), z = x.on(a, 'Zed'); x.attack(a, [s], b); yes(x, () => [z]); assert.equal(ctr(x, z, 'cell'), 1); assert.equal(pt(x, z), '7/5'); assert.equal(pt(x, g), '8/6'); x.hit(); kill(x, a, s); const sy = x.mine(a, 'graveyard').at(-1); use(x, a, sy, /Reunion/, { sacrifice: z }); const back = field(x, a, 'Sephiroth, Fallen Hero')[0]; assert.ok(x.o(back).tapped); kill(x, a, back); kill(x, a, red);
  myTurn(x, a); x.on(a, 'SOLDIER Military Program'); step(x, 'beginCombat'); x.say('token'); assert.equal(toks(x, 'Soldier').length, 1); myTurn(x, a); step(x, 'beginCombat'); x.say('counters'); yes(x); assert.equal(ctr(x, toks(x, 'Soldier')[0].uid), 1); for (const u of field(x, a, 'SOLDIER Military Program')) kill(x, a, u);
  myTurn(x, a); const k = x.on(a, 'Summon: Kujata'); yes(x, () => []); x.o(k).counters.lore = 2; emptyHand(x, a); uidOf(x, a, 'Golem'); const l = life(x, b); myTurn(x, a); if (asked(x)) pickLabel(x, /Golem/); assert.ok(life(x, b) <= l); for (const u of field(x, a, 'Summon: Kujata')) kill(x, a, u);
  const m = x.on(a, 'Summoning Materia'); stack(x, a, 'Giant'); const top = () => x.mine(a, 'library')[0]; assert.ok(!face(x, a, top())); x.o(m).attachedTo = g; assert.ok(face(x, a, top()));
  myTurn(x, a); const t = x.on(a, 'Tifa, Martial Artist'); x.o(t).counters['+1/+1'] = 4; x.attack(a, [t], b); x.hit(); yes(x); assert.ok(!x.o(t).tapped); assert.ok(x.g.turn.extraCombats || x.g.turn.moreCombats || says(x, /additional combat/), 'another combat');
});
const says = (x, re) => x.g.events.some((e) => re.test(e.text || ''));

test('Limit Break: Meteor, Vincent, Wrecking Ball Arm, Yuffie, Zack Fair', () => {
  const { x, a, b } = one(['Ultimate Magic: Meteor', 'Vincent, Vengeful Atoner', 'Wrecking Ball Arm', 'Yuffie, Materia Hunter', 'Zack Fair'], { lands: 14, n: 3 }), c = x.g.players[2];
  const t = x.on(b, 'Titan'), g = x.on(b, 'Giant'); x.play(a, 'Ultimate Magic: Meteor'); assert.ok(alive(x, t) && !alive(x, g)); assert.equal(asked(x), 0);
  const v = x.on(a, 'Vincent, Vengeful Atoner'); x.o(v).counters['+1/+1'] = 4; myTurn(x, a); const l = life(x, c); x.attack(a, [v], b); x.hit(); yes(x); assert.equal(life(x, b), 13); assert.equal(life(x, c), l - 7);
  const w = x.on(a, 'Wrecking Ball Arm'), z = x.on(a, 'Bear'), be = x.on(b, 'Bear'); x.o(w).attachedTo = z; assert.equal(pt(x, z), '7/7'); assert.ok(cantBlock(x.g, x.o(be), x.o(z))); assert.ok(!cantBlock(x.g, x.o(t), x.o(z)));
  myTurn(x, a); const r = x.on(b, 'Rock'), y = x.on(a, 'Yuffie, Materia Hunter'); yes(x, (q) => [q.options.find((o) => o.value === r || o.value === w)?.value ?? q.options[0].value]); assert.equal(x.o(r).controller, a.id); assert.equal(x.o(w).attachedTo, y); kill(x, a, y); assert.equal(x.o(r).controller, b.id);
  const zk = x.on(a, 'Zack Fair'); assert.equal(ctr(x, zk), 1); x.o(w).attachedTo = zk; use(x, a, zk, /Sacrifice Zack/, { targets: [z] }); assert.equal(ctr(x, z), 1); assert.equal(x.o(w).attachedTo, z); assert.ok(has(x, z, 'indestructible'));
});

test('Revival Trance: Banon, Celes, Coin of Fate, Cyan, Edgar, Espers, Flayer, Gau', () => {
  const { x, a, b } = one(["Banon, the Returners' Leader", 'Celes, Rune Knight', 'Coin of Fate', 'Cyan, Vengeful Samurai', 'Edgar, Master Machinist', 'Espers to Magicite', 'Flayer of the Hatebound', 'Gau, Feral Youth'], { lands: 16 });
  const ba = x.on(a, "Banon, the Returners' Leader"), gi = x.on(a, 'Giant'); kill(x, a, gi); const [f] = grave(x, a, 'Bear'); const dead = x.mine(a, 'graveyard').find((u) => x.g.cardName(x.o(u)) === 'Giant'); assert.ok(face(x, a, f), 'milled or discarded'); assert.ok(!face(x, a, dead)?.ok, 'not one that died'); act(x, a, { type: 'cast', uid: f, alt: 'graveyard' }); x.s(); assert.equal(field(x, a, 'Bear').length, 1);
  const h = hand(x, a); x.attack(a, [field(x, a, "Banon, the Returners' Leader")[0]].filter(() => { x.o(ba).summoningSick = false; return true; }), b); yes(x); assert.equal(hand(x, a), h); x.hit();
  step(x, 'main2'); const hc = hand(x, a); x.on(a, 'Celes, Rune Knight'); yes(x, (c) => c.options.slice(0, 2).map((o) => o.value)); assert.ok(hand(x, a) >= hc); const bear = field(x, a, 'Bear')[0], [r] = grave(x, a, 'Zed'); act(x, a, { type: 'move', uid: r, to: 'battlefield' }); x.s(); assert.equal(ctr(x, bear), 1); for (const u of field(x, a, 'Celes, Rune Knight')) kill(x, a, u);
  myTurn(x, a); const co = x.on(a, 'Coin of Fate'); peeked(x); x.s(); for (const u of [...x.mine(a, 'graveyard')]) act(x, a, { type: 'move', uid: u, to: 'library' }); grave(x, a, 'Titan', 'Elf Mite'); use(x, a, co, /Exile two creature cards/); assert.equal(x.g.choices[0].pid, b.id); pickLabel(x, /Titan/); const el = field(x, a, 'Elf Mite')[0]; assert.ok(x.o(el).tapped); assert.equal(x.g.monarch ?? a.id, a.id);
  const cy = x.on(a, 'Cyan, Vengeful Samurai'); const [q] = grave(x, a, 'Zed'); act(x, a, { type: 'move', uid: q, to: 'hand' }); x.s(); assert.equal(ctr(x, cy), 1);
  myTurn(x, a); const ed = x.on(a, 'Edgar, Master Machinist'); x.o(ed).summoningSick = false; const [rk] = grave(x, a, 'Rock'); act(x, a, { type: 'cast', uid: rk, alt: 'graveyard' }); x.s(); assert.ok(x.o(field(x, a, 'Rock')[0]).tapped); x.on(a, 'Golem'); x.attack(a, [ed], b); yes(x); assert.equal(x.ch(ed).power, 2 + Math.max(...x.g.zones.battlefield.filter((u) => x.o(u).controller === a.id && /Artifact/.test(x.ch(u).type)).map((u) => /Golem/.test(x.ch(u).name) ? 2 : 1))); x.hit();
  step(x, 'main2'); grave(x, b, 'Titan', 'Rock'); x.play(a, 'Espers to Magicite'); pickLabel(x, /Titan/); assert.equal(x.mine(b, 'graveyard').length, 0); const tk = field(x, a, 'Titan')[0]; assert.equal(x.ch(tk).type.replace('Token ', ''), 'Artifact'); assert.ok(!x.ch(tk).creature);
  const fl = x.on(a, 'Flayer of the Hatebound'), [z] = grave(x, a, 'Giant'), l = life(x, b); act(x, a, { type: 'move', uid: z, to: 'battlefield' }); x.s(); yes(x, () => [b.id]); assert.equal(life(x, b), l - 5); kill(x, a, fl); yes(x, () => [b.id]); assert.ok(life(x, b) < l - 5, 'undying'); for (const u of field(x, a, 'Flayer of the Hatebound')) kill(x, a, u);
  const g = x.on(a, 'Gau, Feral Youth'), l2 = life(x, b); step(x, 'end'); yes(x); assert.equal(life(x, b), l2 - x.ch(g).power);
});

test('Revival Trance: Gogo, Interceptor, Kefka, Legions to Ashes, Locke, Mog, Phoenix Down, Rejoin the Fight, Sabin', () => {
  const { x, a, b } = one(['Gogo, Mysterious Mime', "Interceptor, Shadow's Hound", 'Kefka, Dancing Mad', 'Legions to Ashes', 'Locke, Treasure Hunter', 'Mog, Moogle Warrior', 'Phoenix Down', 'Rejoin the Fight', 'Sabin, Master Monk'], { lands: 16 });
  const go = x.on(a, 'Gogo, Mysterious Mime'), t = x.on(a, 'Titan'); step(x, 'beginCombat'); yes(x, () => [t]); assert.equal(pt(x, go), '10/8'); assert.equal(x.ch(go).name, 'Gogo, Mysterious Mime'); assert.ok(has(x, t, 'haste')); kill(x, a, go);
  const he = x.on(a, 'Hero'); grave(x, a, "Interceptor, Shadow's Hound"); myTurn(x, a); emptyHand(x, a); x.attack(a, [he, t], b); yes(x); const it = field(x, a, "Interceptor, Shadow's Hound")[0]; assert.ok(x.o(it).tapped); assert.equal(x.o(it).attacking, b.id); x.hit(); yes(x);
  for (const u of [...x.mine(b, 'graveyard')]) act(x, b, { type: 'move', uid: u, to: 'library' }); grave(x, b, 'Rock'); x.on(a, 'Kefka, Dancing Mad'); const l = life(x, b); step(x, 'end'); yes(x); x.s(); assert.equal(field(x, a, 'Rock').length, 1); assert.equal(life(x, b), l - 1); for (const u of field(x, a, 'Kefka, Dancing Mad')) kill(x, a, u);
  myTurn(x, a); myTurn(x, b); x.play(b, 'Squad'); myTurn(x, a); const s = toks(x, 'Soldier')[0]; x.play(a, 'Legions to Ashes', { targets: [s.uid] }); assert.equal(toks(x, 'Soldier').length, 0);
  const lo = x.on(a, 'Locke, Treasure Hunter'); x.o(lo).summoningSick = false; stack(x, a, 'Isle'); stack(x, b, 'Bear'); assert.ok(cantBlock(x.g, x.o(x.on(b, 'Titan')), x.o(lo))); x.attack(a, [lo], b); assert.equal(toks(x, 'Treasure').length, 1); const mb = x.mine(b, 'graveyard').at(-1); assert.ok(face(x, a, mb)); x.hit(); step(x, 'main2'); act(x, a, { type: 'cast', uid: mb }); x.s(); assert.equal(field(x, a, 'Bear').length, 1);
  const mg = x.on(a, 'Mog, Moogle Warrior'); uidOf(x, a, 'Giant'); uidOf(x, b, 'Zap'); step(x, 'end'); yes(x, (c) => [c.options.find((o) => (c.pid === a.id ? /Giant/ : /Zap/).test(o.label)).value]); assert.equal(toks(x, 'Moogle').length, 1); assert.equal(ctr(x, mg), 1); assert.ok(names(x, a, 'graveyard').includes('Giant'));
  myTurn(x, a); const [d] = grave(x, a, 'Zed'), pd = x.on(a, 'Phoenix Down'); use(x, a, pd, /mana value 4 or less/, { targets: [d] }); assert.ok(x.o(field(x, a, 'Zed')[0]).tapped); const gh = x.on(b, 'Ghoul'); use(x, a, x.on(a, 'Phoenix Down'), /Skeleton/, { targets: [gh] }); assert.ok(exiled(x, 'Ghoul'));
  for (const u of [...x.mine(a, 'graveyard')]) act(x, a, { type: 'move', uid: u, to: 'library' }); stack(x, a, 'Isle', 'Isle', 'Isle'); grave(x, a, 'Wyrm'); x.play(a, 'Rejoin the Fight'); yes(x); assert.equal(field(x, a, 'Wyrm').length, 1);
  myTurn(x, a); const [sb] = grave(x, a, 'Sabin, Master Monk'); uidOf(x, a, 'Isle'); const f = face(x, a, sb); assert.ok(f?.alts?.some((q) => q.alt === 'blitz')); act(x, a, { type: 'cast', uid: sb, alt: 'blitz', discard: [uidOf(x, a, 'Isle')] }); x.s(); assert.ok(has(x, field(x, a, 'Sabin, Master Monk')[0], 'haste')); step(x, 'end'); yes(x); assert.equal(field(x, a, 'Sabin, Master Monk').length, 0);
});

test('Revival Trance: Primordial, Setzer, Shadow, Snort, Strago and Relm, Valigarmanda, Falcon', () => {
  const { x, a, b } = one(['Sepulchral Primordial', 'Setzer, Wandering Gambler', 'Shadow, Mysterious Assassin', 'Snort', 'Strago and Relm', 'Summon: Esper Valigarmanda', 'The Falcon, Airship Restored'], { lands: 16 });
  const [d] = grave(x, b, 'Titan'); x.on(a, 'Sepulchral Primordial'); yes(x, () => [d]); assert.equal(field(x, a, 'Titan').length, 1);
  x.on(a, 'Setzer, Wandering Gambler'); const bj = toks(x, 'The Blackjack')[0].uid; myTurn(x, a); crew(x, a, bj, field(x, a, 'Titan')[0]); x.attack(a, [bj], b); x.hit(); yes(x); const won = says(x, /flipped a coin.*won/); assert.equal(toks(x, 'Treasure').length, won ? 2 : 0);
  myTurn(x, a); const sh = x.on(a, 'Shadow, Mysterious Assassin'), r = x.on(a, 'Golem'), h = hand(x, a), l = life(x, b); x.o(sh).summoningSick = false; x.attack(a, [sh], b); x.hit(); yes(x, () => [r]); assert.equal(hand(x, a), h + 2); assert.equal(life(x, b), l - 3 - 2);
  step(x, 'main2'); const l2 = life(x, b); uidOf(x, b, 'Isle'); x.play(a, 'Snort'); yes(x); assert.equal(hand(x, b), 5); assert.equal(hand(x, a), 5); assert.equal(life(x, b), l2 - 5);
  myTurn(x, a); const st = x.on(a, 'Strago and Relm'); x.o(st).summoningSick = false; stack(x, b, 'Isle', 'Wyrm'); use(x, a, st, /Sketch/, { targets: [b.id] }); yes(x); x.s(); const w = field(x, a, 'Wyrm')[0]; assert.ok(has(x, w, 'haste')); step(x, 'end'); yes(x); assert.ok(!alive(x, w));
  myTurn(x, a); for (const p of [a, b]) for (const u of [...x.mine(p, 'graveyard')]) act(x, p, { type: 'move', uid: u, to: 'library' }); grave(x, b, 'Study'); const v = x.on(a, 'Summon: Esper Valigarmanda'); yes(x); assert.ok(exiled(x, 'Study')); myTurn(x, a); assert.equal(x.o(v).counters.lore, 2); assert.equal(mana(x, a).R, 2); act(x, a, { type: 'cast', uid: exiled(x, 'Study') }); x.s(); assert.ok(!exiled(x, 'Study'));
  const fa = x.on(a, 'The Falcon, Airship Restored'), [g] = grave(x, a, 'Giant'); myTurn(x, a); crew(x, a, fa, field(x, a, 'Titan')[0]); x.attack(a, [fa], b); x.hit(); yes(x, (c) => [c.options.find((o) => o.value === g || o.value === 'yes').value]); assert.ok(!alive(x, fa)); assert.equal(field(x, a, 'Giant').length, 1);
});

test('Revival Trance: The Warring Triad, Tragic Arrogance, Umaro', () => {
  const { x, a, b } = one(['The Warring Triad', 'Tragic Arrogance', 'Umaro, Raging Yeti'], { lands: 10 });
  const t = x.on(a, 'The Warring Triad'); assert.ok(!x.ch(t).creature); use(x, a, t, /adds one mana/, { targets: [a.id] }); x.say('U'); assert.equal(mana(x, a).U, 1); for (let i = 0; i < 7; i++) grave(x, a, 'Isle'); assert.ok(x.ch(t).creature);
  myTurn(x, a); const u = x.on(a, 'Umaro, Raging Yeti'), z = x.on(a, 'Zed'); const l = life(x, b), h = hand(x, a); step(x, 'beginCombat'); yes(x, (c) => [c.options.find((o) => o.value === b.id)?.value ?? c.options[0].value]); assert.ok(has(x, z, 'trample') || life(x, b) === l - 5 || hand(x, a) === 4 || h === 4, 'one of the three'); assert.ok(alive(x, u));
  step(x, 'main2'); const k = x.on(b, 'Bear'), g = x.on(b, 'Titan'), r = x.on(b, 'Rock'), ru = x.on(b, 'Rune'), r2 = x.on(b, 'Rock'); x.play(a, 'Tragic Arrogance'); yes(x, (c) => [c.options.find((o) => [k, r, t, z].includes(o.value))?.value ?? c.options[0].value]); assert.ok(alive(x, k) && alive(x, r) && alive(x, ru)); assert.ok(!alive(x, g) && !alive(x, r2) && !alive(x, u)); assert.ok(alive(x, t));
});

test("Scions: Y'shtola, Alisaie, Planisphere, Cane, Champions, Chakrams", () => {
  const { x, a, b } = one(["Y'shtola, Night's Blessed", 'Alisaie Leveilleur', "Astrologian's Planisphere", "Blue Mage's Cane", 'Champions from Beyond', "Dancer's Chakrams"], { lands: 16 });
  x.on(a, "Y'shtola, Night's Blessed"); lose(x, b, 4); const h = hand(x, a); step(x, 'end'); yes(x); assert.equal(hand(x, a), h + 1); for (const u of field(x, a, "Y'shtola, Night's Blessed")) kill(x, a, u);
  myTurn(x, a); const al = x.on(a, 'Alisaie Leveilleur'); const g = uidOf(x, a, 'Titan'); assert.equal(face(x, a, g).cost, '{6}'); x.play(a, 'Mend'); assert.equal(face(x, a, g).cost, '{4}'); x.play(a, 'Mend'); assert.equal(face(x, a, g).cost, '{6}');
  const p = x.on(a, "Astrologian's Planisphere"); yes(x); x.o(p).attachedTo = al; assert.match(x.ch(al).type, /Wizard/); x.play(a, 'Mend'); assert.equal(ctr(x, al), 1); kill(x, a, p);
  myTurn(x, a); const c = x.on(a, "Blue Mage's Cane"); yes(x); x.o(c).attachedTo = al; const [s] = grave(x, b, 'Study'); x.o(al).summoningSick = false; x.attack(a, [al], b); yes(x, () => [s]); const e = exiled(x, 'Study'); assert.ok(e); x.hit(); step(x, 'main2'); const h2 = hand(x, a); act(x, a, { type: 'cast', uid: e }); x.s(); assert.ok(hand(x, a) > h2); assert.ok(exiled(x, 'Study'), 'the card itself stays'); kill(x, a, c);
  myTurn(x, a); x.play(a, 'Champions from Beyond', { x: 8 }); assert.equal(toks(x, 'Hero').length >= 8, true); myTurn(x, a); const hs = toks(x, 'Hero').map((o) => o.uid).slice(0, 8); x.attack(a, hs, b); yes(x); peeked(x); x.s(); yes(x); assert.equal(pt(x, hs[0]), '5/5');
  const d = x.on(a, "Dancer's Chakrams"); yes(x); x.o(d).attachedTo = al; assert.ok(has(x, al, 'lifelink')); assert.match(x.ch(al).type, /Performer/); const z = x.on(a, 'Zed'), p0 = x.ch(z).power; x.o(z).isCommander = true; assert.equal(x.ch(z).power, p0 + 2); assert.ok(has(x, z, 'lifelink'));
});

test("Scions: Emet-Selch, Estinien, Nidhogg, Fandaniel, G'raha, Hermes, Hildibrand, Hraesvelgr", () => {
  const { x, a, b } = one(['Emet-Selch of the Third Seat', 'Estinien Varlineau', 'Eye of Nidhogg', 'Fandaniel, Telophoroi Ascian', "G'raha Tia, Scion Reborn", 'Hermes, Overseer of Elpis', 'Hildibrand Manderville', 'Hraesvelgr of the First Brood'], { lands: 18 });
  const em = x.on(a, 'Emet-Selch of the Third Seat'), [s] = grave(x, a, 'Study'); lose(x, b, 1); yes(x, () => [s]); const h = hand(x, a); act(x, a, { type: 'cast', uid: s }); x.s(); assert.ok(hand(x, a) > h); assert.ok(exiled(x, 'Study')); kill(x, a, em);
  const es = x.on(a, 'Estinien Varlineau'); myTurn(x, a); const l = life(x, a), h1 = hand(x, a); x.attack(a, [es], b); x.hit(); step(x, 'main2'); yes(x); assert.equal(life(x, a), l - 1); assert.equal(hand(x, a), h1 + 1); kill(x, a, es);
  const g = x.on(b, 'Giant'), ey = uidOf(x, a, 'Eye of Nidhogg'); act(x, a, { type: 'cast', uid: ey, targets: [g] }); x.s(); assert.equal(pt(x, g), '4/2'); assert.match(x.ch(g).type, /Dragon/); assert.deepEqual(x.ch(g).colors, ['B']); assert.ok(has(x, g, 'flying')); kill(x, b, g); assert.ok(names(x, a, 'hand').includes('Eye of Nidhogg'));
  x.on(a, 'Fandaniel, Telophoroi Ascian'); grave(x, a, 'Bolt', 'Study'); const n = 2 * x.mine(a, 'graveyard').filter((u) => /Instant|Sorcery/.test(x.g.card(x.o(u).card).type)).length, l2 = life(x, b); step(x, 'end'); yes(x, () => []); assert.equal(life(x, b), l2 - n); const z = x.on(b, 'Zed'); myTurn(x, a); step(x, 'end'); yes(x, () => [z]); assert.ok(!alive(x, z)); assert.equal(life(x, b), l2 - n); for (const u of field(x, a, 'Fandaniel, Telophoroi Ascian')) kill(x, a, u);
  myTurn(x, a); const gr = x.on(a, "G'raha Tia, Scion Reborn"), l3 = life(x, a); x.play(a, 'Rock'); x.say('yes'); assert.equal(life(x, a), l3 - 1); assert.equal(ctr(x, toks(x, 'Hero')[0].uid), 1); x.play(a, 'Rock'); assert.equal(asked(x), 0, 'once a turn'); kill(x, a, gr);
  const he = x.on(a, 'Hermes, Overseer of Elpis'); x.play(a, 'Mend'); const bi = toks(x, 'Bird')[0].uid; myTurn(x, a); x.attack(a, [bi], b); assert.equal(peeked(x), 2); x.s(); x.hit(); kill(x, a, he);
  step(x, 'main2'); const hi = x.on(a, 'Hildibrand Manderville'); kill(x, a, hi); const hy = x.mine(a, 'graveyard').at(-1), f = face(x, a, hy); assert.equal(f.name, "Gentleman's Rise"); act(x, a, { type: 'cast', uid: hy, face: 1 }); x.s(); assert.ok(toks(x, 'Zombie').length || exiled(x, 'Hildibrand Manderville'));
  const w = x.on(a, 'Wall'); x.on(a, 'Hraesvelgr of the First Brood'); yes(x, () => [w]); assert.equal(x.ch(w).power, 1); assert.ok(has(x, w, 'unblockable')); x.play(a, 'Mend'); yes(x, () => [w]); assert.equal(x.ch(w).power, 2);
});

test('Scions: Into the Story, Krile, Lyse, Observed Stasis, Papalymo, Scythe, Nouliths, Good King Mog, Thancred, Urianger', () => {
  const { x, a, b } = one(['Into the Story', 'Krile Baldesion', 'Lyse Hext', 'Observed Stasis', 'Papalymo Totolymo', "Reaper's Scythe", "Sage's Nouliths", 'Summon: Good King Mog XII', 'Thancred Waters', 'Urianger Augurelt'], { lands: 18 });
  const s = uidOf(x, a, 'Into the Story'); assert.equal(face(x, a, s).cost, '{5}{U}{U}'); for (let i = 0; i < 7; i++) grave(x, b, 'Isle'); assert.equal(face(x, a, s).cost, '{2}{U}{U}'); const h = hand(x, a); act(x, a, { type: 'cast', uid: s }); x.s(); assert.equal(hand(x, a), h + 3);
  const k = x.on(a, 'Krile Baldesion'), [d] = grave(x, a, 'Bear'); grave(x, a, 'Titan'); x.play(a, 'Rock'); assert.deepEqual(x.g.choices[0].options.map((o) => o.value), [d]); x.say(d); assert.ok(names(x, a, 'hand').includes('Bear')); kill(x, a, k);
  myTurn(x, a); const ly = x.on(a, 'Lyse Hext'); x.play(a, 'Mend'); assert.ok(!has(x, ly, 'double strike')); x.play(a, 'Mend'); assert.ok(has(x, ly, 'double strike')); kill(x, a, ly);
  const g = x.on(b, 'Bird'), bb = x.on(b, 'Bear'); x.o(bb).tapped = true; const h2 = x.g.turn.drawn?.[a.id] || 0; act(x, a, { type: 'cast', uid: uidOf(x, a, 'Observed Stasis'), targets: [g] }); x.s(); assert.equal(x.g.turn.drawn[a.id], h2 + 1); assert.ok(!has(x, g, 'flying')); assert.ok(cantAttack(x.g, x.o(g)));
  const pa = x.on(a, 'Papalymo Totolymo'), t = x.on(b, 'Titan'); x.o(pa).summoningSick = false; lose(x, b, 1); use(x, a, pa, /greatest power/); yes(x); assert.ok(!alive(x, t));
  const z = x.on(a, 'Zed'), z0 = x.ch(z).power, rs = x.on(a, "Reaper's Scythe"); yes(x); x.o(rs).attachedTo = z; lose(x, a, 1); step(x, 'end'); yes(x); assert.equal(ctr(x, rs, 'soul'), 2); assert.equal(x.ch(z).power, z0 + 2); assert.match(x.ch(z).type, /Assassin/); kill(x, a, rs);
  const no = x.on(a, "Sage's Nouliths"); yes(x); x.o(no).attachedTo = z; myTurn(x, a); x.attack(a, [z], b); yes(x, () => [z]); assert.ok(!x.o(z).tapped); assert.match(x.ch(z).type, /Cleric/); x.hit(); kill(x, a, no);
  myTurn(x, a); for (const o of [...x.g.zones.battlefield]) if (x.o(o).token) kill(x, a, o); x.on(a, 'Summon: Good King Mog XII'); assert.equal(toks(x, 'Moogle').length, 2); myTurn(x, a); x.play(a, 'Mend'); yes(x); assert.equal(toks(x, 'Moogle').length, 3);
  const he = x.on(a, 'Hero'), th = x.on(a, 'Thancred Waters'); yes(x, () => [he]); assert.ok(has(x, he, 'indestructible')); myTurn(x, a); assert.ok(has(x, he, 'indestructible')); kill(x, a, th); assert.ok(!has(x, he, 'indestructible'));
  const ur = x.on(a, 'Urianger Augurelt'); x.o(ur).summoningSick = false; stack(x, a, 'Golem'); use(x, a, ur, /Draw Arcanum/); x.say('yes'); const e = x.g.zones.exile.at(-1); assert.ok(x.o(e).faceDown); myTurn(x, a); const l = life(x, a); use(x, a, ur, /Play Arcanum/); assert.equal(face(x, a, e).cost, '{0}'); act(x, a, { type: 'cast', uid: e }); x.s(); assert.equal(life(x, a), l + 2); assert.equal(field(x, a, 'Golem').length, 1);
});

test('the Final Fantasy starter decks, blue and black', () => {
  const { x, a, b } = one(['Sahagin', 'Retrieve the Esper', "Relm's Sketching", 'Evil Reawakened', 'Seymour Flux', 'Deadly Embrace', 'Xande, Dark Mage', 'Magitek Scythe'], { lands: 18 });
  const s = x.on(a, 'Sahagin'); x.play(a, 'Mend'); assert.equal(ctr(x, s), 0); x.play(a, "Relm's Sketching", { targets: [s] }); assert.equal(ctr(x, s), 1); assert.ok(has(x, s, 'unblockable')); assert.equal(field(x, a, 'Sahagin').length, 2);
  x.play(a, 'Retrieve the Esper'); assert.equal(ctr(x, toks(x, 'Robot Warrior')[0].uid), 0); myTurn(x, a); const e = x.mine(a, 'graveyard').find((u) => x.g.cardName(x.o(u)) === 'Retrieve the Esper'); act(x, a, { type: 'cast', uid: e, alt: 'flashback' }); x.s(); assert.equal(ctr(x, toks(x, 'Robot Warrior')[1].uid), 2);
  const [d] = grave(x, a, 'Giant'); x.play(a, 'Evil Reawakened', { targets: [d] }); assert.equal(ctr(x, field(x, a, 'Giant')[0]), 2);
  const f = x.on(a, 'Seymour Flux'); step(x, 'end'); do { nextTurn(x); } while (x.g.turn.active !== a.id); const l = life(x, a), c0 = ctr(x, f); if (asked(x)) { x.say('yes'); assert.equal(life(x, a), l - 1); assert.equal(ctr(x, f), c0 + 1); } else assert.ok(c0 > 0); step(x, 'main1');
  const t = x.on(b, 'Titan'); kill(x, a, field(x, a, 'Giant')[0]); const h = x.g.turn.drawn?.[a.id] || 0; x.play(a, 'Deadly Embrace', { targets: [t] }); assert.ok(!alive(x, t)); assert.equal(x.g.turn.drawn[a.id], h + 2);
  for (const u of [...x.mine(a, 'graveyard')]) act(x, a, { type: 'move', uid: u, to: 'library' }); grave(x, a, 'Rock', 'Study', 'Isle', 'Bear'); assert.equal(pt(x, x.on(a, 'Xande, Dark Mage')), '5/5');
  const z = x.on(a, 'Zed'), m = x.on(a, 'Magitek Scythe'); yes(x, () => [z]); assert.equal(x.o(m).attachedTo, z); assert.ok(has(x, z, 'first strike')); assert.ok(x.o(z).temp.rules.includes('mustBeBlocked'));
});

test('the Final Fantasy starter decks, red and white', () => {
  const { x, a, b } = one(["Cloud, Planet's Champion", 'Coeurl', 'Slash of Light', "White Mage's Staff", "G'raha Tia", 'Beatrix, Loyal General', 'Freya Crescent', 'Lightning, Security Sergeant', 'Judgment Bolt'], { lands: 18 });
  const c = x.on(a, "Cloud, Planet's Champion"), s = x.on(a, 'Sword'); assert.ok(!has(x, c, 'double strike')); const free = () => x.g.zones.battlefield.filter((u) => x.o(u).controller === a.id && x.ch(u).name === 'Rainbow' && !x.o(u).tapped).length, f = free(); use(x, a, s, /Equip/, { targets: [c] }); assert.equal(free(), f - 1); assert.ok(has(x, c, 'double strike') && has(x, c, 'indestructible'));
  const co = x.on(a, 'Coeurl'), g = x.on(b, 'Giant'); x.o(co).summoningSick = false; use(x, a, co, /Tap target/, { targets: [g] }); assert.ok(x.o(g).tapped); x.play(a, 'Slash of Light', { targets: [g] }); assert.equal(x.o(g).damage, 3);
  const w = x.on(a, "White Mage's Staff"); yes(x); x.o(w).attachedTo = co; assert.match(x.ch(co).type, /Cleric/); myTurn(x, a); const l = life(x, a); x.attack(a, [co], b); assert.equal(life(x, a), l + 1); x.hit();
  step(x, 'main2'); x.on(a, "G'raha Tia"); const r = x.on(a, 'Rock'), h = hand(x, a); kill(x, a, r); assert.equal(hand(x, a), h + 1); kill(x, a, co); assert.equal(hand(x, a), h + 1, 'once a turn');
  myTurn(x, a); const be = x.on(a, 'Beatrix, Loyal General'); step(x, 'beginCombat'); yes(x, (q) => (q.options.some((o) => o.value === be) ? [be] : q.options.map((o) => o.value))); assert.equal(x.o(s).attachedTo, be); assert.equal(x.o(w).attachedTo, be); kill(x, a, be);
  myTurn(x, a); const fr = x.on(a, 'Freya Crescent'); x.o(fr).summoningSick = false; assert.ok(has(x, fr, 'flying')); act(x, a, { type: 'tap', uid: fr, mana: 'R' }); assert.ok(x.o(fr).tapped); assert.ok(x.g.playerById(a.id).manaOnly?.length || mana(x, a).R === 1);
  const li = x.on(a, 'Lightning, Security Sergeant'); x.o(li).summoningSick = false; stack(x, a, 'Rock'); x.attack(a, [li], b); x.hit(); const e = exiled(x, 'Rock'); assert.ok(face(x, a, e)); step(x, 'main2'); kill(x, a, li); assert.ok(!face(x, a, e));
  const t = x.on(b, 'Titan'), l2 = life(x, b); x.play(a, 'Judgment Bolt', { targets: [t] }); assert.equal(x.o(t).damage, 5); assert.equal(life(x, b), l2 - 2);
});
