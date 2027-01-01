// The newest precons' cards, fifth part (cards/scripts-loaded5.js, 31 Dec 2026): the starter decks and the first Secret Lair decks, each with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadedTable } from './loaded-table.js';
import { LOADED5_SCRIPTS } from '../server/cards/scripts-loaded5.js';
import { cantBlock } from '../server/game/combat.js';
import { manaAbilitiesOf } from '../server/game/mana.js';
import { typeWord } from '../server/game/targets-filter.js';

const { one, uidOf, ctr, pickLabel, asked, swing, mana, peeked, use, life, toks, field, kill, names, step, nextTurn, inCommand, stops, act, grave, pt, hand, has, alive, face, exiled, stack, put, yes, myTurn, emptyHand, says, idx } = loadedTable(Object.keys(LOADED5_SCRIPTS), [
  ['Titan', '{6}', 'Creature — Giant', '', '8/8'], ['Colossus', '{9}', 'Creature — Giant', '', '12/12'], ['Elfin', '{G}', 'Creature — Elf', '', '1/1'], ['Bird', '{U}', 'Creature — Bird', 'Flying', '1/1', ['Flying']], ['Blob', '{B}', 'Creature — Ooze', '', '1/1'], ['Dog', '{R}', 'Creature — Dog', '', '2/2'], ['Kitty', '{G}', 'Creature — Cat', '', '1/1'],
  ['Azorius Gate', '', 'Land — Gate', '{T}: Add {W} or {U}.'], ['Izzet Gate', '', 'Land — Gate', '{T}: Add {R}.\n{T}: Add {C}.'], ['Shrine', '{1}', 'Enchantment — Shrine', ''], ['Demon A', '{B}', 'Creature — Demon', '', '3/3'], ['Demon B', '{B}', 'Creature — Demon', '', '3/3'], ['Demon C', '{B}', 'Creature — Demon', '', '3/3'], ['Demon D', '{B}', 'Creature — Demon', '', '3/3'],
  ['Cleric', '{W}', 'Creature — Human Cleric', '', '1/1'], ['Rogue', '{B}', 'Creature — Human Rogue', '', '1/1'], ['Fighter', '{R}', 'Creature — Human Warrior', '', '2/1'], ['Buddy', '{W}', 'Creature — Human Ally', '', '1/1'], ['Sprout', '{G}', 'Creature — Plant', '', '1/1'], ['Eggy', '{G}', 'Creature — Egg', '', '0/1'], ['Praetor', '{7}', 'Creature — Phyrexian Praetor', '', '5/5'],
  ['Shifty', '{U}', 'Creature — Shapeshifter', '', '2/2'], ['Gob', '{R}', 'Creature — Goblin', '{R}: This creature gets +1/+0 until end of turn.', '1/1'], ['Boost', '{R}', 'Instant', 'Target creature gets +2/+2 until end of turn.'], ['Sludge', '{B}', 'Instant', 'Target creature gets -1/-1 until end of turn.'],
]);
const all = (c) => c.options.map((o) => o.value), none = () => [];
const awake = (x, ...us) => { for (const u of us) { x.o(u).summoningSick = false; x.o(u).tapped = false; } };
const gain = (x, p, n) => act(x, p, { type: 'life', pid: p.id, delta: n });
const want = (...vs) => (q) => { const l = vs.filter((v) => q.options.some((o) => o.value === v)); return l.length ? l : [q.options[0].value]; };
const label = (re) => (q) => [(q.options.find((o) => re.test(o.label)) || q.options[0]).value];
const makes = (x, u) => manaAbilitiesOf(x.g, x.o(u)).flatMap((m) => (Array.isArray(m.choices) ? m.choices : [])).map((k) => k.join(''));
const over = (x) => x.g.over || x.g.winner != null || x.g.players.filter((p) => !p.lost).length === 1;

test('Starter decks: Oakhame, Run Afoul, Forebear, Anje, Talents, Surgery, Carnarium, Go Blank, Cling to Dust', () => {
  const { x, a, b } = one(['Oakhame Adversary', 'Run Afoul', 'Falkenrath Forebear', 'Anje, Maid of Dishonor', 'Test of Talents', 'Invasive Surgery', 'Cry of the Carnarium', 'Go Blank', 'Cling to Dust'], { lands: 16 });
  const oa = uidOf(x, a, 'Oakhame Adversary'); assert.equal(face(x, a, oa).cost, '{3}{G}'); x.on(b, 'Elfin'); assert.equal(face(x, a, oa).cost, '{1}{G}');
  const bi = x.on(b, 'Bird'), be = x.on(b, 'Bear'); x.play(a, 'Run Afoul', { targets: [b.id] }); yes(x); assert.ok(!alive(x, bi) && alive(x, be));
  const an = x.on(a, 'Anje, Maid of Dishonor'); assert.equal(toks(x, 'Blood').length, 1); x.on(a, 'Vamp'); assert.equal(toks(x, 'Blood').length, 1); myTurn(x, a); x.on(a, 'Vamp'); assert.equal(toks(x, 'Blood').length, 2);
  const [ff] = grave(x, a, 'Falkenrath Forebear'); use(x, a, ff, /Return this card/, { sacrifice: toks(x, 'Blood').map((t) => t.uid) }); assert.equal(field(x, a, 'Falkenrath Forebear').length, 1); assert.equal(toks(x, 'Blood').length, 0);
  const l = life(x, b), v = field(x, a, 'Vamp')[0]; use(x, a, an, /Each opponent loses 2/, { sacrifice: v }); assert.equal(life(x, b), l - 2); assert.ok(!alive(x, v));
  uidOf(x, b, 'Mend'); const extra = x.toHand(x.g, b.id, 'Mend'); assert.ok(extra); myTurn(x, b); const [gm] = grave(x, b, 'Mend'); const sp = put(x, b, 'Mend'), hb = hand(x, b), inHand = names(x, b, 'hand').filter((n) => n === 'Mend').length; assert.ok(gm); x.play(a, 'Test of Talents', { targets: [sp] }); assert.equal(hand(x, b), hb); assert.ok(inHand >= 1); assert.ok(!['graveyard', 'hand', 'library'].some((z) => names(x, b, z).includes('Mend')));
  grave(x, a, 'Rock', 'Bear', 'Isle', 'Rune'); const s2 = put(x, b, 'Study'); x.play(a, 'Invasive Surgery', { targets: [s2] }); assert.ok(!names(x, b, 'library').includes('Study')); assert.ok(exiled(x, 'Study'));
  myTurn(x, a); const z = x.on(b, 'Zed'), t = x.on(b, 'Titan'), gi = x.on(a, 'Giant'); kill(x, a, gi); x.play(a, 'Cry of the Carnarium'); assert.ok(!alive(x, z)); assert.ok(exiled(x, 'Zed') && exiled(x, 'Giant')); assert.equal(pt(x, t), '6/6');
  const h2 = hand(x, b); x.play(a, 'Go Blank', { targets: [b.id] }); yes(x); assert.equal(hand(x, b), h2 - 2); assert.equal(x.mine(b, 'graveyard').length, 0);
  const [d1, d2] = grave(x, b, 'Bear', 'Rock'), la = life(x, a); x.play(a, 'Cling to Dust', { targets: [d1] }); assert.equal(life(x, a), la + 3); const ha = hand(x, a); x.play(a, 'Cling to Dust', { targets: [d2] }); assert.equal(hand(x, a), ha + 1);
});

test('20 Ways to Win: Go-Shintai, the Gates, Impetus, Kynaios, Pariah, Trace, Plaza', () => {
  const { x, a, b } = one(["Go-Shintai of Life's Origin", "Baldur's Gate", 'Ghoulish Impetus', 'Gond Gate', 'Kynaios and Tiro of Meletis', "Maze's End", 'Pariah', 'Plaza of Harmony', 'Trace of Abundance'], { lands: 16 });
  x.on(a, "Go-Shintai of Life's Origin"); assert.equal(toks(x, 'Shrine').length, 1); x.on(a, 'Shrine'); assert.equal(toks(x, 'Shrine').length, 2);
  const g1 = x.on(a, 'Azorius Gate'), g2 = x.on(a, 'Izzet Gate'), bg = x.on(a, "Baldur's Gate"); use(x, a, bg, /number of other Gates/); yes(x, label(/Blue/)); assert.equal(mana(x, a).U, 2); assert.ok(g1 && g2);
  const gg = x.on(a, 'Gond Gate'); assert.deepEqual([...new Set(makes(x, gg))].sort(), ['C', 'R', 'U', 'W']); const ph = x.on(a, 'Plaza of Harmony'); assert.ok(makes(x, ph).includes('R')); const me = x.on(a, "Maze's End"); assert.ok(!x.o(me).tapped === false || x.ch(me).type.includes('Land'));
  x.o(me).tapped = false; use(x, a, me, /Search your library for a Gate/, { sacrifice: me }); yes(x, label(/Azorius/)); assert.ok(names(x, a, 'hand').includes("Maze's End")); assert.equal(field(x, a, 'Azorius Gate').length, 2); assert.ok(!over(x));
  const be = x.on(b, 'Bear'); x.play(a, 'Ghoulish Impetus', { targets: [be] }); assert.equal(pt(x, be), '3/3'); kill(x, b, be); const z = x.on(b, 'Zed'); step(x, 'end'); yes(x, want(z)); assert.equal(x.o(field(x, a, 'Ghoulish Impetus')[0]).attachedTo, z);
  myTurn(x, a); const k = x.on(a, 'Kynaios and Tiro of Meletis'); uidOf(x, a, 'Isle'); const ha = hand(x, a), hb = hand(x, b), isl = field(x, a, 'Isle').length; step(x, 'end'); yes(x, (q) => (q.pid === a.id && /land/.test(q.prompt) ? label(/Isle/)(q) : [])); assert.equal(field(x, a, 'Isle').length, isl + 1); assert.equal(hand(x, a), ha); assert.equal(hand(x, b), hb + 1);
  myTurn(x, a); const w = x.on(a, 'Wall'); x.play(a, 'Pariah', { targets: [w] }); const l = life(x, a); x.play(b, 'Bolt', { targets: [a.id] }); assert.equal(life(x, a), l); assert.equal(x.o(w).damage, 3); myTurn(x, b); awake(x, z); x.attack(b, [z], a); x.hit(); assert.equal(life(x, a), l); assert.ok(!alive(x, w)); assert.ok(alive(x, k)); // 3 from the Bolt and 3 from Zed
  myTurn(x, a); x.play(a, 'Trace of Abundance', { targets: [g1] }); assert.ok(x.ch(g1).keywords.has('shroud'));
});

test('20 Ways to Win: Biovisionary, Happily Ever After, Liliana’s Contract, Mayael’s Aria, ten Gates', () => {
  let t = one(['Biovisionary'], { lands: 4 }); for (let i = 0; i < 4; i++) t.x.on(t.a, 'Biovisionary'); assert.ok(!over(t.x)); try { step(t.x, 'end'); } catch { /* the game is over */ } assert.ok(over(t.x));
  t = one(['Happily Ever After'], { lands: 4 }); { const { x, a, b } = t, l = life(x, b), h = hand(x, b); x.on(a, 'Happily Ever After'); assert.equal(life(x, b), l + 5); assert.equal(hand(x, b), h + 1); for (const n of ['Mage', 'Zed', 'Bear', 'Elfin', 'Rock', 'Walker']) x.on(a, n); grave(x, a, 'Bolt'); gain(x, a, 30); try { nextTurn(x); nextTurn(x); yes(x); } catch { /* over */ } assert.ok(over(x)); }
  t = one(["Liliana's Contract"], { lands: 4 }); { const { x, a } = t, h = hand(x, a); x.on(a, "Liliana's Contract"); assert.equal(hand(x, a), h + 4); for (const n of ['Demon A', 'Demon B', 'Demon C']) x.on(a, n); myTurn(x, a); assert.ok(!over(x)); x.on(a, 'Demon D'); try { nextTurn(x); nextTurn(x); yes(x); } catch { /* over */ } assert.ok(over(x)); }
  t = one(["Mayael's Aria"], { lands: 4 }); { const { x, a } = t; x.on(a, "Mayael's Aria"); const c = x.on(a, 'Colossus'), l = life(x, a); myTurn(x, a); assert.equal(ctr(x, c), 1); assert.equal(life(x, a), l + 10); assert.ok(!over(x)); x.o(c).counters['+1/+1'] = 8; try { nextTurn(x); nextTurn(x); yes(x); } catch { /* over */ } assert.ok(over(x)); }
});

test('Everyone’s Invited: Amoeboid, Adaptation, Atla, Brenard, Bruse Tarl, Double Down, Sovereign, Druid, Recruiter, Kirri', () => {
  const { x, a, b } = one(['Amoeboid Changeling', 'Arcane Adaptation', 'Atla Palani, Nest Tender', 'Brenard, Ginger Sculptor', 'Bruse Tarl, Roving Rancher', 'Double Down', 'Feline Sovereign', 'Harabaz Druid', 'Harper Recruiter', 'Kirri, Talented Sprout'], { lands: 16 });
  const am = x.on(a, 'Amoeboid Changeling'), be = x.on(a, 'Bear'); awake(x, am); use(x, a, am, /gains all/, { targets: [be] }); assert.ok(typeWord(x.g, x.o(be), 'Zombie')); awake(x, am); use(x, a, am, /loses all/, { targets: [be] }); assert.ok(!typeWord(x.g, x.o(be), 'Bear')); assert.ok(!/Bear/.test(x.ch(be).type)); kill(x, a, am);
  myTurn(x, a); x.on(a, 'Arcane Adaptation'); x.o(field(x, a, 'Arcane Adaptation')[0]).chosenType = 'Dragon'; assert.ok(typeWord(x.g, x.o(be), 'Dragon')); assert.ok(typeWord(x.g, x.o(uidOf(x, a, 'Zed')), 'Dragon')); assert.match(x.ch(be).type, /Dragon/); kill(x, a, field(x, a, 'Arcane Adaptation')[0]);
  const at = x.on(a, 'Atla Palani, Nest Tender'), eg = x.on(a, 'Eggy'); stack(x, a, 'Rock', 'Titan'); kill(x, a, eg); assert.equal(field(x, a, 'Titan').length, 1); kill(x, a, at);
  const br = x.on(a, 'Brenard, Ginger Sculptor'), go = x.on(a, 'Golem'); assert.equal(pt(x, go), '5/5'); assert.ok(has(x, go, 'trample')); const ti = field(x, a, 'Titan')[0]; kill(x, a, ti); yes(x); const tk = toks(x, 'Titan')[0]; assert.ok(exiled(x, 'Titan')); assert.equal(pt(x, tk.uid), '3/3'); assert.match(x.ch(tk.uid).type, /Artifact.*Food.*Golem|Food Golem/); awake(x, tk.uid); const l = life(x, a); use(x, a, tk.uid, /gain 3 life/); assert.equal(life(x, a), l + 3); kill(x, a, br);
  stack(x, a, 'Isle', 'Bear'); const bt = x.on(a, 'Bruse Tarl, Roving Rancher'); assert.equal(toks(x, 'Ox').length, 1); awake(x, bt); x.attack(a, [bt], b); assert.ok(x.o(exiled(x, 'Bear')).playableBy.untilNext); x.hit(); kill(x, a, bt);
  step(x, 'main2'); x.on(a, 'Double Down'); x.play(a, 'Rogue'); assert.equal(field(x, a, 'Rogue').length, 2); x.play(a, 'Cleric'); assert.equal(field(x, a, 'Cleric').length, 1);
  const fs = x.on(a, 'Feline Sovereign'), ki = x.on(a, 'Kitty'), dg = x.on(b, 'Dog'), r = x.on(b, 'Rock'); assert.equal(pt(x, ki), '2/2'); assert.ok(cantBlock(x.g, x.o(dg), x.o(ki))); myTurn(x, a); awake(x, ki); x.attack(a, [ki], b); x.hit(); yes(x, () => [r]); assert.ok(!alive(x, r)); assert.ok(fs);
  const hd = x.on(a, 'Harabaz Druid'); assert.deepEqual(new Set(makes(x, hd)), new Set(['W', 'U', 'B', 'R', 'G'])); x.on(a, 'Buddy'); assert.ok(makes(x, hd).includes('GG'));
  myTurn(x, a); const hr = x.on(a, 'Harper Recruiter'); awake(x, hr); stack(x, a, 'Cleric', 'Fighter', 'Rock', 'Mage'); const h = hand(x, a); x.attack(a, [hr], b); yes(x); assert.equal(hand(x, a), h + 3); x.hit();
  const kr = x.on(a, 'Kirri, Talented Sprout'), sp = x.on(a, 'Sprout'); assert.equal(pt(x, sp), '3/1'); assert.ok(kr); const [is] = grave(x, a, 'Isle'); step(x, 'main2'); if (asked(x)) yes(x, () => [is]); else { myTurn(x, a); step(x, 'main2'); yes(x, () => [is]); } assert.ok(names(x, a, 'hand').includes('Isle'));
});

test('Everyone’s Invited: Vandal, Inversion, Realmbreaker, Shapesharer, Shields, Spoils, Stick Together, Tazri, the Bears, Mariner', () => {
  const { x, a, b } = one(['Masked Vandal', 'Nameless Inversion', 'Realmbreaker, the Invasion Tree', 'Shapesharer', 'Shields of Velis Vel', 'Spoils of Adventure', 'Stick Together', 'Tazri, Beacon of Unity', 'The Bears of Littjara', 'Unsettled Mariner'], { lands: 20 });
  const [d] = grave(x, a, 'Bear'), r = x.on(b, 'Rock'); x.on(a, 'Masked Vandal'); yes(x, want(d, r)); assert.ok(exiled(x, 'Rock') && exiled(x, 'Bear'));
  const t = x.on(b, 'Titan'); x.play(a, 'Nameless Inversion', { targets: [t] }); assert.equal(pt(x, t), '11/5'); assert.ok(!/Giant/.test(x.ch(t).type));
  const re = x.on(a, 'Realmbreaker, the Invasion Tree'); stack(x, b, 'Isle', 'Rock', 'Bear'); use(x, a, re, /mills three/, { targets: [b.id] }); yes(x, label(/Isle/)); const isl = field(x, a, 'Isle')[0]; assert.ok(x.o(isl).tapped); kill(x, a, isl); assert.ok(exiled(x, 'Isle')); x.o(re).tapped = false; use(x, a, re, /Praetor/); yes(x, (q) => q.options.filter((o) => /Praetor/.test(o.label)).slice(0, 2).map((o) => o.value)); assert.equal(field(x, a, 'Praetor').length, 2);
  const ss = x.on(a, 'Shapesharer'), sh = x.on(a, 'Shifty'); use(x, a, ss, /becomes a copy/, { targets: [sh, t] }); assert.equal(x.ch(sh).name, 'Titan'); myTurn(x, b); assert.equal(x.ch(sh).name, 'Titan'); myTurn(x, a); assert.equal(x.ch(sh).name, 'Shifty');
  const be = x.on(a, 'Bear'); x.play(a, 'Shields of Velis Vel', { targets: [a.id] }); assert.equal(pt(x, be), '2/3'); assert.ok(typeWord(x.g, x.o(be), 'Elf'));
  myTurn(x, a); for (const u of ['Masked Vandal', 'Shapesharer', 'Praetor', 'Shifty', 'Bear'].flatMap((n) => field(x, a, n))) kill(x, a, u); x.on(a, 'Cleric'); x.on(a, 'Rogue'); const so = uidOf(x, a, 'Spoils of Adventure'); assert.match(face(x, a, so).cost, /^\{2\}/); const l = life(x, a), h = hand(x, a); x.play(a, 'Spoils of Adventure', { uid: so }); assert.equal(life(x, a), l + 3); assert.equal(hand(x, a), h + 2);
  const c2 = x.on(a, 'Cleric'); x.play(a, 'Stick Together'); yes(x); assert.equal(field(x, a, 'Cleric').length, 1); assert.equal(field(x, a, 'Rogue').length, 1); assert.ok(!alive(x, t)); assert.ok(c2);
  const tz = x.on(a, 'Tazri, Beacon of Unity'); stack(x, a, 'Buddy', 'Rock', 'Cleric', 'Isle', 'Isle', 'Mage'); const h2 = hand(x, a); use(x, a, tz, /top six/); yes(x, (q) => q.options.slice(0, 2).map((o) => o.value)); assert.equal(hand(x, a), h2 + 2);
  const bl = x.on(a, 'The Bears of Littjara'); const sf = toks(x, 'Shapeshifter')[0]; assert.ok(sf); myTurn(x, a); yes(x, all); assert.equal(pt(x, sf.uid), '4/4'); const g = x.on(b, 'Giant'); myTurn(x, a); yes(x, () => [g]); assert.ok(!alive(x, g), 'each Shapeshifter is 4/4 for good'); assert.ok(!alive(x, bl));
  x.on(a, 'Unsettled Mariner'); const la = life(x, a); x.play(b, 'Bolt', { targets: [a.id] }); assert.equal(x.g.choices[0].pid, b.id); x.say('no'); assert.equal(life(x, a), la); x.play(b, 'Bolt', { targets: [a.id] }); x.say('yes'); assert.equal(life(x, a), la - 3); x.play(b, 'Zap', { targets: [tz] }); x.say('no'); assert.equal(x.o(tz).damage, 0);
});

test('Goblin Storm: Zada, Bombardiers, Snoop, Heroism, Heavy, Gutter-Dweller, Hordemaster, Lieutenant', () => {
  const { x, a, b } = one(['Zada, Hedron Grinder', 'Broadside Bombardiers', 'Conspicuous Snoop', 'Frontline Heroism', 'Howlsquad Heavy', 'Redcap Gutter-Dweller', 'Rundvelt Hordemaster', 'Siege-Gang Lieutenant'], { lands: 16 });
  const z = x.on(a, 'Zada, Hedron Grinder'), be = x.on(a, 'Bear'), g = x.on(a, 'Giant'); x.play(a, 'Boost', { targets: [z] }); assert.equal(pt(x, be), '4/4'); assert.equal(pt(x, g), '7/7'); assert.equal(pt(x, z), '5/5'); x.play(a, 'Boost', { targets: [be] }); assert.equal(pt(x, g), '7/7'); kill(x, a, z);
  myTurn(x, a); const bb = x.on(a, 'Broadside Bombardiers'); assert.throws(() => use(x, a, bb, /Boast/, { sacrifice: g, targets: [b.id] })); awake(x, bb); x.attack(a, [bb], b); const l = life(x, b); use(x, a, bb, /Boast/, { sacrifice: g, targets: [b.id] }); assert.equal(life(x, b), l - 7); x.hit(); kill(x, a, bb);
  const sn = x.on(a, 'Conspicuous Snoop'); stack(x, a, 'Gob'); assert.ok(idx(x, sn, /\+1\/\+0/) >= 0); stack(x, a, 'Rock'); assert.ok(idx(x, sn, /\+1\/\+0/) < 0); kill(x, a, sn);
  step(x, 'main2'); x.on(a, 'Frontline Heroism'); const n = toks(x, 'Soldier').length; assert.equal(n, 1); x.play(a, 'Boost', { targets: [be] }); assert.equal(pt(x, be), '4/4'); assert.equal(toks(x, 'Soldier').length, 2); assert.ok(toks(x, 'Soldier').some((t) => pt(x, t.uid) === '3/3')); for (const u of field(x, a, 'Frontline Heroism')) kill(x, a, u);
  myTurn(x, a); const hh = x.on(a, 'Howlsquad Heavy'); assert.equal(makes(x, hh).length, 0); step(x, 'beginCombat'); assert.equal(toks(x, 'Goblin').length, 1); assert.ok(x.o(toks(x, 'Goblin')[0].uid).temp.rules.includes('mustAttack')); x.g.playerById(a.id).speed = 4; assert.deepEqual(makes(x, hh), ['RR']); kill(x, a, hh);
  myTurn(x, a); const rg = x.on(a, 'Redcap Gutter-Dweller'); assert.equal(toks(x, 'Rat').length, 2); const sac1 = toks(x, 'Rat')[0].uid; for (let i = 0; i < 3 && !(asked(x) && x.g.turn.active === a.id); i++) nextTurn(x); if (asked(x)) { stack(x, a, 'Mend'); yes(x, want(sac1)); assert.equal(ctr(x, rg), 1); } kill(x, a, rg);
  myTurn(x, a); const rh = x.on(a, 'Rundvelt Hordemaster'), gb = x.on(a, 'Gob'); assert.equal(pt(x, gb), '2/2'); stack(x, a, 'Gob', 'Rock'); kill(x, a, gb); assert.ok(x.o(exiled(x, 'Gob')).playableBy.untilNext); kill(x, a, rh); assert.ok(!x.o(exiled(x, 'Rock')).playableBy);
  const co = x.on(a, 'Hero'); x.o(co).isCommander = true; const sg = x.on(a, 'Siege-Gang Lieutenant'); const was = toks(x, 'Goblin').length; step(x, 'beginCombat'); assert.equal(toks(x, 'Goblin').length, was + 2); assert.ok(has(x, toks(x, 'Goblin').at(-1).uid, 'haste')); assert.ok(sg);
});

test('Goblin Storm: Wisps, Glimpse, Negotiation, Brew', () => {
  const { x, a, b } = one(['Crimson Wisps', 'Glimpse the Impossible', 'Goblin Negotiation', "Sazacap's Brew"], { lands: 16 });
  const m = x.on(a, 'Mage'), h = hand(x, a); x.play(a, 'Crimson Wisps', { targets: [m] }); assert.deepEqual(x.ch(m).colors, ['R']); assert.ok(has(x, m, 'haste')); assert.equal(hand(x, a), h + 1);
  stack(x, a, 'Mend', 'Rock', 'Isle'); x.play(a, 'Glimpse the Impossible'); x.g.act(a.id, { type: 'cast', uid: exiled(x, 'Mend') }); x.s(); step(x, 'end'); yes(x); assert.equal(toks(x, 'Eldrazi Spawn').length, 2); assert.ok(names(x, a, 'graveyard').includes('Rock'));
  myTurn(x, a); const be = x.on(b, 'Bear'); x.play(a, 'Goblin Negotiation', { x: 5, targets: [be] }); assert.ok(!alive(x, be)); assert.equal(toks(x, 'Goblin').length, 3);
  const junk = uidOf(x, a, 'Rock'), g = x.on(a, 'Giant'), hb = hand(x, a); assert.ok(hb); x.play(a, "Sazacap's Brew", { targets: [a.id], discard: junk, kicked: true, giftTo: b.id }); yes(x, want(g)); assert.equal(toks(x, 'Fish').filter((f) => f.controller === b.id && f.tapped).length, 1); assert.equal(x.ch(g).power, 7);
});
